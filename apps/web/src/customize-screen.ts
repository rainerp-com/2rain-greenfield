import {
  answerAgainPage,
  answerUpgradePage,
  proposedAnswersPage,
  questionsPage,
  signedUpgradePanel,
  upgradePanel,
  type SignedUpgradeAnswers,
  type UpgradeAnswering,
} from './customize-upgrade-answers.js';
import type { UpgradeAnswer } from '../../../packages/customization/src/upgrade-answers.js';
import type { UpgradeStands } from '../../../packages/customization/src/upgrade-stands.js';
import {
  showWhenAnswers,
  showWhenCondition,
} from '../../../packages/canonical-model/src/layout.js';
import {
  READY_SOURCE_REPORTS,
  type SourceReportHost,
  type SourceReportTargets,
} from '@north-star/customization';
import {
  MOST_FILE_MULTIPLE,
  MOST_SIDE_BY_SIDE,
  type FileLayout,
} from '../../../packages/canonical-model/src/file-layout.js';
import {
  LAYOUT_FORM,
  LAYOUT_TEXT_HELP,
  layoutFromForm,
  layoutToForm,
} from '../../../packages/customization/src/file-layout-text.js';
import { LIST_FILE_DATES } from '../../../packages/canonical-model/src/list-file.js';
import {
  PAGE_FACTS,
  PAGE_FIGURES,
} from '../../../packages/canonical-model/src/page-entries.js';
import {
  COMES_BACK,
  comesBack,
} from '../../../packages/canonical-model/src/record-part-defaults.js';
import {
  PAGE_MEMBER,
  pageMemberLabel,
  PartShowSchema,
  type RecordPart,
} from '../../../packages/canonical-model/src/record-parts.js';
import { isSourceForm } from '../../../packages/canonical-model/src/source-forms.js';
import {
  shownPage,
  type KnownForPage,
  type PartAsked,
} from '../../../packages/customization/src/layout-revision.js';
import {
  draftBillRules,
  draftStageBill,
  type BillRuleButton,
  type StageBillTarget,
} from '../../../packages/customization/src/bill-rules-draft.js';
import {
  draftReadyStages,
  type ReadyButton,
} from '../../../packages/customization/src/ready-to-bill-draft.js';
import {
  draftTaxRules,
  taxRulesSentences,
} from '../../../packages/customization/src/tax-rules-draft.js';
import {
  taxRulesForms,
  taxRulesSubmission,
} from './customize-tax-rules-form.js';
import { StockLeaves } from '../../../packages/canonical-model/src/move-condition.js';
import { reportChartOf } from '../../../packages/canonical-model/src/report-chart.js';
import { draftBookedTime } from '../../../packages/customization/src/booked-time-draft.js';
import { draftMadeTotal } from '../../../packages/customization/src/made-totals-draft.js';
import { billsPaidSubmission, HELD_TICK } from './bills-paid-form.js';
import { creditLimitSubmission } from './credit-limit-form.js';
import {
  recordFactForms,
  recordFactSubmission,
  staysLabel,
} from './record-fact-forms.js';
import {
  housekeepingWords,
  type HousekeepingShown,
} from './journal-reversal.js';
import type { StaffNameList, StaffTransport } from './staff-names-screen.js';
import {
  STOCK_SETTINGS_LINKS,
  type StockReasonSettings,
  type StockTrackingSettings,
} from './stock-tracking-settings.js';
import {
  clockedLineSentences,
  draftLineHours,
  LINE_HOURS_SENTENCES,
  lineHoursOffered,
  lineHoursState,
  SHOW_TOTAL_FORM,
  lineHoursSentence,
} from '../../../packages/customization/src/line-hours.js';
import { TOTAL_PLACES } from '../../../packages/customization/src/derived-value.js';
import {
  duplicateKindsSentence,
  duplicateWorkLogKinds,
} from '../../../packages/canonical-model/src/work-log.js';
import { postingRoleLabel } from '../../../packages/customization/src/open-item-posting.js';
import {
  bookingStatesSentence,
  draftBookingStates,
  type BookingStatesTarget,
} from '../../../packages/customization/src/booking-states.js';
import {
  askedByBlock,
  LATER_NOT_OFFERED,
  proposesToKeep,
  draftResourcePlanChange,
  draftResourceStatusChange,
  type BookingRuleTargets,
} from '../../../packages/customization/src/booking-rules.js';
import {
  resourcePlanSentences,
  type ResourcePlanTerms,
} from '../../../packages/customization/src/render.js';
import {
  draftTimeClockRules,
  RECOMMENDED_TIME_CLOCK_RULES,
  timeClockMessage,
  timeClockRulesSentence,
  timeEntriesSentences,
} from '../../../packages/customization/src/time-clock.js';
import {
  draftIssueDate,
  draftLinkedStep,
  isChoice,
  listedSteps,
  draftLinkedStepRemoval,
  linkedStepRemovalSentence,
  keepsQuestion,
  keepsSentence,
  stepOnWords,
  linkedStepSentence,
  type LinkedStepRemoval,
  type LinkedStepTarget,
} from '../../../packages/customization/src/linked-step.js';
import {
  draftOpenedRecord,
  draftOpenedRecordRemoval,
  openedRecordRemovalSentence,
  type OpenedRecordRemoval,
  type OpenedRecordTarget,
} from '../../../packages/customization/src/opened-record.js';
import { LINE_STOCK_SENTENCES } from '../../../packages/customization/src/apply/line-stock.js';
import { ROLLBACK_ACCESS_SENTENCE } from '../../../packages/customization/src/apply/declare-permission-by-name.js';
import {
  draftLineStock,
  lineStockHoldSentence,
  lineStockTakeInSentence,
  lineStockSentence,
  type LineStockTarget,
} from '../../../packages/customization/src/line-stock-draft.js';
import {
  draftMoveKinds,
  moveKindSentences,
  type MoveKindTarget,
} from '../../../packages/customization/src/move-kind.js';
import {
  draftEditStages,
  editStageSentence,
  type EditStageTarget,
} from '../../../packages/customization/src/edit-stages.js';
import { MOVE_KIND_SENTENCES } from '../../../packages/customization/src/apply/move-meaning.js';
import {
  LOCKED_STAGE_HINT,
  LOCKED_STAGE_LABEL,
} from '../../../packages/customization/src/locked-stages.js';
import {
  LINE_STOCK_ROLE_WORDS,
  draftLineStockEdit,
  lineStockEditSentences,
  type LineStockEditChoice,
  type LineStockEditTarget,
} from '../../../packages/customization/src/line-stock-edit-draft.js';
import { HOLD_EDIT_SENTENCES } from '../../../packages/customization/src/apply/line-stock-edit.js';
import { withUnusedTimeCredit } from '../../../packages/customization/src/unused-time-draft.js';
import {
  draftRatePlanBinding,
  type RatePlanBindingTargets,
} from '../../../packages/customization/src/billing-binding-draft.js';
import {
  draftLineBilling,
  billingOffers,
  lineBillingKey,
  openTotals,
  type DiscountAnswers,
  type LineBillingTarget,
  documentGenerationSentence,
  draftDocumentGeneration,
  forEachName,
  generationTargetFor,
  secondButtonName,
  type DocumentGenerationTarget,
} from '../../../packages/customization/src/document-generation-draft.js';
import { draftPressUndo } from '../../../packages/customization/src/press-undo-draft.js';
import { pressUndoForms } from './customize-press-undo-form.js';
import { draftLineMove } from '../../../packages/customization/src/line-move-draft.js';
import {
  lineMoveForms,
  lineMoveSubmission,
} from './customize-line-move-form.js';
import {
  starterSections,
  starterSubmission,
  starterWords,
  type CustomizeStarters,
  type StarterDraftWords,
} from './customize-starter.js';
import {
  bookingSlotTasksSentence,
  draftBookingSlotTasksChoice,
  type BookingSlotTasksTarget,
} from '../../../packages/customization/src/booking-slot-tasks-draft.js';
import {
  draftBookableResource,
  draftBookingSlot,
} from '../../../packages/customization/src/booking-slot.js';
import {
  draftSlotPeriod,
  slotPeriodSentence,
  type SlotPeriodTarget,
} from '../../../packages/customization/src/booking-slot-period.js';
import {
  draftSlotStock,
  slotStockSentence,
  type SlotStockTarget,
} from '../../../packages/customization/src/booking-slot-stock.js';
import {
  draftSlotLosses,
  slotLossesSentence,
  slotLossesStopped,
  type SlotLossesTarget,
} from '../../../packages/customization/src/booking-slot-losses.js';
import {
  actionAskingSentence,
  draftActionAsking,
  draftLifecycleAction,
  lifecycleActionSentence,
  type LifecycleActionTarget,
} from '../../../packages/customization/src/lifecycle-action.js';
import {
  pressOf,
  samePress,
} from '../../../packages/customization/src/linked-step.js';
import {
  draftSlotCorrections,
  slotCorrectionsSentence,
  type SlotCorrectionsTarget,
} from '../../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSlotLate,
  slotLateSentence,
  type SlotLateTarget,
} from '../../../packages/customization/src/booking-slot-late.js';
import {
  draftSlotDates,
  slotDatesWords,
  type SlotDatesTarget,
} from '../../../packages/customization/src/booking-slot-dates.js';
import {
  draftSlotExchange,
  slotExchangeSentence,
  type SlotExchangeTarget,
} from '../../../packages/customization/src/booking-slot-exchange.js';
import {
  draftSlotKind,
  slotKindSentence,
  type SlotKindTarget,
} from '../../../packages/customization/src/booking-slot-kind.js';
import {
  draftSlotPause,
  slotPauseSentence,
  slotPauseStopSentence,
  type SlotPauseTarget,
} from '../../../packages/customization/src/booking-slot-pause.js';
import {
  draftSlotStop,
  slotStopRemovedSentence,
  slotStopSentence,
  type SlotStopTarget,
} from '../../../packages/customization/src/booking-slot-stop.js';
import {
  draftSlotMoments,
  slotMomentsRemovedSentence,
  slotMomentsSentence,
  type SlotMomentsTarget,
} from '../../../packages/customization/src/booking-slot-moments.js';
import { BOOKING_PLACES } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  SUGGESTED_WORK_LOG_CHOICES,
  workLogIds,
  workLogMessage,
  workLogRevision,
  workLogRulesFor,
  workLogLineSentence,
  workLogSentences,
} from '../../../packages/customization/src/work-log.js';
import {
  allFields,
  at,
  dimensionChoices,
  columnChoices,
  measureChoices,
  measureSubmission,
  pick,
  reportSubmission,
  same,
} from './customize-report.js';
import {
  sourceReportEditor,
  sourceReportLinks,
  asNewReport,
  COPY_REPORT,
  goneSourceReportForm,
  sourceReportSubmission,
} from './customize-source-report.js';
import { SOURCE_REPORT_VERSION } from '../../../packages/canonical-model/src/source-report.js';
import type {
  CustomizationTargets as ServiceTargets,
  ReportTarget,
} from '@north-star/customization';
import {
  describeReuseReport,
  type ReuseProposal,
} from '../../../packages/customization/src/record-type-reuse.js';
import type { ReuseReport } from '../../../packages/customization/src/record-type-reuse-schema.js';
import { NO_EFFECT_DETECTED } from '../../../packages/customization/src/change-set-preview.js';
import {
  actsWithoutButton,
  addPlainButtons,
} from '../../../packages/customization/src/engine-button-draft.js';
import { pickedOne } from '../../../packages/canonical-model/src/ask-list.js';
import {
  popupCommand,
  popupOptionId,
} from '../../../packages/customization/src/popup-revision.js';
import { tickedFields } from '../../../packages/canonical-model/src/tick-actions.js';
import {
  tickedOptionId,
  type TickedButtonOffer,
} from '../../../packages/customization/src/ticked-button.js';
import { COST_HOLDING_ROLES } from '../../../packages/canonical-model/src/recognition.js';
import {
  takesFrom,
  type ScanStart,
  type PopupOption,
} from '../../../packages/canonical-model/src/popup-actions.js';
import type { AddressInstallation } from '../../../packages/runtime/src/address-gateway.js';
import {
  canonicalizeAndHash,
  DEFAULT_TIME_TOTAL_SCALE,
  layoutDigest,
  LOGICAL_DECIMAL_MAXIMUM_SCALE,
  TIME_TOTAL_OPEN_NOTE,
  type RecordTemplateOffer,
} from '@north-star/canonical-model';
import {
  draftTemplateBinding,
  draftMapRevision,
  MapDraftSchema,
  type MapTarget,
  draftCalendarRevision,
  calendarChoices,
  type CalendarTarget,
  draftTimelineViewRevision,
  draftWorkPlan,
  timelineViewChoices,
  timelineViewDefaults,
  timelineExtraWords,
  timelineNotShown,
  type TimelineViewTarget,
  defaultBoardChoices,
  draftBoardRevision,
  type BoardTarget,
  layoutCommand,
  arrangeableLayoutFields,
  type LayoutTarget,
  recordTypeEntityId,
  CONSENT_LOCALES,
  changeKindDescriptor,
  changeKindFormInput,
  placesOf,
  changeKindMembers,
  CHANGE_KINDS,
  changeKindOffers,
  type AnyChangeKindDescriptor,
} from '@north-star/customization';
import {
  canReviseTemplateInForm,
  DEFAULT_TEMPLATE_DATE_STYLE,
  printedToken,
  templatePatchFromForm,
  unsupportedTemplateLayout,
  wordsChoices,
  ROW_LABEL,
} from './document-template-form.js';
import { isRowPaper } from '../../../packages/canonical-model/src/row-papers.js';
import {
  draftCustomerLink,
  type CustomerLinkTarget,
} from '../../../packages/customization/src/customer-link.js';
import {
  draftCustomerUploadLink,
  type CustomerUploadTarget,
} from '../../../packages/customization/src/customer-link.js';
import { placeToken } from '../../../packages/canonical-model/src/linked-names.js';
import {
  isLabel,
  LABEL_SIZE_IDS,
  labelSizeWords,
} from '../../../packages/canonical-model/src/label-paper.js';
import type { DocumentTemplateTarget } from '../../../packages/customization/src/targets.js';
import {
  FILL_COST_WORDS,
  lineFillSentences,
  type LineFillOffer,
} from '../../../packages/customization/src/line-fill.js';
import {
  FIXED_MONEY_CURRENCIES,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../../packages/customization/src/patch.js';
import { slug } from '../../../packages/customization/src/apply.js';
import {
  RATIO_MAXIMUM_PLACES,
  ratioDraft,
  ratioOperandsOf,
} from '../../../packages/customization/src/ratio-draft.js';
import {
  guardMoveEmptyLinkSentence,
  guardMovePreview,
  type GuardMovePatch,
  type GuardMoveTarget,
  SIGNED_MOVE_WAY_OUT,
  signedMovePreview,
} from '../../../packages/customization/src/guard-move.js';
import type { SavedViewTarget } from '../../../packages/customization/src/targets.js';
import { noLongerWaitsWords } from '../../../packages/customization/src/signed-terms.js';
import {
  conditionWords,
  type Condition,
  type ConditionValue,
} from '../../../packages/canonical-model/src/condition.js';
import {
  acceptedContentTypes,
  acceptedMostBytes,
} from '../../../packages/customization/src/field-member-draft.js';

/*
 * The shapes this screen reads from the customization service, declared here:
 * apps/web never imports the provider (surface-data-binding gate); the
 * composition hands in the service, whose results are structurally these.
 */
import {
  fieldComparisonValidationDraft,
  literalValidationDraft,
  oneOfSeveralValidationDraft,
  formulaValidationDraft,
  whenThenValidationDraft,
  UNANSWERED_COUNTS_AS_NO,
  VALIDATION_COMPARISONS,
  type LiteralValidationTarget,
} from '../../../packages/customization/src/validation-draft.js';

import {
  calculatedDisplayDraft,
  DISPLAY_OPERATIONS,
  type CalculatedDisplayTarget,
} from '../../../packages/customization/src/calculated-display-draft.js';

interface PatchSummary {
  readonly kind: string;
  readonly displayLabel: string | null;
  readonly patchId: string;
}
interface ScreenPatch extends PatchSummary {
  readonly createdAt: string;
  readonly state: 'live' | 'approved' | 'drafted' | 'stale';
  /** SHARED-RECORD-TYPE-1: a drafted sharing change's stored report. */
  readonly reuse?: readonly ReuseReport[];
  /** SOLE-OWNER-APPROVAL-1: approved by its own author as the sole owner. */
  readonly ownApproval?: true;
  /** UPGRADE-REPAIR-1: what is under way that it would leave open now. */
  readonly underWay?: readonly string[];
  /** UPGRADE-REPAIR-1: what the live version was answered about it. */
  readonly answered?: 'leftOut' | 'changed';
}
interface CustomizationStatus {
  readonly failedActivation?: {
    readonly attemptId: string;
    readonly fence: string;
  };
  readonly activeFence: number;
  readonly historyUnavailable?: true;
  readonly rollbackAvailable: boolean;
  /** ROAD-SIGNED-1: the change that went live last, where this person may read it. */
  readonly latest?: CustomizationStatus['activeChain'][number];
  /** COST-HOME-1: what nobody is told any more once it is rolled back. */
  readonly rollbackHides?: string;
  /** UPGRADE-REPAIR-1: what stays open until the newer version is live again. */
  readonly rollbackLeaves?: readonly string[];
  /** Why the latest change cannot be rolled back, shown instead of the button. */
  readonly rollbackRefused?: string;
  readonly activeChain: readonly PatchSummary[];
  readonly activeReleaseId: string;
  readonly upgradeRefusal: {
    readonly code: string;
    readonly message: string;
    readonly report?: { readonly upgradeId: string };
    readonly issues?: readonly string[];
  } | null;
  readonly upgradeStands?: UpgradeStands;
  readonly upgrades: readonly {
    readonly candidateReleaseId: string;
    readonly upgradeId: string;
    readonly state: string;
    readonly answers?: readonly UpgradeAnswer[];
  }[];
  readonly patches: readonly ScreenPatch[];
}
interface CustomizationTargets {
  readonly keptBack?: ServiceTargets['keptBack'];
  /** CODE-READ-1: the company's own calculations and queries. */
  readonly programs?: readonly LogicBlockDefinition[] | undefined;
  readonly idlePrograms?: readonly string[] | undefined;
  readonly presentation?: ServiceTargets['presentation'];
  readonly newBesideOffers?: ServiceTargets['newBesideOffers'];
  readonly guardMoves?: ServiceTargets['guardMoves'];
  readonly postingRuleForms?: ServiceTargets['postingRuleForms'];
  readonly unpostedActions?: ServiceTargets['unpostedActions'];
  readonly bookingStates?: ServiceTargets['bookingStates'];
  readonly bookingRules?: ServiceTargets['bookingRules'];
  readonly lineFills?: ServiceTargets['lineFills'];
  readonly linkedSteps?: ServiceTargets['linkedSteps'];
  readonly enginePartOffers?: ServiceTargets['enginePartOffers'];
  readonly linkedStepRemovals?: ServiceTargets['linkedStepRemovals'];
  readonly openedRecords?: ServiceTargets['openedRecords'];
  readonly openedRecordRemovals?: ServiceTargets['openedRecordRemovals'];
  readonly lineStock?: ServiceTargets['lineStock'];
  readonly moveKinds?: ServiceTargets['moveKinds'];
  readonly editStages?: ServiceTargets['editStages'];
  readonly lineStockEdits?: ServiceTargets['lineStockEdits'];
  readonly ratePlanBindings?: ServiceTargets['ratePlanBindings'];
  readonly lineBilling?: ServiceTargets['lineBilling'];
  readonly shareBilling?: ServiceTargets['shareBilling'];
  readonly wordedButtons?: ServiceTargets['wordedButtons'];
  readonly readyButtons?: ServiceTargets['readyButtons'];
  readonly conditionButtons?: ServiceTargets['conditionButtons'];
  readonly answerButtons?: ServiceTargets['answerButtons'];
  readonly fileButtons?: ServiceTargets['fileButtons'];
  readonly billRules?: ServiceTargets['billRules'];
  readonly stageBills?: ServiceTargets['stageBills'];
  readonly timeBilling?: ServiceTargets['timeBilling'];
  readonly salesTax?: ServiceTargets['salesTax'];
  readonly taxRules?: ServiceTargets['taxRules'];
  readonly collect?: ServiceTargets['collect'];
  readonly documentGenerations?: ServiceTargets['documentGenerations'];
  readonly pressUndos?: ServiceTargets['pressUndos'];
  readonly lineMoves?: ServiceTargets['lineMoves'];
  readonly bookingSlotTasks?: ServiceTargets['bookingSlotTasks'];
  readonly bookingSlotStock?: ServiceTargets['bookingSlotStock'];
  readonly bookingSlotPeriods?: ServiceTargets['bookingSlotPeriods'];
  readonly bookingSlotExchange?: ServiceTargets['bookingSlotExchange'];
  readonly bookingSlotDates?: ServiceTargets['bookingSlotDates'];
  readonly bookingSlotCorrections?: ServiceTargets['bookingSlotCorrections'];
  readonly bookingSlotLate?: ServiceTargets['bookingSlotLate'];
  readonly bookingSlotLosses?: ServiceTargets['bookingSlotLosses'];
  readonly lifecycleActions?: ServiceTargets['lifecycleActions'];
  readonly bookingSlotDownTime?: ServiceTargets['bookingSlotDownTime'];
  readonly bookingSlotKinds?: ServiceTargets['bookingSlotKinds'];
  readonly bookingSlotChargeStop?: ServiceTargets['bookingSlotChargeStop'];
  readonly bookingSlotMoments?: ServiceTargets['bookingSlotMoments'];
  readonly bookableResources?: ServiceTargets['bookableResources'];
  readonly bookingOwners?: ServiceTargets['bookingOwners'];
  readonly workLogs?: ServiceTargets['workLogs'];
  readonly structures?: ServiceTargets['structures'];
  readonly childLifecycles?: ServiceTargets['childLifecycles'];
  readonly madeTotals?: ServiceTargets['madeTotals'];
  readonly bookedTimes?: ServiceTargets['bookedTimes'];
  readonly timeEntries?: ServiceTargets['timeEntries'];
  readonly clockedLines?: ServiceTargets['clockedLines'];
  readonly timeClockRules?: ServiceTargets['timeClockRules'];
  readonly costObjectTargets?: NonNullable<ServiceTargets['costObjectTargets']>;
  readonly journalCostObjectTargets?: NonNullable<
    ServiceTargets['journalCostObjectTargets']
  >;
  readonly postingTargets?: NonNullable<ServiceTargets['postingTargets']>;
  readonly lineAccountTargets?: NonNullable<
    ServiceTargets['lineAccountTargets']
  >;
  readonly maps?: readonly MapTarget[];
  readonly sourceReports?: SourceReportTargets;
  readonly reports?: readonly ReportTarget[];
  readonly popupActions?: readonly PopupOption[];
  readonly tickedButtons?: readonly TickedButtonOffer[];
  readonly customerLinkTargets?: readonly CustomerLinkTarget[];
  readonly signatureTargets?: ServiceTargets['signatureTargets'];
  readonly signatureSlots?: ServiceTargets['signatureSlots'];
  readonly customerUploadTargets?: readonly CustomerUploadTarget[];
  readonly documentTemplateTargets?: readonly DocumentTemplateTarget[];
  readonly templateBindings?: readonly RecordTemplateOffer[];
  readonly calendars?: readonly CalendarTarget[];
  readonly timelines?: readonly TimelineViewTarget[];
  readonly workPlans?: ServiceTargets['workPlans'];
  readonly boards?: readonly BoardTarget[];
  readonly layouts?: readonly LayoutTarget[];
  readonly documentTargets?: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  readonly calculatedDisplayTargets?: readonly CalculatedDisplayTarget[];
  readonly unshownTotals?: ServiceTargets['unshownTotals'];
  readonly validationTargets?: readonly LiteralValidationTarget[];
  readonly builtInLinkSources?: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  readonly linkTargets?: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly companyOwned: boolean;
  }[];
  readonly permissionRoleKeys?: readonly string[];
  readonly permissionRoleLabels?: Readonly<Record<string, string>>;
  /** LINES-FOLLOW-1: line tables, by the action that edits them. */
  readonly ownLineActions?: readonly {
    readonly id: string;
    readonly label: string;
  }[];
  readonly permissionRestrictions?: readonly {
    operationId: string;
    roleKey: string;
    readonly own?: true | undefined;
  }[];
  readonly permissionActions?: readonly {
    readonly id: string;
    readonly label: string;
  }[];
  readonly drawings?: ServiceTargets['drawings'];
  readonly metricLists?: readonly {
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
    readonly ofSource?: {
      readonly row: string;
      readonly isNew?: true;
      /** The company has a list over this source already. */
      readonly made?: true;
      readonly reaches?: { readonly days: number; readonly most: number };
      readonly ready?: readonly {
        readonly label: string;
        readonly patches: readonly unknown[];
      }[];
    };
    readonly views?: readonly SavedViewTarget[];
    readonly savedView?: {
      readonly columns: readonly {
        readonly columnId: string;
        readonly label: string;
        readonly title: boolean;
        readonly sortable: boolean;
        readonly adds?: true;
        readonly extra?: true;
      }[];
      readonly filters: readonly {
        readonly field: string;
        readonly label: string;
        readonly options: readonly { value: string; label: string }[];
      }[];
      readonly choices?: readonly {
        readonly field: string;
        readonly label: string;
        readonly status: boolean;
        readonly options: readonly { value: string; label: string }[];
      }[];
      readonly linked?: readonly {
        readonly link: string;
        readonly linkLabel: string;
        readonly field: string;
        readonly label: string;
        readonly options: readonly { value: string; label: string }[];
      }[];
      readonly compared?: readonly ConditionValue[];
      readonly ofCompany?: true;
      readonly mine?: readonly {
        readonly field: string;
        readonly label: string;
      }[];
    };
  }[];
  readonly recordTypes: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly tenantAuthored: boolean;
  }[];
}
type DraftOutcome =
  | {
      readonly patchId: string;
      readonly renderedDiff: string;
      /** BILL-CONTROL-1: what was issued before an approval comes onto it. */
      readonly issuedBefore?: string;
      readonly numbers?: readonly string[];
      readonly workflowReviewDigest?: string;
      /** START-1: the workflow of this change as a picture. */
      readonly workflowPicture?: Picture;
      readonly changeSet?: ChangeSetReview;
      /** SHARED-RECORD-TYPE-1: how each incoming record type was resolved. */
      readonly reuse?: readonly ReuseReport[];
      /** CONTRACT-DRAFT-1: what the assistant filled in unasked, in words. */
      readonly assumed?: readonly string[];
      /** SIGNIN-PAGE-1: only from the signed-in server. */
      readonly review?: CustomizeReviewOffer;
      readonly status: 'drafted';
    }
  | {
      readonly code?: string;
      readonly issues?: readonly string[];
      readonly memberIndex?: number;
      readonly memberTitle?: string;
      readonly message: string;
      readonly missingCapability?: string;
      readonly status: 'invalid' | 'refused' | 'rejected' | 'unsupported';
    };
/** PUBLISH-SET-1: the draft's member sections (`ChangeSetPreview`). */
interface ChangeSetReview {
  readonly memberCount: number;
  readonly effects: readonly {
    readonly memberIndex: number;
    readonly title: string;
    readonly effect: string;
    readonly detail: string;
  }[];
  readonly members: readonly {
    readonly memberIndex: number;
    readonly title: string;
    readonly effects: readonly string[];
    readonly lines: readonly string[];
  }[];
}
interface ApprovalOutcome {
  readonly deferredStartsToDiscard?: number;
  readonly renderedDiff: string;
}
interface ActivationOutcome {
  readonly notes?: readonly string[];
  readonly releaseRoot: string;
}

interface LiveWorkflow {
  readonly workflowId: string;
  readonly trigger: string;
  /** Nothing in this version starts it. */
  readonly idle?: boolean;
  readonly body: string;
  readonly grants: {
    readonly queries: readonly string[];
    readonly operations: readonly string[];
    readonly proposes?: readonly string[] | undefined;
    readonly reads?: readonly string[] | undefined;
    /** RING-1: what it fills in and waits for, where it states that. */
    readonly states?: unknown;
  };
  /** CODE-FLOW-1: why nothing starts it in the live version. */
  readonly rests?: string;
  /** START-1: its steps as a picture, where one was kept. */
  readonly picture?: Picture;
}

import type { TrustedRequestContext } from '@north-star/runtime';
import type { Picture } from '../../../packages/canonical-model/src/picture.js';
import { workflowPictureHtml } from './workflow-picture.js';

import { SURFACE_CLIENT_SCRIPT } from './surface-client.js';
import { displayInstant } from './date-time-field.js';
import { workPlanForm, workPlanSubmission } from './work-plan-form.js';
import {
  CUSTOMER_LINK_READ_DAYS,
  customerLinksEndSentence,
  type OpenCustomerLinks,
} from '../../../packages/canonical-model/src/documents.js';
import {
  linkedHasQuestion,
  NAMER_NAMES,
  namerRows,
  withNamers,
} from './linked-has-forms.js';
import { conditionOfRows } from '../../../packages/customization/src/condition-draft.js';
import {
  conditionFromForm,
  conditionNames,
  conditionRows,
  typedCondition,
  customizeTable,
} from './customize-condition.js';
import { liveChangeLink, liveChangePage } from './customize-live-change.js';
import type { LiveChangeShown } from '../../../packages/customization/src/live-change-shown.js';
import { escapeHtml } from './html.js';
import { PLACES_SCRIPT } from './places-client.js';
import { PLACES_STYLESHEET_HREF, placesControl } from './places-form.js';
import { formulaFields, NEW_VALUE } from './customize-formula.js';
import {
  CHOICE_IN_TEXT,
  TODAY_IN_STORED,
} from '../../../packages/canonical-model/src/formula-types.js';
import { NOT_A_NUMBER } from '../../../packages/canonical-model/src/line-totals.js';
import type { ReadAs } from '../../../packages/canonical-model/src/line-totals-schema.js';
import { factSubmitted, whenThenSubmitted } from './when-then-form.js';
import { draftButtonFiles } from '../../../packages/customization/src/button-files-draft.js';
import {
  buttonFilesForms,
  submittedButtonFiles,
} from './customize-button-files-form.js';
import { draftButtonAnswers } from '../../../packages/customization/src/button-answers-draft.js';
import {
  answerFields,
  buttonAnswerForms,
  moreListFields,
  onlyFields,
  submittedButtonAnswers,
  submittedCopies,
  submittedMoreLists,
  submittedOnly,
} from './customize-button-lists-form.js';
import {
  buttonConditionSentence,
  draftButtonCondition,
  type ConditionButton,
} from '../../../packages/customization/src/button-condition-draft.js';
import {
  factLines,
  type FactOffers,
} from '../../../packages/customization/src/when-then.js';
import {
  formulaSampleId,
  formulaSampleKey,
  formulaText,
  numbersRead,
  parseFormula,
  previewFormula,
  readsToday,
  sampleOf,
  type CustomizationPatch as FormulaPatch,
} from '../../../packages/customization/src/index.js';
import {
  BILL_STAGES_HINT,
  billStagesSentence,
} from '../../../packages/customization/src/bill-stage-words.js';
import type { BillStage } from '../../../packages/canonical-model/src/bill-stages.js';
import { collectForms, collectSubmission } from './customize-collect-form.js';
import {
  lookEditor,
  lookPicker,
  lookSubmission,
} from './customize-page-look.js';
import {
  draftSalesTax,
  salesTaxSentences,
} from '../../../packages/customization/src/document-tax-draft.js';
import {
  salesTaxForms,
  salesTaxSubmission,
} from './customize-sales-tax-form.js';
import {
  draftButtonWords,
  wordedButtonKey,
  type WordedButton,
} from '../../../packages/customization/src/line-words-draft.js';
import {
  lineWordsAnswer,
  lineWordsFields,
  lineWordsMode,
  WORDS_CHOOSE,
} from './customize-line-words.js';
import { timeBillingSubmission } from './customize-time-billing-form.js';
import {
  draftTimeBilling,
  TIME_DETAIL_WORDS,
  TIME_ROUNDING_WORDS,
  type TimeBillingChoice,
  type TimeBillingTarget,
} from '../../../packages/customization/src/time-billing-draft.js';
import {
  endPostingRulePreview,
  postingRuleForms,
  unpostedActionsList,
  postingRulePreview,
  postingRuleSubmission,
  switchOnPreview,
} from './customize-posting-rule.js';
import {
  GAPS_WORDS,
  PRICED_BY_ORDER,
  pricedByOf,
} from '../../../packages/customization/src/priced-by-words.js';
import {
  RHYTHM_AHEAD_CHOICE,
  RHYTHM_CHOICE,
} from '../../../packages/customization/src/rhythm-words.js';
import { draftCollect } from '../../../packages/customization/src/collect-draft.js';
import { drawingStart } from '../../../packages/customization/src/drawing-start.js';
import {
  COMPANY_CODE_WORDS,
  type CompanyAnswer,
} from '../../../packages/canonical-model/src/company-code.js';
import type { LogicBlockDefinition } from '../../../packages/canonical-model/src/logic-block.js';
import type {
  DraftedRules,
  RuleTried,
} from '../../../packages/runtime/src/row-rule-trial.js';
import {
  logicBlockForm,
  logicBlockFromForm,
  type LogicBlockForm,
} from '../../../packages/customization/src/logic-block-draft.js';
import { canonicalize as canonicalJson } from '../../../packages/canonical-model/src/canonicalize.js';
import {
  HINT_KINDS,
  type HintKind,
} from '../../../packages/canonical-model/src/config-check.js';
import {
  SETUP_WAIT_MS,
  SETUP_WORDS,
  setupStopWords,
  type ToldFault,
  type ToldSetUp,
  type ToldType,
} from '../../../packages/canonical-model/src/config-told.js';
import { findingsList, type FindingRow } from './findings-list.js';
import { withinTime } from '../../../packages/runtime/src/request-deadline.js';
import { FONT_STYLESHEET_HREF } from './surface-assets.js';
import {
  LIVE_SETUP,
  VERSION_SETUP,
  type VersionTelling,
  pageOf,
  type SetUpTelling,
} from './setup-findings-page.js';
import {
  curesAddress,
  curesAsked,
  LIVE as LIVE_CURES,
  type SetUpCuring,
} from './setup-cures-page.js';
import { withSmallFixes, type SetUpFixing } from './setup-fixes.js';
import {
  asSentence,
  CURE_GOES,
  CURE_TELLS,
  cureQuestion,
  type FoundCure,
  type ToldCures,
} from '../../../packages/customization/src/config-cure-told.js';

/** The page shape the app server writes; the stylesheet is the runtime's own. */
export interface CustomizeScreenResponse {
  readonly html: string;
  readonly statusCode: number;
}
type CustomizeScreenSubmission = Readonly<Record<string, string>>;
type LoadTargets = () => Promise<CustomizationTargets>;

/** SIGNIN-PAGE-1: what may follow a saved change in the signed-in server. */
export type CustomizeReviewOffer =
  | { readonly token: string }
  /** The sentence shown in place of "Send for review". */
  | { readonly withheld: string };

/** ROAD-SIGNED-1: how a step back stands for whoever opened the page. */
export interface StepBackState {
  readonly offered: boolean;
  /** What went live last is a new version of ours. */
  readonly version: boolean;
  readonly refused: string | null;
  readonly asked: { readonly me: boolean; readonly name: string } | null;
  readonly mine: {
    readonly requestId: string;
    readonly status: string;
    readonly sentence: string;
    readonly open: boolean;
  } | null;
}

/** SIGNIN-PAGE-1: the signed-in server's part of the screen. */
export interface CustomizeReview {
  /** The kinds a form may be offered for; every other form is left out. */
  readonly kinds: readonly string[];
  /** One plain sentence beside "Describe a change": where the words go. */
  readonly describeNote?: string;
  /** Ask for an independent review of a change this person was shown. */
  send(token: string): Promise<void>;
  /** Where the person's own recent requests stand; null: unread just now. */
  requests(): Promise<
    | readonly {
        readonly label: string;
        readonly status: string;
        readonly sentence: string;
      }[]
    | null
  >;
}

/**
 * The Customize screen (CUSTOMIZE slice 3): the same loop as the command line
 * -- describe a change, read its plain diff, Approve,
 * Activate -- and a Roll back button on the live release. It is reached at
 * `/?customize`. Every change is a typed patch built from the form and checked
 * again by the service; the screen holds no state of its own.
 *
 * This is the minimal screen the six-week test needs, not the §8.5 builder
 * archetype (filed).
 */
export interface CustomizeScreenService
  extends
    UpgradeAnswering,
    SetUpTelling,
    SetUpCuring,
    SetUpFixing,
    VersionTelling {
  /**
   * SIGNIN-PAGE-1: Approve, Activate, Recover and Roll back exist only where
   * the composition hands them in (the local demo). In the signed-in server
   * they are absent: no button is drawn and no posted action answers.
   */
  activate?(patchId: string): Promise<ActivationOutcome>;
  /** SIGNIN-PAGE-1: the signed-in server sends a change for review instead. */
  readonly review?: CustomizeReview;
  /** ROAD-SIGNED-2: a new version, answered and approved like a change. */
  readonly upgradeAnswers?: SignedUpgradeAnswers;
  /** ROAD-SIGNED-1: one step back, asked for and approved like a change. */
  readonly stepBack?: {
    /** Null: it could not be read just now. */
    state(): Promise<StepBackState | null>;
    ask(releaseId: string, fence: string): Promise<void>;
    /** False where somebody decided it meanwhile. */
    withdraw(requestId: string): Promise<boolean>;
  };
  reviewWorkflow?(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome>;
  approve?(patchId: string, reviewedDigest?: string): Promise<ApprovalOutcome>;
  /** A drafted set again: its effects, member sections and sharing report. */
  reviewChange?(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome>;
  /** SHARED-RECORD-TYPE-1: what sharing a colliding record type would do. */
  proposeRecordTypeReuse?(
    input: unknown,
    actor?: TrustedRequestContext,
  ): Promise<readonly ReuseProposal[]>;
  /**
   * SIGNIN-PAGE-1: the person is a required argument on every draft (a call
   * that leaves it out does not compile), so no draft is recorded under the
   * server's own identity by omission.
   */
  draft(
    input: unknown,
    channel: 'visualBuilder' | 'conversationalAi',
    signal: AbortSignal | undefined,
    actor: TrustedRequestContext | undefined,
  ): Promise<DraftOutcome>;
  /** BOOKING-SET-FORM-1: works a form's change out of the design that is live,
   * where it needs more than what is offered (`fromDesign`). The service runs
   * it, so that what is thrown of a design no person reads is its to answer. */
  outOfDesign?<T>(
    work: (design: Readonly<Record<string, unknown>>) => T,
    actor?: TrustedRequestContext,
  ): Promise<T>;
  /** SIGN-SLOT-CUSTOMIZE S2/S3 (§5.4): invitations a publish would end. */
  liveSignInvitationCount?(
    actor?: TrustedRequestContext,
  ): Promise<number | null>;
  /** LINK-DAYS-1: the other open customer links, which any change ends. */
  openCustomerLinks?(
    actor?: TrustedRequestContext,
  ): Promise<OpenCustomerLinks | null>;
  /** SIGN-SLOT-CUSTOMIZE S3 (§5.3): retire a signature slot and its links. */
  draftSlotRetire?(
    fieldId: string,
    signal: AbortSignal | undefined,
    actor: TrustedRequestContext | undefined,
  ): Promise<DraftOutcome>;
  /** SIGN-SLOT-CUSTOMIZE S3 (§5.2): Change consent wording. */
  draftConsentChange?(
    value: unknown,
    signal: AbortSignal | undefined,
    actor: TrustedRequestContext | undefined,
  ): Promise<DraftOutcome>;
  /** SIGN-SLOT-CUSTOMIZE S3: a signature slot and its sign link, one change. */
  draftSignatureSlot?(
    value: unknown,
    signal: AbortSignal | undefined,
    actor: TrustedRequestContext | undefined,
  ): Promise<DraftOutcome>;
  /** Present once AI drafting is composed: plain English to one typed patch. */
  draftFromRequest?(
    request: string,
    signal: AbortSignal | undefined,
    actor: TrustedRequestContext | undefined,
  ): Promise<DraftOutcome>;
  recover?(
    mode: 'reverify' | 'revert',
    expected: { attemptId: string; fence: string },
  ): Promise<ActivationOutcome>;
  rollback?(
    expectedReleaseId: string,
    expectedFence: string,
    /**
     * BATCH-250A fix (review trap 7): always passed (the signed-in person),
     * so a later merge cannot silently check the server's identity instead.
     */
    actor: TrustedRequestContext | undefined,
  ): Promise<ActivationOutcome>;
  status(actor?: TrustedRequestContext): Promise<CustomizationStatus>;
  targets(actor?: TrustedRequestContext): Promise<CustomizationTargets>;
  /** A company of a part already approved. The real staff sign-in has no
   * such action until a registration and its use have been reviewed. */
  companyPart?(
    input: {
      part: string;
      company: string;
      becomes: 'begun' | 'ending';
      review?: string;
    },
    actor?: TrustedRequestContext,
  ): Promise<{ message: string; review?: string }>;
  /** FORMULAS-1: the company's day, for a sample that asks TODAY. */
  today?(actor?: TrustedRequestContext): Promise<string | undefined>;
  workflows?(actor?: TrustedRequestContext): Promise<readonly LiveWorkflow[]>;
  /** STARTER-2: the ready-made companies, for a person who may customize. */
  starters?(actor?: TrustedRequestContext): Promise<CustomizeStarters | null>;
  /** The ticked steps of one as one drafted change, each step in words. */
  draftStarter?(
    id: string,
    requests: ReturnType<typeof starterSubmission>,
    signal: AbortSignal | undefined,
    actor: TrustedRequestContext | undefined,
  ): Promise<{
    readonly outcome: DraftOutcome;
    readonly steps: readonly StarterDraftWords[];
  }>;
  /** SANDBOXED-LOGIC-1: run a calculation's examples; nothing is recorded. */
  checkLogicBlock?(
    block: unknown,
    actor?: TrustedRequestContext,
  ): Promise<LogicBlockCheckView>;
  /** RING-1: what a program could state about itself; nothing is recorded. */
  proposeCodeRing?(
    block: unknown,
    actor?: TrustedRequestContext,
  ): Promise<{ readonly ring: string; readonly gave: string } | string>;
  /** RING-1: drafts a live workflow with what it did in its examples stated. */
  proposeWorkflowStates?(
    workflowId: string,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome>;
  /** CODE-READ-1: the query a recorded change holds. */
  recordedQuery?(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<LogicBlockDefinition | null>;
  /** CHANGE-JOIN-1: a change that is live, with the parts of it that stand. */
  liveChange?(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<LiveChangeShown | null>;
  /** BANK-RULES-1: the rules for rows a recorded change makes or changes; `live`:
   * those of the live design that may go by themselves. */
  draftedRules?(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<DraftedRules | null>;
}

const FIELD_ROWS = 6;
// Each demo service belongs to one tenant/environment in this server.
const activating = new WeakMap<CustomizeScreenService, number>();
const FIELD_TYPES = [
  ['text', 'Text'],
  ['number', 'Whole number'],
  ['date', 'Date'],
  ['yesNo', 'Yes or no'],
  ['choice', 'Choice'],
  ['decimal', 'Decimal number'],
  ['quantity', 'Quantity in a unit'],
  ['currency', 'Currency code'],
  ['money', 'Money'],
  ['longText', 'Long text'],
] as const;

export async function renderCustomizeScreen(
  service: CustomizeScreenService,
  requestUrl: string,
  posted: CustomizeScreenSubmission | null,
  /** The runtime stylesheet's route, handed in by the app server. */
  stylesheetHref = '',
  actor?: TrustedRequestContext,
  /** CODE-READ-1: a query's first rows, as the person looking at the form sees
   * them now. They are drawn and kept nowhere. */
  tryQuery?: QueryTrial,
  /** BANK-RULES-1: what a rule for rows would have done, with the rows of the
   * person who is asked to agree to it. Read, and kept nowhere. */
  tryRules?: RuleTrial,
  /** COST-LATER-1: the fields that keep back what nothing copies any more. */
  keptBack: NonNullable<ServiceTargets['keptBack']> = [],
): Promise<CustomizeScreenResponse> {
  // CODE-FLOW-1: one press beside a live workflow drafts that it is taken off.
  const submission: CustomizeScreenSubmission | null =
    posted?.takeOff && !posted.action
      ? { action: 'draft', kind: 'saveWorkflow', takeOff: posted.takeOff }
      : posted?.stateWorkflow && !posted.action
        ? { action: 'draft', stateWorkflow: posted.stateWorkflow }
        : posted;
  const page = renderPage.bind(null, stylesheetHref);
  const drafted = async (sent: DraftOutcome, before = '') => {
    // STOP-FIXES-1: into what a person writes here themselves, and into nothing
    // that the assistant wrote or that was offered as a fix.
    const { outcome, went } =
      sent.status === 'drafted' && submission?.action === 'draft'
        ? await withSmallFixes<DraftOutcome>(
            service,
            sent,
            (change) =>
              service.draft(change, 'visualBuilder', undefined, actor),
            actor,
          )
        : { outcome: sent, went: [] };
    const preview =
      went.length && sent.status === 'drafted'
        ? before + smallFixesIn(went, sent.patchId)
        : before;
    return renderDraft(
      page,
      !service.review,
      outcome,
      outcome.status === 'drafted' && changesRules(outcome.renderedDiff)
        ? preview +
            (await rulesTried(service, outcome.patchId, actor, tryRules))
        : preview,
      outcome.status === 'drafted' ? await fits(outcome.patchId) : '',
    );
  };
  const failure = renderFailure.bind(null, page);
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const loadTargets = async () => {
    const targets = await service.targets(actor);
    return keptBack.length ? { ...targets, keptBack } : targets;
  };
  // GATE-1: what in the set-up does not fit. It is told and stops nothing.
  const fits = (patchId: string | null) =>
    setupFindingsOn(service, patchId, loadTargets, actor);
  try {
    if (!submission && url.searchParams.get('setup') === 'live') {
      const found = await fits(null);
      return found
        ? page(
            'What is live',
            pageHeading('What is live: does it fit together?') +
              found +
              backLink(),
          )
        : failure(NOT_AN_ACTION);
    }
    // CURE-1: fixes for one of them, looked for when somebody asks.
    const fixOf =
      !submission && url.searchParams.get('setup') === 'fix'
        ? curesAsked(url.searchParams.get('of'), url.searchParams.get('fault'))
        : submission?.action === 'draftCure'
          ? curesAsked(submission.of, submission.fault)
          : undefined;
    if (fixOf !== undefined) {
      const said =
        fixOf &&
        (await service.setupCures?.(fixOf.patchId, fixOf.fault, actor));
      if (!fixOf || !said) return failure(NOT_AN_ACTION);
      const pressed = submission?.cure;
      const cure =
        said.state === 'found'
          ? said.cures.find(({ id }) => id === pressed)
          : undefined;
      if (cure)
        return await drafted(
          await service.draft(cure.change, 'visualBuilder', undefined, actor),
        );
      return page(
        'Look for a fix',
        pageHeading('Look for a fix') +
          (pressed && ['found', 'gone'].includes(said.state)
            ? '<p role="status">What you pressed is not offered any more, and nothing was saved. Read what is offered now.</p>'
            : '') +
          curesPanel(said, fixOf, (fields) =>
            button('draftCure', 'Write this fix as a draft', fields),
          ) +
          backLink(),
      );
    }
    // STOP-1: what stops a new version of ours.
    if (
      !submission &&
      url.searchParams.get('setup') === 'version' &&
      (await service.versionWaits?.(actor))
    )
      return page(
        'The new version',
        pageHeading(setupStopWords.version) +
          (await versionFits(service, loadTargets, actor)) +
          backLink(),
      );
    // SIGNIN-PAGE-1: an editor opened by address meets the same list.
    const closed =
      !submission && service.review
        ? closedEditor(url.searchParams, service.review.kinds)
        : null;
    if (closed) return failure(closed, 'CUSTOMIZE_KIND_NOT_OPEN');
    if (!submission) {
      if (activating.has(service))
        return page(
          'Activating',
          pageHeading('Activating your change') +
            '<p role="status">Activation is still running. This takes about a minute.</p><a href="/?customize">Check progress</a>',
        );
      const popup = url.searchParams.get('popup');
      if (popup)
        return page(
          'Customize a record button',
          await (async () => {
            const { popupActions, tickedButtons } = await loadTargets();
            const button = url.searchParams.get('button');
            const list = tickedButtons?.find(
              (o) => tickedOptionId(o) === popup,
            );
            return list
              ? tickedEditor(list, button)
              : popupEditor(popupActions ?? [], popup, button);
          })(),
        );
      const template = url.searchParams.get('documentTemplate');
      if (template) {
        const target = (await loadTargets()).documentTemplateTargets?.find(
          ({ entityId }) => entityId === template,
        );
        return page(
          'Document templates',
          documentTemplateForm(target, url.searchParams.get('revision')),
        );
      }
      const looks = url.searchParams.get('looks');
      if (looks) {
        const target = (await loadTargets()).presentation?.find(
          (one) => one.surfaceId === looks,
        );
        return target
          ? page(
              'Looks and rules',
              pageHeading(`Looks and rules · ${target.label}`) +
                lookEditor(target) +
                backLink(),
            )
          : failure('Choose an available page.');
      }
      const layout = url.searchParams.get('layout');
      if (layout) {
        const target = (await loadTargets()).layouts?.find(
          (t) => t.body.surfaceId + '/' + t.body.mode === layout,
        );
        return target
          ? page('Arrange page', layoutEditor(target) + backLink())
          : failure('Choose an available page.');
      }
      const map = url.searchParams.get('map');
      if (map) {
        const t = (await loadTargets()).maps?.find(
          (t) => t.frame.listSurfaceId === map,
        );
        if (!t) return failure('This Map collection is unavailable.');
        const id = url.searchParams.get('editMap'),
          previous = t.views.find((v) => v.surfaceId === id);
        if (id && !previous)
          return failure('This Map revision is unavailable.');
        return page(
          previous ? 'Edit Map' : 'Add Map view',
          mapEditor(t, previous) + backLink(),
        );
      }
      const report = url.searchParams.get('report');
      if (report) {
        const { reports, sourceReports } = await loadTargets();
        const target = reports?.find((r) => r.source.listSurfaceId === report);
        const host = sourceReports?.hosts.find(
          (one) => one.source.listSurfaceId === report,
        );
        // BOOKS-REPORT-1: over what an engine lists, or over these records.
        const own =
          sourceReports && host
            ? sourceReportPage(sourceReports, host, url.searchParams)
            : null;
        const over =
          own?.form ??
          (target
            ? reportEditor(target, url.searchParams.get('editReport'))
            : own && pageHeading('Add report'));
        return over
          ? page('Report', over + (own?.links ?? '') + backLink())
          : failure('Report source unavailable.');
      }
      const calendar =
        url.searchParams.get('calendar') ??
        (url.searchParams.get('viewType') === 'calendar'
          ? url.searchParams.get('viewList')
          : null);
      if (calendar) {
        const target = (await loadTargets()).calendars?.find(
          (b) => b.frame.listSurfaceId === calendar,
        );
        if (!target) return failure('Choose a List with a date field.');
        const id = url.searchParams.get('editCalendar');
        const previous = target.views.find((v) => v.surfaceId === id);
        if (id && !previous) return failure('This Calendar is unavailable.');
        return page(
          previous ? 'Edit Calendar' : 'Add Calendar view',
          calendarEditor(target, previous) + backLink(),
        );
      }
      const timeline =
        url.searchParams.get('timeline') ??
        (url.searchParams.get('viewType') === 'timeline'
          ? url.searchParams.get('viewList')
          : null);
      if (timeline) {
        const target = (await loadTargets()).timelines?.find(
          (t) => t.frame.listSurfaceId === timeline,
        );
        if (!target)
          return failure(
            'Choose a List with two date fields and a link to another record type.',
          );
        const id = url.searchParams.get('editTimeline');
        const previous = target.views.find((v) => v.surfaceId === id);
        if (id && !previous) return failure('This timeline is unavailable.');
        return page(
          previous ? 'Edit timeline' : 'Add Timeline view',
          timelineEditor(target, previous) + backLink(),
        );
      }
      const workPlan =
        url.searchParams.get('workPlan') ??
        (url.searchParams.get('viewType') === 'workPlan'
          ? url.searchParams.get('viewList')
          : null);
      if (workPlan) {
        const offer = (await loadTargets()).workPlans?.find(
          (o) => o.frame.listSurfaceId === workPlan,
        );
        if (!offer)
          return failure(
            'Choose a record type with stages, a number field for its hours and a link to a machine or person.',
          );
        const heading =
          offer.plan && offer.plan.lifecycle !== 'retired'
            ? 'Edit work plan'
            : 'Add Work plan';
        return page(
          heading,
          pageHeading(heading) + workPlanForm(offer) + backLink(),
        );
      }
      const board =
        url.searchParams.get('board') ??
        (url.searchParams.get('viewType') === 'board'
          ? url.searchParams.get('viewList')
          : null);
      if (board) {
        const target = (await loadTargets()).boards?.find(
          (b) => b.frame.listSurfaceId === board,
        );
        if (!target) return failure('Choose a List with a lifecycle.');
        const id = url.searchParams.get('editBoard');
        const previous = target.views.find((v) => v.surfaceId === id);
        if (id && !previous) return failure('This Board is unavailable.');
        return page(
          previous ? 'Edit Board' : 'Add Board view',
          boardEditor(target, previous) + backLink(),
        );
      }
      const arrange = url.searchParams.get('arrange');
      if (arrange)
        return page('Arrange a list', await arrangeForm(loadTargets, arrange));
      const saveView = url.searchParams.get('saveView');
      if (saveView)
        return page(
          'Save a list view',
          await savedViewForm(
            loadTargets,
            saveView,
            url.searchParams.get('view'),
          ),
        );
      const metric = url.searchParams.get('metric');
      if (metric)
        return page('Add a metric card', await metricForm(loadTargets, metric));
      const display = url.searchParams.get('calculatedDisplay');
      if (display)
        return page(
          'Add a calculated display field',
          calculatedDisplayForm(await loadTargets(), display),
        );
      const validation = url.searchParams.get('validation');
      if (validation)
        return page(
          'Add validation',
          validationForm(await loadTargets(), validation),
        );
      const fillOffer = url.searchParams.get('lineFill');
      if (fillOffer !== null) {
        const offer = (await loadTargets()).lineFills?.find(
          (o) => o.key === fillOffer,
        );
        return offer
          ? page('Fill lines from a linked record', lineFillEditor(offer))
          : page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>This fill is no longer offered.</p>${backLink()}`,
            );
      }
      const structure = url.searchParams.get('structure');
      if (structure)
        return page(
          'Lines can contain another list',
          structureForm(await loadTargets(), structure),
        );
      const stageTotal = url.searchParams.get('stageTotal');
      if (stageTotal) {
        const offer = stageOffers(await loadTargets()).get(stageTotal);
        return offer
          ? page('Total by stage', stageTotalForm(offer))
          : failure(
              'This link is no longer available. Choose a linked record with stages.',
            );
      }
      // CODE-READ-1: whoever reviews a query sees their own first rows of it.
      const recorded = url.searchParams.get('queryRows');
      if (recorded && service.recordedQuery) {
        const block = await service.recordedQuery(recorded, actor);
        return page(
          'First rows of a query',
          pageHeading(block?.label ?? 'First rows of a query') +
            (!block
              ? trialRefused('This change holds no query, so it has no rows.')
              : tryQuery
                ? queryTrialRows(await tryQuery(block))
                : trialRefused(
                    'Trying a query with your records is not set up here.',
                  )) +
            backLink(),
        );
      }
      // BANK-RULES-1: whoever is asked to agree to a rule sees what it would
      // have done with their own rows.
      const about = url.searchParams.get('liveChange');
      if (about && service.liveChange)
        return page(
          'A change that is live',
          pageHeading('End or change this') +
            liveChangePage(
              /^[0-9a-f-]{36}$/u.test(about)
                ? await service.liveChange(about, actor)
                : null,
            ) +
            backLink(),
        );
      const ruled = url.searchParams.get('ruleRows');
      if (ruled)
        return page(
          'What the rule would have done',
          pageHeading('What the rule would have done') +
            (await rulesTried(service, ruled, actor, tryRules)) +
            backLink(),
        );
      const program = url.searchParams.get('logicBlock');
      if (program !== null) {
        const found = (await loadTargets()).programs?.find(
          ({ logicBlockId }) => logicBlockId === program,
        );
        const copy = url.searchParams.get('copy') !== null;
        return page(
          found && !copy ? found.label : 'Add a calculation',
          logicBlockEditor(
            found
              ? {
                  ...logicBlockForm(found),
                  ...(copy && {
                    id: '',
                    label: `${found.label} (copy)`.slice(0, 80),
                  }),
                }
              : {},
          ) + backLink(),
        );
      }
      // CODE-SCREEN-1: a drawing of a view, begun or changed in the same form.
      const drawn = url.searchParams.get('drawView');
      const changed = url.searchParams.get('changeDrawing');
      if (drawn !== null || changed !== null) {
        const targets = await loadTargets();
        const form =
          changed === null
            ? drawingOffers(targets)
                .find(({ value }) => value === drawn)
                ?.start()
            : targets.drawings
                ?.filter(({ logicBlockId }) => logicBlockId === changed)
                .map(logicBlockForm)[0];
        return form
          ? page('Draw a view', logicBlockEditor(form) + backLink())
          : failure('Choose a list to draw.');
      }
      // UNIVERSAL-CALCULATIONS-1: the formula editor.
      const formula = url.searchParams.get('formula');
      if (formula)
        return page(
          'Calculate a field',
          formulaForm(
            (await loadTargets()).validationTargets?.find(
              (target) => target.entityId === formula,
            ),
          ),
        );
      const ratio = url.searchParams.get('ratio');
      if (ratio)
        return page(
          'Divide one value by another',
          ratioForm(await loadTargets(), ratio),
        );
      // CHANGE-KIND-SCAFFOLD-1: a descriptor kind's declarative form.
      const declared = changeKindDescriptor(url.searchParams.get('changeKind'));
      if (declared?.builder.fields)
        return page(
          declared.builder.reviewLabel(''),
          renderChangeKindForm(
            declared,
            (await loadTargets()) as ServiceTargets,
            Number(url.searchParams.get('offer') ?? 0),
          ),
        );
      return page('Customize', await overview(service, loadTargets, actor));
    }
    switch (submission.action) {
      case 'companyPart': {
        const { part, company, becomes, review } = submission;
        if (
          !service.companyPart ||
          !part ||
          !company ||
          (becomes !== 'begun' && becomes !== 'ending')
        )
          throw new Error('Open the parts of the company again.');
        const result = await service.companyPart(
          { part, company, becomes, ...(review !== undefined && { review }) },
          actor,
        );
        const h = escapeHtml;
        const yes = result.review
          ? companyPartButton(
              part,
              company,
              becomes,
              'Yes, change this company',
              result.review,
            )
          : '';
        return page(
          'Parts of a company',
          `<p>${h(result.message)}</p>${yes}<p><a href="/?customize">Back to Customize</a></p>`,
        );
      }
      case 'draft':
        // BANK-RULES-1: a change that what was done calls for, as it was shown.
        // It is parsed, checked and drafted like one from any form.
        if (submission.suggested !== undefined) {
          let change: unknown;
          try {
            change = JSON.parse(submission.suggested);
          } catch {
            return failure('This change is no longer readable.');
          }
          return await drafted(
            await service.draft(change, 'visualBuilder', undefined, actor),
          );
        }
        // RING-1: a live workflow as it is, with what it does stated.
        if (submission.stateWorkflow !== undefined)
          return service.proposeWorkflowStates
            ? await drafted(
                await service.proposeWorkflowStates(
                  submission.stateWorkflow,
                  actor,
                ),
              )
            : failure('Stating what a workflow does is not set up here.');
        // CODE-READ-1: a query is taken off as any change is made.
        if (submission.kind === 'removeCompanyRule')
          return await drafted(
            await service.draft(
              {
                kind: 'removeCompanyRule',
                logicBlockId: String(submission.logicBlockId ?? ''),
              },
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        // SANDBOXED-LOGIC-1: a calculation; "Run examples" records nothing.
        if (submission.kind === 'saveLogicBlock') {
          const member = logicBlockFromForm(submission);
          if (typeof member === 'string')
            return page(
              'Add a calculation',
              logicBlockEditor(submission, undefined, member) + backLink(),
            );
          // RING-1: a proposal in the form; the person reads it and drafts it.
          if (submission.intent === 'state') {
            const proposed = service.proposeCodeRing
              ? await service.proposeCodeRing(
                  { ...member.block, ring: undefined },
                  actor,
                )
              : 'Proposing what it states is not set up here.';
            return page(
              'Add a calculation',
              (typeof proposed === 'string'
                ? logicBlockEditor(submission, undefined, proposed)
                : logicBlockEditor(
                    { ...submission, ring: proposed.ring },
                    undefined,
                    undefined,
                    `<section class="panel" aria-label="What it could state" data-ring-proposal><p role="status">A proposal for “What it states” stands in its box below. Nothing is saved yet. Make it narrower where you know more, then draft the calculation.</p><p>In its examples and in a few more runs it gave: ${escapeHtml(proposed.gave)}.</p></section>`,
                  )) + backLink(),
            );
          }
          if (submission.intent === 'check' || submission.intent === 'try') {
            if (!service.checkLogicBlock)
              return failure('Running examples is not set up here.');
            const check = await service.checkLogicBlock(member.block, actor);
            const rows =
              submission.intent === 'check'
                ? ''
                : !member.block.looksUp || !tryQuery
                  ? trialRefused(
                      member.block.looksUp
                        ? 'Trying a query with your records is not set up here.'
                        : 'A calculation looks nothing up, so it has no rows.',
                    )
                  : check.status !== 'passed' || !check.executable
                    ? trialRefused('Its examples have to pass first.')
                    : queryTrialRows(
                        await tryQuery({
                          ...member.block,
                          compiled: { executable: check.executable },
                        }),
                      );
            return page(
              'Add a calculation',
              logicBlockEditor(submission, check, undefined, rows) + backLink(),
            );
          }
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
          );
        }
        {
          // CHANGE-KIND-SCAFFOLD-1: a declarative form submits the drafter
          // input; the kind's own conversion (the AI drafter's) makes the patch.
          const declared = changeKindDescriptor(submission.kind);
          if (declared?.builder.fields) {
            const targets = (await loadTargets()) as ServiceTargets;
            const worked = (design?: Readonly<Record<string, unknown>>) =>
              changeKindMembers(
                declared,
                changeKindSubmission(declared, targets, submission),
                targets,
                design && (() => design),
              );
            const members =
              declared.kind === 'declareEnginePart' && submission.keep
                ? partsKept(targets).map(({ part, page, show }) => ({
                    kind: declared.kind,
                    part,
                    page,
                    show,
                  }))
                : declared.builder.fromDesign && service.outOfDesign
                  ? await service.outOfDesign(worked, actor)
                  : worked();
            if (!members.length)
              return failure('No button of a page has to be kept any more.');
            return await drafted(
              await service.draft(
                (members.length === 1
                  ? members[0]
                  : {
                      kind: 'changeSet',
                      patches: members,
                    }) as CustomizationPatch,
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          }
        }
        // TIME-CLOCK §5.4: the time block, drafted with the recommended
        // rules when the release has none (added at draft, A3).
        if (submission.kind === 'addTimeEntries') {
          const offer = ((await loadTargets()).timeEntries ?? []).find(
            (t) => t.entityId === submission.entityId,
          );
          if (!offer?.change)
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>${escapeHtml(timeClockMessage(offer?.declared ? 'declared' : offer?.counted ? 'counted' : 'notOffered', { Type: offer?.label ?? '' }))}</p>${backLink()}`,
            );
          const words = [
            ...timeEntriesSentences(offer.label),
            ...(offer.lines ? clockedLineSentences(offer.lines) : []),
            ...(offer.change.kind === 'changeSet'
              ? [timeClockRulesSentence(RECOMMENDED_TIME_CLOCK_RULES)]
              : []),
          ];
          return await drafted(
            await service.draft(
              offer.change,
              'visualBuilder',
              undefined,
              actor,
            ),
            `<section class="panel" aria-label="Time entries preview"><ul>${words.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></section>`,
          );
        }
        // BOM-1: a fill of a record's lines from a linked record, from the
        // owner's answers over one listed offer (the server records its ID).
        if (submission.kind === 'declareLineFill') {
          const offer = ((await loadTargets()).lineFills ?? []).find(
            (o) => o.key === submission.offer,
          );
          const fill = offer
            ? lineFillSubmission(offer, submission)
            : 'This fill is no longer offered.';
          if (typeof fill === 'string')
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>${escapeHtml(fill)}</p>${backLink()}`,
            );
          return await drafted(
            await service.draft(fill.member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Fill preview"><ul>${fill.sentences
              .map((w) => `<li>${escapeHtml(w)}</li>`)
              .join('')}</ul></section>`,
          );
        }
        // WORK-LOG §5.3: the block, from the owner's answers. Ids are derived
        // once here and recorded in the patch's choices (never re-derived).
        if (submission.kind === 'addWorkLog') {
          const offer = ((await loadTargets()).workLogs ?? []).find(
            (t) => t.entityId === submission.entityId,
          );
          if (!offer || offer.declared || offer.counted)
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>${escapeHtml(workLogMessage(offer?.declared ? 'declared' : offer ? 'counted' : 'notOffered', { Type: offer?.label ?? '' }))}</p>${backLink()}`,
            );
          const labels = String(submission.kindNames ?? '')
            .split(',')
            .map((name) => name.trim())
            .filter(Boolean);
          const mode = submission.kinds ?? 'optional';
          if (
            mode !== 'none' &&
            (labels.length < 1 ||
              labels.length > 8 ||
              labels.some((name) => name.length > 24) ||
              new Set(labels).size !== labels.length)
          )
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>Work log kinds must be one to eight different names of up to 24 characters.</p>${backLink()}`,
            );
          const kindIds = workLogIds(offer.entityId);
          const sameKind =
            mode === 'none'
              ? null
              : duplicateWorkLogKinds(
                  labels.map((label) => ({
                    categoryId: kindIds.categoryId(label),
                    label,
                  })),
                );
          if (sameKind)
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>${escapeHtml(duplicateKindsSentence(sameKind))}</p>${backLink()}`,
            );
          const writers =
            submission.writers === 'permittedLinkedWorkers'
              ? ('permittedLinkedWorkers' as const)
              : ('permitted' as const);
          const rules = workLogRulesFor(offer.entityId, {
            categories:
              mode === 'none'
                ? null
                : { required: mode === 'required', labels },
            writers,
          });
          const ids = workLogIds(offer.entityId);
          const choices = {
            label: String(submission.label ?? '').trim() || 'Work log',
            operationIds: ids.operationIds,
            taskIds: ids.taskIds,
            entries: ids.entries,
            permissions: ids.permissions,
            rules,
          };
          return await drafted(
            await service.draft(
              {
                kind: 'addWorkLog',
                entityId: offer.entityId,
                blockId: ids.blockId,
                revision: workLogRevision(ids.blockId, choices),
                choices,
              },
              'visualBuilder',
              undefined,
              actor,
            ),
            `<section class="panel" aria-label="Work log preview"><ul>${[
              ...workLogSentences(offer.label, rules),
              ...(offer.lineOf ? [workLogLineSentence(offer.lineOf)] : []),
            ]
              .map((w) => `<li>${escapeHtml(w)}</li>`)
              .join('')}</ul></section>`,
          );
        }
        // POSTING-RULES-3: "When <record> posts to the books" and its end,
        // drafted as the member itself through the assistant's own path.
        if (
          submission.kind === 'addPostingRule' ||
          submission.kind === 'endPostingRule'
        ) {
          const target = ((await loadTargets()).postingRuleForms ?? []).find(
            (t) => t.entityId === submission.entity,
          );
          const refused = (field: string, message: string) =>
            page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted', 'Not drafted')}<p data-customize-refusal="postingRule.form" data-posting-rule-field="${escapeHtml(field)}">${escapeHtml(message)}</p><p>Nothing was recorded.</p>${backLink()}`,
              'data-customize-result="refused"',
              422,
            );
          if (!target)
            return refused(
              'entity',
              'Choose a record type the books can post from the list.',
            );
          if (submission.kind === 'endPostingRule') {
            if (!target.hasRule)
              return refused(
                'entity',
                `${target.label} has no posting rule to end.`,
              );
            return await drafted(
              await service.draft(
                {
                  kind: 'endPostingRule',
                  schemaVersion: 'v6',
                  entity: target.entityId,
                },
                'visualBuilder',
                undefined,
                actor,
              ),
              `<section class="panel" aria-label="Posting rule preview"><p data-posting-rule-preview>${escapeHtml(endPostingRulePreview(target))}</p></section>`,
            );
          }
          // RULE-ACCOUNT-1: the same rule again, which is how it is switched on.
          if (submission.switchOn === 'true') {
            if (!target.rule?.still)
              return refused(
                'entity',
                `The posting rule of ${target.label} is switched on already, or it is not there any more.`,
              );
            return await drafted(
              await service.draft(
                target.rule.still,
                'visualBuilder',
                undefined,
                actor,
              ),
              `<section class="panel" aria-label="Posting rule preview"><p data-posting-rule-preview>${escapeHtml(switchOnPreview(target))}</p></section>`,
            );
          }
          const member = postingRuleSubmission(target, submission);
          if ('field' in member) return refused(member.field, member.message);
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Posting rule preview"><p data-posting-rule-preview>${escapeHtml(postingRulePreview(target, member))}</p></section>`,
          );
        }
        // CUSTOMIZE-FORMS-1: the three members drafted from listed choices,
        // through the same draft functions the AI drafter uses.
        if (submission.kind === 'addLinkedStep' && submission.openStep) {
          const operation = String(submission.openStep);
          const targets = await loadTargets();
          const removing = submission.remove === 'true';
          const member = removing
            ? draftOpenedRecordRemoval(
                targets.openedRecordRemovals ?? [],
                operation,
              )
            : draftOpenedRecord(
                targets.openedRecords ?? [],
                operation,
                openedRecordSubmission(submission),
              );
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Opened record preview"><p>${escapeHtml(
              removing
                ? openedRecordRemovalSentence(
                    targets.openedRecordRemovals!.find(
                      (r) => r.operation === operation,
                    )!,
                  )
                : 'The change below says what is opened, what is copied and when the step is refused.',
            )}</p></section>`,
          );
        }
        // STAGE-BILLS-1: one ordinary step for each button that bills.
        if (
          submission.kind === 'addLinkedStep' &&
          submission.stageBill !== undefined
        ) {
          const { member, sentences } = draftStageBill(
            (await loadTargets()).stageBills ?? [],
            {
              entity: submission.stageBill,
              action: String(submission.move ?? ''),
              ...(submission.back ? { back: submission.back } : {}),
            },
          );
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Prepared bill preview">${sentences.map((one) => `<p>${escapeHtml(one)}</p>`).join('')}</section>`,
          );
        }
        if (submission.kind === 'addLinkedStep') {
          if (submission.remove === 'true') {
            const removals = (await loadTargets()).linkedStepRemovals ?? [];
            const member = draftLinkedStepRemoval(removals, {
              kind: 'addLinkedStep',
              entity: String(submission.entity ?? ''),
              action: String(submission.move ?? ''),
              remove: true,
              ...(submission.step
                ? {
                    link: unpair(submission.step)[0] || undefined,
                    operation: unpair(submission.step)[1],
                    ...(pressIn(submission.step)
                      ? { press: pressIn(submission.step) }
                      : {}),
                    ...(submission.field
                      ? { fieldId: String(submission.field) }
                      : {}),
                    ...(submission.madeBy
                      ? { madeBy: String(submission.madeBy) }
                      : {}),
                  }
                : {}),
            });
            return await drafted(
              await service.draft(member, 'visualBuilder', undefined, actor),
              `<section class="panel" aria-label="Linked step preview"><p>${escapeHtml(
                linkedStepRemovalSentence(
                  removals.find(
                    (r) =>
                      r.entityId === member.entity &&
                      r.action === member.action &&
                      r.link === member.link &&
                      r.operation === member.operation &&
                      r.madeBy === member.madeBy &&
                      r.fieldId === member.fieldId &&
                      samePress(r.press, pressOf(member)),
                  )!,
                ),
              )}</p></section>`,
            );
          }
          const targets = (await loadTargets()).linkedSteps ?? [];
          const member = linkedStepSubmission(submission);
          const question = linkedStepQuestion(targets, member);
          if (question)
            return page(
              'One question first',
              `${pageHeading('One question first', 'Nothing is drafted yet')}${question}${backLink()}`,
            );
          const step = draftLinkedStep(targets, member);
          const target = targets.find((t) => t.entityId === step.entity)!;
          // STEPS-2: the date an issued invoice needs is offered with the step.
          const date =
            submission.dateIt === 'yes' ? draftIssueDate(targets, step) : null;
          return await drafted(
            await service.draft(
              date ? { kind: 'changeSet', patches: [step, date] } : step,
              'visualBuilder',
              undefined,
              actor,
            ),
            `<section class="panel" aria-label="Linked step preview"><p>${escapeHtml(
              linkedStepSentence(
                target,
                target.moves.find((m) => m.action === step.action)!,
                listedSteps(target).find((x) => isChoice(x, step))!,
                step.keeps === true,
                step.whenRefused,
                step.setField,
                date !== null,
              ),
            )}</p></section>`,
          );
        }
        if (submission.kind === 'declareMoveKinds') {
          const targets = (await loadTargets()).moveKinds ?? [];
          const { entity, cancelling, shownTicked } =
            moveKindSubmission(submission);
          const member = draftMoveKinds(
            targets,
            entity,
            cancelling,
            shownTicked,
          );
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="What the moves mean preview">${moveKindSentences(
              targets.find((t) => t.entity === entity)!,
              member.meanings,
            )
              .map((line) => `<p>${escapeHtml(line)}</p>`)
              .join('')}</section>`,
          );
        }
        // SALES-TAX-T4A: the company's own rules name the code of each line.
        if (
          submission.kind === 'declareDocumentTax' &&
          submission.taxRules === 'yes'
        ) {
          const targets = (await loadTargets()).taxRules ?? [];
          const choice = taxRulesSubmission(submission);
          const patch = draftTaxRules(targets, choice);
          return await drafted(
            await service.draft(patch, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Tax rules preview">${taxRulesSentences(
              targets.find((t) => t.invoice === choice.invoice)!,
              choice,
            )
              .map((line) => `<p>${escapeHtml(line)}</p>`)
              .join('')}</section>`,
          );
        }
        // SALES-TAX-T3A: an invoice and its credits, in one change.
        if (submission.kind === 'declareDocumentTax') {
          const targets = (await loadTargets()).salesTax ?? [];
          const choice = salesTaxSubmission(submission);
          const patch = draftSalesTax(targets, choice);
          return await drafted(
            await service.draft(patch, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Sales tax preview">${salesTaxSentences(
              targets.find((t) => t.invoice === choice.invoice)!,
              choice,
            )
              .map((line) => `<p>${escapeHtml(line)}</p>`)
              .join('')}</section>`,
          );
        }
        if (submission.kind === 'openEditStages') {
          const targets = (await loadTargets()).editStages ?? [];
          const member = draftEditStages(
            targets,
            String(submission.entity ?? ''),
            editStagesSubmission(submission),
          );
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Where it can be edited preview"><p>${escapeHtml(
              editStageSentence(
                targets.find((t) => t.entity === member.entity)!.label,
                member.editableIn,
              ),
            )}</p></section>`,
          );
        }
        if (submission.kind === 'editLineStock') {
          const targets = (await loadTargets()).lineStockEdits ?? [];
          const choice = lineStockEditSubmission(submission);
          const member = draftLineStockEdit(targets, choice);
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="How stock is held preview">${lineStockEditSentences(
              targets.find((t) => t.lines === choice.lines)!,
              member.stock,
            )
              .map((line) => `<p>${escapeHtml(line)}</p>`)
              .join('')}</section>`,
          );
        }
        if (submission.kind === 'declareLineStock') {
          const targets = (await loadTargets()).lineStock ?? [];
          const member = draftLineStock(
            targets,
            lineStockSubmission(submission),
          );
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Lines take stock preview"><p>${escapeHtml(
              lineStockSentence(
                targets.find(
                  (t) =>
                    t.lines === member.lines &&
                    (t.adds === undefined ||
                      (t.adds === 'partReturns') === !!member.partReturns),
                )!,
                member.costing,
                member.costObjectLink !== undefined,
                member.enteredUnits !== undefined,
                member.partReturns === true,
              ),
            )}</p>${
              member.hold
                ? `<p>${escapeHtml(
                    lineStockHoldSentence(
                      targets.find((t) => t.lines === member.lines)!,
                      member.hold,
                      member.take.when === 'button'
                        ? member.take.inStates
                        : undefined,
                    ),
                  )}</p>`
                : ''
            }${
              member.take.when === 'button' && member.take.inStates
                ? `<p>${escapeHtml(
                    lineStockTakeInSentence(
                      targets.find((t) => t.lines === member.lines)!,
                      member.take.inStates,
                      member.hold?.on,
                      member.beforeApproval?.hold,
                    ),
                  )}</p>`
                : ''
            }</section>`,
          );
        }
        // CUSTOMIZE-FORMS-2: a button that creates one record from another,
        // and a booking role's missing Tasks.
        if (submission.kind === 'declareDocumentGeneration') {
          // RATED-SOURCES-1: the collect form, by the drafter's own builder.
          if (submission.collectInvoice !== undefined) {
            const member = draftCollect(
              (await loadTargets()).collect ?? [],
              String(submission.label ?? '').trim(),
              collectSubmission(
                submission,
                (await loadTargets()).collect ?? [],
              ),
            );
            return await drafted(
              await service.draft(member, 'visualBuilder', undefined, actor),
              `<section class="panel" aria-label="Collect button preview"><p>${escapeHtml(`“${member.label}” collects open billable records onto a draft invoice for its customer and period, one line each, billed once.`)}</p><p>A person confirms each press. Issuing the invoice is a separate action.</p></section>`,
            );
          }
          // INVOICE-WORDS-1: the words of a button that is already live.
          if (submission.wordsButton !== undefined) {
            const buttons = (await loadTargets()).wordedButtons ?? [];
            const button = buttons.find(
              (b) => wordedButtonKey(b) === submission.wordsButton,
            );
            if (button && submission.billWordsInto === undefined)
              return page(
                'Words on the invoice line',
                wordedButtonFields(button) + backLink(),
              );
            const { member, sentence } = draftButtonWords(
              buttons,
              button ?? { button: '', billed: '' },
              lineWordsAnswer(
                submission,
                'billWords',
                'billWords',
                button?.offer,
              ),
            );
            return await drafted(
              await service.draft(member, 'visualBuilder', undefined, actor),
              `<section class="panel" aria-label="Words preview"><p>${escapeHtml(sentence)}</p><p>Invoices that are already issued do not change.</p></section>`,
            );
          }
          // SMALL-GAPS-275: which stages of its record are ready to bill.
          if (submission.readyButton !== undefined)
            return await drafted(
              await service.draft(
                draftReadyStages((await loadTargets()).readyButtons ?? [], {
                  button: String(submission.readyButton),
                  states: Object.keys(submission)
                    .filter((name) => name.startsWith('stage:'))
                    .map((name) => name.slice('stage:'.length)),
                }),
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          // OUTSIDE-1-A5: what the answers of a copied choice become.
          if (submission.answersButton !== undefined) {
            const buttons = (await loadTargets()).answerButtons ?? [];
            return await drafted(
              await service.draft(
                draftButtonAnswers(
                  buttons,
                  submittedButtonAnswers(
                    (key) => String(submission[key] ?? '').trim(),
                    buttons,
                  ),
                ),
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          }
          // OUTSIDE-1-A6: which files go along.
          if (submission.filesButton !== undefined) {
            const buttons = (await loadTargets()).fileButtons ?? [];
            return drafted(
              await service.draft(
                draftButtonFiles(
                  buttons,
                  submittedButtonFiles(
                    (key) => String(submission[key] ?? '').trim(),
                    buttons,
                  ),
                ),
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          }
          // FACTS-OF-DATES-1: what must hold of the record for a button.
          if (submission.conditionButton !== undefined) {
            const buttons = (await loadTargets()).conditionButtons ?? [];
            const button = buttons.find(
              (one) => one.button === submission.conditionButton,
            );
            const facts = [1, 2, 3].flatMap((n) => {
              const fact = factSubmitted(submission, `only${String(n)}`);
              if (!fact && submission[`only${String(n)}`])
                throw new Error(
                  'The second line must be another option of the same choice.',
                );
              return fact ? [fact] : [];
            });
            const member = draftButtonCondition(buttons, {
              button: String(submission.conditionButton),
              facts,
            });
            return await drafted(
              await service.draft(member, 'visualBuilder', undefined, actor),
              `<section class="panel" aria-label="Button preview"><p>${escapeHtml(buttonConditionSentence(button!.description.split(' · ')[0]!, button!.label, button!.facts, facts))}</p></section>`,
            );
          }
          // STAGE-BILLS-1: what the lines of a live billing button are.
          if (submission.billRules !== undefined) {
            const buttons = (await loadTargets()).billRules ?? [];
            return await drafted(
              await service.draft(
                draftBillRules(
                  buttons,
                  billRulesSubmission(buttons, submission),
                ),
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          }
          // HOURS-TO-BILL-1: clocked time, by the drafter's own builder.
          if (submission.timeMapping !== undefined) {
            const targets = (await loadTargets()).timeBilling ?? [];
            const member = draftTimeBilling(
              targets,
              String(submission.label ?? '').trim(),
              timeBillingSubmission(submission),
              billStageAnswers(submission),
            );
            const timed = targets.find(
              (t) => t.mapping === submission.timeMapping,
            );
            const stages =
              member.target.kind === 'bill' &&
              !('approved' in member.target.lines)
                ? billStagesSentence(timed?.stages, member.gate?.states)
                : '';
            return await drafted(
              await service.draft(member, 'visualBuilder', undefined, actor),
              `<section class="panel" aria-label="Clocked time button preview"><p>${escapeHtml(`“${member.label}” bills the time clocked on a record once, onto a draft invoice: ${timed?.description ?? ''}.`)}</p>${stages ? `<p>${escapeHtml(stages)}</p>` : ''}<p>A person confirms each press. Issuing the invoice is a separate action.</p></section>`,
            );
          }
          if (submission.billMapping !== undefined) {
            const lineBilling = billingOffers(await loadTargets());
            const chosen = lineBilling.find(
              (t) => lineBillingKey(t) === submission.billMapping,
            );
            // BILL-TAKEN-1: several other amounts: which one is the total?
            if (
              chosen &&
              openTotals(chosen).length &&
              submission.billTotal === undefined
            )
              return page(
                'Choose the line total',
                lineBillingTotal(
                  chosen,
                  String(submission.label ?? ''),
                  billStageAnswers(submission),
                ) + backLink(),
              );
            // INVOICE-WORDS-1: the fields, when the owner asked to choose them.
            const asksWords =
              submission.billWords === WORDS_CHOOSE &&
              submission.billWordsInto === undefined &&
              chosen?.words !== undefined;
            // PRICED-SUPPLY-1: a priced invoice asks which discount it takes.
            if (
              chosen &&
              (asksWords || chosen.discounts?.some((d) => d.from.length))
            ) {
              const answered =
                !asksWords &&
                (chosen.discounts ?? []).every(
                  (d, i) =>
                    !d.from.length ||
                    submission[`billDiscount${String(i)}`] !== undefined,
                );
              if (!answered)
                return page(
                  asksWords
                    ? 'Words on the invoice line'
                    : 'Choose the discount',
                  lineBillingDiscounts(
                    chosen,
                    String(submission.label ?? ''),
                    billStageAnswers(submission),
                    asksWords,
                    String(submission.billWords ?? ''),
                  ) + backLink(),
                );
            }
            // PAIRS-FIX-1: a bill whose lines choose their account asks which.
            if (chosen?.roles && submission.billRole === undefined)
              return page(
                'Choose the account',
                lineBillingAccount(chosen, submission) + backLink(),
              );
            const {
              member,
              description,
              discounts,
              total,
              stages,
              words,
              account,
            } = draftLineBilling(
              lineBilling,
              String(submission.billMapping),
              String(submission.label ?? ''),
              discountAnswers(chosen, submission),
              typeof submission.billTotal === 'string'
                ? submission.billTotal
                : undefined,
              billStageAnswers(submission),
              lineWordsAnswer(
                submission,
                'billWords',
                'billWords',
                chosen?.words,
              ),
              typeof submission.billRole === 'string'
                ? submission.billRole
                : undefined,
            );
            return await drafted(
              await service.draft(member, 'visualBuilder', undefined, actor),
              `<section class="panel" aria-label="Billing button preview"><p>${escapeHtml(description)}</p>${total ? `<p>${escapeHtml(total)}</p>` : ''}${discounts.map((d) => `<p>${escapeHtml(d)}</p>`).join('')}${account ? `<p>${escapeHtml(account)}</p>` : ''}${stages ? `<p>${escapeHtml(stages)}</p>` : ''}<p>${escapeHtml(words)}</p><p>Confirmation drafts a separate invoice for this record. Issuing it is a separate action.</p></section>`,
            );
          }
          // LINES-MOVE-1: a button that moves chosen lines.
          if (submission.moveLines !== undefined)
            return await drafted(
              await service.draft(
                draftLineMove(
                  (await loadTargets()).lineMoves ?? [],
                  String(submission.label ?? '').trim(),
                  lineMoveSubmission(submission),
                ),
                'visualBuilder',
                undefined,
                actor,
              ),
              '',
            );
          // START-UNDO-1: a button that takes back what a press made.
          if (submission.undoPress !== undefined) {
            const presses = (await loadTargets()).pressUndos ?? [];
            const member = draftPressUndo(
              presses,
              String(submission.label ?? '').trim(),
              {
                press: String(submission.undoPress),
                ...(submission.undoBack && {
                  back: String(submission.undoBack),
                }),
              },
            );
            const says =
              presses.find((one) => one.press === submission.undoPress)?.says ??
              '';
            return await drafted(
              await service.draft(member, 'visualBuilder', undefined, actor),
              `<section class="panel" aria-label="Undo button preview"><p>${escapeHtml(says)}</p></section>`,
            );
          }
          const targets = (await loadTargets()).documentGenerations ?? [];
          const member = draftDocumentGeneration(
            targets,
            documentGenerationSubmission(targets, submission),
          );
          const made = member.target as {
            entity: string;
            perLinked?: { link: string };
          };
          const target = generationTargetFor(
            targets,
            member.source,
            made.entity,
            made.perLinked?.link,
          )!;
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Button preview"><p>${escapeHtml(
              documentGenerationSentence(target, member),
            )}</p></section>`,
          );
        }
        if (submission.kind === 'declareBookingSlot') {
          const { bookableResources = [], bookingOwners = [] } =
            await loadTargets();
          const resourceEntityId = String(submission.bookResource ?? '');
          const roleLabel = String(submission.roleLabel ?? '').trim();
          const tracked = submission.tracked === 'on';
          // A record type no role books yet is made bookable in the same change.
          const resource = bookableResources.some(
            (r) => r.entityId === resourceEntityId && r.declared,
          )
            ? []
            : [
                draftBookableResource(bookableResources, {
                  kind: 'declareBookableResource',
                  bookableResource: {
                    action: 'declare',
                    entityId: resourceEntityId,
                  },
                }),
              ];
          const slot = draftBookingSlot(
            bookableResources,
            bookingOwners,
            {
              kind: 'declareBookingSlot',
              bookingSlot: {
                action: 'declare',
                ownerEntityId: String(submission.bookOwner ?? ''),
                resourceEntityId,
                role: slug(roleLabel).slice(0, 40),
                roleLabel,
                fulfilment: tracked ? 'tracked' : 'scheduled',
                ...(tracked
                  ? { maxBackdateDays: Number(submission.lateDays ?? 0) }
                  : {}),
              },
            },
            resource,
          );
          return await drafted(
            await service.draft(
              resource.length
                ? { kind: 'changeSet', patches: [...resource, slot] }
                : slot,
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.periodAction
        )
          return await drafted(
            await service.draft(
              draftSlotPeriod(
                (await loadTargets()).bookingSlotPeriods ?? [],
                submission.periodAction === 'leavePeriod'
                  ? {
                      action: 'leavePeriod',
                      slotId: String(submission.slotId ?? ''),
                    }
                  : {
                      action: 'takePeriod',
                      slotId: String(submission.slotId ?? ''),
                      start: String(submission.periodStart ?? ''),
                      end: String(submission.periodEnd ?? ''),
                    },
              ),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.stockAction
        ) {
          const members = draftSlotStock(
            (await loadTargets()).bookingSlotStock ?? [],
            submission.stockAction === 'unlinkStock'
              ? {
                  action: 'unlinkStock',
                  slotId: String(submission.slotId ?? ''),
                }
              : {
                  action: 'linkStock',
                  slotId: String(submission.slotId ?? ''),
                  item: String(submission.stockItem ?? ''),
                  location: String(submission.stockLocation ?? ''),
                  outLocation: String(submission.stockOutLocation ?? ''),
                  ...(submission.stockNumber && {
                    trackingNumber: String(submission.stockNumber),
                  }),
                  ...(submission.placeChanges && {
                    placeChanges: true as const,
                  }),
                },
          );
          return await drafted(
            await service.draft(
              members.length === 1
                ? members[0]!
                : { kind: 'changeSet', patches: members },
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.exchangeAction
        )
          return await drafted(
            await service.draft(
              draftSlotExchange(
                (await loadTargets()).bookingSlotExchange ?? [],
                submission.exchangeAction === 'stopExchange'
                  ? {
                      action: 'stopExchange',
                      slotId: String(submission.slotId ?? ''),
                    }
                  : exchangeChoice(submission),
              ),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (submission.kind === 'addBookingSlotTasks' && submission.lateAction)
          return await drafted(
            await service.draft(
              draftSlotLate((await loadTargets()).bookingSlotLate ?? [], {
                action:
                  submission.lateAction === 'stopLate'
                    ? 'stopLate'
                    : 'allowLate',
                slotId: String(submission.slotId ?? ''),
              }),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.correctionsAction
        )
          return await drafted(
            await service.draft(
              draftSlotCorrections(
                (await loadTargets()).bookingSlotCorrections ?? [],
                {
                  action:
                    submission.correctionsAction === 'stopCorrections'
                      ? 'stopCorrections'
                      : 'allowCorrections',
                  slotId: String(submission.slotId ?? ''),
                },
              ),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.lossesAction
        )
          return await drafted(
            await service.draft(
              draftSlotLosses((await loadTargets()).bookingSlotLosses ?? [], {
                action:
                  submission.lossesAction === 'stopLosses'
                    ? 'stopLosses'
                    : 'allowLosses',
                slotId: String(submission.slotId ?? ''),
              }),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (
          submission.kind === 'extendLifecycle' &&
          submission.lifecycleAction
        ) {
          const targets = (await loadTargets()).lifecycleActions ?? [];
          const member = draftLifecycleAction(targets, {
            entity: String(submission.entity ?? ''),
            action: String(submission.lifecycleAction),
            from: String(submission.from ?? ''),
            to: String(submission.to ?? ''),
            asks: Object.entries(submission).flatMap(([key, value]) =>
              /^asks\d+$/u.test(key) && value ? [String(value)] : [],
            ),
            sharesEditRight: submission.sharesEditRight === 'yes',
          });
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Action preview"><p>${escapeHtml(
              lifecycleActionSentence(
                targets.find(({ entity }) => entity === member.entity)!,
                member.transitions[0]!,
              ),
            )}</p></section>`,
          );
        }
        if (submission.kind === 'extendLifecycle' && submission.actionAsking) {
          const targets = (await loadTargets()).lifecycleActions ?? [];
          const ticked = (name: string) =>
            Object.entries(submission).flatMap(([key, value]) =>
              new RegExp(`^${name}\\d+$`, 'u').test(key) && value
                ? [String(value)]
                : [],
            );
          const member = draftActionAsking(targets, {
            entity: String(submission.entity ?? ''),
            action: String(submission.actionAsking),
            asks: ticked('asks'),
            mustFill: ticked('must'),
          });
          const target = targets.find(
            ({ entity }) => entity === member.entity,
          )!;
          const action = target.actions!.find(
            ({ label }) => label === member.asking[0]!.action,
          )!;
          const said = actionAskingSentence(
            target.label,
            action.label,
            (id) => target.fields.find((one) => one.id === id)?.label ?? id,
            action,
            { mustFill: [], ...member.asking[0]! },
            action.yes === true,
          );
          return await drafted(
            await service.draft(member, 'visualBuilder', undefined, actor),
            said
              ? `<section class="panel" aria-label="Asking preview"><p>${escapeHtml(said)}</p></section>`
              : '',
          );
        }
        if (submission.kind === 'addBookingSlotTasks' && submission.datesAction)
          return await drafted(
            await service.draft(
              draftSlotDates((await loadTargets()).bookingSlotDates ?? [], {
                slotId: String(submission.slotId ?? ''),
                ...(submission.datesAction === 'stopDates'
                  ? { action: 'stopDates' }
                  : {
                      action: 'allowDates',
                      ...(submission.datesStart && {
                        start: String(submission.datesStart),
                      }),
                      ...(submission.datesEnd && {
                        end: String(submission.datesEnd),
                      }),
                    }),
              }),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.downTimeAction
        )
          return await drafted(
            await service.draft(
              draftSlotPause((await loadTargets()).bookingSlotDownTime ?? [], {
                action:
                  submission.downTimeAction === 'stopDownTime'
                    ? 'stopDownTime'
                    : 'recordDownTime',
                slotId: String(submission.slotId ?? ''),
              }),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.chargeStopAction
        )
          return await drafted(
            await service.draft(
              draftSlotStop((await loadTargets()).bookingSlotChargeStop ?? [], {
                action:
                  submission.chargeStopAction === 'removeChargeStop'
                    ? 'removeChargeStop'
                    : 'allowChargeStop',
                slotId: String(submission.slotId ?? ''),
              }),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (submission.kind === 'addBookingSlotTasks' && submission.kindAction)
          return await drafted(
            await service.draft(
              draftSlotKind((await loadTargets()).bookingSlotKinds ?? [], {
                slotId: String(submission.slotId ?? ''),
                ...(submission.kindAction === 'stopByKind'
                  ? { action: 'stopByKind' }
                  : {
                      action: 'askByKind',
                      kind: String(submission.kindOf ?? ''),
                      short: askedShort(submission.kindShort),
                      ...(submission.kindDay && {
                        countsFrom: String(submission.kindDay),
                      }),
                    }),
              }),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (
          submission.kind === 'addBookingSlotTasks' &&
          submission.momentsAction
        ) {
          const slotId = String(submission.slotId ?? '');
          const named = (key: string) => String(submission[key] ?? '').trim();
          return await drafted(
            await service.draft(
              draftSlotMoments(
                (await loadTargets()).bookingSlotMoments ?? [],
                submission.momentsAction === 'removeCollection'
                  ? { action: 'removeCollection', slotId }
                  : {
                      action: 'allowCollection',
                      slotId,
                      placeOut: named('placeOut'),
                      placeOnTheWay: named('placeOnTheWay'),
                      placeHome: named('placeHome'),
                    },
              ),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        if (submission.kind === 'addBookingSlotTasks') {
          const targets = (await loadTargets()).bookingSlotTasks ?? [];
          return await drafted(
            await service.draft(
              draftBookingSlotTasksChoice(targets, {
                kind: 'addBookingSlotTasks',
                bookingSlotTasks: {
                  action: 'add',
                  slotId: String(submission.slotId ?? ''),
                },
              }),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        if (submission.kind === 'bindRatePlan') {
          const targets = (await loadTargets()).ratePlanBindings ?? {
            plans: [],
            billedTypes: [],
            invoices: [],
          };
          return await drafted(
            await service.draft(
              ratePlanChange(
                withUnusedTimeCredit(
                  targets,
                  draftRatePlanBinding(
                    targets,
                    ratePlanSubmission(targets, submission),
                  ),
                ),
              ),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        // CROSS-RECORD-RULES §2.4: "Rule on an action", from listed choices.
        if (submission.kind === 'guardMove') {
          const target = ((await loadTargets()).guardMoves ?? []).find(
            (t) => t.entityId === submission.entityId,
          );
          const move = target?.moves.find(
            (m) => m.operationId === submission.operationId,
          );
          const message = String(submission.message ?? '').trim();
          // OUTSIDE-1-A1: of which records it is asked, said on a page of its
          // own, so that not every form carries the rows of a condition.
          const named = linkedHasQuestion(target, submission);
          if (named)
            return page(
              named.title,
              pageHeading(named.title) + named.ask + backLink(),
            );
          const of = askedOfRecords(target, submission);
          if (of && 'ask' in of) return page(of.title, of.ask + backLink());
          const askedOf = of ?? {};
          // BOOKING-EDGES-1 (N8): refuse or warn, and the record's own bookings.
          const warn = submission.otherwise === 'warn';
          // SIGNED-MOVE-1: the same rule, waiting for a listed signature slot.
          if (submission.signature !== undefined) {
            const signature = target?.signatures?.find(
              (s) => s.field === submission.signature,
            );
            if (!target || !move || !signature)
              return page(
                'Not drafted',
                `${pageHeading('This change cannot be drafted')}<p>Choose an action and a signature slot.</p>${backLink()}`,
              );
            const words = [
              signedMovePreview(
                target.label,
                target.moves
                  .filter((m) => m.to === move.to)
                  .map((m) => m.label),
                signature.label,
                signature.signerLabel,
              ),
              move.signedTerms ?? '',
            ];
            return await drafted(
              await service.draft(
                {
                  kind: 'guardMove',
                  ...askedOf,
                  entity: target.entityId,
                  action: move.label,
                  requires: { kind: 'signed', field: signature.field },
                  // The change itself refuses a warning that waits.
                  ...(warn ? { otherwise: 'warn' } : {}),
                  ...(message ? { message } : {}),
                },
                'visualBuilder',
                undefined,
                actor,
              ),
              `<section class="panel" aria-label="Rule on an action preview"><ul>${words.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></section>`,
            );
          }
          if (submission.notBooked && target?.booked && move)
            return await drafted(
              await service.draft(
                {
                  kind: 'guardMove',
                  ...askedOf,
                  entity: target.entityId,
                  action: move.label,
                  requires: notBookedRequirement(submission),
                  ...(warn ? { otherwise: 'warn' } : {}),
                },
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          // GREEN-TAG-1: the record's own lines, parts and clocks.
          const own =
            target && move ? ownWorkSubmission(target, submission) : null;
          if (own && target && move)
            return await drafted(
              await service.draft(
                {
                  kind: 'guardMove',
                  ...askedOf,
                  entity: target.entityId,
                  action: move.label,
                  requires: own,
                  ...(warn ? { otherwise: 'warn' } : {}),
                  ...(own.kind === 'whenThen' && message ? { message } : {}),
                },
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          const link = target?.linkedLifecycles.find(
            (l) => l.link === submission.link,
          );
          const stages = (link?.states ?? []).filter(
            (state) => submission[`stage:${state.stateId}`] !== undefined,
          );
          if (!target || !move || !link || !stages.length)
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>Choose an action and at least one stage.</p>${backLink()}`,
            );
          const allowed = submission.whenEmpty === 'allow' || warn;
          if (allowed)
            return await drafted(
              await service.draft(
                {
                  kind: 'guardMove',
                  ...askedOf,
                  entity: target.entityId,
                  action: move.label,
                  requires: {
                    kind: 'linkedIn',
                    link: link.link,
                    states: stages.map((state) => state.label),
                    whenEmpty: 'allow',
                  },
                  ...(warn ? { otherwise: 'warn' } : {}),
                  ...(message ? { message } : {}),
                },
                'visualBuilder',
                undefined,
                actor,
              ),
            );
          const words = [
            guardMovePreview(
              target.label,
              target.moves.filter((m) => m.to === move.to).map((m) => m.label),
              link.targetLabel,
              stages.map((state) => state.label),
            ),
            guardMoveEmptyLinkSentence(move.label, link.targetLabel),
          ];
          return await drafted(
            await service.draft(
              {
                kind: 'guardMove',
                ...askedOf,
                entity: target.entityId,
                action: move.label,
                requires: {
                  kind: 'linkedIn',
                  link: link.link,
                  states: stages.map((state) => state.label),
                },
                ...(message ? { message } : {}),
              },
              'visualBuilder',
              undefined,
              actor,
            ),
            `<section class="panel" aria-label="Rule on an action preview"><ul>${words.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></section>`,
          );
        }
        // BOOKING-SLOT-UI slice 3 (§3.7): when a role may be booked, from
        // the listed role and its owner's listed states, through the same
        // draft function the AI drafter uses.
        if (submission.kind === 'limitBookingStates') {
          const targets = (await loadTargets()).bookingStates ?? [];
          let members: ReturnType<typeof draftBookingStates>;
          try {
            members = draftBookingStates(targets, {
              kind: 'limitBookingStates',
              bookingStates:
                submission.bookingAction === 'open'
                  ? { action: 'open', slotId: String(submission.slotId ?? '') }
                  : {
                      action: 'limit',
                      slotId: String(submission.slotId ?? ''),
                      states: Object.entries(submission)
                        .filter(([name]) => name.startsWith('state:'))
                        .map(([name]) => name.slice('state:'.length)),
                      // RESOURCE-ALLOCATION-1: give the booking back first.
                      ...(submission.release === 'on' ? { release: true } : {}),
                    },
            });
          } catch (error) {
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>${escapeHtml(error instanceof Error && !error.message.startsWith('[') ? error.message : 'Choose at least one state.')}</p>${backLink()}`,
            );
          }
          return await drafted(
            await service.draft(
              members.length === 1
                ? members[0]!
                : { kind: 'changeSet', patches: members },
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        // RESOURCE-ALLOCATION-1 (review fix): a named resource's plan
        // (working hours, days off, capacity, overbooking), through the same
        // draft function the AI drafter uses.
        if (submission.kind === 'declareResourceBlock') {
          const targets = (await loadTargets()).bookingRules;
          let members: ReturnType<typeof draftResourcePlanChange>;
          try {
            if (!targets) throw new Error('No resource can carry a plan.');
            // BOOKING-EDGES-1: the statuses that stop bookings, its own form.
            if (submission.statusField !== undefined) {
              const block = targets.blocks.find(
                (t) => t.resourceEntity === submission.resourceEntity,
              );
              const said = resourceStatusFrom(submission, block);
              const question =
                block && resourceStatusQuestion(submission, block, said);
              if (question)
                return page(
                  'One question first',
                  `${pageHeading('One question first', 'Nothing is drafted yet')}${question}${backLink()}`,
                );
              members = draftResourceStatusChange(
                targets,
                String(submission.resourceEntity ?? ''),
                said.predicate,
                said.given,
              );
            } else
              // A status block on the resource stays: the plan is declared
              // beside it, and retiring the plan keeps it (review fix).
              members = draftResourcePlanChange(
                targets,
                String(submission.resourceEntity ?? ''),
                submission.planAction === 'retire'
                  ? undefined
                  : resourcePlanFrom(submission),
              );
          } catch (error) {
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>${escapeHtml(error instanceof Error && !error.message.startsWith('[') ? error.message : 'Choose working days and hours, days off or a capacity.')}</p>${backLink()}`,
            );
          }
          return await drafted(
            await service.draft(
              members.length === 1
                ? members[0]!
                : { kind: 'changeSet', patches: members },
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        // UNIVERSAL-CALCULATIONS-1: Check re-shows the editor with the
        // sample result; Draft proposes one addDerivedValue member.
        if (submission.kind === 'addFormula') {
          const result = formulaSubmission(
            (await loadTargets()).validationTargets?.find(
              (target) => target.entityId === submission.entity,
            ),
            submission,
            await service.today?.(actor),
          );
          if (result.status === 'form')
            return page('Calculate a field', result.html);
          return await drafted(
            await service.draft(
              result.member,
              'visualBuilder',
              undefined,
              actor,
            ),
            result.preview,
          );
        }
        if (submission.kind === 'addStageTotal') {
          const offer = stageOffers(await loadTargets()).get(
            submission.relationId ?? '',
          );
          const label = (submission.label ?? '').trim();
          const count = submission.measure === 'count';
          const field = offer?.fields.find(
            (f) => f.fieldId === submission.measure,
          );
          const stages = Object.keys(submission)
            .filter((key) => key.startsWith('stage:'))
            .map((key) => key.slice('stage:'.length));
          if (
            !offer ||
            (!count && !field) ||
            stages.some(
              (stage) =>
                !offer.stages.includes(stage) ||
                submission['stage:' + stage] !== 'on',
            )
          )
            return failure(
              'The link, stages or field changed. Choose them again.',
            );
          if (!label || !stages.length || stages.length > 12)
            return failure('Name the total and choose 1 to 12 stages.');
          return await drafted(
            await service.draft(
              {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: offer.parent.entityId,
                value: {
                  kind: 'total',
                  label,
                  relationId: offer.relationId,
                  stages,
                  ...(field
                    ? { operator: 'sum', aggregandFieldId: field.fieldId }
                    : { operator: 'count' }),
                  ...shownOn(submission),
                },
              },
              'visualBuilder',
              undefined,
              actor,
            ),
            `<section class="panel" aria-label="Total preview"><p>${escapeHtml(
              `“${label}” on ${offer.parent.label} ${field ? 'adds “' + field.label + '” from' : 'counts'} linked ${offer.child} records only in ${stages.map((stage) => '“' + stage + '”').join(' or ')}.`,
            )}</p></section>`,
          );
        }
        if (submission.kind === 'addLineTotal') {
          const offer = lineTotalOffers(await loadTargets()).find(
            ({ key }) => key === submission.offer,
          );
          const label = (submission.label ?? '').trim();
          if (!offer || !label)
            return failure('Choose what to total and name the total.');
          const where = totalConditionsOf(submission, offer.relationId);
          if (typeof where === 'string') return failure(where);
          return await drafted(
            await service.draft(
              {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: offer.entity,
                value: {
                  kind: 'total',
                  label,
                  relationId: offer.relationId,
                  ...(offer.aggregandFieldId
                    ? {
                        operator: 'sum',
                        aggregandFieldId: offer.aggregandFieldId,
                      }
                    : { operator: 'count' }),
                  ...(where.length && { where }),
                  ...shownOn(submission),
                },
              },
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        if (submission.kind === 'showTotal') {
          const total = (await loadTargets()).unshownTotals?.find(
            ({ fieldId }) => fieldId === submission.total,
          );
          const { showOn = [] } = shownOn(submission);
          const places = showOn.filter((place) =>
            total?.missing.includes(place),
          );
          if (!total || !places.length)
            return failure(
              total
                ? `Tick a place where “${total.label}” is not shown yet.`
                : 'That total is shown everywhere already. Open Customize again.',
            );
          return await drafted(
            await service.draft(
              {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: total.entityId,
                value: { kind: 'show', label: total.label, showOn: places },
              },
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        }
        // TIME-TOTALS-1: "Add a total" of the time clocked on a record type.
        if (submission.kind === 'addTimeTotal') {
          const offer = ((await loadTargets()).timeEntries ?? []).find(
            (t) => t.entityId === submission.entityId && t.declared && !t.day,
          );
          const count = submission.measure === 'entries';
          const places = Number(submission.scale ?? DEFAULT_TIME_TOTAL_SCALE);
          const label = String(submission.label ?? '').trim();
          if (
            !offer ||
            (!count && submission.measure !== 'hours') ||
            !label ||
            !Number.isInteger(places) ||
            places < 0 ||
            places > 4
          )
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>${escapeHtml(
                offer
                  ? 'Name the total and keep 0 to 4 decimal places.'
                  : 'A total of clocked time needs a record type with Time entries.',
              )}</p>${backLink()}`,
            );
          return await drafted(
            await service.draft(
              {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: offer.entityId,
                value: {
                  kind: 'total',
                  label,
                  source: { kind: 'timeEntries' },
                  ...(count ? { operator: 'count' } : { scale: places }),
                  ...shownOn(submission),
                },
              },
              'visualBuilder',
              undefined,
              actor,
            ),
            `<section class="panel" aria-label="Total preview"><p>${escapeHtml(
              timeTotalSentence(offer.label, label, count, places),
            )}</p></section>`,
          );
        }
        // FACTS-OF-DATES-1: the time a booking was really out, on the record.
        if (submission.kind === 'addBookedTime') {
          const [entityId = '', slotId = ''] = String(
            submission.of ?? '',
          ).split('|');
          const text = (name: string) => String(submission[name] ?? '').trim();
          const change = draftBookedTime(
            (await loadTargets()).bookedTimes ?? [],
            {
              entityId,
              slotId,
              labels: {
                months: text('months'),
                weeks: text('weeks'),
                days: text('days'),
              },
              ...(text('allowance')
                ? {
                    allowance: {
                      label: text('allowance'),
                      months: text('perMonth') || '0',
                      weeks: text('perWeek') || '0',
                      days: text('perDay') || '0',
                    },
                  }
                : {}),
              ...shownOn(submission),
            },
          );
          if (!change)
            return page(
              'Not drafted',
              `${pageHeading('This change cannot be drafted')}<p>Choose a booking, give each figure a name of its own, and write what a month, a week and a day allow as numbers.</p>${backLink()}`,
            );
          return await drafted(
            await service.draft(change, 'visualBuilder', undefined, actor),
          );
        }
        // MADE-PLAN-1: what the record's own buttons made, on the record.
        if (submission.kind === 'addMadeTotal') {
          const [entityId = '', madeEntityId = '', measure = ''] = String(
            submission.of ?? '',
          ).split('|');
          const change = draftMadeTotal(
            (await loadTargets()).madeTotals ?? [],
            {
              entityId,
              madeEntityId,
              measure,
              label: String(submission.label ?? ''),
              ...(submission.leftOf && {
                leftOf: String(submission.leftOf).split('|').at(-1)!,
                leftLabel: String(submission.leftLabel ?? ''),
              }),
              ...shownOn(submission),
            },
          );
          if (!change)
            return failure(
              'Name the total, and choose what it is left of from the same record type. Open Customize again if a button changed.',
            );
          return await drafted(
            await service.draft(change, 'visualBuilder', undefined, actor),
          );
        }
        // LINE-HOST-1: the hours of a record's clocked lines, on the record.
        if (submission.kind === 'addLineHours') {
          const lines = (await loadTargets()).clockedLines?.find(
            (one) => one.entityId === submission.entityId,
          );
          const change =
            lines &&
            draftLineHours(lines, submission.label ?? '', shownOn(submission));
          if (!change)
            return failure(
              lines && !lineHoursOffered(lines)
                ? lineHoursState(lines)
                : lines
                  ? 'Name the total.'
                  : 'Nobody clocks on these lines any more. Open Customize again.',
            );
          return await drafted(
            await service.draft(change, 'visualBuilder', undefined, actor),
            `<section class="panel" aria-label="Total preview"><p>${escapeHtml(
              lineHoursSentence(lines, String(submission.label).trim()),
            )}</p></section>`,
          );
        }
        if (submission.kind === 'setTimeClockRules') {
          const namespace =
            (await loadTargets()).timeEntries?.[0]?.entityId.split(':')[0] ??
            'northstar.app';
          const choices = {
            overlap: 'refuse' as const,
            flagOpenAfterHours: Number(submission.flagOpenAfterHours),
            selfCorrect: 'none' as const,
          };
          return await drafted(
            await service.draft(
              draftTimeClockRules(namespace, choices),
              'visualBuilder',
              undefined,
              actor,
            ),
            `<section class="panel" aria-label="Time rules preview"><p>${escapeHtml(timeClockRulesSentence(choices))}</p></section>`,
          );
        }
        if (submission.kind === 'addTimelineViewRevision') {
          const targets = (await loadTargets()).timelines ?? [];
          const { target, revision } = timelineSubmission(targets, submission);
          return await drafted(
            await service.draft(revision, 'visualBuilder', undefined, actor),
            timelinePreview(target, revision),
          );
        }
        if (submission.kind === 'addWorkPlan') {
          const offers = (await loadTargets()).workPlans ?? [];
          // The draft's own sentences say every choice (workPlanSentences).
          return await drafted(
            await service.draft(
              draftWorkPlan(offers, workPlanSubmission(offers, submission)),
              'visualBuilder',
              undefined,
              actor,
            ),
            '',
          );
        }
        if (submission.kind === 'addCalendarViewRevision') {
          const targets = (await loadTargets()).calendars ?? [];
          const revision = calendarSubmission(targets, submission);
          const target = targets.find(
            (t) => t.frame.listSurfaceId === revision.body.listSurfaceId,
          )!;
          return await drafted(
            await service.draft(revision, 'visualBuilder', undefined, actor),
            calendarPreview(target, revision),
          );
        }

        // SIGN-SLOT-CUSTOMIZE S3 (§5.1): the slot and its sign link, one
        // change; the server picks the consent revision.
        if (submission.kind === 'retireSignatureSlot') {
          if (!service.draftSlotRetire)
            return failure('Signature slots are unavailable here.');
          return await drafted(
            await service.draftSlotRetire(
              String(submission.fieldId ?? ''),
              undefined,
              actor,
            ),
          );
        }
        if (submission.kind === 'amendSignatureConsent') {
          if (!service.draftConsentChange)
            return failure('Signature slots are unavailable here.');
          return await drafted(
            await service.draftConsentChange(
              consentChangeSubmission(submission),
              undefined,
              actor,
            ),
          );
        }
        if (submission.kind === 'addSignatureSlot') {
          if (!service.draftSignatureSlot)
            return failure('Signature slots are unavailable here.');
          return await drafted(
            await service.draftSignatureSlot(
              signatureSlotSubmission(submission),
              undefined,
              actor,
            ),
          );
        }
        if (submission.kind === 'declareCustomerLink' && submission.fieldId)
          return await drafted(
            await service.draft(
              customerUploadSubmission(
                (await loadTargets()).customerUploadTargets ?? [],
                submission,
              ),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        if (submission.kind === 'declareCustomerLink')
          return await drafted(
            await service.draft(
              draftCustomerLink(
                (await loadTargets()).customerLinkTargets ?? [],
                {
                  kind: submission.kind,
                  revisionId: submission.revisionId,
                  contactRelationId: submission.contactRelationId,
                  label: submission.label,
                  maximumLifetimeHours: Number(submission.maximumLifetimeHours),
                  ...(submission.maximumLifetimeDays
                    ? {
                        maximumLifetimeDays: Number(
                          submission.maximumLifetimeDays,
                        ),
                      }
                    : {}),
                  ...(submission.readableDays
                    ? { readableDays: Number(submission.readableDays) }
                    : {}),
                  ...(submission.approveOperationId ||
                  submission.declineOperationId
                    ? {
                        approveOperationId: submission.approveOperationId,
                        declineOperationId: submission.declineOperationId,
                      }
                    : {}),
                  ...(submission.signatureFieldId
                    ? { signatureFieldId: submission.signatureFieldId }
                    : {}),
                },
              ),
              'visualBuilder',
              undefined,
              actor,
            ),
          );
        // SHARED-RECORD-TYPE-1 (owner ruling 1): a record type whose name
        // exists is offered as "use the existing one or keep both".
        if (submission.kind === 'addRecordType') {
          const offer = await sharingOffer(
            service,
            patchFromForm(submission),
            actor,
          );
          if (offer) return page('Share a record type', offer);
        }
        return await drafted(
          await service.draft(
            submission.kind === 'addMapViewRevision'
              ? mapSubmission((await loadTargets()).maps ?? [], submission)
              : submission.kind === 'addReportRevision'
                ? submission.reads
                  ? sourceReportSubmission(
                      (await loadTargets()).sourceReports,
                      asNewReport(submission),
                    )
                  : reportSubmission(
                      (await loadTargets()).reports ?? [],
                      asNewReport(submission),
                    )
                : submission.kind === 'addRecordTemplateBindingRevision'
                  ? bindingFromForm(
                      (await loadTargets()).templateBindings ?? [],
                      submission,
                    )
                  : submission.kind === 'addMeasureRevision'
                    ? measureSubmission(
                        (await loadTargets()).reports ?? [],
                        submission,
                      )
                    : submission.kind === 'addPopupActionRevision'
                      ? submission.addButtons === 'yes'
                        ? plainButtonsSubmission(
                            (await loadTargets()).popupActions ?? [],
                            submission,
                          )
                        : submission.popup?.endsWith('/tickedRows')
                          ? tickedSubmission(
                              (await loadTargets()).tickedButtons ?? [],
                              submission,
                            )
                          : popupSubmission(
                              (await loadTargets()).popupActions ?? [],
                              submission,
                            )
                      : submission.kind === 'addDocumentTemplateRevision'
                        ? templatePatchFromForm(
                            submission,
                            (await loadTargets()).documentTemplateTargets?.find(
                              ({ entityId }) => entityId === submission.entity,
                            ),
                          )
                        : submission.kind === 'addBoardViewRevision'
                          ? boardSubmission(
                              (await loadTargets()).boards ?? [],
                              submission,
                            )
                          : submission.kind === 'addPresentationRevision'
                            ? lookSubmission(
                                (await loadTargets()).presentation ?? [],
                                submission as Readonly<Record<string, string>>,
                              )
                            : submission.kind === 'addLayoutRevision'
                              ? layoutSubmission(
                                  (await loadTargets()).layouts ?? [],
                                  submission,
                                )
                              : submission.kind === 'addLink' &&
                                  submission.newBeside === 'on'
                                ? withNewBeside(
                                    patchFromForm(submission),
                                    String(submission.target ?? ''),
                                    await loadTargets(),
                                  )
                                : patchFromForm(
                                    submission,
                                    submission.kind === 'addValidation' ||
                                      submission.kind === 'addRatio'
                                      ? (
                                          await loadTargets()
                                        ).validationTargets?.find(
                                          ({ entityId }) =>
                                            entityId === submission.entity,
                                        )
                                      : undefined,
                                    submission.kind ===
                                      'addCalculatedDisplayField'
                                      ? (
                                          await loadTargets()
                                        ).calculatedDisplayTargets?.find(
                                          ({ recordSurfaceId }) =>
                                            recordSurfaceId ===
                                            submission.surface,
                                        )
                                      : undefined,
                                  ),
            'visualBuilder',
            undefined,
            actor,
          ),
        );
      case 'starter': {
        // The signed-in server hands in neither: the steps are not open there.
        if (!service.draftStarter || service.review)
          return failure(NOT_AN_ACTION);
        const { outcome, steps } = await service.draftStarter(
          submission.starter ?? '',
          starterSubmission(submission),
          undefined,
          actor,
        );
        return await drafted(outcome, starterWords(steps));
      }
      case 'ask':
        if (!service.draftFromRequest) {
          return failure('Asking in plain English is not set up here.');
        }
        return await drafted(
          await service.draftFromRequest(
            String(submission.request ?? ''),
            undefined,
            actor,
          ),
        );
      case 'reviewChange':
        if (!service.reviewChange)
          return failure('Reviewing a set of changes is unavailable.');
        return await drafted(
          await service.reviewChange(String(submission.patchId), actor),
        );
      // SHARED-RECORD-TYPE-1 (owner ruling 1): a set brought in by hand, or
      // a record type that already exists: the owner chooses per type.
      case 'shareImport': {
        if (service.review && !service.proposeRecordTypeReuse)
          return failure(NOT_AN_ACTION);
        let change: unknown;
        try {
          change = JSON.parse(String(submission.change ?? ''));
        } catch {
          return failure(
            'The set of changes is not readable: paste it exactly as exported.',
          );
        }
        const offer = await sharingOffer(service, change, actor);
        if (offer) return page('Share a record type', offer);
        return await drafted(
          await service.draft(change, 'visualBuilder', undefined, actor),
        );
      }
      case 'shareDraft': {
        if (service.review && !service.proposeRecordTypeReuse)
          return failure(NOT_AN_ACTION);
        let change: unknown;
        try {
          change = JSON.parse(String(submission.change ?? ''));
        } catch {
          return failure('The set of changes is no longer readable.');
        }
        return await drafted(
          await service.draft(
            {
              ...((change as { kind?: string }).kind === 'changeSet'
                ? (change as object)
                : { kind: 'changeSet', patches: [change] }),
              reuse: reuseFromForm(submission),
            },
            'visualBuilder',
            undefined,
            actor,
          ),
        );
      }
      case 'reviewWorkflow':
        if (!service.reviewWorkflow)
          return failure('Workflow review is unavailable.');
        return await drafted(
          await service.reviewWorkflow(String(submission.patchId), actor),
        );
      case 'sendReview':
        if (!service.review) return failure(NOT_AN_ACTION);
        await service.review.send(String(submission.reviewToken ?? ''));
        return page(
          'Sent for review',
          `${pageHeading('Sent for review', 'Nothing is live yet')}<p role="status">Your change was sent. It goes live after it is approved on Decisions.</p>${reviewRequests(await service.review.requests())}${backLink()}`,
          'data-customize-result="sent"',
        );
      case 'askStepBack':
        if (!service.stepBack) return failure(NOT_AN_ACTION);
        if (!submission.releaseId || !submission.fence)
          return failure(
            'Open Customize again and read what one step back takes away.',
          );
        await service.stepBack.ask(submission.releaseId, submission.fence);
        return page(
          'Asked for one step back',
          `${pageHeading('Asked for one step back', 'Nothing is live yet')}<p role="status">Your request was sent. The version before is live again after it is approved on Decisions.</p>${backLink()}`,
          'data-customize-result="sent"',
        );
      case 'withdrawStepBack': {
        if (!service.stepBack) return failure(NOT_AN_ACTION);
        const gone = await service.stepBack.withdraw(
          String(submission.requestId ?? ''),
        );
        return gone
          ? page(
              'Withdrawn',
              `${pageHeading('Withdrawn', 'Nothing changed')}<p role="status">Nobody can approve this step back any more.</p>${backLink()}`,
              'data-customize-result="withdrawn"',
            )
          : failure(
              'It was decided or ended meanwhile, so it could not be withdrawn.',
            );
      }
      case 'answerUpgrade': {
        const answer = await answerUpgradePage(
          service,
          submission,
          newVersion,
          actor,
        );
        if (!answer) return failure(NOT_AN_ACTION);
        const heading = answer.sent
          ? 'Answers sent'
          : answer.done
            ? 'The new version is ready'
            : 'Answer the new version';
        return page(
          heading,
          `${pageHeading(heading, 'Nothing is live yet')}${answer.body}${backLink()}`,
          `data-customize-result="${answer.sent ? 'sent' : answer.done ? 'drafted' : 'refused'}"`,
          answer.done ? 200 : 422,
        );
      }
      case 'withdrawUpgradeAnswers': {
        if (!service.upgradeAnswers) return failure(NOT_AN_ACTION);
        const gone = await service.upgradeAnswers.withdraw(
          String(submission.requestId ?? ''),
        );
        return gone
          ? page(
              'Withdrawn',
              `${pageHeading('Withdrawn', 'Nothing changed')}<p role="status">Nobody can approve the new version with these answers any more. It is asked again in a few minutes.</p>${backLink()}`,
              'data-customize-result="withdrawn"',
            )
          : failure(
              'It was decided or ended meanwhile, so it could not be withdrawn.',
            );
      }
      case 'answerUpgradeAgain': {
        const again = await answerAgainPage(
          service,
          String(submission.patchId),
          actor,
        );
        return again === null
          ? failure(NOT_AN_ACTION)
          : page(
              'Answer the new version',
              `${pageHeading('Answer the new version', 'Nothing is live yet')}${again}${backLink()}`,
            );
      }
      case 'workOutUpgradeQuestions': {
        const asked = await questionsPage(service, actor);
        return asked === null
          ? failure(NOT_AN_ACTION)
          : page(
              'Answer the new version',
              `${pageHeading('Answer the new version', 'Nothing is live yet')}${asked}${backLink()}`,
            );
      }
      case 'proposeUpgradeAnswers': {
        const proposed = await proposedAnswersPage(
          service,
          submission.instead ?? '',
          button,
          actor,
        );
        return proposed === null
          ? failure(NOT_AN_ACTION)
          : page(
              'Answer the new version',
              `${pageHeading('Answer the new version', 'Nothing is live yet')}${proposed}${backLink()}`,
            );
      }
      case 'reviewUpgrade': {
        if (!service.prepareUpgrade || !service.approve)
          return failure(NOT_AN_ACTION);
        const ready = await service.prepareUpgrade(
          submission.patchId || undefined,
        );
        if (ready.status !== 'drafted')
          return failure(
            'message' in ready
              ? ready.message
              : 'The new version is live already.',
            'code' in ready ? ready.code : undefined,
          );
        return page(
          'The new version',
          `${pageHeading('The new version', 'Nothing is live yet')}${newVersion(ready.upgradeId, ready.renderedDiff, await versionFits(service, loadTargets, actor, ready.upgradeId))}${backLink()}`,
          'data-customize-result="drafted"',
        );
      }
      case 'approve': {
        if (!service.approve) return failure(NOT_AN_ACTION);
        const approved = await service.approve(
          String(submission.patchId),
          submission.reviewedDigest,
        );
        return page(
          'Approved',
          `${pageHeading('Approved', 'Approved — not live yet')}${diffBlock(approved.renderedDiff)}${seeDrawing(String(submission.patchId), approved.renderedDiff)}${seeRules(String(submission.patchId), approved.renderedDiff)}${approved.deferredStartsToDiscard ? `<p role="status">Activation would discard ${approved.deferredStartsToDiscard} waiting workflow ${approved.deferredStartsToDiscard === 1 ? 'start' : 'starts'} at the current count.</p>` : ''}${await invitationWarning(service, actor, 'publishing')}${await fits(String(submission.patchId))}${button('activate', 'Activate now', { patchId: String(submission.patchId) })}${backLink()}`,
        );
      }
      case 'activate': {
        if (!service.activate) return failure(NOT_AN_ACTION);
        activating.set(service, (activating.get(service) ?? 0) + 1);
        let live: ActivationOutcome;
        try {
          live = await service.activate(String(submission.patchId));
        } finally {
          const remaining = activating.get(service)! - 1;
          if (remaining) activating.set(service, remaining);
          else activating.delete(service);
        }
        return page(
          'Live',
          `${pageHeading('The change is live', 'Live')}<p>Every page shows it from now on. No restart was needed.</p>${(live.notes ?? []).map((note) => `<p>${escapeHtml(note)}</p>`).join('')}${await liveLinks(loadTargets)}${backLink()}`,
          'data-customize-result="activated"',
        );
      }
      case 'reverify':
      case 'revert':
        if (!service.recover) return failure(NOT_AN_ACTION);
        if (!submission.attemptId || !submission.fence)
          return failure(
            'Open Customize again to review the failed activation.',
          );
        await service.recover(submission.action, {
          attemptId: submission.attemptId,
          fence: submission.fence,
        });
        return page(
          'Activation recovered',
          `${pageHeading(submission.action === 'revert' ? 'Previous release restored and verified' : 'Activation verified')}<p>Inventory posting can resume.</p>${backLink()}`,
        );
      case 'rollback':
        if (!service.rollback) return failure(NOT_AN_ACTION);
        if (!submission.releaseId || !submission.fence)
          return failure(
            'Open Customize again to review the live release before rolling back.',
          );
        await service.rollback(submission.releaseId, submission.fence, actor);
        return page(
          'Rolled back',
          `${pageHeading('The change is rolled back', 'Rolled back')}<p>It is hidden again. Every record entered under it is kept and comes back if it is activated again.</p><p data-rollback-access>${escapeHtml(ROLLBACK_ACCESS_SENTENCE)}</p>${backLink()}`,
          'data-customize-result="rolledBack"',
        );
      default:
        return failure(NOT_AN_ACTION);
    }
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : null;
    // CUSTOMIZE-FORMS-2: a submission a schema refuses (a missing or
    // tampered choice) reaches the owner as a sentence, never raw JSON.
    if (
      submission?.action === 'draft' &&
      error instanceof Error &&
      error.name === 'ZodError'
    )
      return failure(
        'Some choices on that form are missing or were not offered. Open Customize again and choose from the lists.',
        code,
      );
    // STOP-1: with the refusal stands all that is in the way, each with its page.
    if (code === 'CUSTOMIZE_SETUP_FAULT' && submission?.patchId)
      return failure(
        setupStopWords.stopped,
        code,
        (await fits(submission.patchId)) ||
          (await versionFits(service, loadTargets, actor, submission.patchId)),
      );
    // STORAGE-DEADLOCK-1: the database cancelled this because another session
    // was using the same tables. Say what that means, never its own words.
    if (databaseConflict(error)) {
      const patchId = submission?.patchId;
      if (submission?.action === 'approve' && patchId)
        return failure(
          'The database was busy with something else at the same moment, so this change was not approved. Nothing was changed. Pressing Approve again is safe.',
          code,
          button('approve', 'Approve', {
            patchId,
            ...(submission.reviewedDigest && {
              reviewedDigest: submission.reviewedDigest,
            }),
          }),
        );
      if (submission?.action === 'activate' && patchId)
        return failure(
          'The database was busy with something else at the same moment, so this did not finish. Pressing Activate again is safe: it carries on from where it stopped, and does nothing more if the change is already live.',
          code,
          button('activate', 'Activate', { patchId }),
        );
      return failure(
        'The database was busy with something else at the same moment, so this did not finish. Open Customize again to see where it stands, then try again.',
        code,
      );
    }
    return failure(
      error instanceof Error ? error.message : String(error),
      code,
    );
  }
}

async function overview(
  service: CustomizeScreenService,
  loadTargets: LoadTargets,
  actor?: TrustedRequestContext,
): Promise<string> {
  const status = await service.status(actor);
  if (service.review)
    return signedInOverview(
      service,
      service.review,
      status,
      await loadTargets(),
    );
  if (status.failedActivation)
    return [
      pageHeading('Activation verification failed'),
      '<p>The previous verified release is still live. Inventory posting can resume once recovery succeeds.</p>',
      button('reverify', 'Retry verification', status.failedActivation),
      button(
        'revert',
        'Restore the previous verified release',
        status.failedActivation,
      ),
    ].join('');
  const targets = await loadTargets();
  const workflows = (await service.workflows?.(actor)) ?? [];
  const latest = status.activeChain.at(-1);
  const activeUpgrade = status.upgrades.find(
    (u) =>
      u.state === 'live' && u.candidateReleaseId === status.activeReleaseId,
  );
  const live = activeUpgrade
    ? `Platform upgrade ${activeUpgrade.upgradeId}`
    : latest
      ? describe(latest)
      : null;
  const rows = status.patches
    .slice()
    .reverse()
    .map((patch) => {
      const action =
        patch.state === 'drafted'
          ? patch.kind === 'saveWorkflow'
            ? button('reviewWorkflow', 'Review workflow', {
                patchId: patch.patchId,
              })
            : // BATCH-247 (247A review M1): every drafted set opens its review
              // page, the only place that lists all of its effects.
              (patch.kind === 'changeSet' || patch.reuse?.length) &&
                service.reviewChange
              ? button(
                  'reviewChange',
                  patch.reuse?.length ? 'Review sharing' : 'Review the set',
                  { patchId: patch.patchId },
                )
              : button('approve', 'Approve', { patchId: patch.patchId })
          : patch.state === 'approved'
            ? button('activate', 'Activate', { patchId: patch.patchId })
            : patch.state === 'live' && service.liveChange
              ? liveChangeLink(patch.patchId)
              : '';
      const rowsOf =
        patch.kind === 'saveLogicBlock' &&
        ['drafted', 'approved'].includes(patch.state) &&
        service.recordedQuery
          ? ` <a href="/?customize&amp;queryRows=${encodeURIComponent(patch.patchId)}">First rows, if it is a query</a>`
          : patch.kind === 'declareRowRule' &&
              ['drafted', 'approved'].includes(patch.state) &&
              service.draftedRules
            ? ` <a href="/?customize&amp;ruleRows=${encodeURIComponent(patch.patchId)}">What it would have done</a>`
            : '';
      return {
        attributes: `data-patch-id="${escapeHtml(patch.patchId)}" data-patch-state="${escapeHtml(patch.state)}"`,
        cells: [
          escapeHtml(describe(patch)) +
            (patch.reuse?.length
              ? `<ul data-customize-reuse-list>${describeReuseReport(
                  patch.reuse,
                )
                  .map((r) => `<li>${escapeHtml(r.heading)}</li>`)
                  .join('')}</ul>`
              : ''),
          // SOLE-OWNER-APPROVAL-1 (ruling 5): said in the history to everyone.
          stateLabel(patch.state) +
            answeredLabel(patch.answered) +
            (patch.ownApproval
              ? ' <span data-own-approval>· approved by its own author; nobody else checked it</span>'
              : '') +
            underWayList(patch.underWay),
          `<time datetime="${escapeHtml(patch.createdAt)}">${escapeHtml(displayInstant(patch.createdAt))}</time>`,
          action + rowsOf,
        ],
      };
    });
  // BANK-RULES-1: a company that came later has not been looked at yet.
  const rulesAlone =
    status.patches.some(
      ({ kind, state }) =>
        state === 'live' && ['declareRowRule', 'changeSet'].includes(kind),
    ) && (await service.draftedRules?.('live', actor));
  const groups = overviewGroups(service, targets);
  const starters = await service.starters?.(actor);
  return [
    pageHeading('Customize this application'),
    `<nav class="customize-index" aria-label="Customize sections"><ul>${groups.map(({ id, title }) => `<li><a href="#${id}">${title}</a></li>`).join('')}</ul></nav>`,
    `<section class="panel" data-customize-live><h2>What is live</h2>${
      live
        ? `<p>${String(status.activeChain.length)} change${status.activeChain.length === 1 ? '' : 's'} on top of the standard application. Latest: ${escapeHtml(live)}.</p>`
        : status.historyUnavailable
          ? '<p>The verified release is live. Its customization history is unavailable.</p>'
          : '<p>The standard application, with no customizations.</p>'
    }${status.rollbackAvailable ? (await invitationWarning(service, actor, 'rolling back')) + (status.rollbackHides ? `<p data-rollback-hides>${escapeHtml(status.rollbackHides)}</p>` : '') + underWayList(status.rollbackLeaves) + button('rollback', 'Roll back the latest change', { releaseId: status.activeReleaseId, fence: String(status.activeFence) }) : status.rollbackRefused ? `<p data-rollback-refused>${escapeHtml(status.rollbackRefused)}</p>` : ''}</section>`,
    workflows.length
      ? `<section data-customize-workflows class="panel"><h2>Live workflows</h2>${workflows.map(renderLiveWorkflow).join('')}</section>${workflowsOff(workflows)}`
      : '',
    await upgradePanel(service, status, button, keepsButtons(targets), actor),
    await versionLink(service, actor),
    `<section class="panel" data-customize-changes><h2>Changes</h2>${
      rows.length
        ? customizeTable(['Change', 'State', 'Drafted', ''], rows)
        : status.historyUnavailable
          ? '<p>Recorded changes are unavailable.</p>'
          : '<p>No changes yet.</p>'
    }${rulesAlone ? '<p data-rules-alone><a href="/?customize&amp;ruleRows=live">Look again at the rules for rows that may go by themselves</a>. A rule goes by itself only in a company for which this was shown.</p>' : ''}</section>`,
    starters ? starterSections(starters) : '',
    `<section class="customize-editors"><h2>Describe a change</h2>
    ${groups.map(({ id, title, content }) => `<section class="customize-group" id="${id}"><h3>${title}</h3>${content}</section>`).join('')}</section>`,
  ].join('');
}

/** BOOKS-PARTS-1: the change a new version waits for, filled in: the parts whose
 * buttons a page has, each on that page. */
interface PartsOffered {
  readonly enginePartOffers?: ServiceTargets['enginePartOffers'] | undefined;
}
const partsKept = (targets: PartsOffered) =>
  (targets.enginePartOffers ?? []).filter(({ keeps }) => keeps);
const keepsButtons = (targets: PartsOffered): string => {
  const kept = partsKept(targets);
  return kept.length
    ? `<form method="post" data-keep-buttons><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareEnginePart"><input type="hidden" name="keep" value="yes"><p>This adds, on the page where they stand today: ${escapeHtml(kept.map(({ label }) => label.replace(/ \(add it\)$/u, '')).join('; '))}. Until the new version is taken, each of them stands there twice: both do the same. It gives nobody a right, and nothing that is posted changes.</p><button class="primary-action">Keep these buttons</button></form>`
    : '';
};

function overviewGroups(
  service: CustomizeScreenService,
  targets: CustomizationTargets,
) {
  const mapLinks = (targets.maps ?? [])
    .map(
      (t) =>
        '<p><a href="/?customize=&amp;map=' +
        encodeURIComponent(t.frame.listSurfaceId) +
        '">Add Map view · ' +
        escapeHtml(t.listLabel) +
        '</a></p>',
    )
    .join('');
  const formArrangements = (targets.forms ?? [])
    .map(
      (form) =>
        `<form method="post"><fieldset class="panel"><legend>Show fields up front on ${escapeHtml(form.label)}</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="arrangeLayout"><input type="hidden" name="surface" value="${escapeHtml(form.surfaceId)}"><input type="hidden" name="formLayout" value="1">${form.fields.map((f) => `<label><input type="checkbox" name="front:${escapeHtml(f.fieldId)}"${f.upFront ? ' checked' : ''}> ${escapeHtml(f.label)}</label>`).join(' ')}<button class="primary-action">Draft form arrangement</button></fieldset></form>`,
    )
    .join('');
  return [
    { id: 'ask', title: 'Ask the assistant', content: askForm(service) },
    {
      id: 'record-types-fields',
      title: 'Record types and fields',
      content:
        recordTypeForm(targets) +
        bringInForm(service) +
        extendRecordTypeForm(targets) +
        moveKindForms(targets.moveKinds ?? []) +
        editStageForms(targets.editStages ?? []) +
        laterLinkForm(targets) +
        timeEntriesForm(targets) +
        lineTotalForm(targets) +
        showTotalForm(targets) +
        stageTotalPicker(targets) +
        lineHoursForm(targets) +
        timeTotalForm(targets) +
        madeTotalForm(targets) +
        bookedTimeForm(targets) +
        workLogForm(targets) +
        guardMoveForms(targets) +
        listedChangeKindForms(targets) +
        lineFillForm(targets) +
        lineStockForms(targets.lineStock ?? []) +
        lineStockEditForms(targets.lineStockEdits ?? []) +
        fieldForm(targets) +
        dateTimeFieldForm(targets) +
        addressFieldForm(targets) +
        choiceForm(targets),
    },
    {
      id: 'lists-views-boards',
      title: 'Lists, views and boards',
      content: [
        readyListOffers(targets),
        arrangePicker(targets),
        savedViewPicker(targets),
        drawingPicker(targets),
        collectionViewPicker(targets),
        mapLinks ? `<div class="panel">${mapLinks}</div>` : '',
      ].join(''),
    },
    {
      id: 'pages-buttons-calculations',
      title: 'Pages, buttons and calculations',
      content: [
        layoutPicker(targets.layouts ?? []),
        lookPicker(targets.presentation ?? []),
        formArrangements,
        mapPlacementForms(
          (targets.layouts ?? []).filter(({ closed }) => !closed),
        ),
        popupPicker(targets.popupActions ?? [], targets.tickedButtons ?? []),
        documentGenerationForms(targets.documentGenerations ?? []),
        pressUndoForms(targets.pressUndos ?? []),
        lineMoveForms(targets.lineMoves ?? []),
        lineBillingForm(billingOffers(targets)),
        wordedButtonForm(targets.wordedButtons ?? []),
        readyButtonForms(targets.readyButtons ?? []),
        conditionButtonForms(targets.conditionButtons ?? []),
        buttonAnswerForms(targets.answerButtons ?? []),
        buttonFilesForms(targets.fileButtons ?? []),
        billRuleForms(targets.billRules ?? []),
        stageBillForms(targets.stageBills ?? []),
        timeBillingForms(targets.timeBilling ?? []) +
          lineTimeNotBilled(targets),
        collectForms(targets.collect ?? []),
        bookingRoleForm(targets),
        bookingSlotTasksForms(targets.bookingSlotTasks ?? []),
        bookingSlotStockForms(targets.bookingSlotStock ?? []),
        bookingSlotPeriodForms(targets.bookingSlotPeriods ?? []),
        bookingSlotExchangeForms(targets.bookingSlotExchange ?? []),
        bookingSlotDatesForms(targets.bookingSlotDates ?? []),
        bookingSlotLateForms(targets.bookingSlotLate ?? []),
        bookingSlotCorrectionsForms(targets.bookingSlotCorrections ?? []),
        bookingSlotLossesForms(targets.bookingSlotLosses ?? []),
        lifecycleActionForms(targets.lifecycleActions ?? []),
        actionAskingForms(targets.lifecycleActions ?? []),
        bookingSlotPauseForms(targets.bookingSlotDownTime ?? []),
        bookingSlotKindForms(targets.bookingSlotKinds ?? []),
        bookingSlotStopForms(targets.bookingSlotChargeStop ?? []),
        bookingSlotMomentsForms(targets.bookingSlotMoments ?? []),
        bookingStatesForms(targets.bookingStates ?? []),
        resourceStatusForms(targets.bookingRules?.blocks ?? []),
        resourcePlanForms(targets.bookingRules?.blocks ?? []),
        metricPicker(targets),
        calculatedDisplaySelector(targets),
        formulaSelector(targets.validationTargets),
        ratioSelector(targets),
        logicBlockSelector(targets),
        structureSelector(targets),
      ].join(''),
    },
    {
      id: 'rules-permissions',
      title: 'Rules and permissions',
      content:
        validationSelector(targets) +
        linkedStepForms(targets.linkedSteps ?? []) +
        setFieldForms(targets.linkedSteps ?? []) +
        postForms(targets.linkedSteps ?? []) +
        linkedStepRemovalForms(targets.linkedStepRemovals ?? []) +
        openedRecordForms(targets.openedRecords ?? []) +
        openedRecordRemovalForms(targets.openedRecordRemovals ?? []) +
        unpostedActionsList(targets.unpostedActions ?? []) +
        postingRuleForms(targets.postingRuleForms ?? []) +
        permissionForm(targets),
    },
    {
      id: 'documents-reports',
      title: 'Documents and reports',
      content: [
        ratePlanForms(targets.ratePlanBindings),
        salesTaxForms(targets.salesTax ?? []),
        taxRulesForms(targets.taxRules ?? []),
        documentFieldForm(targets),
        signatureSlotForms(targets),
        consentChangeForms(targets),
        ...(targets.customerUploadTargets ?? []).map(customerUploadForm),
        documentTemplateSelector(targets.documentTemplateTargets ?? []),
        ...(targets.customerLinkTargets ?? []).map(
          (
            target,
            index,
          ) => `<form method="post"><fieldset class="panel"><legend>Share a published update</legend>
          <p>${escapeHtml(target.label)} · ${escapeHtml(target.publication)}</p><p>Shared with the recipient: company name, ${escapeHtml(target.fields.map((f) => f.label).join(', '))}.</p>
          <input type="hidden" name="kind" value="declareCustomerLink"><input type="hidden" name="action" value="draft">
          <input type="hidden" name="revisionId" value="${escapeHtml(target.revisionId)}">
          <label>Action label <input name="label" maxlength="80" required></label>
          <label>Named recipient <select name="contactRelationId">${options(target.recipients.map((r) => [r.relationId, r.label + ' · ' + r.relationId]))}</select></label>
          <label>Expires after (hours) <input name="maximumLifetimeHours" type="number" min="1" max="24" value="8" required></label>
          ${
            target.moves?.length
              ? `<p>To let the recipient approve or decline this exact version, choose both moves. Leave both empty to share it to read.</p>
          <label>Approve moves the record <select name="approveOperationId"><option value="">Read only</option>${options(target.moves.map((m) => [m.operationId, m.label + ' · ' + m.from + ' → ' + m.to]))}</select></label>
          <label>Decline moves the record <select name="declineOperationId"><option value="">Read only</option>${options(target.moves.map((m) => [m.operationId, m.label + ' · ' + m.from + ' → ' + m.to]))}</select></label>
          <label>Keep it open for days instead (1 to 14) <input name="maximumLifetimeDays" type="number" min="1" max="14" aria-describedby="link-days-${String(index)}"></label>
          <p id="link-days-${String(index)}">Leave it empty to use the hours above. These days are only for a link that asks to approve or decline. Any change published in Customize ends open links; they then stand under “Links to send again” on the list.</p>`
              : ''
          }
          <label>Keep it readable for days (1 to 90) <input name="readableDays" type="number" min="1" max="${String(CUSTOMER_LINK_READ_DAYS)}" aria-describedby="read-days-${String(index)}"></label>
          <p id="read-days-${String(index)}">Leave it empty and the link closes when its time above is over. With days, the recipient can still read the document as it was sent, counted from the day it is sent${target.moves?.length ? '; the time to approve or decline stays as above' : ''}. A change you publish ends it earlier; you can send it again. Not for a link that asks for a signature.</p>
          ${
            target.signatureSlots?.length
              ? `<label>Ask the recipient to sign <select name="signatureFieldId"><option value="">Do not ask for a signature</option>${options(target.signatureSlots.map((s) => [s.fieldId, s.label]))}</select></label>`
              : ''
          }
          <button>Review customer link</button></fieldset></form>`,
        ),
        ...(targets.templateBindings ?? []).map(bindingForm),
        reportPicker(targets),
      ].join(''),
    },
    {
      id: 'company-settings',
      title: 'Company settings',
      content:
        '<p class="panel"><a href="/?customize=address">Company address and map settings</a></p>' +
        listedChangeKindForms(targets, true) +
        timeRulesForm(targets),
    },
  ].filter(({ content }) => content);
}

function reportPicker(targets: CustomizationTargets): string {
  // A list whose records no report reads may still stand beside one that reads
  // what an engine lists.
  const lists = new Map(
    [...(targets.sourceReports?.hosts ?? []), ...(targets.reports ?? [])].map(
      (t) => [t.source.listSurfaceId as string, t.label],
    ),
  );
  return lists.size
    ? `<form method="get"><fieldset class="panel"><legend>Reports</legend><input type="hidden" name="customize" value=""><label>Record type <select name="report">${[...lists].map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('')}</select></label> <button class="primary-action">Add report</button></fieldset></form>`
    : '';
}

/** Said of an unknown action, and of one this server does not have. */
const NOT_AN_ACTION = 'That is not something this screen can do.';
const KIND_NOT_OPEN = 'This kind of change is not open here yet.';

/**
 * SIGNIN-PAGE-1: the editors reached by address, with the kind each drafts.
 * One that is not listed is not served in the signed-in server.
 */
const EDITOR_KINDS: Readonly<Record<string, string>> = Object.freeze({
  arrange: 'arrangeLayout',
  board: 'addBoardViewRevision',
  calculatedDisplay: 'addCalculatedDisplayField',
  calendar: 'addCalendarViewRevision',
  documentTemplate: 'addDocumentTemplateRevision',
  formula: 'addDerivedValue',
  layout: 'addLayoutRevision',
  looks: 'addPresentationRevision',
  map: 'addMapViewRevision',
  metric: 'addMetricCard',
  popup: 'addPopupActionRevision',
  report: 'addReportRevision',
  saveView: 'saveListView',
  stageTotal: 'addDerivedValue',
  timeline: 'addTimelineViewRevision',
  validation: 'addValidation',
});
/** What only refines an editor listed above. */
const EDITOR_DETAILS: ReadonlySet<string> = new Set([
  'button',
  'editBoard',
  'editCalendar',
  'editMap',
  'editReport',
  'editTimeline',
  'reads',
  'start',
  'revision',
]);

/** Why the address opens nothing here, or null when it may be opened. */
function closedEditor(
  params: URLSearchParams,
  kinds: readonly string[],
): string | null {
  for (const [name, value] of params) {
    if (name === 'customize' || EDITOR_DETAILS.has(name)) continue;
    // "Add view" sends its list and the view to add to it.
    const editor =
      name === 'viewType' ? value : name === 'viewList' ? undefined : name;
    if (editor === undefined) {
      if (params.has('viewType')) continue;
      return KIND_NOT_OPEN;
    }
    // PART-OPEN-1: a declarative form is named by the kind it drafts.
    if (editor === 'offer' && params.has('changeKind')) continue;
    const kind =
      editor === 'changeKind'
        ? Object.hasOwn(SIGNED_IN_FORMS, value)
          ? value
          : undefined
        : Object.hasOwn(EDITOR_KINDS, editor)
          ? EDITOR_KINDS[editor]!
          : undefined;
    if (!kind || !kinds.includes(kind)) return KIND_NOT_OPEN;
  }
  return null;
}

/**
 * SIGNIN-PAGE-1: the forms the signed-in page offers, by the kind each one
 * drafts. A kind without a row has no form here, open or not; opening one
 * adds its row with its accepted and its refused case.
 */
export const SIGNED_IN_FORMS: Readonly<
  Record<string, (targets: CustomizationTargets) => string>
> = Object.freeze({
  addField: (targets) =>
    targets.recordTypes.length
      ? addFieldForm(
          targets.recordTypes
            .map(
              (entity) =>
                `<option value="${escapeHtml(entity.entityId)}">${escapeHtml(entity.label)}</option>`,
            )
            .join(''),
          false,
          keptBackNote(targets),
        )
      : '',
  addMetricCard: metricPicker,
  addReportRevision: reportPicker,
  arrangeLayout: arrangePicker,
  // PART-OPEN-1: what a new version waits for stands first, filled in.
  declareEnginePart: (targets) =>
    (partsKept(targets).length
      ? `<section class="panel"><h3>Keep the buttons you have</h3>${keepsButtons(targets)}</section>`
      : '') +
    listedChangeKindForm(changeKindDescriptor('declareEnginePart')!, targets),
  // ARRANGE-MENU-1: one form for the whole menu.
  declareMenu: (targets) =>
    listedChangeKindForm(changeKindDescriptor('declareMenu')!, targets),
  // OPEN-MORE-1: other names, and words that mean the same.
  declareOtherNames: (targets) =>
    listedChangeKindForm(changeKindDescriptor('declareOtherNames')!, targets),
  declareLinkLater: (targets) =>
    listedChangeKindForm(changeKindDescriptor('declareLinkLater')!, targets),
  declareChangeHistory: (targets) =>
    listedChangeKindForm(
      changeKindDescriptor('declareChangeHistory')!,
      targets,
    ),
  // And a tree, with the one press that puts it on a page.
  declareRecordTree: (targets) =>
    listedChangeKindForm(changeKindDescriptor('declareRecordTree')!, targets) +
    treesOnPages(targets),
  saveListView: savedViewPicker,
  // OPEN-MORE-1: the plain things an application is made of, and what the
  // buttons for trips stand on.
  addRecordType: recordTypeForm,
  addLink: laterLinkForm,
  addDateTimeField: dateTimeFieldForm,
  addAddressField: addressFieldForm,
  declarePlacePlan: (targets) =>
    listedChangeKindForm(changeKindDescriptor('declarePlacePlan')!, targets),
  declareBookingSlot: bookingRoleForm,
  declareBookingSet: (targets) =>
    listedChangeKindForm(changeKindDescriptor('declareBookingSet')!, targets),
  // CALENDAR-SET-1: the acts of engines that open by a name of their own. Which
  // of them are open is asked where the forms are chosen, as for every row here.
  ...Object.fromEntries(
    ['setCalendar', 'fitIn', 'bookNewTimes', 'planDay'].map((act) => [
      act,
      ({ popupActions = [] }: CustomizationTargets) =>
        missingButtons(
          actsWithoutButton(popupActions).filter(
            ({ engine }) => engine?.kind === act,
          ),
        ),
    ]),
  ),
  // STOCK-REASON-1: two more acts, which may stand on any page, so each names them.
  addStock: ({ popupActions = [] }) =>
    missingButtons(onAnyPage(popupActions, 'addStock')),
  takeOffStock: ({ popupActions = [] }) =>
    missingButtons(onAnyPage(popupActions, 'takeOffStock')),
});

const NO_FORM_HERE =
  'There is no form for it on your Customize page: tell whoever runs your application.';
const unfollowed = (types: readonly ToldType[]): string =>
  types.length
    ? `<p data-cannot-follow="${String(types.length)}">${escapeHtml(SETUP_WORDS.cannotFollow(types, 6))}</p>`
    : '';

export function setupFindingsPanel(
  said: ToldSetUp | null,
  cured: (changes: readonly string[]) => FindingRow['page'],
  /** Of the live design alone, on a page of its own. */
  live = false,
  /** CURE-1: where fixes for a fault are looked for, by its key. */
  fixAt?: (fault: string) => string,
): string {
  if (!said) return '';
  const panel = (body: string) =>
    `<section class="panel" data-setup-findings="${said.state}"><h2>Does it fit together?</h2>${body}</section>`;
  if (said.state !== 'checked')
    return panel(
      `<p role="status">${(said.stops ? setupStopWords : SETUP_WORDS)[said.state]}</p>`,
    );
  const rows = (all: readonly ToldFault[]): FindingRow[] =>
    all.map(({ says, cure, changes, key }) => {
      const page = cured(changes);
      const fix = fixAt && { href: fixAt(key), label: 'Look for a fix' };
      return page
        ? { says, cure, page, fix }
        : { says, cure: `${cure} ${NO_FORM_HERE}`, fix };
    });
  const first = live ? said.stood : said.brings;
  const unknown = live ? said.couldNotFollow : said.cannotFollow;
  const kinds = (Object.keys(HINT_KINDS) as HintKind[]).flatMap((kind) => {
    const of = said.hints.filter((one) => one.kind === kind);
    return of.length ? [{ kind, of }] : [];
  });
  return panel(
    [
      said.stops
        ? `<p data-setup-stops="${String(live ? 0 : said.brings.length + said.stops.hidden)}">${live ? setupStopWords.noteLive : setupStopWords.note}</p>`
        : '<p>This is a warning, and it stops nothing. It is checked as if somebody works in every role.</p>',
      said.stops?.hidden
        ? `<p role="status">${setupStopWords.hidden(said.stops.hidden)}</p>`
        : '',
      first.length
        ? `<h3>${live ? 'What does not fit in what is live' : 'This change brings'}: ${String(first.length)}</h3>${findingsList(rows(first))}`
        : `<p role="status" data-nothing-found>${live ? '' : 'In what this change brings: '}${SETUP_WORDS.nothing}</p>`,
      unfollowed(unknown),
      kinds.length
        ? `<details data-setup-hints><summary>Good to know: ${String(said.hints.length)}</summary>${kinds
            .map(
              ({ kind, of }) =>
                `<h4>${escapeHtml(HINT_KINDS[kind].charAt(0).toUpperCase() + HINT_KINDS[kind].slice(1))}</h4>${findingsList(of)}`,
            )
            .join('')}</details>`
        : '',
      !live && (said.stood.length || said.couldNotFollow.length)
        ? `<details data-setup-stood="${String(said.stood.length)}"><summary>${said.stood.length ? `Stood already: ${String(said.stood.length)}` : 'What it could not follow before either'}</summary>${findingsList(rows(said.stood))}${unfollowed(said.couldNotFollow)}</details>`
        : '',
      said.leftOut
        ? `<p data-setup-left-out="${String(said.leftOut)}">${escapeHtml(SETUP_WORDS.leftOut(said.leftOut))}</p>`
        : '',
      live
        ? ''
        : `<p><a href="${escapeHtml(LIVE_SETUP)}">Everything of what is live, in one list</a></p>`,
    ].join(''),
  );
}

const CURES_SAID = Object.freeze({
  looking:
    'Fixes are being looked for. Each one is tried on a copy, so this can take a minute.',
  notLooked:
    'It could not be worked out whether there is a fix. That stops nothing.',
  busy: 'The server is busy with other changes just now. Look again in a minute.',
  gone: 'This is not found any more in what you were reading. What is live, or the change, is another by now.',
});

/** STOP-FIXES-1: what went in without being asked, in one line, and the way back. */
function smallFixesIn(went: readonly FoundCure[], sent: string): string {
  return `<section class="panel" data-small-fixes="${String(went.length)}"><p role="status">${went.length === 1 ? 'A small fix' : `${String(went.length)} small fixes`} went in with your change, without being asked: ${escapeHtml(went.map(({ says }) => says).join(' '))} Nothing is live yet.</p>${button('reviewChange', `Open your change without ${went.length === 1 ? 'it' : 'them'}`, { patchId: sent })}</section>`;
}

const cureTells = (
  [kind, title]: (typeof CURE_TELLS)[number],
  cure: FoundCure,
): string => {
  const all = cure.changes[kind];
  return all.length
    ? `<h4>${escapeHtml(title)}</h4><ul data-cure-tells="${kind}">${all
        .map(
          (one) =>
            `<li>${escapeHtml(kind === 'money' ? one : asSentence(one))}</li>`,
        )
        .join('')}</ul>`
    : '';
};

/** `press`: the form of one button, as the page around it draws them. */
export function curesPanel(
  said: ToldCures,
  asked: { readonly patchId: string | null; readonly fault: string },
  press: (fields: Readonly<Record<string, string>>) => string,
): string {
  const again = `<p><a href="${escapeHtml(curesAddress(asked.patchId, asked.fault))}">Look again</a></p>`;
  if (said.state !== 'found')
    return `<section class="panel" data-setup-cures="${said.state}"><p role="status">${CURES_SAID[said.state]}</p>${said.state === 'gone' ? '' : again}</section>`;
  const { fault, cures, cut } = said;
  const cureHtml = (cure: FoundCure) =>
    `<section class="panel" data-setup-cure="${cure.goes}"><h3>${escapeHtml(cure.says)}</h3>${CURE_TELLS.map((one) => cureTells(one, cure)).join('')}${
      asked.patchId === null
        ? ''
        : `<p data-cure-goes>${escapeHtml(CURE_GOES[cure.goes])}</p>`
    }<p data-cure-question><strong>${escapeHtml(cureQuestion(cure))}</strong></p>${press(
      { of: asked.patchId ?? LIVE_CURES, fault: asked.fault, cure: cure.id },
    )}</section>`;
  return `<section class="panel" data-setup-cures="found"><p>${escapeHtml(fault)}</p>${
    cures.length
      ? '<p>Each of these was tried on a copy, and the check found nothing new. None of them goes in by itself: a press writes a draft, which somebody reads and approves like any other change.</p>'
      : '<p role="status" data-no-cure>No fix is known for this.</p>'
  }${cut ? '<p data-cures-cut>There may be other ways, which are not shown here.</p>' : ''}</section>${cures.map(cureHtml).join('')}`;
}

/** GATE-1: the findings of a change, or of the live design, each with the part of
 * this very page where it is cured. */
async function setupFindingsOn(
  service: CustomizeScreenService,
  patchId: string | null,
  loadTargets: LoadTargets,
  actor?: TrustedRequestContext,
  /** STOP-1: of a new version of ours, which is no saved change. */
  version?: () => Promise<ToldSetUp | null>,
): Promise<string> {
  if (!service.setupFindings) return '';
  // A saved change stays saved, even when finding a link to a cure breaks.
  const unavailable = (state: 'notChecked' | 'notInTime') =>
    setupFindingsPanel({ state }, () => undefined, patchId === null);
  try {
    return (
      (await withinTime(SETUP_WAIT_MS, () =>
        warningAndLinks(service, patchId, loadTargets, actor, version),
      )) ?? unavailable('notInTime')
    );
  } catch (error) {
    // Error messages can name types that this person cannot see.
    console.error('SETUP_CHECK_FAILED', {
      error: error instanceof Error ? error.name : 'unknown',
    });
    return unavailable('notChecked');
  }
}

async function warningAndLinks(
  service: CustomizeScreenService,
  patchId: string | null,
  loadTargets: LoadTargets,
  actor?: TrustedRequestContext,
  version?: () => Promise<ToldSetUp | null>,
): Promise<string> {
  const said =
    (await (version?.() ?? service.setupFindings?.(patchId, actor))) ?? null;
  if (!said) return '';
  const offered = said.state === 'checked' ? await loadTargets() : null;
  const places = !offered
    ? []
    : service.review
      ? service.review.kinds.flatMap((kind) =>
          Object.hasOwn(SIGNED_IN_FORMS, kind)
            ? [
                {
                  id: 'customize-forms',
                  title: 'Describe a change',
                  content: SIGNED_IN_FORMS[kind]!(offered),
                },
              ]
            : [],
        )
      : overviewGroups(service, offered);
  return setupFindingsPanel(
    said,
    (changes) => pageOf(changes, places, EDITOR_KINDS),
    patchId === null,
    // A new version of ours is no change of theirs, so no fix goes into it.
    version
      ? undefined
      : service.setupCures && ((fault) => curesAddress(patchId, fault)),
  );
}

/** STOP-1: what a new version of ours brings that does not fit with what the company
 * has. Nothing at all while the switch is off. */
const versionFits = (
  service: CustomizeScreenService,
  loadTargets: LoadTargets,
  actor?: TrustedRequestContext,
  /** Absent: the one that waits. */
  upgradeId?: string,
): Promise<string> =>
  setupFindingsOn(
    service,
    '',
    loadTargets,
    actor,
    () =>
      service.versionFindings?.(actor, undefined, upgradeId) ??
      Promise.resolve(null),
  );
async function versionLink(
  service: CustomizeScreenService,
  actor?: TrustedRequestContext,
): Promise<string> {
  return (await service.versionWaits?.(actor))
    ? `<p data-version-setup><a href="${escapeHtml(VERSION_SETUP)}">${setupStopWords.version}</a></p>`
    : '';
}

/** What may follow a saved change: send it, or why it cannot be sent. */
function reviewOffer(offer: CustomizeReviewOffer | undefined): string {
  if (!offer) return '';
  return 'token' in offer
    ? button('sendReview', 'Send for review', { reviewToken: offer.token })
    : `<p data-review-withheld>${escapeHtml(offer.withheld)}</p>`;
}

function reviewRequests(
  requests: Awaited<ReturnType<CustomizeReview['requests']>>,
): string {
  if (requests && !requests.length) return '';
  return `<section class="panel" data-review-requests><h2>Your review requests</h2>${
    requests
      ? `<ul>${requests.map((one) => `<li data-review-request="${escapeHtml(one.status)}"><strong>${escapeHtml(one.label)}</strong>: ${escapeHtml(one.sentence)}</li>`).join('')}</ul>`
      : '<p>Your review requests could not be read just now.</p>'
  }</section>`;
}

/** ROAD-SIGNED-1: what one step back takes away, before anybody asks for it. */
function stepBackPanel(
  back: StepBackState | null,
  status: CustomizationStatus,
): string {
  const said = [
    back?.mine &&
      `<p data-step-back-mine="${escapeHtml(back.mine.status)}"><strong>Your request</strong>: ${escapeHtml(back.mine.sentence)}</p>${back.mine.open ? button('withdrawStepBack', 'Withdraw it', { requestId: back.mine.requestId }) : ''}`,
    !back
      ? '<p>Whether there is a step back could not be read just now.</p>'
      : back.asked
        ? back.asked.me
          ? ''
          : `<p data-step-back-asked>${escapeHtml(back.asked.name)} asked for one step back already. It is on Decisions, or goes live in a moment.</p>`
        : back.refused
          ? `<p data-step-back-refused>There is no step back now. ${escapeHtml(back.refused)}</p>`
          : back.offered
            ? `<p data-step-back-of>Takes back what went live last: ${
                back.version
                  ? 'the new version of the application'
                  : status.latest
                    ? escapeHtml(describe(status.latest))
                    : 'the latest change'
              }. The version before it is live again. What was typed under it is kept, and is there again when the same is added once more.</p>${
                status.rollbackHides
                  ? `<p data-rollback-hides>${escapeHtml(status.rollbackHides)}</p>`
                  : ''
              }${underWayList(status.rollbackLeaves)}<p>It is approved on Decisions, as every change is.</p>${button('askStepBack', 'Ask to go one step back', { releaseId: status.activeReleaseId, fence: String(status.activeFence) })}`
            : '',
  ]
    .filter(Boolean)
    .join('');
  return said
    ? `<section class="panel" data-step-back><h2>One step back</h2>${said}</section>`
    : '';
}

/**
 * SIGNIN-PAGE-1: the page a signed-in author opens. It shows their own saved
 * changes, their own requests and the forms of the kinds that are open;
 * approving and making live happen on Decisions and in the staff worker.
 */
async function signedInOverview(
  service: CustomizeScreenService,
  review: CustomizeReview,
  status: CustomizationStatus,
  targets: CustomizationTargets,
): Promise<string> {
  const rows = status.patches
    .slice()
    .reverse()
    .map((patch) => ({
      attributes: `data-patch-id="${escapeHtml(patch.patchId)}" data-patch-state="${escapeHtml(patch.state)}"`,
      cells: [
        escapeHtml(describe(patch)),
        {
          live: 'Live',
          approved: 'Approved, going live',
          drafted: 'Saved, not live',
          stale: 'Out of date. Draft it again',
        }[patch.state] + answeredLabel(patch.answered),
        `<time datetime="${escapeHtml(patch.createdAt)}">${escapeHtml(displayInstant(patch.createdAt))}</time>`,
        patch.state === 'drafted' && service.reviewChange
          ? button('reviewChange', 'Open', { patchId: patch.patchId })
          : '',
      ],
    }));
  const forms = review.kinds
    .filter((kind) => Object.hasOwn(SIGNED_IN_FORMS, kind))
    .map((kind) => SIGNED_IN_FORMS[kind]!(targets))
    .join('');
  const count = status.activeChain.length;
  return [
    pageHeading('Customize this application'),
    `<section class="panel" data-customize-live><h2>What is live</h2><p>${
      status.historyUnavailable
        ? 'The verified release is live. Its customization history is unavailable.'
        : count
          ? `${String(count)} change${count === 1 ? '' : 's'} on top of the standard application.`
          : 'The standard application, with no customizations.'
    }</p></section>`,
    `<p class="panel" data-stock-settings>${STOCK_SETTINGS_LINKS}</p>`,
    await signedUpgradePanel(
      service.upgradeAnswers,
      status.upgradeStands,
      forms.includes('data-keep-buttons'),
      button,
    ),
    await versionLink(service),
    service.stepBack
      ? stepBackPanel(await service.stepBack.state(), status)
      : '',
    reviewRequests(await review.requests()),
    `<section class="panel" data-customize-changes><h2>Your changes</h2>${
      rows.length
        ? customizeTable(['Change', 'State', 'Saved', ''], rows)
        : '<p>You have saved no changes yet.</p>'
    }</section>`,
    `<section class="customize-editors" id="customize-forms"><h2>Describe a change</h2><p>A saved change goes live only after it is sent for review and approved. Record types with lines, staff roles and approvals have their own forms: open a record and choose Customize.</p>${askForm(service)}${forms}</section>`,
  ].join('');
}

/** SIGNIN-PAGE-1: a signed-in person who may not author changes. */
export function renderCustomizeUnavailable(
  stylesheetHref: string,
): CustomizeScreenResponse {
  return renderPage(
    stylesheetHref,
    'Customize',
    pageHeading('Customize is not available to you') +
      '<p data-customize-refusal="CUSTOMIZE_AUTHOR_REQUIRED">Only a person who may change this application can open this page. Ask the owner.</p>',
    'data-customize-result="refused"',
    403,
  );
}

/** CODE-FLOW-1: the cards above are read only; what takes one off is here. */
const workflowsOff = (workflows: readonly LiveWorkflow[]): string =>
  `<section data-customize-workflows-off class="panel"><h2>Take a workflow off</h2><p class="hint">Nothing starts it any more. What it did stays, and you read the change before it goes live. “Propose what it states” drafts it as it is, with what it fills in and waits for written beside it; from then on the system holds it to that.</p>${customizeTable(
    ['Workflow', ''],
    workflows.map(({ workflowId, grants }) => ({
      cells: [
        escapeHtml(workflowId.replaceAll('-', ' ')),
        `${grants.states ? '' : `<form method="post"><button class="secondary-action" name="stateWorkflow" value="${escapeHtml(workflowId)}">Propose what it states</button></form> `}<form method="post"><button class="secondary-action" name="takeOff" value="${escapeHtml(workflowId)}">Take it off</button></form>`,
      ],
    })),
  )}</section>`;

function renderLiveWorkflow(workflow: LiveWorkflow): string {
  const { trigger } = workflow;
  const { operations, queries, proposes = [], reads = [] } = workflow.grants;
  const describe = (id: string) =>
    id.slice(id.lastIndexOf('.') + 1).replaceAll('_', ' ');
  const actions = [
    ...operations.map((id) => `use the ${describe(id)} action`),
    ...[...queries, ...reads].map((id) => `read ${describe(id)}`),
    ...proposes.map((id) => `ask a person to do ${describe(id)}`),
  ];
  const summary = workflow.idle
    ? 'Nothing starts this workflow any more. Make one that starts on one of your own record types.'
    : actions.length
      ? `When ${trigger.toLowerCase()}, this workflow may ${new Intl.ListFormat('en').format(actions)}.`
      : `This workflow starts when ${trigger.toLowerCase()}.`;
  const grant = (label: string, ids: readonly string[]) =>
    `<dt>${label}</dt><dd>${ids.length ? ids.map((id) => `<code>${escapeHtml(id)}</code>`).join('<br>') : 'None'}</dd>`;
  return `<article><h3>${escapeHtml(describe(workflow.workflowId))}</h3>${workflow.rests ? `<p data-workflow-rests><strong>It rests: nothing starts it.</strong> ${escapeHtml(workflow.rests)}</p>` : `<p>${escapeHtml(summary)}</p>`}
    <dl><dt>Trigger</dt><dd>${escapeHtml(trigger)}</dd>
    ${grant('Query grants', queries)}${grant('Operation grants', operations)}${proposes.length ? grant('May propose', proposes) : ''}${reads.length ? grant('Reads of the system', reads) : ''}</dl>
    ${workflow.picture ? `<details><summary>View it as a picture</summary>${workflowPictureHtml(workflow.picture)}</details>` : ''}<details><summary>View code</summary><pre class="workflow-plan-input"><code>${escapeHtml(workflow.body)}</code></pre></details>
  </article>`;
}

function askForm(service: CustomizeScreenService): string {
  if (!service.draftFromRequest) return '';
  const note = service.review?.describeNote;
  return `<form method="post" data-customize-form="ask"><fieldset class="panel"><legend>Ask in plain English</legend>${note ? `<p class="hint" data-customize-describe-note>${escapeHtml(note)}</p>` : ''}<label>What should change?<textarea name="request" rows="3" cols="60" required placeholder="Add an Equipment record with name, serial number, purchase date and a status"></textarea></label><input type="hidden" name="action" value="ask"><p><button class="primary-action" type="submit">Draft it</button></p></fieldset></form>`;
}

function uniqueSelect(
  name: string,
  label: string,
  allowParent: boolean,
): string {
  return `<select name="${name}" aria-label="${label}"><option value="">Allow duplicates</option><option value="everywhere">Across all companies</option><option value="company">Within each company</option>${allowParent ? '<option value="parent">Within each parent record</option>' : ''}</select>`;
}

/**
 * EXT-FIELDS-1: what a decimal, quantity or money field also names. One
 * currency for every record is a code; otherwise each record's own currency
 * field, by its name.
 */
function measureInputs(key: string, field: string): string {
  const codes = FIXED_MONEY_CURRENCIES.map(
    (code) => `<option value="${code}">Always ${code}</option>`,
  ).join('');
  return `<input name="${key}_scale" type="number" min="0" max="${String(LOGICAL_DECIMAL_MAXIMUM_SCALE)}" aria-label="${field} decimal places" placeholder="Decimal places"> <input name="${key}_unit" aria-label="${field} unit" placeholder="Unit, e.g. kg"> <select name="${key}_currency" aria-label="${field} currency"><option value="">Currency for money</option>${codes}<option value="stored">The record's own currency field</option></select> <input name="${key}_currencyField" aria-label="${field} currency field" placeholder="Name of that currency field">`;
}

/** The typed measure of a submitted field; the change's schema checks it. */
function submittedMeasure(
  form: CustomizeScreenSubmission,
  key: string,
  type: string,
): Record<string, unknown> {
  const entered = (name: string) => String(form[`${key}_${name}`] ?? '').trim();
  const scale = entered('scale');
  const currency = entered('currency');
  return {
    ...((type === 'decimal' || type === 'quantity') && scale
      ? { scale: Number(scale) }
      : {}),
    ...(type === 'quantity' && entered('unit')
      ? { unit: entered('unit') }
      : {}),
    ...(type === 'money' && currency
      ? {
          currency:
            currency === 'stored'
              ? { kind: 'stored', fieldLabel: entered('currencyField') }
              : { kind: 'fixed', code: currency },
        }
      : {}),
  };
}

function fieldRows(mode: 'record' | 'line' | 'additional'): string {
  const prefix = mode === 'line' ? 'line' : 'field';
  const offset = mode === 'additional' ? 1 : 0;
  const rows = Array.from({ length: FIELD_ROWS - offset }, (_, index) => {
    const n = String(index + 1 + offset);
    const first = mode === 'record' && index === 0;
    return {
      cells: [
        `<input name="${prefix}_${n}_label" aria-label="Field ${n} name"${first ? ' required value="Name"' : ''}>`,
        typeSelect(`${prefix}_${n}_type`, `Field ${n} type`, first),
        `<input type="checkbox" name="${prefix}_${n}_required" aria-label="Field ${n} required"${first ? ' checked disabled' : ''}>`,
        `<input name="${prefix}_${n}_options" aria-label="Field ${n} choices" placeholder="For a choice, enter comma-separated options">`,
        uniqueSelect(
          `${prefix}_${n}_unique`,
          `Field ${n} uniqueness`,
          mode !== 'record',
        ),
        first ? '' : measureInputs(`${prefix}_${n}`, `Field ${n}`),
      ],
    };
  });
  return customizeTable(
    ['Field', 'Type', 'Required', 'Choices', 'Unique value', 'Number details'],
    rows,
  );
}

function recordTypeForm(targets: CustomizationTargets): string {
  return `<form method="post" data-customize-form="addRecordType"><fieldset class="panel"><legend>A new record type</legend><label>Name of the record type <input name="label" required placeholder="Work orders"></label><label>What one of them is called (optional) <input name="one" maxlength="80" placeholder="Work order"></label><label>Ownership <select name="companyOwnership"><option value="">Shared across companies</option><option value="entityOwned">Each record belongs to one company</option></select></label>${fieldRows('record')}<p>The first field names each record. Leave unused rows empty.</p>${recordTypeDetails(targets.linkTargets ?? [])}<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addRecordType"><p><button class="primary-action" type="submit">Draft this record type</button></p></fieldset></form>`;
}

function extendRecordTypeForm(targets: CustomizationTargets): string {
  const options = targets.recordTypes
    .filter((entity) => entity.tenantAuthored)
    .map(
      (entity) =>
        `<option value="${escapeHtml(entity.entityId)}">${escapeHtml(entity.label)}</option>`,
    )
    .join('');
  if (!options) return '';
  return `<form method="post" data-customize-form="extendRecordType"><fieldset class="panel"><legend>Lines and actions</legend><label>Record type <select name="entity" required>${options}</select></label>${recordTypeDetails()}<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="extendRecordType"><button class="primary-action">Draft changes</button></fieldset></form>`;
}

/**
 * MOVE-KIND-1: "What a move means", one form per record type you built that
 * has a lifecycle: a box per move, ticked when the move cancels the record.
 * A label that reads like a cancellation is suggested, never ticked for
 * the owner. The change is reviewed like any other.
 */
export function moveKindForms(targets: readonly MoveKindTarget[]): string {
  return targets
    .map(
      (t) =>
        `<form method="post" data-customize-form="declareMoveKinds"><fieldset class="panel"><legend>What ${escapeHtml(t.label)} moves mean</legend><p>${escapeHtml(MOVE_KIND_SENTENCES.cancels)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareMoveKinds"><input type="hidden" name="entity" value="${escapeHtml(t.entity)}">${t.moves
          .map(
            (m) =>
              `${m.cancels ? `<input type="hidden" name="shown:${escapeHtml(m.label)}" value="1">` : ''}<label><input type="checkbox" name="cancels:${escapeHtml(m.label)}" value="1"${m.cancels ? ' checked' : ''}> ${escapeHtml(m.label)} (${escapeHtml(m.from)} to ${escapeHtml(m.to)}) cancels the record</label>${m.suggested ? `<p class="hint" data-move-suggest>${escapeHtml(MOVE_KIND_SENTENCES.suggest(m.label))}</p>` : ''}`,
          )
          .join(
            '',
          )}<button class="primary-action">Review what the moves mean</button></fieldset></form>`,
    )
    .join('');
}

/** GREEN-TAG-1: "Where it can be edited", one form per record type. */
export function editStageForms(targets: readonly EditStageTarget[]): string {
  return targets
    .map(
      (t) =>
        `<form method="post" data-customize-form="openEditStages"><fieldset class="panel"><legend>Where ${escapeHtml(t.label)} can be edited</legend><p>It can be edited while it is ${escapeHtml(t.open.join(' or '))}. Tick each further stage in which it and its lines may be edited.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="openEditStages"><input type="hidden" name="entity" value="${escapeHtml(t.entity)}">${t.stages
          .map(
            (stage) =>
              `<label><input type="checkbox" name="edit:${escapeHtml(stage)}" value="1"> ${escapeHtml(stage)}</label>`,
          )
          .join(
            '',
          )}<button class="primary-action">Review where it can be edited</button></fieldset></form>`,
    )
    .join('');
}

/** The stages ticked on a submitted "Where it can be edited" form. */
export const editStagesSubmission = (
  form: CustomizeScreenSubmission,
): string[] =>
  Object.keys(form)
    .filter(
      (key) =>
        key.startsWith('edit:') && ['1', 'on'].includes(String(form[key])),
    )
    .map((key) => key.slice('edit:'.length));

/** The ticked "cancels" boxes of a submitted "What a move means" form. */
export function moveKindSubmission(form: CustomizeScreenSubmission): {
  entity: string;
  cancelling: string[];
  shownTicked: string[];
} {
  const ticked = (prefix: string) =>
    Object.keys(form)
      .filter(
        (key) =>
          key.startsWith(prefix) && ['1', 'on'].includes(String(form[key])),
      )
      .map((key) => key.slice(prefix.length));
  // Review L3: the boxes ticked when the form was shown (hidden fields), so
  // a form opened before another change only sends what the owner changed.
  return {
    entity: String(form.entity ?? ''),
    cancelling: ticked('cancels:'),
    shownTicked: ticked('shown:'),
  };
}

function recordTypeDetails(
  linkTargets?: CustomizationTargets['linkTargets'],
): string {
  const linkOptions = (linkTargets ?? [])
    .map(
      (target) =>
        `<option value="${escapeHtml(target.entityId)}">${escapeHtml(target.label)}${target.companyOwned ? ' (company owned)' : ''}</option>`,
    )
    .join('');
  const links = Array.from({ length: 4 }, (_, index) => {
    const n = index + 1;
    return `<div><label>Link ${n} name <input name="link_${n}_label"></label><label>Target <select name="link_${n}_target"><option value="">Choose a record type</option>${linkOptions}</select></label><label>Customer link recipient <select name="link_${n}_recipientScope"><option value="">No</option><option value="tenantShared">Shared contact</option><option value="entityOwned">Company contact</option></select></label>${linkTargets ? `<label><input type="checkbox" name="link_${n}_required"> Link ${n} is required</label>` : ''}</div>`;
  }).join('');
  const states = Array.from({ length: 8 }, (_, index) => {
    const n = index + 1;
    return `<div><label>State ${n} name <input name="state_${n}_label"></label><label>Meaning <select name="state_${n}_role"><option value="">Neutral</option><option value="inProgress">In progress</option><option value="success">Success</option><option value="attention">Needs attention</option><option value="blocked">Blocked</option></select></label><label><input type="checkbox" name="state_${n}_locked" value="1"> ${escapeHtml(LOCKED_STAGE_LABEL)}</label></div>`;
  }).join('');
  const actions = Array.from({ length: 12 }, (_, index) => {
    const n = index + 1;
    return `<div><label>Action ${n} name <input name="transition_${n}_label"></label><label>From <input name="transition_${n}_from"></label><label>To <input name="transition_${n}_to"></label><label><input type="checkbox" name="transition_${n}_cancels" value="1"> This move cancels the record</label></div>`;
  }).join('');
  return `<details><summary>Line table</summary><p class="hint" data-phase-as-record>Lines cannot have their own lines. Work with its own stages, people, hours or materials (phases, visits, tasks) is its own record type: add it with this form and give it a link to its parent (Project), then put its materials here as its line table.</p><label>Table name <input name="lines_label"></label>${linkTargets ? '<label>Price lines from the catalog <input name="priced_quantity" placeholder="Quantity label, e.g. Hours" maxlength="80"></label><p>For a company-owned record, enter a quantity label to add customer and item pickers, currency, pricing date and automatic unit prices. Customer, currency and pricing date stay fixed after saving. Leave blank for ordinary lines.</p>' : ''}${fieldRows('line')}</details>${linkTargets?.length ? `<details><summary>Links</summary>${links}</details>` : ''}<details><summary>States and actions</summary><label>Initial state <input name="initial"></label>${states}<p class="hint" data-locked-stage>${escapeHtml(LOCKED_STAGE_HINT)}</p><p class="hint" data-move-cancels>${escapeHtml(MOVE_KIND_SENTENCES.cancels)} Tick it only when the move really means that; an action named Cancel, Void, Withdraw or Abandon is not marked for you, and the review suggests it.</p>${actions}</details>`;
}

function journalCostObjectForms(targets: CustomizationTargets): string {
  const choices = (targets.linkTargets ?? [])
    .filter((t) => t.companyOwned)
    .map(
      (t) =>
        `<option value="${escapeHtml(t.entityId)}">${escapeHtml(t.label)}</option>`,
    )
    .join('');
  if (!choices) return '';
  return (targets.journalCostObjectTargets ?? [])
    .map(
      (t) =>
        `<form method="post" data-customize-form="declareJournalCostObject"><fieldset class="panel"><legend>Cost object for ${escapeHtml(t.label)}</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareJournalCostObject"><input type="hidden" name="operationId" value="${escapeHtml(t.operationId)}"><label>Record type<select name="entityId">${choices}</select></label><label>Apply to<select name="scope"><option value="line">Each journal line</option><option value="header">The whole journal</option></select></label><button class="primary-action">Review journal link</button></fieldset></form>`,
    )
    .join('');
}

/** COST-MANY-1: a record type that collects costs beside the others. */
function costObjectForm(targets: CustomizationTargets): string {
  if (!targets.costObjectTargets?.length) return '';
  const choices = targets.costObjectTargets
    .map(
      (t) =>
        `<option value="${escapeHtml(t.entityId)}">${escapeHtml(t.label)}</option>`,
    )
    .join('');
  return `<form method="post" data-customize-form="collectCosts"><fieldset class="panel"><legend>Costs on a record type</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareJournalCostObject"><label>Record type<select name="entityId">${choices}</select></label><p>Each of its records then shows its own profit and loss. A cost belongs to one record only. Manual journal lines keep naming the record type they name now.</p><p><strong>This change alone cannot be sent for review today,</strong> because it stores nothing new. It can be sent in one change with an invoice for the lines of the same record type (under “Add to” that type, where its lines take stock with cost), or with a new record type. For a record type without lines, ask us to set it up.</p><button class="primary-action">Review costs</button></fieldset></form>`;
}

function postingForms(targets: CustomizationTargets): string {
  return (targets.postingTargets ?? [])
    .map((t) => {
      const roleOptions = t.roleIds
        .map(
          (id) =>
            `<option value="${escapeHtml(id)}">${escapeHtml(postingRoleLabel(id))}</option>`,
        )
        .join('');
      const choices =
        t.lined && t.roleIds.length > 1
          ? `<label><input type="checkbox" name="lineChoosesAccount"> Each line chooses its role</label><fieldset><legend>Additional roles available to lines</legend>${t.roleIds.map((id) => `<label><input type="checkbox" name="role:${escapeHtml(id)}">${escapeHtml(postingRoleLabel(id))}</label>`).join('')}</fieldset>`
          : '';
      // JOB-PROFITABILITY-2: record each line against the job it links to.
      const links = t.costObjectLinks?.length
        ? `<label>Record each line against<select name="costObjectLink"><option value="">Nothing</option>${t.costObjectLinks.map((l) => `<option value="${escapeHtml(l.relationId)}">${escapeHtml(l.label)}</option>`).join('')}</select></label>`
        : '';
      // DEFERRED-REVENUE-1: lines earned over time post to deferred revenue.
      const recognition = t.recognizable
        ? `<label>Recognize lines over time<select name="recognizeOverTime"><option value="">No, at issue</option><option value="endDate">Yes, between a start date and an end date</option><option value="periods">Yes, for a number of months after a start date</option></select></label>`
        : t.spreadable
          ? `<label>Costs paid for several months<select name="spreadCosts"><option value="">Book each line at once</option>${COST_HOLDING_ROLES.toReversed()
              .map(
                (id) =>
                  `<option value="${escapeHtml(id)}">Wait in ${escapeHtml(postingRoleLabel(id))}, then book an equal share each month</option>`,
              )
              .join('')}</select></label>`
          : t.creditLinks?.length
            ? `<label>Reduce a deferred invoice's revenue still to be recognized through<select name="creditsInvoiceRelationId"><option value="">No</option>${t.creditLinks.map((link) => `<option value="${escapeHtml(link.relationId)}">${escapeHtml(link.label)}</option>`).join('')}</select></label>`
            : '';
      return `<form method="post" data-customize-form="declareOpenItemPosting"><fieldset class="panel"><legend>Issue posting for ${escapeHtml(t.label)}</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareOpenItemPosting"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><label>Default counter role<select name="defaultRoleId">${roleOptions}</select></label>${choices}${links}${recognition}${t.lined ? '<label><input type="checkbox" name="lineAccounts"> Each line may say which account it goes to</label>' : ''}<button class="primary-action">Review posting rule</button></fieldset></form>`;
    })
    .join('');
}
/** BILL-ACCOUNT-1: the same for a type that posts already. */
function lineAccountForms(targets: CustomizationTargets): string {
  return (targets.lineAccountTargets ?? [])
    .map(
      (t) =>
        `<form method="post" data-customize-form="lineAccounts"><fieldset class="panel"><legend>The account of each line of ${escapeHtml(t.label)}</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareOpenItemPosting"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><input type="hidden" name="defaultRoleId" value="${escapeHtml(t.defaultRoleId)}">${t.chosen ? '<input type="hidden" name="lineChoosesAccount" value="on">' : ''}${t.roleIds.map((id) => `<input type="hidden" name="role:${escapeHtml(id)}" value="on">`).join('')}<input type="hidden" name="lineAccounts" value="on"><p>Its lines get an “Account number”. Where the company keeps several accounts of one kind, such as Rent beside Operating expenses, a person picks there which one the line goes to. To fill it in from the supplier or the item, use “What a field starts as” afterwards.</p><button class="primary-action">Review the account of each line</button></fieldset></form>`,
    )
    .join('');
}
function fieldForm(targets: CustomizationTargets): string {
  const options = targets.recordTypes
    .map(
      (entity) =>
        `<option value="${escapeHtml(entity.entityId)}">${escapeHtml(entity.label)}</option>`,
    )
    .join('');
  return (
    journalCostObjectForms(targets) +
    costObjectForm(targets) +
    postingForms(targets) +
    lineAccountForms(targets) +
    addFieldForm(options, true, keptBackNote(targets))
  );
}

/** COST-LATER-1: why a field of today keeps back what is typed into it. */
function keptBackNote({
  keptBack = [],
  recordTypes,
}: CustomizationTargets): string {
  const lines = keptBack.map(({ entityId, label, by, until }) => {
    const type = recordTypes.find((one) => one.entityId === entityId)?.label;
    return `“${label}”${type ? ` of ${type}` : ''}: ${by} copied an amount into it${until ? ` until ${displayInstant(until)}` : ''}. What stands in it, and what is typed into it by hand, is still shown only to people who may see that amount. For an amount that others may see too, add a new field.`;
  });
  return lines.length
    ? `<ul class="hint" data-kept-back>${lines.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul>`
    : '';
}

/** `several` is false where the rows of one form cannot go in one change. */
function addFieldForm(options: string, several = true, note = ''): string {
  return (
    `<form method="post" data-customize-form="addField"><fieldset class="panel"><legend>Add fields</legend><label>On <select name="entity" required>${options}</select></label> <label>Field name <input name="field_1_label" required></label> <label>Type ${typeSelect('field_1_type', 'Field type', false)}</label> <label>Unique value ${uniqueSelect('field_1_unique', 'Field uniqueness', true)}</label> <label>Choices <input name="field_1_options" placeholder="for a choice: Yes, No"></label> <fieldset><legend>For a decimal, quantity or money field</legend>${measureInputs('field_1', 'Field')}</fieldset>` +
    // The field picker's "Pick from" label sits on its own line: the web
    // layer's no-SQL scan reads a <select> and a later "from" on one line as SQL.
    ` <label>Pick from <select name="field_1_pickFrom"><option value="">(typed text)</option>${options}</select></label><p class="hint">For a text field on a record type that is entered with its lines in one document, where the text holds another record, such as a supplier: people choose that record by name.</p> <label><input type="checkbox" name="field_1_required"> Required (record types added here only)</label>` +
    // On a line of its own: the no-SQL scan reads a <select> and a later
    // "from" on one line as SQL.
    `<p class="hint">Who sees it: everybody who may open the record. A customer, an item and a location are read in every company. Money you add to one of these three is shown only to people who may read price lists, with what formulas and totals work out from it and what a button copies onto a record of yours. Invoices and orders show their prices to whoever may open them, and a value that a calculation of your own writes is shown to whoever opens that record. Use Money, not a decimal number, for a price.</p>` +
    note +
    `${several ? `<details><summary>Add more fields to this record type</summary><p class="hint">Review and activate all the fields together. Leave unused rows blank.</p>${fieldRows('additional')}</details>` : ''}<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addField"><p><button class="primary-action" type="submit">Draft fields</button></p></fieldset></form>`
  );
}

function mapPlacementForms(layouts: readonly LayoutTarget[]) {
  return layouts
    .filter((l) => l.body.mode === 'detail')
    .flatMap((l) => {
      const fields = l.body.sections
        .flatMap((s) => s.fields)
        .filter((f) => f.bindingType === 'query:addressFieldType');
      if (!fields.length) return [];
      return [
        `<form method="post"><fieldset class="panel"><legend>Map on ${escapeHtml(l.label)}</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addMapPlacement"><input type="hidden" name="surface" value="${escapeHtml(l.body.surfaceId)}"><label>Address<select name="fieldId">${fields.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.label.text)}</option>`).join('')}</select></label><label>Record section<select name="sectionId">${l.body.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label.text)}</option>`).join('')}</select></label><button class="primary-action">Draft map placement</button></fieldset></form>`,
      ];
    })
    .join('');
}

/** ADR-0087: a date-time field on a tenant record type, with its zone source. */
function dateTimeFieldForm(targets: CustomizationTargets): string {
  const tenantTypes = targets.recordTypes
    .filter((e) => e.entityId.includes(':entity.custom_'))
    .map(
      (e) =>
        `<option value="${escapeHtml(e.entityId)}">${escapeHtml(e.label)}</option>`,
    )
    .join('');
  return tenantTypes
    ? `<form method="post" data-customize-form="addDateTimeField"><fieldset class="panel"><legend>New date and time field</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addDateTimeField"><label>Record type<select required name="entity">${tenantTypes}</select></label><label>Field name<input name="label" required maxlength="80"></label><label>Time zone<select name="zoneSource"><option value="perRecordIana">Chosen on each record</option><option value="companyBusinessCalendar">Company business calendar</option></select></label><label><input type="checkbox" name="required"> Required</label><button class="primary-action">Draft date and time field</button></fieldset></form>`
    : '';
}
function addressFieldForm(targets: CustomizationTargets): string {
  const entities = targets.recordTypes
    .map(
      (e) =>
        `<option value="${escapeHtml(e.entityId)}">${escapeHtml(e.label)}</option>`,
    )
    .join('');
  return `<form method="post"><fieldset class="panel"><legend>New address field</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addAddressField"><label>Record type<select required name="entity">${entities}</select></label><label>Field name<input name="label" required maxlength="80"></label><label><input type="checkbox" name="required"> Required</label><button class="primary-action">Draft address field</button></fieldset></form>`;
}

/**
 * SIGN-SLOT-CUSTOMIZE §5.4 (A5): any activation ends every live sign
 * invitation, whatever the change is, so publish and Roll back say so.
 */
export function invitationWarningText(
  count: number | null,
  verb: 'publishing' | 'rolling back',
): string {
  if (count === 0) return '';
  if (count === null)
    return `Signature invitations waiting for a contact, if any, end when ${verb === 'publishing' ? 'this is published' : 'you roll back'}; staff will then need to request those signatures again.`;
  return `${String(count)} signature ${count === 1 ? 'invitation is' : 'invitations are'} waiting for a contact; ${verb} ends ${count === 1 ? 'it' : 'them'}, and staff will need to request ${count === 1 ? 'that signature' : 'those signatures'} again.`;
}

async function invitationWarning(
  service: CustomizeScreenService,
  actor: TrustedRequestContext | undefined,
  verb: 'publishing' | 'rolling back',
): Promise<string> {
  const said: string[] = [];
  if (service.liveSignInvitationCount)
    said.push(
      invitationWarningText(
        await service.liveSignInvitationCount(actor).catch(() => null),
        verb,
      ),
    );
  if (service.openCustomerLinks)
    said.push(
      customerLinksEndSentence(
        await service.openCustomerLinks(actor).catch(() => null),
      ),
    );
  return said
    .filter(Boolean)
    .map((text) => `<p role="status">${escapeHtml(text)}</p>`)
    .join('');
}

/**
 * SIGN-SLOT-CUSTOMIZE S3 (§5.1): Ask a contact to sign. One form per record
 * type a published slot can be signed on; it drafts the slot and its sign
 * link together. The consent revision is the server's, never typed here.
 */
export function signatureSlotForms(targets: CustomizationTargets): string {
  const list = targets.signatureTargets ?? [];
  if (!list.length)
    return targets.documentTargets?.length
      ? '<section class="panel"><h2>Ask a contact to sign</h2><p>Signing needs a record type with a document template and a link to a contact. Add a document template first.</p></section>'
      : '';
  const option = (value: string, label: string, chosen = false) =>
    `<option value="${escapeHtml(value)}"${chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  // Fix round 1 F1, P3, P4: with more than one document or contact link
  // nothing is preselected (the empty choice is refused by the draft, never
  // guessed); each contact link is named by its own label; the language and
  // the link name default on the server from the chosen document and the
  // record type's free link names.
  const choose = <T>(
    items: readonly T[],
    value: (item: T) => string,
    label: (item: T) => string,
    what: string,
  ) =>
    (items.length > 1 ? option('', `Choose ${what}`, true) : '') +
    items.map((item) => option(value(item), label(item))).join('');
  return list
    .map((t) => {
      const one = t.templates.length === 1 ? t.templates[0] : undefined;
      const locales =
        option(
          '',
          one
            ? `The document’s language (${one.locale})`
            : 'The chosen document’s language',
          true,
        ) + CONSENT_LOCALES.map((l) => option(l, l)).join('');
      const key = escapeHtml(t.entityId);
      return `<form method="post" data-customize-form="addSignatureSlot"><fieldset class="panel"><legend>Ask a contact to sign · ${escapeHtml(t.label)}</legend>
<input type="hidden" name="kind" value="addSignatureSlot"><input type="hidden" name="action" value="draft"><input type="hidden" name="entityId" value="${key}">
<label>Document to sign <select name="revisionId"${t.templates.length > 1 ? ' required' : ''}>${choose(
        t.templates,
        (d) => d.revisionId,
        (d) => `${d.label} (${d.locale})`,
        'a document',
      )}</select></label>
<label>Who signs <select name="contactRelationId"${t.signers.length > 1 ? ' required' : ''}>${choose(
        t.signers,
        (r) => r.relationId,
        (r) => `The ${r.contactLabel.toLocaleLowerCase()} in “${r.label}”`,
        'the link that names the signer',
      )}</select></label>
<label>Slot name <input name="label" maxlength="80" value="Signature" required></label>
<label>Signer is shown as <input name="signerLabel" maxlength="80" placeholder="The chosen link’s name"></label>
<label>Signs as <input name="capacityLabel" maxlength="80" value="Authorized representative" required></label>
<label>Consent title <input name="consentTitle" maxlength="120" placeholder="${escapeHtml(one ? one.label + ' consent' : 'The document’s name and “consent”')}"></label>
<label>Consent text <textarea name="consentText" rows="5" required aria-describedby="consent-count-${key}"></textarea></label>
<p id="consent-count-${key}">20 to 4000 characters, counted as the server stores them (an accented letter or an emoji is one). The contact accepts these exact words.</p>
<label>Language <select name="locale">${locales}</select></label>
<label>Link name <input name="linkLabel" maxlength="80" placeholder="Send for signature"></label>
<p>Left empty, the link is named “Send for signature”, or after the slot when the record type already has a link of that name.</p>
<p>Words saved under a consent revision never change; to change them later, use Change consent wording. The next free revision is chosen for you.</p>
<p><button class="primary-action">Draft signature slot</button></p></fieldset></form>`;
    })
    .join('');
}

/**
 * SIGN-SLOT-CUSTOMIZE S3 (§5.2): Change consent wording, one form per active
 * slot, pre-filled with the current words; it carries the revision it was
 * opened at, so a form opened before another change is refused (C6).
 */
export function consentChangeForms(targets: CustomizationTargets): string {
  const option = (value: string, chosen: boolean) =>
    `<option value="${escapeHtml(value)}"${chosen ? ' selected' : ''}>${escapeHtml(value)}</option>`;
  return (targets.signatureSlots ?? [])
    .map((slot) => {
      // Fix round 1 P2: every form names the record type, so two slots of
      // one name on two record types are told apart.
      const name = `${escapeHtml(slot.label)} on ${escapeHtml(slot.entityLabel)}`;
      return `<form method="post" data-customize-form="amendSignatureConsent"><fieldset class="panel"><legend>Change consent wording · ${name}</legend>
<p>${name} — “${escapeHtml(slot.consentTitle)}”, revision ${String(slot.revision)}, ${escapeHtml(slot.locale)}. Signatures already given keep their revision.</p>
<input type="hidden" name="kind" value="amendSignatureConsent"><input type="hidden" name="action" value="draft"><input type="hidden" name="fieldId" value="${escapeHtml(slot.fieldId)}"><input type="hidden" name="fromRevision" value="${String(slot.revision)}">
<label>Consent title <input name="consentTitle" maxlength="120" value="${escapeHtml(slot.consentTitle)}"></label>
<label>Consent text <textarea name="consentText" rows="5" required>${escapeHtml(slot.consentText)}</textarea></label>
<p>20 to 4000 characters, counted as the server stores them.</p>
<label>Language <select name="locale">${CONSENT_LOCALES.map((l) => option(l, l === slot.locale)).join('')}</select></label>
<p>The new words are saved under the next free revision.</p>
<p><button class="primary-action">Draft consent change</button></p></fieldset></form>
<form method="post" data-customize-form="retireSignatureSlot"><fieldset class="panel"><legend>Retire · ${name}</legend>
<input type="hidden" name="kind" value="retireSignatureSlot"><input type="hidden" name="action" value="draft"><input type="hidden" name="fieldId" value="${escapeHtml(slot.fieldId)}">
<p>Its sign links are retired with it. Signatures already given stay on each record and can still be downloaded and voided. No new signature can be requested for this slot.${slot.waiting ? ` ${escapeHtml(noLongerWaitsWords(slot.entityLabel, slot.waiting.actions, slot.label))} The review says in which stages ${escapeHtml(slot.entityLabel)} can be edited again.` : ''}</p>
<p><button>Draft retire</button></p></fieldset></form>`;
    })
    .join('');
}

/** The Change consent wording form's fields as the service's choices. */
export function consentChangeSubmission(
  form: Readonly<Record<string, string>>,
) {
  const title = (form.consentTitle ?? '').trim();
  return {
    kind: 'amendSignatureConsent',
    fieldId: form.fieldId ?? '',
    fromRevision: Number(form.fromRevision),
    ...(title ? { consentTitle: title } : {}),
    consentText: (form.consentText ?? '').replace(/\r\n/gu, '\n').trim(),
    ...(form.locale ? { locale: form.locale } : {}),
  };
}

/** The New signature slot form's fields as the service's choices. */
export function signatureSlotSubmission(
  form: Readonly<Record<string, string>>,
) {
  const optional = (name: string) => {
    const value = (form[name] ?? '').trim();
    return value ? { [name]: value } : {};
  };
  return {
    kind: 'addSignatureSlot',
    entityId: form.entityId ?? '',
    ...optional('revisionId'),
    ...optional('contactRelationId'),
    ...optional('label'),
    ...optional('signerLabel'),
    ...optional('capacityLabel'),
    ...optional('consentTitle'),
    consentText: (form.consentText ?? '').replace(/\r\n/gu, '\n').trim(),
    ...optional('locale'),
    ...optional('linkLabel'),
  };
}

function documentFieldForm(targets: CustomizationTargets): string {
  if (!targets.documentTargets?.length) return '';
  const options = targets.documentTargets
    .map(
      ({ entityId, label }) =>
        `<option value="${escapeHtml(entityId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  return `<form method="post" data-customize-form="addDocumentField"><fieldset class="panel"><legend>A new files field</legend><label>On <select name="entity" required>${options}</select></label><label>Field name <input name="label" required maxlength="80"></label><label>Maximum files <input name="maxCount" type="number" min="1" max="20" value="1" required></label><label>Accepted types <select name="accepted"><option value="files">Documents and images (PDF, JPG, PNG)</option><option value="images">Images only (JPG, PNG)</option></select></label><label>Internal categories, separated by commas <input name="categories" maxlength="320"></label><label>Customer photo categories, separated by commas <input name="customerCategories" maxlength="320"></label><label><input name="required" type="checkbox"> Required to complete a document task</label><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addDocumentField"><p><button class="primary-action">Draft files field</button></p></fieldset></form>`;
}

function choiceForm(targets: CustomizationTargets): string {
  if (targets.choiceFields.length === 0) {
    return '<fieldset class="panel"><legend>A new choice</legend><p>Choices can be added to choice fields a customization created; there are none yet.</p></fieldset>';
  }
  const options = targets.choiceFields
    .map(
      (field) =>
        `<option value="${escapeHtml(field.fieldId)}">${escapeHtml(field.label)} (${escapeHtml(field.options.join(', '))})</option>`,
    )
    .join('');
  return `<form method="post" data-customize-form="addChoice"><fieldset class="panel"><legend>A new choice</legend><label>For <select name="enumField" required>${options}</select></label> <label>Choice <input name="option" required></label><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addChoice"><p><button class="primary-action" type="submit">Draft this choice</button></p></fieldset></form>`;
}

function arrangePicker(targets: CustomizationTargets): string {
  const options = targets.lists
    .filter((list) => !list.ofSource?.isNew)
    .map(
      (list) =>
        `<option value="${escapeHtml(list.surfaceId)}">${escapeHtml(list.label)}</option>`,
    )
    .join('');
  return `<form method="get" data-customize-form="arrangeLayout"><fieldset class="panel"><legend>Arrange a list</legend><input type="hidden" name="customize" value=""><label>List <select name="arrange" required>${options}</select></label><p><button class="primary-action" type="submit">Choose columns</button></p></fieldset></form>`;
}

async function arrangeForm(
  loadTargets: LoadTargets,
  surfaceId: string,
): Promise<string> {
  const list = (await loadTargets()).lists.find(
    (candidate) => candidate.surfaceId === surfaceId,
  );
  if (!list) {
    return `${pageHeading('Arrange a list')}<p>That list cannot be arranged.</p>${backLink()}`;
  }
  const rows = list.columns.map((column, index) => {
    const n = String(index + 1);
    const heading = escapeHtml(column.label);
    return {
      cells: [
        `<input type="hidden" name="column_${n}_field" value="${escapeHtml(column.fieldId)}">${column.hidden ? `<input type="hidden" name="column_${n}_available" value="1">` : ''}<input type="number" min="1" max="${String(list.columns.length)}" name="column_${n}_position" value="${n}" aria-label="Position of ${heading}">`,
        `<input name="column_${n}_label" value="${heading}" aria-label="Heading for ${heading}">`,
        `<input type="checkbox" name="column_${n}_hide"${column.hidden ? ' checked' : ''} aria-label="Hide ${heading}">`,
      ],
    };
  });
  return `${pageHeading('Arrange ' + list.label)}<form class="panel" method="post" data-customize-form="arrangeColumns">${customizeTable(['Position', 'Heading', 'Hide'], rows)}<input type="hidden" name="surface" value="${escapeHtml(list.surfaceId)}"><input type="hidden" name="columns" value="${String(list.columns.length)}"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="arrangeLayout"><p><button class="primary-action" type="submit">Draft this arrangement</button></p></form>${backLink()}`;
}

function calculatedDisplaySelector(targets: CustomizationTargets): string {
  if (!targets.calculatedDisplayTargets?.length) return '';
  const options = targets.calculatedDisplayTargets
    .map(
      ({ recordSurfaceId, label }) =>
        `<option value="${escapeHtml(recordSurfaceId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  return `<form method="get" data-customize-form="calculatedDisplayPicker"><fieldset class="panel"><legend>Add a calculated display field</legend><input type="hidden" name="customize" value=""><label for="calculated-record">Record page</label> <select id="calculated-record" name="calculatedDisplay" required>${options}</select><p><button class="primary-action">Set up calculation</button></p></fieldset></form>`;
}

function calculatedDisplayForm(
  targets: CustomizationTargets,
  surface: string,
): string {
  const target = targets.calculatedDisplayTargets?.find(
    ({ recordSurfaceId }) => recordSurfaceId === surface,
  );
  if (!target)
    return `${pageHeading('Choose a record page for this calculation')}${backLink()}`;
  const fields = target.fields
    .map(
      ({ fieldId, label }) =>
        `<option value="${escapeHtml(fieldId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  const operations = DISPLAY_OPERATIONS.map(
    ([operator, label]) => `<option value="${operator}">${label}</option>`,
  ).join('');
  const lists = target.lists
    .map(
      ({ surfaceId, label }) =>
        `<option value="${escapeHtml(surfaceId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  return `${pageHeading('Add a calculated display field to ' + target.label)}<form class="panel" method="post" data-customize-form="calculatedDisplay"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addCalculatedDisplayField"><input type="hidden" name="surface" value="${escapeHtml(surface)}"><label>Field name <input name="label" required maxlength="80"></label><label for="calculated-first">First field</label> <select id="calculated-first" name="leftFieldId" required>${fields}</select><label for="calculated-operation">Operation</label> <select id="calculated-operation" name="operator" required>${operations}</select><label for="calculated-second">Second field</label> <select id="calculated-second" name="rightFieldId" required>${fields}</select>${lists ? `<label for="calculated-list">Also show on a list</label> <select id="calculated-list" name="listSurfaceId"><option value="">Record page only</option>${lists}</select>` : ''}<p><button class="primary-action">Draft calculation</button></p></form>${backLink()}`;
}

/** BOM-3a: "Lines can contain another list" (declareStructure), the picker. */
function structureSelector(targets: CustomizationTargets): string {
  const options = (targets.structures ?? [])
    .map(
      (target) =>
        `<option value="${escapeHtml(target.entityId)}">${escapeHtml(target.label)}</option>`,
    )
    .join('');
  if (!options) return '';
  return `<form method="get" data-customize-form="structurePicker"><fieldset class="panel"><legend>Lines can contain another list</legend><p>A line can name another record of the same type, such as a sub-assembly in a parts list. A list can never contain itself.</p><input type="hidden" name="customize" value=""><label>Record type <select name="structure" required>${options}</select></label><p><button class="primary-action">Set up</button></p></fieldset></form>`;
}

/** BOM-3a: the form for one offered record type. */
function structureForm(
  targets: CustomizationTargets,
  entityId: string,
): string {
  const found = (targets.structures ?? []).find(
    (target) => target.entityId === entityId,
  );
  if (!found)
    return `<p class="refusal" role="alert">This record type cannot contain another list. Add an optional link on its lines to the same record type first.</p>${backLink()}`;
  const current = found.current;
  const options = (
    choices: readonly { id: string; label: string }[],
    selected: string | undefined,
    none?: string,
  ) =>
    (none === undefined
      ? ''
      : `<option value="">${escapeHtml(none)}</option>`) +
    choices
      .map(
        (choice) =>
          `<option value="${escapeHtml(choice.id)}"${choice.id === selected ? ' selected' : ''}>${escapeHtml(choice.label)}</option>`,
      )
      .join('');
  const label = escapeHtml(found.label);
  const optional = (
    name: string,
    text: string,
    choices: readonly { id: string; label: string }[],
    none: string,
  ) =>
    `<label>${text} <select name="${name}">${options(choices, current?.[name as keyof typeof current], none)}</select></label>`;
  return `${pageHeading('Lines can contain another list on ' + found.label)}${current ? `<p>${label} lines can already contain another list. Drafting here replaces what they say.</p>` : ''}<form class="panel" method="post" data-customize-form="structure"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareStructure"><input type="hidden" name="entity" value="${escapeHtml(found.entityId)}"><input type="hidden" name="lines" value="${escapeHtml(found.lines)}"><label>The line names another ${label} in <select name="child" required>${options(found.children, current?.child)}</select></label><label>How many <select name="quantity" required>${options(found.quantities, current?.quantity)}</select></label>${optional('batch', `One ${label} makes`, found.batches, 'One')}${optional('item', 'Item on the line', found.items, 'None')}${optional('makes', `This ${label} makes (item)`, found.makes, 'None')}${optional('explode', 'Build inside', found.explodes, 'Always')}${optional('isDefault', 'Default list for this item', found.defaults, 'None')}<p>Quantities multiply through every level (at most 8) and are rounded once. A line that would make a list contain itself is refused, naming the path; with an item on the line and an item the list makes, two items whose lists name each other are refused too. Lines already entered are checked when this is activated.</p><p><button class="primary-action">Draft</button></p></form>${backLink()}`;
}

/** FAB-GAPS-2 (row 5): a record type with at least two numbers to divide. */
function ratioTargets(targets: CustomizationTargets) {
  return (targets.validationTargets ?? []).flatMap((target) => {
    const operands = ratioOperandsOf(target);
    return operands.length >= 2 ? [{ target, operands }] : [];
  });
}

/** SANDBOXED-LOGIC-1: the way into the calculation form. */
function logicBlockSelector({
  programs = [],
  idlePrograms = [],
}: CustomizationTargets): string {
  const own = programs
    .map(({ logicBlockId, label, looksUp }) => {
      const at = `/?customize&amp;logicBlock=${encodeURIComponent(logicBlockId)}`;
      return `<li data-program="${escapeHtml(logicBlockId)}">${escapeHtml(label)} (${looksUp ? 'query' : 'calculation'})${idlePrograms.includes(logicBlockId) ? ` <strong data-program-idle>Idle: ${escapeHtml(COMPANY_CODE_WORDS.idle)}</strong>` : ''} <a href="${at}">Open</a> <a href="${at}&amp;copy">Copy</a>${
        // RING-1: and a calculation; who reads that one broke finds it here.
        ` <form method="post"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="removeCompanyRule"><input type="hidden" name="logicBlockId" value="${escapeHtml(logicBlockId)}"><button>Take off</button></form>`
      }</li>`;
    })
    .join('');
  return (
    (own
      ? `<section class="panel"><h4>Your calculations and queries</h4><ul>${own}</ul></section>`
      : '') +
    '<form method="get" data-customize-form="logicBlockPicker"><fieldset class="panel"><legend>Add a calculation</legend><p>A rule the settings do not cover, such as weekend rates, a minimum rental length or a customer discount, or a question across your records that no list or report answers, written as code with examples you can check.</p><input type="hidden" name="customize" value=""><input type="hidden" name="logicBlock" value="new"><p><button class="primary-action">Set up a calculation</button></p></fieldset></form>'
  );
}

function ratioSelector(targets: CustomizationTargets): string {
  const options = ratioTargets(targets)
    .map(
      ({ target }) =>
        `<option value="${escapeHtml(target.entityId)}">${escapeHtml(target.label)}</option>`,
    )
    .join('');
  if (!options) return '';
  return `<form method="get" data-customize-form="ratioPicker"><fieldset class="panel"><legend>Divide one value by another</legend><p>A value worked out from two others, such as percent complete (earned hours ÷ planned hours) or cost per unit.</p><input type="hidden" name="customize" value=""><label>Record type <select name="ratio" required>${options}</select></label><p><button class="primary-action">Set up division</button></p></fieldset></form>`;
}

function ratioForm(targets: CustomizationTargets, entityId: string): string {
  const found = ratioTargets(targets).find(
    ({ target }) => target.entityId === entityId,
  );
  if (!found) return `${pageHeading('Choose a record type')}${backLink()}`;
  const options = found.operands
    .map(
      ({ fieldId, label }) =>
        `<option value="${escapeHtml(fieldId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  const places = Array.from(
    { length: RATIO_MAXIMUM_PLACES + 1 },
    (_, n) =>
      `<option value="${String(n)}"${n === 2 ? ' selected' : ''}>${String(n)}</option>`,
  ).join('');
  return `${pageHeading('Divide one value by another on ' + found.target.label)}<form class="panel" method="post" data-customize-form="ratio"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addRatio"><input type="hidden" name="entity" value="${escapeHtml(entityId)}"><label>Name <input name="label" required maxlength="80" placeholder="Percent complete"></label><label for="ratio-numerator">Divide</label> <select id="ratio-numerator" name="numerator" required>${options}</select><label for="ratio-denominator">by</label> <select id="ratio-denominator" name="denominator" required>${options}</select><label>Decimal places <select name="places">${places}</select></label><label><input type="checkbox" name="percent"> Show as a percent (× 100)</label>${SHOW_TOTAL_BOXES}<p>The result is exact and rounded once. When the second value is zero or empty the result is left empty.</p><p><button class="primary-action">Draft division</button></p></form>${backLink()}`;
}

/**
 * FAB-GAPS-2 (row 11): an optional link added later to a record type or a
 * line table the owner built. Records and lines saved before it keep it
 * empty; new ones pick it.
 */
/** NEW-BESIDE-1: a link, and with it "+ New" beside it, where that was ticked.
 * What the company said of the type before stays as it is. */
function withNewBeside(
  link: unknown,
  target: string,
  { newBesideOffers = [] }: CustomizationTargets,
): unknown {
  const now = newBesideOffers.find(({ entityId }) => entityId === target);
  if (now?.now.where === 'everywhere') return link;
  if (now?.now.where === 'chosen')
    throw new Error(
      `“${now.label}” can be added at some links only. Add this link first, then tick it under “Add from other forms”.`,
    );
  return {
    kind: 'changeSet',
    patches: [
      link,
      {
        kind: 'declareNewBeside',
        entity: target,
        where: 'everywhere',
        asks: [],
      },
    ],
  };
}

function laterLinkForm(targets: CustomizationTargets): string {
  // BUILTIN-LINKS-1: built-in company documents (sales and purchase orders)
  // take an optional link to a record type you built, from the same catalog
  // the AI drafter reads.
  const sources = [
    ...targets.recordTypes.filter((entity) => entity.tenantAuthored),
    ...(targets.builtInLinkSources ?? []),
  ]
    .map(
      (entity) =>
        `<option value="${escapeHtml(entity.entityId)}">${escapeHtml(entity.label)}</option>`,
    )
    .join('');
  const linkTargets = (targets.linkTargets ?? [])
    .map(
      (target) =>
        `<option value="${escapeHtml(target.entityId)}">${escapeHtml(target.label)}</option>`,
    )
    .join('');
  if (!sources || !linkTargets) return '';
  return `<form method="post" data-customize-form="addLink"><fieldset class="panel"><legend>Add a link</legend><p>Link a record type or its lines to another record. Records and lines saved before the link keep it empty; new ones choose it.${targets.builtInLinkSources?.length ? ' A built-in record links only to a record type you built; an item or location, which every company shares, only to a shared one.' : ''}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLink"><label>On <select name="entity" required>${sources}</select></label><label>Link name <input name="label" required maxlength="80"></label><label>Links to <select name="target" required><option value="">Choose a record type</option>${linkTargets}</select></label><label><input type="checkbox" name="newBeside"> People who may add such a record can do so right beside it, at every link to that record type, with “+ New”</label><p><button class="primary-action">Draft link</button></p></fieldset></form>`;
}

/** FACTS-OF-DATES-1: "When …, then …" as two lists in the owner's own words,
 * the same before a save, before an action and for a button. */
const factSelect = (
  name: string,
  title: string,
  lines: ReturnType<typeof factLines>,
  none?: string,
) =>
  `<label>${escapeHtml(title)} <select name="${name}"${none === undefined ? ' required' : ''}><option value="">${escapeHtml(none ?? 'Choose')}</option>${lines.map((one) => `<option value="${escapeHtml(one.value)}">${escapeHtml(one.label)}</option>`).join('')}</select></label>`;

/** One fact, with a second line for "or this option, or this stage". */
const factFields = (
  name: string,
  title: string,
  offers: FactOffers,
  place: 'save' | 'action',
  none?: string,
): string => {
  const lines = factLines(offers, place);
  return (
    factSelect(name, title, lines, none) +
    factSelect(
      `${name}Or`,
      'or (another option of the same choice, another stage of the same link)',
      lines,
      'Nothing else',
    )
  );
};

const WHEN_THEN_HINT =
  'A link or a field that is empty has no option, no stage and no yes. The rule is asked in the form, in an import and of the assistant alike, and its sentence stands beside the field before anything is saved.';

const whenThenFields = (offers: FactOffers, place: 'save' | 'action'): string =>
  `<p class="hint">${escapeHtml(WHEN_THEN_HINT)}</p>${factFields('when', 'When', offers, place, 'Always')}${factFields('then', 'Then it must be so that', offers, place)}<label>Your own sentence (optional) <input name="message" maxlength="240"></label>`;

function validationSelector(targets: CustomizationTargets): string {
  if (!targets.validationTargets?.length) return '';
  const options = targets.validationTargets
    .map(
      ({ entityId, label }) =>
        `<option value="${escapeHtml(entityId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  return `<form method="get" data-customize-form="addValidation"><fieldset class="panel"><legend>Add validation</legend><input type="hidden" name="customize" value=""><label>Record type <select name="validation" required>${options}</select></label><p><button class="primary-action">Set up validation</button></p></fieldset></form>`;
}

function validationForm(
  targets: CustomizationTargets,
  entityId: string,
): string {
  const target = targets.validationTargets?.find(
    (option) => option.entityId === entityId,
  );
  if (!target) return `${pageHeading('Choose a record type')}${backLink()}`;
  const fields = target.fields
    .map(
      ({ fieldId, label }) =>
        `<option value="${escapeHtml(fieldId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  const subject = `<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addValidation"><input type="hidden" name="entity" value="${escapeHtml(entityId)}">`;
  // TOTALS-RULE-1: a total of its lines, or of what links to it, is asked
  // before an action; at a save it stands beside a field that changes.
  const totals = (target.totals ?? [])
    .map(
      ({ fieldId, label }) =>
        `<option value="${escapeHtml(fieldId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  const totalGroup = totals
    ? `<optgroup label="Totals of this record">${totals}</optgroup>`
    : '';
  const askedAt = target.actions?.length
    ? `<label>Asked <select name="askedAt"><option value="">When it is saved</option>${target.actions.map((one) => `<option value="${escapeHtml(one.operationIds[0]!)}">Before “${escapeHtml(one.label)}”</option>`).join('')}</select></label>${totals ? '<p class="hint">A total can be the field that is checked only before an action. It is checked again after the action’s own steps: if they use up what a rule wants at least, the action can never be done.</p>' : ''}`
    : '';
  const checked = askedAt ? fields + totalGroup : fields;
  const literal = `<form class="panel" method="post" data-customize-form="checkValidationField">${subject}${askedAt}<label>Field <select name="fieldId" required>${checked}</select></label><label>Rule <select name="check"><option value="required">Require a value</option><option value="minimum">Minimum number</option><option value="maximum">Maximum number</option><option value="maximumLength">Maximum text length</option><option value="notBeforeToday">Today or later</option></select></label><label>Limit for numbers or text length <input name="limit" maxlength="40"></label><label>Message shown when saving <input name="message" maxlength="240" required></label><p><button class="primary-action">Draft validation rule</button></p></form>`;
  const comparisons = VALIDATION_COMPARISONS.map(
    ([operator, label]) => `<option value="${operator}">${label}</option>`,
  ).join('');
  const related = target.relatedFields
    ?.map(
      ({ relationId, fieldId, label }) =>
        `<option value="${escapeHtml(`${relationId}/${fieldId}`)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  const comparison =
    target.fields.length > 1 || related || totals
      ? `<form method="post" data-customize-form="compareValidationFields">${subject}<input type="hidden" name="check" value="compareFields"><fieldset class="panel"><legend>Compare fields</legend>${askedAt}<label>Field to check <select name="fieldId" required>${checked}</select></label><label>Comparison <select name="operator" required>${comparisons}</select></label><label>Other field <select name="otherField" required><option value="">Choose a field</option><optgroup label="This record">${fields}</optgroup>${totalGroup}${related ? `<optgroup label="Related record">${related}</optgroup>` : ''}</select></label>${related ? '<p class="hint">A comparison with a related record is checked only when the link is set: a record with no related record passes.</p>' : ''}${target.fields.some((f) => f.valueType.kind === 'boolean') ? `<p class="hint">${escapeHtml(UNANSWERED_COUNTS_AS_NO)}</p>` : ''}<label>Message when the comparison fails <input name="message" maxlength="240" required></label><p><button class="primary-action">Draft field comparison</button></p></fieldset></form>`
      : '';
  // SMALL-GAPS-271: at least one of several fields.
  const several = target.fields.filter((f) => f.valueType.kind !== 'boolean');
  const oneOf =
    several.length > 1
      ? `<form method="post" data-customize-form="oneOfSeveral">${subject}<input type="hidden" name="check" value="atLeastOne"><fieldset class="panel"><legend>At least one of several fields</legend><p class="hint">Tick two or more. A record that has none of them is not saved. Leave out a field that must always be filled in: with it the rule would never refuse anything.</p>${several.map((f) => `<label><input type="checkbox" name="one_of:${escapeHtml(f.fieldId)}" value="on"> ${escapeHtml(f.label)}</label>`).join(' ')}<label>Message when none is filled in <input name="message" maxlength="240" required></label><p><button class="primary-action">Draft this rule</button></p></fieldset></form>`
      : '';
  // FORMULAS-1: whatever a formula can say.
  const { picker } = formulaFields(target, 'rule');
  const readable = picker.filter(({ collection }) => collection === undefined);
  const examples = (side: string, words: string) =>
    `<fieldset><legend>${words}</legend>${readable
      .filter(({ relationId, total }) => relationId === undefined && !total)
      .map(
        (field) =>
          `<label>${escapeHtml(field.label)} <input name="${escapeHtml(`${side}:${field.fieldId}`)}" maxlength="400"></label>`,
      )
      .join(' ')}</fieldset>`;
  const byFormula = readable.length
    ? `<form method="post" data-customize-form="formulaRule">${subject}<input type="hidden" name="check" value="formula"><fieldset class="panel"><legend>A rule with a formula</legend><p class="hint">A record is saved only where the formula answers yes. Use the names of Excel, for example and([Start] &lt; [End], len([Code]) = 8). An empty value answers no; ask isblank([Field]) where it may be empty. today() is the day of the company.</p><label>Formula <textarea name="formula" rows="3" maxlength="2000" required></textarea></label><details><summary>Fields you can use</summary><ul class="formula-fields">${readable.map((field) => `<li><code>${escapeHtml(formulaName(field))}</code></li>`).join('')}</ul></details><label>Message when it is refused <input name="message" maxlength="240" required></label><details><summary>Two examples, only when you are asked for them</summary><p class="hint">Fill in the fields the formula reads, once for a record that may be saved and once for one that may not.</p>${examples('passes', 'May be saved')}${examples('refused', 'Is refused')}</details><p><button class="primary-action">Draft this rule</button></p></fieldset></form>`
    : '';
  const whenThen = target.facts
    ? `<form method="post" data-customize-form="whenThen">${subject}<input type="hidden" name="check" value="whenThen"><fieldset class="panel"><legend>When …, then …</legend><p class="hint">For example: a field or a link that is required only when a choice has one option, and a link that must be empty when it has another.</p>${whenThenFields(target.facts, 'save')}<p><button class="primary-action">Draft this rule</button></p></fieldset></form>`
    : '';
  return `${pageHeading('Add validation for ' + target.label)}${target.fields.length ? literal : ''}${whenThen}${comparison}${oneOf}${byFormula}${backLink()}`;
}

function permissionForm(targets: CustomizationTargets): string {
  if (!targets.permissionRoleKeys?.length || !targets.permissionActions?.length)
    return '';
  const labels = targets.permissionRoleLabels;
  const roleLabel = (key: string) =>
    labels && Object.hasOwn(labels, key) ? (labels[key] ?? key) : key;
  const roles = targets.permissionRoleKeys
    .map(
      (role) =>
        `<option value="${escapeHtml(role)}">${escapeHtml(roleLabel(role))}</option>`,
    )
    .join('');
  const actions = targets.permissionActions
    .map(
      ({ id, label }) =>
        `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  const existing = (targets.permissionRestrictions ?? [])
    .map(({ operationId, roleKey, own }) => {
      const lines =
        own && targets.ownLineActions?.find(({ id }) => id === operationId);
      const action = lines
        ? `Only its own lines of ${lines.label}`
        : (targets.permissionActions?.find(({ id }) => id === operationId)
            ?.label ?? operationId);
      const role = roleLabel(roleKey);
      return `<li>${escapeHtml(action)} for ${escapeHtml(role)} ${button(
        'draft',
        'Draft removal',
        {
          kind: 'unNarrowPermission',
          operation: operationId,
          roleKey,
        },
      )}</li>`;
    })
    .join('');
  // LINES-FOLLOW-1: one choice for every way to touch a line.
  const tables = targets.ownLineActions ?? [];
  const ownLines = tables.length
    ? `<form method="post" data-customize-form="ownLines"><fieldset class="panel"><legend>Let a role change only the lines it made itself</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="narrowPermission"><input type="hidden" name="own" value="1"><label for="own-lines-role">Role</label> <select id="own-lines-role" name="roleKey" required><option value="">Choose a role</option>${roles}</select><label for="own-lines-operation">Lines</label> <select id="own-lines-operation" name="operation" required><option value="">Choose lines</option>${tables.map(({ id, label }) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('')}</select><p>The role adds lines as before. It changes, removes, brings back and moves only a line it made itself, and chooses the item only on such a line. This gives the role no right it does not have.</p><p>Another role lifts it: a person who has a second role with these rights, in the company of the record, may change every line there.</p><p><button class="primary-action">Draft this limit</button></p></fieldset></form>`
    : '';
  return `<form method="post" data-customize-form="narrowPermission"><fieldset class="panel"><legend>Restrict an action for a role</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="narrowPermission"><label for="restriction-role">Role</label> <select id="restriction-role" name="roleKey" required><option value="">Choose a role</option>${roles}</select><label for="restriction-operation">Action</label> <select id="restriction-operation" name="operation" required><option value="">Choose an action</option>${actions}</select><p>A person can still use the action if one of their other roles grants it.</p><p><button class="primary-action">Draft permission restriction</button></p></fieldset></form>${ownLines}${existing ? `<h4>Current action restrictions</h4><ul>${existing}</ul>` : ''}`;
}

function metricPicker(targets: CustomizationTargets): string {
  if (!targets.metricLists?.length) return '';
  const options = targets.metricLists
    .map(
      (target) =>
        `<option value="${escapeHtml(target.surfaceId)}">${escapeHtml(target.label)}</option>`,
    )
    .join('');
  return `<form method="get" data-customize-form="addMetricCard"><fieldset class="panel"><legend>Add a metric card to Today</legend><input type="hidden" name="customize" value=""><label for="metric-list">List</label> <select id="metric-list" name="metric" required>${options}</select><p><button class="primary-action">Set up metric</button></p></fieldset></form>`;
}

async function metricForm(
  loadTargets: LoadTargets,
  surfaceId: string,
): Promise<string> {
  const { metricLists } = await loadTargets();
  const target = metricLists?.find((list) => list.surfaceId === surfaceId);
  if (!target)
    return `${pageHeading('Add a metric card')}<p>Choose a list that reads records directly.</p>${backLink()}`;
  const views = target.views
    .map(
      (view) =>
        `<option value="${escapeHtml(view.viewId)}">${escapeHtml(view.label)}</option>`,
    )
    .join('');
  const measures = target.measures
    .map(
      (field) =>
        `<option value="${escapeHtml(field.fieldId)}">Sum of ${escapeHtml(field.label)}</option>`,
    )
    .join('');
  return `${pageHeading('Add a metric for ' + target.label)}<form class="panel" method="post"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addMetricCard"><input type="hidden" name="surface" value="${escapeHtml(surfaceId)}"><label>Card name <input name="label" required maxlength="80"></label><label for="metric-view">View</label> <select id="metric-view" name="view"><option value="">Default view</option>${views}</select><label for="metric-measure">Measure</label> <select id="metric-measure" name="sumField"><option value="">Count records</option>${measures}</select><p><button class="primary-action">Draft metric</button></p></form>${backLink()}`;
}

/** Columns a view's form can offer: those of the list, and figures beside. */
const MOST_VIEW_COLUMNS = 40;

function savedViewPicker(targets: CustomizationTargets): string {
  const options = targets.lists
    .filter((list) => list.savedView ?? list.views)
    .map(
      (list) =>
        `<option value="${escapeHtml(list.surfaceId)}">${escapeHtml(list.label)}</option>`,
    )
    .join('');
  return options
    ? `<form method="get" data-customize-form="saveListView"><fieldset class="panel"><legend>Save a list view</legend><input type="hidden" name="customize" value=""><label for="saved-view-list">List</label> <select id="saved-view-list" name="saveView" required>${options}</select><p class="muted">“New list” makes a list of its own, whose rows a part of your design works out.</p><p><button class="primary-action">Set up view</button></p></fieldset></form>`
    : '';
}

type SavedList = CustomizationTargets['lists'][number];

/** SMART-LIST-1: the saved views a list has, to change or to take off. */
function savedViewsOfList(list: SavedList): string {
  if (!list.views?.length) return '';
  return `<fieldset class="panel"><legend>Views of this list</legend><ul data-saved-views>${list.views
    .map(
      (view) =>
        `<li>${escapeHtml(view.label)} <a class="secondary-action" href="/?${escapeHtml(new URLSearchParams({ customize: '', saveView: list.surfaceId, view: view.viewId }).toString())}" aria-label="Change the view ${escapeHtml(view.label)}">Change</a></li>`,
    )
    .join('')}</ul></fieldset>`;
}

/** SOURCES-MORE-1: what a part of the design works out for people, and the
 * company has no list for yet: said once, with one press for all of a part. */
function readyListOffers({ lists }: CustomizationTargets): string {
  const missing = lists.filter(
    ({ ofSource }) => ofSource?.isNew && !ofSource.made && ofSource.ready,
  );
  const parts = Map.groupBy(
    missing,
    ({ surfaceId }) => surfaceId.split(':')[0]!,
  );
  const offers = [...parts.values()].map((of) => {
    const ready = of.flatMap(({ ofSource }) => ofSource!.ready!.slice(0, 1));
    const names = ready.map(({ label }) => `“${label}”`).join(', ');
    return `<li><form method="post"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="saveListView"><input type="hidden" name="ready" value="${escapeHtml(JSON.stringify(ready.flatMap(({ patches }) => patches)))}"><p>${escapeHtml(of.map(({ ofSource }) => ofSource!.row).join(' '))}</p><button class="secondary-action">Add ${escapeHtml(names)}</button></form></li>`;
  });
  return offers.length
    ? `<fieldset class="panel" data-ready-lists><legend>Lists that are ready for you</legend><p>Your application works these out, and nobody has a list of them yet. One press drafts what stands on the button; you can rename it, rearrange it or take it off like any other list.</p><ul>${offers.join('')}</ul></fieldset>`
    : '';
}

/** The lists an engine suggests: one press drafts them, and all of it can be
 * changed afterwards like any other list. */
function readyLists(list: SavedList): string {
  return (list.ofSource?.ready ?? [])
    .map(
      ({ label, patches }) =>
        `<form class="panel" method="post" data-customize-form="readyList"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="saveListView"><input type="hidden" name="ready" value="${escapeHtml(JSON.stringify(patches))}"><p>There is a list ready for this: “${escapeHtml(label)}”, with ${escapeHtml(
          (patches as readonly { readonly label: unknown }[])
            .flatMap(({ label: view }) =>
              typeof view === 'string' ? [`“${view}”`] : [],
            )
            .join(', '),
        )}${escapeHtml(
          // TICK-ACT-1: the buttons over its ticked rows.
          (patches as readonly { readonly label: unknown }[])
            .flatMap(({ label: button }) =>
              typeof button === 'object' && button !== null
                ? [`“${String((button as { text?: unknown }).text)}”`]
                : [],
            )
            .join(', ')
            .replace(/^(?=.)/u, ', and with the buttons '),
        )}. You can change everything about it afterwards.</p><p><button class="primary-action">Draft “${escapeHtml(label)}”</button></p></form>`,
    )
    .join('');
}

/** CODE-SCREEN-1: every view of every list, and a drawing to start from. */
function drawingOffers(targets: CustomizationTargets) {
  return targets.lists.flatMap((list) => {
    const columns = list.savedView?.columns;
    // A list that is not made yet has no page to draw on.
    if (!columns?.length || list.ofSource?.isNew) return [];
    const views =
      targets.metricLists?.find((one) => one.surfaceId === list.surfaceId)
        ?.views ?? [];
    const drawable = { surfaceId: list.surfaceId, label: list.label, columns };
    return (views.length ? views : [null]).map((view) => ({
      value: view ? `${list.surfaceId} ${view.viewId}` : list.surfaceId,
      label: view ? `${list.label}, ${view.label}` : list.label,
      start: () => drawingStart(drawable, view),
    }));
  });
}
function drawingPicker(targets: CustomizationTargets): string {
  const offers = drawingOffers(targets);
  if (!offers.length) return '';
  const now = (targets.drawings ?? [])
    .map(
      ({ logicBlockId, label, idle }) =>
        `<li>${escapeHtml(label)}${idle ? ` <span data-drawing-idle>draws nothing now, its view is a table: ${escapeHtml(idle)}</span>` : ''} <a class="secondary-action" href="/?customize&amp;changeDrawing=${encodeURIComponent(logicBlockId)}">Change</a> <form method="post" data-customize-form="removeDrawing"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="removeCompanyRule"><input type="hidden" name="logicBlockId" value="${escapeHtml(logicBlockId)}"><button>Take off</button></form></li>`,
    )
    .join('');
  return `<form method="get" data-customize-form="drawView"><fieldset class="panel"><legend>Draw a view your own way</legend><p>A small program of your own draws the records of a view: a plan of the yard, a wall of the week, whatever you like, with links to the records. It can change nothing. The table stays one press away. For most lists the columns, colours, board, calendar and map are enough: use this where they are not.</p><input type="hidden" name="customize" value=""><label for="draw-view">View</label> <select id="draw-view" name="drawView" required>${offers
    .map(
      ({ value, label }) =>
        `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`,
    )
    .join(
      '',
    )}</select><p><button class="primary-action">Start a drawing</button></p></fieldset></form>${now ? `<section class="panel" aria-label="Drawings"><h3>Drawings</h3><ul>${now}</ul></section>` : ''}`;
}

async function savedViewForm(
  loadTargets: LoadTargets,
  surfaceId: string,
  viewId: string | null,
): Promise<string> {
  const list = (await loadTargets()).lists.find(
    (candidate) => candidate.surfaceId === surfaceId,
  );
  const now = viewId
    ? list?.views?.find((candidate) => candidate.viewId === viewId)
    : undefined;
  const view = list?.savedView;
  if (!list || (viewId && !now) || (!view && !list.views))
    return `${pageHeading('Save a list view')}<p>Choose a list that can take another view.</p>${backLink()}`;
  if (!view)
    return `${pageHeading('Views of ' + list.label)}${savedViewsOfList(list)}<p>This list can take no more views. Change one, or take one off.</p>${backLink()}`;
  const place = (columnId: string) => now?.columns.indexOf(columnId) ?? -1;
  // The columns of the view first, as it has them; then the rest.
  const ordered = now
    ? [
        ...view.columns
          .filter(({ columnId }) => place(columnId) >= 0)
          .sort((a, b) => place(a.columnId) - place(b.columnId)),
        ...view.columns.filter(({ columnId }) => place(columnId) < 0),
      ]
    : view.columns;
  const adds = ordered.some((column) => column.adds);
  const rows = ordered.map((column, index) => {
    const n = index + 1;
    const heading = escapeHtml(column.label);
    const hidden =
      !column.title &&
      (now ? place(column.columnId) < 0 : column.extra === true || index >= 16);
    return {
      cells: [
        heading,
        `<input type="hidden" name="view_column_${n}" value="${escapeHtml(column.columnId)}"><input type="hidden" name="view_column_label_${n}" value="${heading}"><input type="number" name="view_position_${n}" min="1" max="${ordered.length}" value="${n}" aria-label="Position of ${heading}">`,
        `<input type="checkbox" name="view_hide_${n}" aria-label="Hide ${heading}"${column.title ? ' disabled' : hidden ? ' checked' : ''}>`,
        ...(adds
          ? [
              column.adds
                ? `<input type="checkbox" name="view_total_${n}" aria-label="Add up ${heading}"${now?.totals?.includes(column.columnId) ? ' checked' : ''}>`
                : '',
            ]
          : []),
      ],
    };
  });
  const picked = (value: string | undefined, is: string) =>
    value === is ? ' selected' : '';
  const sortable = (chosen: string | undefined) =>
    view.columns
      .filter((column) => column.sortable)
      .map(
        (column) =>
          `<option value="${escapeHtml(column.columnId)}"${picked(chosen, column.columnId)}>${escapeHtml(column.label)}</option>`,
      )
      .join('');
  const sorts = view.columns.some((column) => column.sortable)
    ? `<fieldset class="panel"><legend>Sort</legend>${Array.from(
        { length: 3 },
        (_, index) => {
          const n = index + 1;
          const label = index === 0 ? 'Sort by' : `Then by (${n})`;
          const chosen = now?.sort[index];
          return `<p><label for="saved-view-sort-${n}">${label}</label> <select id="saved-view-sort-${n}" name="view_sort_${n}"><option value="">No column</option>${sortable(chosen?.columnId)}</select> <label for="saved-view-sort-direction-${n}">Order</label> <select id="saved-view-sort-direction-${n}" name="view_sort_direction_${n}"><option value="ascending">Ascending</option><option value="descending"${picked(chosen?.direction, 'descending')}>Descending</option></select></p>`;
        },
      ).join('')}</fieldset>`
    : '';
  const pinned = (field: string) =>
    now?.filters.find((filter) => filter.field === field)?.value;
  const filters = view.filters
    .map(
      (filter, index) =>
        `<label for="saved-view-filter-${index}">${escapeHtml(filter.label)}</label> <select id="saved-view-filter-${index}" name="view_filter:${escapeHtml(filter.field)}"><option value="">All</option>${filter.options.map((option) => `<option value="${escapeHtml(option.value)}"${picked(pinned(filter.field), option.value)}>${escapeHtml(option.label)}</option>`).join('')}</select>`,
    )
    .join(' ');
  // LIST-FILTERS: a choice or the status by value, and 'mine' through a link to
  // the workers. The form never shows a reserved value.
  const choices = (view.choices ?? [])
    .map(
      (choice, index) =>
        `<label for="saved-view-choice-${index}">${escapeHtml(choice.status ? 'Status' : choice.label)}</label> <select id="saved-view-choice-${index}" name="view_filter:${escapeHtml(choice.field)}"><option value="">Any</option>${choice.options.map((option) => `<option value="${escapeHtml(option.value)}"${picked(pinned(choice.field), option.value)}>${escapeHtml(option.label)}</option>`).join('')}</select>`,
    )
    .join(' ');
  const mine = (view.mine ?? [])
    .map(
      (link, index) =>
        `<label for="saved-view-mine-${index}"><input type="checkbox" id="saved-view-mine-${index}" name="view_mine:${escapeHtml(link.field)}" value="on"${pinned(link.field) === undefined ? '' : ' checked'}> Only records where ${escapeHtml(link.label)} is the person looking</label>`,
    )
    .join(' ');
  // SMALL-GAPS-271: by the stage or a choice of the records its links name.
  const linked = (view.linked ?? [])
    .map((choice, index) => {
      const key = `${choice.link}|${choice.field}`;
      const id = `saved-view-linked-${index}`;
      const said = now?.linked?.find(
        ({ relation, field }) =>
          relation === choice.link && field === choice.field,
      );
      return `<fieldset class="panel"><legend>${escapeHtml(`${choice.linkLabel}: ${choice.label}`)}</legend><label for="${id}">Show</label> <select id="${id}" name="view_linked:${escapeHtml(key)}"><option value="only">only these</option><option value="except"${said?.except ? ' selected' : ''}>all but these</option></select> ${choice.options.map((option) => `<label><input type="checkbox" name="view_linked_value:${escapeHtml(`${key}|${option.value}`)}" value="on"${said?.values.includes(option.value) ? ' checked' : ''}> ${escapeHtml(option.label)}</label>`).join(' ')}</fieldset>`;
    })
    .join('');
  const compared = conditionRows(
    view.compared ?? [],
    view.ofCompany === true,
    now?.conditions,
  );
  // FIND-AND-NOTICE-1: whom it tells, a link says or what waits for them.
  const telling =
    list.ofSource || !(mine || compared)
      ? ''
      : `<fieldset class="panel"><legend>Tell a person</legend><p><label for="saved-view-tells">Tell that person about each of these records, in these words</label> <input id="saved-view-tells" name="view_tells" maxlength="160"${now?.tells ? ` value="${escapeHtml(now.tells)}"` : ''}></p><p class="muted">Leave it empty to tell nobody. ${mine ? 'Tick “Mine” above to say whom, or ask above for what waits for them' : 'Ask above for what waits for a person to say whom'}, such as “Waits for you”. Each person reads it on a list of what they are told, only while the view keeps the record and they may open it. Nothing is sent.</p></fieldset>`;
  const isNew = list.ofSource?.isNew === true;
  const what = list.ofSource
    ? `<p>One row is: ${escapeHtml(list.ofSource.row)}</p>`
    : '';
  const naming = list.ofSource
    ? `<label>Name of the list <input name="listLabel" required maxlength="80"${isNew ? '' : ` value="${escapeHtml(list.label)}"`}></label> ${list.ofSource.reaches ? `<label>How many days back <input name="listDays" type="number" required min="1" max="${String(list.ofSource.reaches.most)}" value="${String(list.ofSource.reaches.days)}"></label> ` : ''}`
    : '';
  const heading = now
    ? `Change the view “${now.label}” of ${list.label}`
    : isNew
      ? list.label
      : 'Save a view for ' + list.label;
  const off = now
    ? `<form class="panel" method="post" data-customize-form="savedViewOff"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="saveListView"><input type="hidden" name="surface" value="${escapeHtml(surfaceId)}"><input type="hidden" name="view" value="${escapeHtml(now.viewId)}"><input type="hidden" name="label" value="${escapeHtml(now.label)}"><input type="hidden" name="off" value="on">${now.columns.map((columnId, index) => `<input type="hidden" name="view_column_${index + 1}" value="${escapeHtml(columnId)}"><input type="hidden" name="view_position_${index + 1}" value="${index + 1}">`).join('')}<p>Take this view off.${list.ofSource && list.views?.length === 1 ? ' It is the last one, so the list goes too.' : ''} No record is changed.</p><p><button class="secondary-action">Draft taking it off</button></p></form>`
    : '';
  return `${pageHeading(heading)}${what}${isNew ? readyLists(list) : ''}${now ? '' : savedViewsOfList(list)}<form class="panel" method="post" data-customize-form="savedView"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="saveListView"><input type="hidden" name="surface" value="${escapeHtml(surfaceId)}">${now ? `<input type="hidden" name="view" value="${escapeHtml(now.viewId)}">` : ''}${naming}<label>View name <input name="label" required maxlength="80"${now ? ` value="${escapeHtml(now.label)}"` : ''}></label><fieldset class="panel"><legend>Columns</legend>${customizeTable(['Heading', 'Position', 'Hide', ...(adds ? ['Add up'] : [])], rows, true)}</fieldset>${sorts}${filters || choices || mine ? `<fieldset class="panel"><legend>Filters</legend>${filters} ${choices}${mine ? `<p class="muted">"Mine" shows each person the records linked to them. It narrows the list; it does not change who may open it.</p>${mine}` : ''}</fieldset>` : ''}${linked ? `<fieldset class="panel"><legend>By the record a link names</legend><p class="muted">Tick nothing and it does not matter. “Only these” leaves out a record without that link, “all but these” keeps it. Who may not see the linked records cannot open the view.</p>${linked}</fieldset>` : ''}${compared}${telling}<fieldset class="panel"><legend>A file for another program</legend><p class="muted">For a list that a bank or another program reads in: the columns above in their order, and how it writes a day. A person downloads it; nothing is sent. The bank says which columns it wants.</p><label>Write days as <select name="fileDates"><option value="">It is no such file</option>${LIST_FILE_DATES.map((form) => `<option value="${form}"${picked(now?.file?.dates, form)}>${form}</option>`).join('')}</select></label>${layoutFields(now?.file, view.columns, !list.ofSource)}</fieldset><p><button class="primary-action">Draft view</button></p></form>${off}${backLink()}`;
}

/** One condition on a linked record, when a value of it was ticked. */
function linkedFromForm(
  form: CustomizeScreenSubmission,
  key: string,
  shows: unknown,
) {
  const [link = '', field = ''] = key.split('|');
  const ticked = `view_linked_value:${key}|`;
  const values = Object.keys(form)
    .filter((name) => name.startsWith(ticked) && form[name] === 'on')
    .map((name) => name.slice(ticked.length));
  return values.length
    ? [
        {
          field,
          link,
          values,
          ...(shows === 'except' && { except: true as const }),
        },
      ]
    : [];
}

/** PAY-FILE-1: the layout as it was written, with the columns by their names. */
function layoutOfForm(form: CustomizeScreenSubmission): {
  readonly fileLayout?: FileLayout;
} {
  const fileLayout = layoutFromForm(
    form,
    Array.from({ length: MOST_VIEW_COLUMNS }, (_, index) => index + 1).flatMap(
      (n) =>
        form[`view_column_${n}`] && form[`view_hide_${n}`] !== 'on'
          ? [
              {
                columnId: String(form[`view_column_${n}`]),
                label: String(form[`view_column_label_${n}`] ?? ''),
              },
            ]
          : [],
    ),
  );
  return fileLayout ? { fileLayout } : {};
}
/** Its fields in the form of a saved view. */
function layoutFields(
  file:
    | {
        readonly layout?: FileLayout | undefined;
        readonly once?: true | undefined;
      }
    | undefined,
  columns: readonly { readonly columnId: string; readonly label: string }[],
  keeps: boolean,
): string {
  const now = layoutToForm(file?.layout, columns);
  const area = (name: string, label: string, rows: number) =>
    `<p><label>${label}<br><textarea name="${name}" rows="${rows}" cols="60">${escapeHtml(now[name] ?? '')}</textarea></label></p>`;
  const select = (
    name: string,
    label: string,
    choices: readonly (readonly [string, string])[],
  ) =>
    `<label>${label} <select name="${name}">${choices.map(([value, words]) => `<option value="${value}"${(now[name] ?? choices[0]![0]) === value ? ' selected' : ''}>${escapeHtml(words)}</option>`).join('')}</select></label>`;
  const typed = (name: string, label: string, more: string) =>
    `<label>${label} <input name="${name}" value="${escapeHtml(now[name] ?? '')}" ${more}></label>`;
  return `${keeps ? `<p><label><input type="checkbox" name="fileOnce" value="on"${file?.once ? ' checked' : ''}> Each record stands in one file at a time, and the files are numbered and listed</label><br><small>Each view counts its files from 1, so two views for the same program give the same numbers twice: use one view for each program.</small></p>` : ''}<details${file?.layout ? ' open' : ''}><summary>Written in places of its own</summary><p class="muted">Leave this empty for an ordinary file with commas and headings. The description of the other program says what stands where.</p><ul class="muted">${LAYOUT_TEXT_HELP.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>${area(LAYOUT_FORM.first, 'First row', 4)}${area(LAYOUT_FORM.each, 'Each record', 6)}${area(LAYOUT_FORM.last, 'Last row', 4)}<p>${select(
    LAYOUT_FORM.separator,
    'Between the places',
    [
      ['', 'Nothing: every place has a width'],
      ['comma', 'A comma'],
      ['semicolon', 'A semicolon'],
      ['tab', 'A tab'],
      ['bar', 'A bar |'],
    ],
  )} ${select(LAYOUT_FORM.amounts, 'Amounts', [
    ['point', '1234.50'],
    ['comma', '1234,50'],
    ['smallest', '123450'],
  ])} ${select(LAYOUT_FORM.rowEnd, 'A row ends with', [
    ['crlf', 'Two signs (CR LF)'],
    ['lf', 'One sign (LF)'],
  ])}</p><p>${typed(LAYOUT_FORM.records, 'Records in one row', `type="number" min="1" max="${MOST_SIDE_BY_SIDE}"`)} ${select(
    LAYOUT_FORM.empty,
    'A record that is not there is filled with',
    [
      ['blank', 'Blanks'],
      ['zero', 'Zeros'],
    ],
  )}</p>${area(LAYOUT_FORM.before, 'Before the records of a row, once', 2)}<p>${typed(LAYOUT_FORM.multiple, 'Fill up the rows to a multiple of', `type="number" min="0" max="${MOST_FILE_MULTIPLE}"`)} ${typed(LAYOUT_FORM.character, 'with rows of', 'maxlength="1" size="2"')}</p></details>`;
}

/** The typed patch a form describes; the service validates it. */
export function patchFromForm(
  form: CustomizeScreenSubmission,
  validationTarget?: LiteralValidationTarget,
  calculatedTarget?: CalculatedDisplayTarget,
): unknown {
  const field = (n: number, prefix = 'field') => {
    const key = `${prefix}_${n}`;
    const label = String(form[`${key}_label`] ?? '').trim();
    if (!label) return null;
    const type = String(form[`${key}_type`] ?? 'text');
    const options = String(form[`${key}_options`] ?? '')
      .split(',')
      .map((option) => option.trim())
      .filter(Boolean);
    return {
      label,
      type,
      ...(form[`${key}_unique`] ? { unique: form[`${key}_unique`] } : {}),
      ...(form[`${key}_required`] === 'on' ? { required: true } : {}),
      ...(type === 'choice' ? { options } : {}),
      ...submittedMeasure(form, key, type),
    };
  };
  switch (form.kind) {
    case 'saveWorkflow':
      return {
        kind: form.kind,
        workflow: { workflowId: form.takeOff, takenOff: true },
      };
    case 'declareJournalCostObject': {
      if (!form.operationId)
        return { kind: form.kind, entityId: form.entityId };
      const operationId = String(form.operationId ?? '');
      const [namespace, local] = operationId.split(':operation.');
      return {
        kind: form.kind,
        operationId,
        scope: form.scope,
        entityId: form.entityId,
        relationId:
          namespace + ':relation.custom_' + String(local) + '_cost_object',
      };
    }
    case 'declareOpenItemPosting': {
      const defaultRoleId = String(form.defaultRoleId ?? '');
      const allowedRoleIds = [
        ...new Set([
          defaultRoleId,
          ...Object.keys(form)
            .filter((k) => k.startsWith('role:') && form[k] === 'on')
            .map((k) => k.slice(5)),
        ]),
      ];
      return {
        kind: form.kind,
        entity: form.entity,
        defaultRoleId,
        allowedRoleIds,
        lineChoosesAccount: form.lineChoosesAccount === 'on',
        ...(form.costObjectLink
          ? { costObjectLink: String(form.costObjectLink) }
          : {}),
        ...(form.recognizeOverTime === 'endDate' ||
        form.recognizeOverTime === 'periods'
          ? { recognizeOverTime: form.recognizeOverTime }
          : {}),
        ...(typeof form.creditsInvoiceRelationId === 'string' &&
        form.creditsInvoiceRelationId
          ? { creditsInvoiceRelationId: form.creditsInvoiceRelationId }
          : {}),
        ...(form.spreadCosts ? { spreadCosts: String(form.spreadCosts) } : {}),
        ...(form.lineAccounts === 'on' ? { lineAccounts: true } : {}),
      };
    }
    case 'addDateTimeField': {
      const entity = String(form.entity ?? '');
      const [ns, local] = entity.split(':entity.');
      const label = String(form.label ?? '').trim();
      return {
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity },
        fieldId: `${ns}:field.${local}_${slug(label)}`,
        label,
        required: form.required === 'on',
        zoneSource: {
          kind:
            form.zoneSource === 'companyBusinessCalendar'
              ? 'companyBusinessCalendar'
              : 'perRecordIana',
          version: 'v1',
        },
      };
    }
    case 'retireDocumentTemplate':
      return {
        kind: form.kind,
        schemaVersion: 'northstar.document-template-retire/v1',
        ...(form.retireCustomerLinks
          ? { retireCustomerLinks: form.retireCustomerLinks.split(' ') }
          : {}),
        templateId: form.templateId,
        previousRevisionId: form.previousRevisionId,
      };
    case 'addAddressField': {
      const entity = String(form.entity ?? '');
      const [ns, local] = entity.split(':entity.');
      const label = String(form.label ?? '').trim();
      return {
        kind: 'addAddressField',
        schemaVersion: 'v6',
        entity,
        fieldId: ns + ':field.custom_' + local + '_' + slug(label),
        label,
        required: form.required === 'on',
      };
    }
    case 'addMapPlacement': {
      const fieldId = String(form.fieldId ?? '');
      return {
        kind: 'addMapPlacement',
        schemaVersion: 'v6',
        placementId: fieldId.replace(':field.', ':placement.') + '_map',
        surfaceId: form.surface,
        sectionId: form.sectionId,
        fieldId,
      };
    }
    case 'addDocumentField': {
      const entityId = String(form.entity ?? '');
      const [namespace, entity] = entityId.split(':entity.');
      if (!namespace || !entity) throw new Error('Choose a record type.');
      const label = (form.label ?? '').trim();
      const maxCount = Number(form.maxCount);
      const fieldId = `${namespace}:field.custom_${entity}_${slug(label)}`;
      const images = form.accepted === 'images';
      const named = (list: string | undefined) =>
        (list ?? '')
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean);
      // X14 slice 2: a customer category admits photos a named contact
      // uploads through a file request; it is never disclosed by itself.
      const customer = named(form.customerCategories).map((name) => ({
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        categoryId: `${namespace}:category.custom_${entity}_${slug(label)}_${slug(name)}`,
        fieldId,
        entityId,
        label: name,
        maxCount,
        required: false,
        visibility: 'customer',
        retentionClass: 'northstar.documents:retention.manual',
        documentExpiryDate: null,
        maxBytes: 20 * 1024 * 1024,
        contentTypes: ['image/jpeg', 'image/png'],
      }));
      const internal = named(form.categories);
      // Pictures only is said by a category's types, so such a field has one.
      const categories = (images && !internal.length ? [label] : internal)
        .map((name) => ({
          kind: 'addUploadCategory',
          schemaVersion: 'northstar.document-category/v1',
          categoryId: `${namespace}:category.custom_${entity}_${slug(label)}_${slug(name)}`,
          fieldId,
          entityId,
          label: name,
          maxCount,
          required: false,
          visibility: 'internal',
          retentionClass: 'northstar.documents:retention.manual',
          documentExpiryDate: null,
          maxBytes: acceptedMostBytes(images ? 'images' : 'files'),
          contentTypes: acceptedContentTypes(images ? 'images' : 'files'),
        }))
        .concat(customer);
      const field = {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        fieldId,
        entityId,
        label,
        required: form.required === 'on',
        maxCount,
        allowedCategoryIds: categories.map(({ categoryId }) => categoryId),
      };
      return categories.length
        ? { kind: 'changeSet', patches: [field, ...categories] }
        : field;
    }
    case 'addCalculatedDisplayField':
      if (!calculatedTarget)
        throw new Error('Choose a record page for the calculation.');
      return calculatedDisplayDraft(calculatedTarget, {
        label: form.label ?? '',
        operator: form.operator ?? '',
        leftFieldId: form.leftFieldId ?? '',
        rightFieldId: form.rightFieldId ?? '',
        listSurfaceId: form.listSurfaceId ?? '',
      });
    case 'addRatio':
      if (!validationTarget) throw new Error('Choose an eligible record type.');
      return ratioDraft(validationTarget, {
        label: String(form.label ?? ''),
        numerator: String(form.numerator ?? ''),
        denominator: String(form.denominator ?? ''),
        places: String(form.places ?? ''),
        percent: form.percent === 'on',
        ...shownOn(form),
      });
    case 'declareStructure':
      return {
        kind: 'declareStructure',
        schemaVersion: 'v6',
        recordType: String(form.entity ?? ''),
        lines: String(form.lines ?? ''),
        child: String(form.child ?? ''),
        quantity: String(form.quantity ?? ''),
        ...(form.batch ? { batch: String(form.batch) } : {}),
        ...(form.item ? { item: String(form.item) } : {}),
        ...(form.makes ? { makes: String(form.makes) } : {}),
        ...(form.explode ? { explode: String(form.explode) } : {}),
        ...(form.isDefault ? { isDefault: String(form.isDefault) } : {}),
      };
    case 'addLink':
      return {
        kind: 'addLink',
        entity: String(form.entity ?? ''),
        label: String(form.label ?? '').trim(),
        target: String(form.target ?? ''),
      };
    case 'addValidation':
      if (!validationTarget) throw new Error('Choose an eligible record type.');
      if (form.check === 'compareFields') {
        const [first = '', second] = String(form.otherField ?? '').split('/');
        return fieldComparisonValidationDraft(validationTarget, {
          fieldId: String(form.fieldId ?? ''),
          operator: String(form.operator ?? ''),
          otherFieldId: second ?? first,
          ...(second ? { relationId: first } : {}),
          message: String(form.message ?? ''),
          action: form.askedAt || undefined,
        });
      }
      if (form.check === 'formula') {
        const side = (name: string) =>
          Object.fromEntries(
            Object.entries(form).flatMap(([key, value]) =>
              key.startsWith(`${name}:`) && typeof value === 'string'
                ? [[key.slice(name.length + 1), value]]
                : [],
            ),
          );
        return formulaValidationDraft(validationTarget, {
          formula: String(form.formula ?? ''),
          message: String(form.message ?? ''),
          passes: side('passes'),
          refused: side('refused'),
        });
      }
      if (form.check === 'whenThen')
        return whenThenValidationDraft(validationTarget, {
          rule: whenThenSubmitted(form),
          message: String(form.message ?? ''),
        });
      if (form.check === 'atLeastOne')
        return oneOfSeveralValidationDraft(validationTarget, {
          fieldIds: Object.keys(form)
            .filter((name) => name.startsWith('one_of:') && form[name] === 'on')
            .map((name) => name.slice('one_of:'.length)),
          message: String(form.message ?? ''),
        });
      return literalValidationDraft(validationTarget, {
        fieldId: String(form.fieldId ?? ''),
        check: String(form.check ?? ''),
        limit: String(form.limit ?? ''),
        message: String(form.message ?? ''),
        action: form.askedAt || undefined,
      });
    case 'removeCompanyRule':
      return { kind: form.kind, logicBlockId: String(form.logicBlockId ?? '') };
    case 'narrowPermission':
    case 'unNarrowPermission':
      return {
        kind: form.kind,
        roleKey: form.roleKey,
        target: { kind: 'operation', id: form.operation },
        ...(form.kind === 'narrowPermission' &&
          form.own === '1' && { own: true }),
      };
    case 'addMetricCard':
      return {
        kind: 'addMetricCard',
        surface: form.surface,
        label: form.label,
        ...(form.view ? { view: form.view } : {}),
        ...(form.sumField ? { sumField: form.sumField } : {}),
      };
    case 'addRecordType':
    case 'extendRecordType': {
      const label = (form.label ?? '').trim();
      const quantityLabel = (form.priced_quantity ?? '').trim();
      const header =
        form.kind === 'addRecordType'
          ? {
              fields: Array.from({ length: FIELD_ROWS }, (_, index) =>
                field(index + 1),
              ).filter((entry) => entry !== null),
              kind: 'addRecordType',
              label,
              ...(form.one?.trim() ? { one: form.one.trim() } : {}),
              ...(form.companyOwnership
                ? { companyOwnership: form.companyOwnership }
                : {}),
            }
          : null;
      const entity = header
        ? recordTypeEntityId('northstar.app', label)
        : form.entity;
      const value = (key: string) => (form[key] ?? '').trim();
      const lines = Array.from({ length: FIELD_ROWS }, (_, index) =>
        field(index + 1, 'line'),
      ).filter((entry) => entry !== null);
      const links = Array.from({ length: 4 }, (_, index) => {
        const key = `link_${index + 1}`;
        return {
          kind: 'addLink',
          entity,
          label: value(`${key}_label`),
          target: value(`${key}_target`),
          ...(value(`${key}_required`) === 'on' ? { required: true } : {}),
          ...(value(`${key}_recipientScope`)
            ? { recipientScope: value(`${key}_recipientScope`) }
            : {}),
        };
      }).filter((entry) => entry.label || entry.target);
      const states = Array.from({ length: 8 }, (_, index) => {
        const key = `state_${index + 1}`;
        const role = value(`${key}_role`);
        const locked = ['1', 'on'].includes(value(`${key}_locked`));
        return {
          label: value(`${key}_label`),
          ...(role ? { role } : {}),
          ...(locked && { locked: true as const }),
        };
      }).filter((entry) => entry.label || entry.role || entry.locked);
      const transitions = Array.from({ length: 12 }, (_, index) => {
        const key = `transition_${index + 1}`;
        // MOVE-KIND-1: only the owner's tick says a move cancels.
        const cancels = ['1', 'on'].includes(value(`${key}_cancels`));
        return {
          label: value(`${key}_label`),
          from: value(`${key}_from`),
          to: value(`${key}_to`),
          ...(cancels && { cancels: true as const }),
        };
      }).filter((entry) => entry.from || entry.to || entry.label);
      const tableLabel = value('lines_label');
      const initial = value('initial');
      const patches = [
        ...(header
          ? [
              quantityLabel
                ? {
                    ...header,
                    pricedLines: {
                      label: tableLabel,
                      quantityLabel,
                      fields: lines,
                    },
                  }
                : header,
            ]
          : []),
        ...links,
        ...(!(header && quantityLabel) && (tableLabel || lines.length)
          ? [{ kind: 'addLineTable', entity, label: tableLabel, fields: lines }]
          : []),
        ...(initial || states.length || transitions.length
          ? [{ kind: 'declareLifecycle', entity, initial, states, transitions }]
          : []),
      ];
      return patches.length === 1 ? patches[0] : { kind: 'changeSet', patches };
    }
    case 'addField': {
      const patches = [];
      for (let n = 1; n <= FIELD_ROWS; n++) {
        const entry = field(n);
        if (!entry) {
          const key = `field_${String(n)}`;
          if (
            n === 1 ||
            (form[`${key}_type`] ?? 'text') !== 'text' ||
            form[`${key}_options`]?.trim() ||
            form[`${key}_unique`] ||
            form[`${key}_required`] === 'on'
          )
            throw new Error(`Enter a name for field ${String(n)}.`);
          continue;
        }
        const pickFrom =
          n === 1 ? String(form.field_1_pickFrom ?? '').trim() : '';
        patches.push({
          entity: form.entity,
          field: entry,
          kind: 'addField',
          ...(pickFrom && { pickFrom }),
        });
      }
      return patches.length === 1 ? patches[0] : { kind: 'changeSet', patches };
    }
    case 'addChoice':
      return {
        enumField: form.enumField,
        kind: 'addChoice',
        option: String(form.option ?? '').trim(),
      };
    case 'saveListView': {
      if (form.ready) {
        // A list an engine suggests, as this form wrote it; Customize judges
        // it like one that is typed.
        const patches = JSON.parse(String(form.ready)) as unknown[];
        return patches.length === 1
          ? patches[0]
          : { kind: 'changeSet', patches };
      }
      const totals = Array.from(
        { length: MOST_VIEW_COLUMNS },
        (_, index) => index + 1,
      )
        .filter(
          (n) =>
            form[`view_total_${n}`] === 'on' && form[`view_hide_${n}`] !== 'on',
        )
        .map((n) => form[`view_column_${n}`]);
      return {
        kind: 'saveListView',
        surface: form.surface,
        ...(form.view && { view: form.view }),
        ...(form.off === 'on' && { off: true }),
        ...(form.listLabel && { listLabel: form.listLabel }),
        ...(form.listDays && { days: Number(form.listDays) }),
        ...(totals.length && { totals }),
        ...(String(form.view_tells ?? '').trim() && {
          tells: String(form.view_tells).trim(),
        }),
        ...(form.fileDates && { fileDates: form.fileDates }),
        ...(form.fileOnce === 'on' && { fileOnce: true }),
        ...layoutOfForm(form),
        label: form.label,
        columns: Array.from(
          { length: MOST_VIEW_COLUMNS },
          (_, index) => index + 1,
        )
          .filter(
            (n) => form[`view_column_${n}`] && form[`view_hide_${n}`] !== 'on',
          )
          .sort(
            (left, right) =>
              Number(form[`view_position_${left}`]) -
              Number(form[`view_position_${right}`]),
          )
          .map((n) => form[`view_column_${n}`]),
        sort: [1, 2, 3].flatMap((n) =>
          form[`view_sort_${n}`]
            ? [
                {
                  column: form[`view_sort_${n}`],
                  direction: form[`view_sort_direction_${n}`],
                },
              ]
            : [],
        ),
        filters: Object.entries(form).flatMap<
          | { field: string; value: string }
          | { field: string; viewer: 'linkedRecord' }
          | {
              field: string;
              link: string;
              values: string[];
              except?: true;
            }
        >(([key, value]) =>
          key.startsWith('view_filter:') && value
            ? [{ field: key.slice('view_filter:'.length), value }]
            : key.startsWith('view_mine:') && value === 'on'
              ? [
                  {
                    field: key.slice('view_mine:'.length),
                    viewer: 'linkedRecord' as const,
                  },
                ]
              : key.startsWith('view_linked:')
                ? linkedFromForm(form, key.slice('view_linked:'.length), value)
                : [],
        ),
        ...conditionFromForm(form),
      };
    }
    case 'arrangeLayout': {
      if (form.formLayout)
        return {
          kind: 'arrangeLayout',
          surface: form.surface,
          upFront: Object.keys(form)
            .filter((name) => name.startsWith('front:') && form[name] === 'on')
            .map((name) => name.slice(6)),
        };
      const count = Number(form.columns ?? 0);
      const columns = Array.from({ length: count }, (_, index) => {
        const n = String(index + 1);
        return {
          field: String(form[`column_${n}_field`] ?? ''),
          hidden: form[`column_${n}_hide`] === 'on',
          available: form[`column_${n}_available`] === '1',
          label: String(form[`column_${n}_label`] ?? '').trim(),
          position: Number(form[`column_${n}_position`] ?? index + 1),
          index,
        };
      }).filter((column) => !(column.available && column.hidden));
      const ordered = columns
        .slice()
        .sort(
          (left, right) =>
            left.position - right.position || left.index - right.index,
        );
      return {
        hide: columns
          .filter((column) => column.hidden)
          .map((column) => column.field),
        kind: 'arrangeLayout',
        order: ordered
          .filter((column) => !column.hidden)
          .map((column) => column.field),
        relabel: columns
          .filter((column) => !column.hidden && column.label !== '')
          .map((column) => ({ field: column.field, label: column.label })),
        surface: form.surface,
      };
    }
    default:
      return { kind: String(form.kind ?? '') };
  }
}

/** STOP-1: the panel says that something is in the way, so no yes is offered. */
const STOPPED = /data-setup-stops="[1-9]/u;

function renderDraft(
  page: RenderPage,
  /** SIGNIN-PAGE-1: false where a change is sent for review instead. */
  approves: boolean,
  outcome: DraftOutcome,
  preview = '',
  /** GATE-1: what the check of the set-up says of it. */
  fits = '',
): CustomizeScreenResponse {
  if (outcome.status !== 'drafted') {
    return page(
      'Not drafted',
      `${pageHeading(
        outcome.status === 'unsupported'
          ? 'This change is not supported yet'
          : 'This change cannot be drafted',
        outcome.status === 'unsupported' ? 'Not supported yet' : 'Not drafted',
      )}${
        outcome.memberIndex === undefined
          ? ''
          : `<p data-customize-refused-member="${String(outcome.memberIndex)}">Change ${String(outcome.memberIndex + 1)} of the set${outcome.memberTitle ? ` (${escapeHtml(outcome.memberTitle)})` : ''} was refused, so none of the set was drafted. Edit or remove that change and draft the set again.</p>`
      }<p data-customize-refusal="${escapeHtml(outcome.code ?? outcome.missingCapability ?? outcome.status)}">${escapeHtml(outcome.message)}</p>${
        outcome.issues && outcome.issues.length > 0
          ? ((list) =>
              // PAIRS-FIX-1: a compiler refusal is said above; its record is
              // for support.
              outcome.status === 'rejected'
                ? `<details><summary>Technical details</summary>${list}</details>`
                : list)(
              `<ul>${outcome.issues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join('')}</ul>`,
            )
          : ''
      }<p>Nothing was recorded.</p>${backLink()}`,
      'data-customize-result="refused"',
      422,
    );
  }
  return page(
    'Review the change',
    `${pageHeading('Review the change', 'Drafted — nothing is live yet')}${(outcome.assumed ?? []).map((words) => `<p role="status" data-customize-assumed>${escapeHtml(words)}</p>`).join('')}${reuseSummary(outcome.reuse)}${changeSetEffects(outcome.changeSet)}${outcome.workflowPicture ? `<section class="panel"><h2>The workflow as a picture</h2>${workflowPictureHtml(outcome.workflowPicture)}</section>` : ''}${diffBlock(outcome.renderedDiff)}${outcome.issuedBefore ? `<p role="status" data-issued-before>${escapeHtml(outcome.issuedBefore)}</p>` : ''}${outcome.numbers?.length ? `<ul role="status" data-live-numbers>${outcome.numbers.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul>` : ''}${seeDrawing(outcome.patchId, outcome.renderedDiff)}${changeSetMembers(outcome.changeSet)}${preview}${fits}${approves ? (STOPPED.test(fits) ? '' : button('approve', 'Approve', { patchId: outcome.patchId, ...(outcome.workflowReviewDigest && { reviewedDigest: outcome.workflowReviewDigest }) })) : reviewOffer(outcome.review)}${backLink()}`,
    `data-customize-result="drafted" data-patch-id="${escapeHtml(outcome.patchId)}"`,
  );
}

/**
 * SHARED-RECORD-TYPE-1 (owner ruling 1): every part of each incoming record
 * type and what it became: the existing type by name, each part's target,
 * every part added or left out, so nothing is merged or dropped unseen.
 */
function reuseSummary(reuse: readonly ReuseReport[] | undefined): string {
  if (!reuse?.length) return '';
  const described = describeReuseReport(reuse);
  return reuse
    .map(
      (type, index) =>
        `<section class="panel" data-customize-reuse="${escapeHtml(type.incoming)}" data-reuse-entity="${escapeHtml(type.entity)}"><h2>${escapeHtml(described[index]!.heading)}</h2><ul>${type.parts
          .map(
            (p, at) =>
              `<li data-reuse-outcome="${escapeHtml(p.outcome)}"${p.to ? ` data-reuse-to="${escapeHtml(p.to)}"` : ''}>${escapeHtml(described[index]!.lines[at]!)}</li>`,
          )
          .join('')}</ul></section>`,
    )
    .join('');
}

/** SHARED-RECORD-TYPE-1: bring in a set of changes made elsewhere. */
function bringInForm(service: CustomizeScreenService): string {
  if (!service.proposeRecordTypeReuse) return '';
  return `<form method="post" data-customize-form="shareImport"><fieldset class="panel"><legend>Bring in a set of changes</legend><p>Paste a set of changes exported from another setup or starter. A record type whose name already exists is not refused: you choose to use the existing one or keep both.</p><label>Set of changes<textarea name="change" rows="4" cols="60" required></textarea></label><input type="hidden" name="action" value="shareImport"><p><button class="primary-action" type="submit">Check and choose</button></p></fieldset></form>`;
}

/**
 * SHARED-RECORD-TYPE-1 (owner ruling 1): the owner's own form over the
 * proposal: per incoming type, use the existing one or keep both; per part,
 * as proposed, map onto another, add as new or leave out. Every question
 * must be answered. Null when no incoming type collides.
 */
async function sharingOffer(
  service: CustomizeScreenService,
  change: unknown,
  actor?: TrustedRequestContext,
): Promise<string | null> {
  if (!service.proposeRecordTypeReuse) return null;
  const proposals = await service.proposeRecordTypeReuse(change, actor);
  if (!proposals.length) return null;
  const said: Record<string, string> = {
    same: 'already there as',
    mapped: 'mapped onto',
    added: 'added as',
    leftOut: 'left out',
  };
  const types = proposals
    .map((proposal, i) => {
      const parts = proposal.parts
        .map((part, j) => {
          const question = !('outcome' in part);
          const what = `${part.part === 'lineTable' ? 'lines' : part.part} ${part.name}`;
          const now = question
            ? part.reasons.join('; ')
            : `${said[part.outcome] ?? part.outcome} ${part.toLabel ?? ''}`;
          const maps =
            part.part === 'field'
              ? proposal.targets.fields
              : part.part === 'link'
                ? proposal.targets.links
                : [];
          const options = [
            ...(question
              ? [`<option value="">Choose…</option>`]
              : [`<option value="">As proposed</option>`]),
            ...maps.map(
              (t) =>
                `<option value="map:${escapeHtml(t.id)}">Map onto ${escapeHtml(t.label)}</option>`,
            ),
            part.part === 'rule'
              ? `<option value="add">Apply it to ${escapeHtml(proposal.label)}</option>`
              : part.part === 'recordType'
                ? ''
                : `<option value="add">Add as new</option>`,
            part.part === 'recordType'
              ? ''
              : `<option value="leaveOut">Leave out</option>`,
          ].join('');
          if (part.part === 'recordType')
            return `<li data-reuse-question="${escapeHtml(part.name)}">${escapeHtml(`${part.name}: ${now}`)}</li>`;
          return `<li${question ? ` data-reuse-question="${escapeHtml(part.name)}"` : ''}><input type="hidden" name="part:${String(i)}:${String(j)}" value="${escapeHtml(JSON.stringify({ part: part.part, name: part.name }))}"><label>${escapeHtml(`${what}: ${now}`)} <select name="choice:${String(i)}:${String(j)}"${question ? ' required' : ''}>${options}</select></label>${part.part === 'rule' ? '' : `<label>New label (for Add as new)<input name="label:${String(i)}:${String(j)}" maxlength="120"></label>`}</li>`;
        })
        .join('');
      return `<fieldset class="panel" data-customize-share="${escapeHtml(proposal.incoming)}"><legend>${escapeHtml(`Incoming ${proposal.incoming}: ${proposal.label} already exists`)}</legend><input type="hidden" name="incoming:${String(i)}" value="${escapeHtml(proposal.incoming)}"><input type="hidden" name="entity:${String(i)}" value="${escapeHtml(proposal.entity)}"><label><input type="radio" name="use:${String(i)}" value="existing" checked> Use the existing ${escapeHtml(proposal.label)}</label><ul>${parts}</ul><label><input type="radio" name="use:${String(i)}" value="keepBoth"> Keep both: name the incoming one</label><label>Name for the incoming record type<input name="keep:${String(i)}" maxlength="120"></label></fieldset>`;
    })
    .join('');
  return `${pageHeading('Share a record type', 'Nothing is drafted yet')}<form method="post" data-customize-form="shareDraft"><input type="hidden" name="action" value="shareDraft"><input type="hidden" name="change" value="${escapeHtml(JSON.stringify(change))}">${types}<p><button class="primary-action" type="submit">Draft with these choices</button></p></form>${backLink()}`;
}

/** The owner's answers on the sharing form, as the change set's `reuse`. */
export function reuseFromForm(form: CustomizeScreenSubmission): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; form[`incoming:${String(i)}`] !== undefined; i += 1) {
    const incoming = form[`incoming:${String(i)}`]!;
    if (form[`use:${String(i)}`] === 'keepBoth') {
      out.push({
        incoming,
        use: {
          kind: 'keepBoth',
          label: (form[`keep:${String(i)}`] ?? '').trim(),
        },
      });
      continue;
    }
    const parts: unknown[] = [];
    for (
      let j = 0;
      form[`part:${String(i)}:${String(j)}`] !== undefined;
      j += 1
    ) {
      const chosen = form[`choice:${String(i)}:${String(j)}`] ?? '';
      if (!chosen) continue;
      const { part, name } = JSON.parse(
        form[`part:${String(i)}:${String(j)}`]!,
      ) as {
        part: string;
        name: string;
      };
      const label = (form[`label:${String(i)}:${String(j)}`] ?? '').trim();
      parts.push({
        part,
        name,
        choice: chosen.startsWith('map:')
          ? { kind: 'map', to: chosen.slice(4) }
          : chosen === 'add'
            ? { kind: 'add', ...(label ? { label } : {}) }
            : { kind: 'leaveOut' },
      });
    }
    out.push({
      incoming,
      use: {
        kind: 'existing',
        entity: form[`entity:${String(i)}`],
        ...(parts.length ? { parts } : {}),
      },
    });
  }
  return out;
}

async function liveLinks(loadTargets: LoadTargets): Promise<string> {
  const lists = (await loadTargets()).lists.filter((list) =>
    list.surfaceId.includes('.custom_'),
  );
  return lists.length === 0
    ? ''
    : `<p>${lists
        .map(
          (list) =>
            `<a href="/?surface=${encodeURIComponent(list.surfaceId)}">Open ${escapeHtml(list.label)}</a>`,
        )
        .join(' · ')}</p>`;
}

function describe(patch: PatchSummary): string {
  const label = patch.displayLabel ?? patch.patchId;
  // CHANGE-KIND-SCAFFOLD-1: a descriptor kind states its own review line.
  const described = changeKindDescriptor(patch.kind);
  if (described) return described.builder.reviewLabel(label);
  switch (patch.kind) {
    case 'declareJournalCostObject':
      return 'Journal cost object';
    case 'declareOpenItemPosting':
      return 'Issue posting rule';
    case 'addPostingRule':
      return 'Posting rule: a named step posts to the books (its debit and credit lines are listed in the change)';
    case 'endPostingRule':
      return 'Ends a posting rule (its reverse step still reverses what it posted)';
    case 'declareDocumentTax':
      return 'Sales tax on a document';
    case 'bindRatePlan':
      return 'Rate plan binding (prices and Generate charges)';
    case 'declareLineStock':
      return 'Lines take stock';
    case 'declareLineFill':
      return 'Fill lines from a linked record';
    case 'declareStructure':
      return 'Lines can contain another list';
    case 'addLinkedStep':
      return `Linked step on “${label}”`;
    case 'declareItemFlow':
      return `Lines count toward stock planning “${label}”`;
    case 'declareDocumentGeneration':
      return `Button that creates one record from another “${label}”`;
    case 'addRecordType':
      return `New record type "${label}"`;
    case 'addField':
      return `New field "${label}"`;
    case 'addAddressField':
      return 'New address field ' + label;
    case 'addDateTimeField':
      return `New date and time field "${label}"`;
    case 'addMapPlacement':
      return 'Map placement on Record';
    case 'addDocumentField':
      return `New files field "${label}"`;
    case 'declareCustomerLink':
      return `Share a published update “${label}”`;
    case 'addDocumentTemplateRevision':
      return `Document template “${label}”`;
    case 'retireDocumentTemplate':
      return 'Retire a document template';
    case 'addChoice':
      return `New choice "${label}"`;
    case 'addLink':
      return `New link "${label}"`;
    case 'addLineTable':
      return `New line table "${label}"`;
    case 'declareLifecycle':
      return 'New states and actions';
    case 'addRecordTemplateBindingRevision':
      return 'Record template binding';
    case 'addMapViewRevision':
      return 'Map view revision';
    case 'addPopupActionRevision':
      return `Record button “${label}”`;
    case 'addPresentationRevision':
      return 'Looks and rules of a page or list';
    case 'addLayoutRevision':
      return 'Arranged form or record page';
    case 'changeSet':
      return patch.displayLabel ?? 'Grouped changes';
    case 'arrangeLayout':
      return label === 'form'
        ? 'Arranged form fields'
        : 'Arranged list columns';
    case 'saveListView':
      return `Saved list view "${label}"`;
    case 'addMetricCard':
      return `Metric card "${label}"`;
    case 'addCalculatedDisplayField':
      return `Calculated display field "${label}"`;
    case 'addValidation':
      return `Validation rule "${label}"`;
    case 'narrowPermission':
      return `Action restriction for "${label}"`;
    case 'removeCompanyRule':
      return `“${label}” taken off`;
    case 'unNarrowPermission':
      return `Removed action restriction for "${label}"`;
    // BOOKING-SLOT-1: the release diff of a resource alone is empty (§3.1).
    case 'declareBookableResource':
      return 'Bookable by named record once a role books it; nothing changes until then';
    case 'declareBookingSlot':
      return 'Booking role: adds Hold, Confirm and Cancel';
    case 'addBookingSlotTasks': {
      const { choices } = patch as { choices?: object };
      if (choices && 'exchange' in choices)
        return choices.exchange
          ? 'The booked record can be exchanged for another'
          : 'The booked record can no longer be exchanged';
      if (choices && 'dates' in choices)
        return choices.dates
          ? 'The dates of a booking can be changed on its page'
          : 'The dates of a booking can no longer be changed on its page';
      if (choices && 'late' in choices)
        return choices.late
          ? 'The booked record can be handed over after its booked end, with a new end'
          : 'The booked record can no longer be handed over after its booked end';
      if (choices && 'losses' in choices)
        return choices.losses
          ? 'What is booked can be reported lost'
          : 'What is booked can no longer be reported lost';
      if (choices && 'corrections' in choices)
        return choices.corrections
          ? 'A recorded hand-over or return can be put right on its page'
          : 'A recorded hand-over or return can no longer be put right on its page';
      if (choices && 'downTime' in choices)
        return choices.downTime
          ? 'Time the booked record did not work can be recorded, and is not charged'
          : 'Time the booked record did not work can no longer be recorded';
      if (choices && 'chargeStop' in choices)
        return choices.chargeStop
          ? 'The charge can stop before the booked record is back'
          : 'The charge can no longer stop before the booked record is back';
      if (choices && 'moments' in choices)
        return choices.moments
          ? 'It can be recorded that the booked record was collected, before it is back'
          : 'It can no longer be recorded that the booked record was collected';
      return choices && 'stock' in choices
        ? choices.stock
          ? 'Hand over and Return move stock'
          : 'Hand over and Return stop moving stock'
        : choices && 'period' in choices
          ? choices.period
            ? 'Hold takes its hours from the record’s dates'
            : 'Hold no longer takes its hours from the record'
          : 'Adds Hold, Confirm and Cancel to the record page';
    }
    case 'limitBookingStates':
      return 'When a booking role may be booked';
    default:
      return `${patch.kind} (${patch.patchId})`;
  }
}

/** UPGRADE-REPAIR-1: read before the press it stands beside. */
const underWayList = (says: readonly string[] | undefined): string =>
  says?.length
    ? `<ul data-under-way>${says.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul>`
    : '';

const answeredLabel = (answered: ScreenPatch['answered']): string =>
  answered
    ? ` <span data-answered="${answered}">· ${
        answered === 'leftOut'
          ? 'left out of the new version, or a part of it'
          : 'changed to fit the new version'
      }</span>`
    : '';

function stateLabel(state: string): string {
  return (
    {
      approved: 'Approved — ready to activate',
      drafted: 'Drafted — needs approval',
      live: 'Live',
      stale: 'Out of date — draft it again',
    }[state] ?? state
  );
}

/**
 * PUBLISH-SET-1: every member's detected permission, posting, stock, stage
 * and price or customer-access effects, above the whole-set diff, so none
 * hides in a long diff. Never claims a set has no effect (review M3).
 */
export function changeSetEffects(set: ChangeSetReview | undefined): string {
  if (!set) return '';
  const words: Readonly<Record<string, string>> = {
    permission: 'Permissions',
    posting: 'Postings',
    stock: 'Stock',
    lifecycle: 'Stages',
    price: 'Prices and customer access',
    unclassified: 'Effects not checked',
  };
  return `<section class="panel" data-customize-set-effects><h2>Check these first</h2><p>This set publishes ${String(set.memberCount)} changes together. If one is refused, none is published.</p>${
    set.effects.length === 0
      ? `<p data-customize-set-effects-none>${escapeHtml(NO_EFFECT_DETECTED)}</p>`
      : `<ul>${set.effects.map((line) => `<li data-member="${String(line.memberIndex)}" data-effect="${escapeHtml(line.effect)}">${escapeHtml(words[line.effect] ?? line.effect)} · change ${String(line.memberIndex + 1)} (${escapeHtml(line.title)}): ${escapeHtml(line.detail)}</li>`).join('')}</ul>`
  }</section>`;
}

/** PUBLISH-SET-1: one collapsible section per member, in order, never cut. */
function changeSetMembers(set: ChangeSetReview | undefined): string {
  if (!set) return '';
  return `<section class="panel" data-customize-set-members><h2>Change by change</h2>${set.members
    .map(
      (member) =>
        `<details data-member="${String(member.memberIndex)}"><summary>Change ${String(member.memberIndex + 1)} of ${String(set.memberCount)}: ${escapeHtml(member.title)}${member.effects.length ? ` · ${escapeHtml(member.effects.join(', '))}` : ''}</summary><pre>${escapeHtml(member.lines.join('\n'))}</pre></details>`,
    )
    .join('')}</section>`;
}

/** CODE-SCREEN-1: a drawing is looked at before anybody says yes to it, by the
 * person at the screen with the records they may see. What an author wrote
 * stands behind a mark in the text, so no author can begin such a line. */
const seeDrawing = (patchId: string, text: string): string =>
  /^(?:Adds|Updates) drawing “/mu.test(text)
    ? `<p><a class="secondary-action" href="/?drawingDraft=${encodeURIComponent(patchId)}" target="_blank" rel="noopener">See it with your own records</a></p>`
    : '';
/** BANK-RULES-1: the approver's text of a rule for rows begins so; what an author
 * wrote never begins a line. */
const changesRules = (text: string): boolean =>
  /^\W*(?:A rule changes|A new rule) for rows\. /mu.test(text);
const seeRules = (patchId: string, text: string): string =>
  changesRules(text)
    ? `<p><a class="secondary-action" href="/?customize&amp;ruleRows=${encodeURIComponent(patchId)}">What it would have done with the last 31 days</a></p>`
    : '';
/** What each rule of a change would have done, or why that is not said. */
async function rulesTried(
  service: CustomizeScreenService,
  patchId: string,
  actor: TrustedRequestContext | undefined,
  tryRules: RuleTrial | undefined,
): Promise<string> {
  const h = escapeHtml;
  const panel = (inner: string, stands: string) =>
    `<section class="panel" aria-label="What it would have done" data-rule-trial="${stands}"><h2>What it would have done with the last 31 days</h2>${inner}</section>`;
  const not = (words: string) =>
    panel(`<p role="alert">${h(words)}</p>`, 'refused');
  if (!service.draftedRules || !tryRules)
    return not('This cannot be looked at here.');
  try {
    const rules = await service.draftedRules(patchId, actor);
    if (!rules)
      return not(
        patchId === 'live'
          ? 'No rule of the live design may go by itself.'
          : 'This change makes no rule, or the design changed since.',
      );
    const { shown, left } = await tryRules(rules);
    if (!shown.length)
      return not('You may open no company, so it has no rows.');
    return panel(
      `<p role="status">With the rows of ${shown.length === 1 ? h(shown[0]!.company) : `${String(shown.length)} companies`} as you may see them. A rule holds in every company of yours. Nothing is booked by looking.</p>${left.length ? `<p role="alert">Not shown on this page: ${h(left.join(', '))}. The rule holds there too.</p>` : ''}${shown
        .flatMap(({ company, tried }) =>
          tried.map((one) => ({ ...one, company })),
        )
        .map(
          ({ label, says, rows, company }) =>
            `<section data-rule-tried="${h(label)}" data-rule-company="${h(company)}"><h3>${h(shown.length === 1 ? label : `${label}, ${company}`)}</h3>${says.map((one) => `<p>${h(one)}</p>`).join('')}${
              rows.length
                ? `<table><thead><tr><th scope="col">Day</th><th scope="col">Row</th><th scope="col">Amount</th><th scope="col">What it would have done</th></tr></thead><tbody>${rows
                    .map(
                      (row) =>
                        `<tr><td>${h(row.day)}</td><td>${h(row.what)}</td><td>${h(row.amount)}</td><td>${h(row.would)}</td></tr>`,
                    )
                    .join('')}</tbody></table>`
                : ''
            }</section>`,
        )
        .join('')}`,
      'done',
    );
  } catch {
    return not(
      'What it would have done could not be worked out just now. Look again before you agree to it.',
    );
  }
}
/** UPGRADE-REPAIR-1: a prepared new version, read as any change is. */
const newVersion = (
  upgradeId: string,
  renderedDiff: string,
  /** STOP-1: where it is not at hand, a press on Approve says it. */
  fits = '',
): string =>
  diffBlock(renderedDiff) +
  fits +
  (STOPPED.test(fits)
    ? ''
    : button('approve', 'Approve', { patchId: upgradeId }));

function diffBlock(text: string): string {
  return `<section class="panel" data-customize-diff><h2>What this change does</h2><pre>${escapeHtml(text)}</pre></section>`;
}

function button(
  action: string,
  label: string,
  fields: Readonly<Record<string, string>>,
): string {
  const progress =
    action === 'approve'
      ? 'Building and verifying your change… this takes about a minute.'
      : action === 'activate'
        ? 'Activating your change… this takes about a minute.'
        : '';
  return `<form method="post" data-customize-action="${action}">${Object.entries(
    fields,
  )
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join(
      '',
    )}<input type="hidden" name="action" value="${action}"><button class="primary-action" type="submit">${escapeHtml(label)}</button>${progress ? `<p role="status" hidden>${progress}</p>` : ''}</form>`;
}

function typeSelect(name: string, label: string, textOnly: boolean): string {
  return `<select name="${name}" aria-label="${escapeHtml(label)}">${FIELD_TYPES.filter(
    ([value]) => !textOnly || value === 'text',
  )
    .map(([value, text]) => `<option value="${value}">${text}</option>`)
    .join('')}</select>`;
}

function backLink(): string {
  return '<p><a href="/?customize">Back to Customize</a></p>';
}

/** A serialization failure, a deadlock or a lock wait that ran out: PostgreSQL
 *  rolled the statement's transaction back because of another session. */
const DATABASE_CONFLICTS = new Set(['40001', '40P01', '55P03']);

/** BATCH-253: refusals about an earlier check's test records already carry
 *  their own sentence and the records' names, whatever database error caused
 *  them. The same codes as the provider's VERIFICATION_REFUSAL_SENTENCES
 *  (a unit test compares the two lists). */
export const SPEAKS_FOR_ITSELF: ReadonlySet<string> = new Set([
  'VERIFICATION_PROBE_RECORDS_LEFT_LIVE',
  'VERIFICATION_PROBE_RECORDS_TOUCHED',
  'VERIFICATION_LEFTOVER_CLEANUP_FAILED',
  'VERIFICATION_PROBE_RECORD_UNREADABLE',
  'VERIFICATION_CLEANUP_INCOMPLETE',
  'VERIFICATION_CLEANUP_CONNECTION_WAIT',
]);

export function databaseConflict(error: unknown): boolean {
  const own = error as { code?: unknown; cleanupError?: { code?: unknown } };
  if (
    [own?.code, own?.cleanupError?.code].some((code) =>
      SPEAKS_FOR_ITSELF.has(String(code)),
    )
  )
    return false;
  for (
    let cause = error, depth = 0;
    typeof cause === 'object' && cause !== null && depth < 8;
    cause = (cause as { cause?: unknown }).cause, depth += 1
  )
    if (DATABASE_CONFLICTS.has(String((cause as { code?: unknown }).code)))
      return true;
  return false;
}

function renderFailure(
  page: RenderPage,
  message: string,
  code: string | null = null,
  again = '',
): CustomizeScreenResponse {
  return page(
    'Customize',
    `${pageHeading('That did not work')}<p data-customize-refusal="${escapeHtml(code ?? 'ERROR')}">${escapeHtml(message)}</p>${again}${backLink()}`,
    'data-customize-result="refused"',
    409,
  );
}

function pageHeading(title: string, status?: string): string {
  return `<header class="surface-heading customize-heading"><a class="secondary-action" href="/">Back to the application</a><div>${status ? `<p class="eyebrow">${escapeHtml(status)}</p>` : ''}<h1>${escapeHtml(title)}</h1></div></header>`;
}

type RenderPage = (
  title: string,
  body: string,
  attributes?: string,
  statusCode?: number,
) => CustomizeScreenResponse;

function renderPage(
  stylesheetHref: string,
  title: string,
  body: string,
  attributes = '',
  statusCode = 200,
): CustomizeScreenResponse {
  const stylesheet = stylesheetHref
    ? `<link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${escapeHtml(stylesheetHref)}">`
    : '';
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(title)} · 2rain</title>${stylesheet}</head><body class="standalone customize-page"><main data-customize-screen ${attributes}>${body}</main>${/role="status" hidden|data-show-when/u.test(body) ? `<script>${SURFACE_CLIENT_SCRIPT}</script>` : ''}${body.includes(' data-places ') ? `<link rel="stylesheet" href="${PLACES_STYLESHEET_HREF}"><script>${PLACES_SCRIPT}</script>` : ''}</body></html>`,
    statusCode,
  });
}

/** The offer's own digest: the builder refuses a form drafted against another offer. */
function bindingForm(offer: RecordTemplateOffer) {
  const h = escapeHtml;
  const prior = offer.previous?.body;
  const contextId = (s: RecordTemplateOffer['contexts'][number]['selector']) =>
    s.kind === 'choice' ? s.fieldId : s.kind === 'link' ? s.relationId : '';
  return `<form method="post"><fieldset class="panel"><legend>Record templates for ${h(offer.label)}</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addRecordTemplateBindingRevision"><input type="hidden" name="formId" value="${h(offer.frame.formId)}"><input type="hidden" name="source" value="${canonicalizeAndHash(offer).contentHash}"><label>Assign by <select name="contextId">${offer.contexts.map((c) => `<option value="${h(contextId(c.selector))}"${prior && contextId(prior.context) === contextId(c.selector) ? ' selected' : ''}>${h(c.label)}</option>`).join('')}</select></label><label><input type="checkbox" name="required"${prior?.required ? ' checked' : ''}>Require an assignment</label>${offer.columns
    .map((c) => {
      const pinned = prior?.columns.find((p) => p.fieldId === c.fieldId);
      return `<label>${h(c.label)} <select name="field:${h(c.fieldId)}"><option value="">Exclude</option><option value="answer"${pinned && !pinned.copyEligible ? ' selected' : ''}>Answer only</option><option value="copy"${pinned?.copyEligible ? ' selected' : ''}>Allow reviewed defaults</option></select></label><label>Allowed defaults for ${h(c.label)} (one per line, leave empty for all eligible values)<textarea name="values:${h(c.fieldId)}">${h(pinned?.audienceValues?.join('\n') ?? '')}</textarea></label>`;
    })
    .join(
      '',
    )}<button class="primary-action" name="lifecycle" value="active">Draft template binding</button>${offer.previous?.status === 'active' ? '<button class="secondary-action" name="lifecycle" value="retired">Retire template binding</button>' : ''}</fieldset></form>`;
}
function bindingFromForm(
  offers: readonly RecordTemplateOffer[],
  form: CustomizeScreenSubmission,
) {
  const offer = offers.find((o) => o.frame.formId === form.formId);
  if (!offer || canonicalizeAndHash(offer).contentHash !== form.source)
    throw new Error('This collection changed. Reopen it in Customize.');
  const fields = offer.columns.flatMap((c) => {
    const selected = form['field:' + c.fieldId];
    return selected === 'answer' || selected === 'copy'
      ? [
          {
            fieldId: c.fieldId,
            copyEligible: selected === 'copy',
            ...(selected === 'copy' &&
              form['values:' + c.fieldId]?.trim() && {
                audienceValues: form['values:' + c.fieldId]!.trim()
                  .split(/\r?\n/u)
                  .map((v) => v.trim()),
              }),
          },
        ]
      : [];
  });
  return draftTemplateBinding(offers, {
    formId: form.formId,
    lifecycle: form.lifecycle,
    required: form.required === 'on',
    contextId: form.contextId || null,
    fields,
  });
}
function collectionViewPicker(targets: CustomizationTargets) {
  const boards = targets.boards ?? [],
    calendars = targets.calendars ?? [],
    timelines = (targets.timelines ?? []).filter((t) => t.links.length),
    plans = targets.workPlans ?? [];
  const lists = new Map([
    ...plans.map((t) => [t.frame.listSurfaceId, t.listLabel] as const),
    ...[...boards, ...calendars, ...timelines].map(
      (t) => [t.frame.listSurfaceId, t.listLabel] as const,
    ),
  ]);
  if (!lists.size) return '';
  return `<form method="get"><fieldset class="panel"><legend>Add view</legend><input type="hidden" name="customize" value=""><label>Record type <select name="viewList">${[...lists].map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('')}</select></label> ${boards.length ? '<button class="primary-action" name="viewType" value="board">Add Board view</button>' : ''} ${calendars.length ? '<button class="primary-action" name="viewType" value="calendar">Add Calendar view</button>' : ''} ${timelines.length ? '<button class="primary-action" name="viewType" value="timeline">Add Timeline view</button>' : ''}${plans.length ? ' <button class="primary-action" name="viewType" value="workPlan">Work plan</button>' : ''}</fieldset></form>`;
}
/** TIMELINE-VIEW-S1 §3.1: the timeline form, script-free like the Calendar's. */
function timelineEditor(
  target: TimelineViewTarget,
  previous?: TimelineViewTarget['views'][number],
) {
  const h = escapeHtml,
    chosen = previous ? timelineViewChoices(previous.body) : undefined;
  const hidden = (k: string, v: string) =>
    `<input type="hidden" name="${k}" value="${h(v)}">`;
  const guess = timelineViewDefaults(target);
  // Never by field order: empty unless one candidate or a name says so.
  const choose = (picked: string | undefined, options: string) =>
    `<option value=""${picked ? '' : ' selected'}>Choose…</option>` + options;
  const dates = (id: string | undefined) =>
    choose(
      id,
      target.points
        .map(
          ({ point, label }) =>
            `<option value="${h(point.fieldId)}"${point.fieldId === id ? ' selected' : ''}>${h(label)}${point.granularity === 'instant' ? ' (date and time)' : ''}</option>`,
        )
        .join(''),
    );
  const links = choose(
    chosen?.relationId ?? guess.relationId,
    target.links
      .map(
        (l) =>
          `<option value="${h(l.relationId)}"${l.relationId === (chosen?.relationId ?? guess.relationId) ? ' selected' : ''}>${h(l.label)} (${h(l.rowLabel)})</option>`,
      )
      .join(''),
  );
  const facts = target.facts
    .map(
      (f) =>
        `<label><input type="checkbox" name="fact:${h(f.fieldId)}" value="yes"${chosen?.factFieldIds.includes(f.fieldId) ? ' checked' : ''}> ${h(f.label)}</label>`,
    )
    .join('');
  // SCREENS-UPGRADE-1: what a bar also says. Offered only where it can be.
  const none = (picked: string | undefined, options: string) =>
    `<option value=""${picked ? '' : ' selected'}>Not shown</option>` + options;
  const also =
    `<fieldset><legend>Bars also show</legend>` +
    (target.progress.length
      ? `<label>Percent done <select name="progress">${none(
          chosen?.progressFieldId,
          target.progress
            .map(
              (f) =>
                `<option value="${h(f.fieldId)}"${f.fieldId === chosen?.progressFieldId ? ' selected' : ''}>${h(f.label)}</option>`,
            )
            .join(''),
        )}</select></label>`
      : '') +
    (target.waits.length
      ? `<label>Waits for <select name="after">${none(
          chosen?.afterRelationId,
          target.waits
            .map(
              (w) =>
                `<option value="${h(w.relationId)}"${w.relationId === chosen?.afterRelationId ? ' selected' : ''}>${h(w.label)}</option>`,
            )
            .join(''),
        )}</select></label>`
      : `<p>To show what a ${h(target.ownerLabel)} waits for, first add a link from ${h(target.ownerLabel)} to ${h(target.ownerLabel)}.</p>`) +
    `<label><input type="checkbox" name="overlap" value="warn"${chosen?.overlap ? ' checked' : ''}> Say when two bars in one row overlap</label></fieldset>`;
  const edits = target.views
    .map(
      (v) =>
        `<a href="/?${h(new URLSearchParams({ customize: '', timeline: target.frame.listSurfaceId, editTimeline: v.surfaceId }).toString())}">Edit ${h(v.label)}${v.lifecycle === 'retired' ? ' (retired)' : ''}</a>`,
    )
    .join(' ');
  const source =
    hidden('action', 'draft') +
    hidden('kind', 'addTimelineViewRevision') +
    hidden('list', target.frame.listSurfaceId) +
    hidden('source', canonicalizeAndHash(target).contentHash) +
    (previous
      ? hidden('viewId', previous.surfaceId) +
        hidden('predecessor', previous.revisionId)
      : '');
  return (
    pageHeading(previous ? 'Edit timeline' : 'Add Timeline view') +
    edits +
    `<form method="post" class="panel">${source}<label>View name <input name="label" required maxlength="240" value="${h(previous?.label ?? target.listLabel + ' timeline')}"></label><label>One row per <select name="relation">${links}</select></label><label>Start <select name="start">${dates(chosen?.startFieldId ?? guess.startFieldId)}</select></label><label>Finish <select name="end">${dates(chosen?.endFieldId ?? guess.endFieldId)}</select></label><p>Two dates: the bar includes the finish day. Two date and times: the bar ends at the finish.</p><p>${h(timelineNotShown(target.links.length === 1 ? target.links[0]!.label : 'link'))}</p><fieldset><legend>Key facts (up to three)</legend>${facts}</fieldset>${also}${target.links.length ? '<button class="primary-action" name="lifecycle" value="active">Draft timeline</button>' : ''}${previous?.lifecycle === 'active' ? '<button name="lifecycle" value="retired">Draft removal</button>' : ''}</form>`
  );
}
function timelineSubmission(
  targets: readonly TimelineViewTarget[],
  form: CustomizeScreenSubmission,
) {
  const target = targets.find((t) => t.frame.listSurfaceId === form.list);
  if (!target || canonicalizeAndHash(target).contentHash !== form.source)
    throw new Error('The record type changed. Reopen the timeline.');
  const previous = target.views.find((v) => v.surfaceId === form.viewId);
  if (
    (form.viewId && !previous) ||
    (form.predecessor ?? '') !== (previous?.revisionId ?? '')
  )
    throw new Error('The timeline revision changed.');
  const revision = draftTimelineViewRevision(
    target,
    form.label ?? '',
    {
      relationId: form.relation ?? '',
      startFieldId: form.start ?? '',
      endFieldId: form.end ?? '',
      axis: previous?.body.axis ?? { kind: 'companyBusinessCalendar' },
      factFieldIds: target.facts
        .filter((f) => form['fact:' + f.fieldId] === 'yes')
        .map((f) => f.fieldId),
      ...(form.progress && { progressFieldId: form.progress }),
      ...(form.after && { afterRelationId: form.after }),
      ...(form.overlap === 'warn' && { overlap: 'warn' as const }),
    },
    previous,
    form.lifecycle === 'retired' ? 'retired' : 'active',
  );
  return { target, revision };
}
function timelinePreview(
  target: TimelineViewTarget,
  revision: ReturnType<typeof draftTimelineViewRevision>,
) {
  const source = revision.body.sources[0];
  if (revision.lifecycle === 'retired' || source?.kind !== 'relatedInterval')
    return '';
  const label = (id: string) =>
    target.points.find((p) => p.point.fieldId === id)?.label ?? id;
  const link = target.links.find((l) => l.relationId === source.relationId);
  const extra = timelineExtraWords(
    source,
    (id) => target.progress.find((f) => f.fieldId === id)?.label ?? id,
    (id) => target.waits.find((w) => w.relationId === id)?.label ?? id,
  );
  return `<section class="panel" aria-label="Timeline preview"><h2>Timeline preview</h2><p>One row per ${escapeHtml(link?.rowLabel ?? '')}, by the link “${escapeHtml(link?.label ?? '')}”; each ${escapeHtml(target.ownerLabel)} is a bar from ${escapeHtml(label(source.interval.start.fieldId))} to ${escapeHtml(label(source.interval.end.fieldId))}. ${escapeHtml(extra)} ${escapeHtml(timelineNotShown(link?.label ?? 'link'))} It adds no permissions.</p></section>`;
}
function calendarPreview(
  target: CalendarTarget,
  revision: ReturnType<typeof draftCalendarRevision>,
) {
  if (revision.lifecycle === 'retired') return '';
  const {
    axis,
    title,
    sources: [source],
    facts,
  } = revision.body;
  const label = (id: string) =>
    target.points.find((p) => p.point.fieldId === id)?.label ??
    target.facts.find((f) => f.fieldId === id)?.label ??
    id;
  const from = source.kind === 'pair' ? source.start : source;
  const range =
    label(from.fieldId) +
    (source.kind === 'pair' ? ' – ' + label(source.end.fieldId) : '');
  return `<section class="panel" aria-label="Calendar entry preview"><h2>Entry preview</h2><strong>${escapeHtml(target.titleLabel ?? title.fieldId)}</strong><p>${from.granularity === 'date' ? 'All day' : 'Timed'} · ${escapeHtml(range)} · ${escapeHtml(axis.kind === 'iana' ? axis.zone : 'Working company business calendar')}</p>${facts.map((f) => '<span>' + escapeHtml(label(f.fieldId)) + '</span>').join(' · ')}</section>`;
}
function calendarEditor(
  target: CalendarTarget,
  previous?: CalendarTarget['views'][number],
) {
  const h = escapeHtml,
    chosen = previous ? calendarChoices(previous.body) : undefined;
  const hidden = (k: string, v: string) =>
    `<input type="hidden" name="${k}" value="${h(v)}">`;
  const options = (id: string | undefined) =>
    target.points
      .map(
        ({ point, label }) =>
          `<option value="${h(point.fieldId)}"${point.fieldId === id ? ' selected' : ''}>${h(label)}</option>`,
      )
      .join('');
  const facts = target.facts
    .map(
      (f) =>
        `<label><input type="checkbox" name="fact:${h(f.fieldId)}" value="yes"${(chosen?.factFieldIds ?? target.defaultFacts).includes(f.fieldId) ? ' checked' : ''}> ${h(f.label)}</label>`,
    )
    .join('');
  const edits = target.views
    .map(
      (v) =>
        `<a href="/?${h(new URLSearchParams({ customize: '', calendar: target.frame.listSurfaceId, editCalendar: v.surfaceId }).toString())}">Edit ${h(v.label)}${v.lifecycle === 'retired' ? ' (retired)' : ''}</a>`,
    )
    .join(' ');
  const source =
    hidden('action', 'draft') +
    hidden('kind', 'addCalendarViewRevision') +
    hidden('list', target.frame.listSurfaceId) +
    hidden('source', canonicalizeAndHash(target).contentHash) +
    (previous
      ? hidden('viewId', previous.surfaceId) +
        hidden('predecessor', previous.revisionId)
      : '');
  return (
    pageHeading(previous ? 'Edit Calendar' : 'Add Calendar view') +
    edits +
    `<form method="post" class="panel">${source}<label>View name <input name="label" required maxlength="240" value="${h(previous?.label ?? target.listLabel + ' calendar')}"></label><label>Date or start <select name="start">${options(chosen?.startFieldId)}</select></label><label>End <select name="end"><option value="">Point event</option>${options(chosen?.endFieldId)}</select></label><label>Interval end <select name="convention"><option value="exclusive">Exclusive</option><option value="inclusiveCivil"${chosen?.endConvention === 'inclusiveCivil' ? ' selected' : ''}>Inclusive civil date</option></select></label><label>Axis time zone <input name="zone" placeholder="Working company business calendar" value="${h(chosen?.axis.kind === 'iana' ? chosen.axis.zone : '')}"></label><p>Leave the zone empty to use the working company’s business calendar.</p><fieldset><legend>Key facts (up to three)</legend>${facts}</fieldset>${target.points.length ? '<button class="primary-action" name="lifecycle" value="active">Draft Calendar</button>' : ''}${previous?.lifecycle === 'active' ? '<button name="lifecycle" value="retired">Draft retirement</button>' : ''}</form>`
  );
}
function calendarSubmission(
  targets: readonly CalendarTarget[],
  form: CustomizeScreenSubmission,
) {
  const target = targets.find((t) => t.frame.listSurfaceId === form.list);
  if (!target || canonicalizeAndHash(target).contentHash !== form.source)
    throw new Error('The collection changed. Reopen the Calendar.');
  const previous = target.views.find((v) => v.surfaceId === form.viewId);
  if (
    (form.viewId && !previous) ||
    (form.predecessor ?? '') !== (previous?.revisionId ?? '')
  )
    throw new Error('The Calendar revision changed.');
  const zone = form.zone?.trim();
  return draftCalendarRevision(
    target,
    form.label ?? '',
    {
      startFieldId: form.start ?? '',
      ...(form.end
        ? {
            endFieldId: form.end,
            endConvention:
              form.convention === 'inclusiveCivil'
                ? 'inclusiveCivil'
                : 'exclusive',
          }
        : {}),
      axis: zone ? { kind: 'iana', zone } : { kind: 'companyBusinessCalendar' },
      factFieldIds: target.facts
        .filter((f) => form['fact:' + f.fieldId] === 'yes')
        .map((f) => f.fieldId),
    },
    previous,
    form.lifecycle === 'retired' ? 'retired' : 'active',
  );
}
function boardOfferDigest(target: BoardTarget) {
  return canonicalizeAndHash({
    frame: target.frame,
    stages: target.stages.map((s) => s.stateId),
    moves: target.moves.map((m) => m.contractDigest),
    facts: target.facts.map((f) => [f.fieldId, f.fieldType]),
  }).contentHash;
}
function boardEditor(
  target: BoardTarget,
  previous?: BoardTarget['views'][number],
) {
  const h = escapeHtml;
  const stages = target.stages;
  // A new Board starts from the builder's default offer; an edit starts from
  // the predecessor's recorded choices.
  const chosen = previous
    ? {
        stateIds: previous.body.grouping.stages.map((s) => s.stateId),
        operationIds: previous.body.grouping.moves.map((m) => m.operationId),
        factFieldIds: previous.body.facts.map((f) => f.fieldId),
      }
    : defaultBoardChoices(target);
  const existing = previous
    ? ''
    : target.views
        .map((v) => {
          const params = new URLSearchParams({
            customize: '',
            board: target.frame.listSurfaceId,
            editBoard: v.surfaceId,
          });
          return `<a href="/?${h(params.toString())}">Edit ${h(v.label)}${v.lifecycle === 'retired' ? ' (retired)' : ''}</a>`;
        })
        .join(' ');
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${h(value)}">`;
  const source =
    hidden('action', 'draft') +
    hidden('kind', 'addBoardViewRevision') +
    hidden('list', target.frame.listSurfaceId) +
    hidden('source', boardOfferDigest(target)) +
    (previous
      ? hidden('viewId', previous.surfaceId) +
        hidden('predecessor', previous.revisionId)
      : '');
  const stageLabel = (id: string) =>
    stages.find((s) => s.stateId === id)?.label ?? id;
  const positions = stages
    .map((stage) => {
      const position = chosen.stateIds.indexOf(stage.stateId) + 1;
      return `<label>${h(stage.label)} <input aria-label="${h(stage.label)} position" type="number" min="1" max="64" name="stage:${h(stage.stateId)}" value="${position || ''}"></label>`;
    })
    .join('');
  const check = (name: string, label: string, on: boolean) =>
    `<label><input type="checkbox" name="${h(name)}" value="yes"${on ? ' checked' : ''}> ${h(label)}</label>`;
  const moves = target.moves
    .map((m) =>
      check(
        'move:' + m.operationId,
        `${m.label}: ${stageLabel(m.fromStateId)} to ${stageLabel(m.toStateId)}`,
        chosen.operationIds.includes(m.operationId),
      ),
    )
    .join('');
  const facts = target.facts
    .map((f) =>
      check(
        'fact:' + f.fieldId,
        f.label,
        chosen.factFieldIds.includes(f.fieldId),
      ),
    )
    .join('');
  return `${pageHeading(previous ? 'Edit Board' : 'Add Board view')}${existing ? '<nav aria-label="Existing Boards">' + existing + '</nav>' : ''}<form class="panel" method="post">${source}<label>View name <input name="label" required maxlength="240" value="${h(previous?.label ?? target.listLabel + ' board')}"></label><fieldset class="panel"><legend>Stages in display order</legend>${positions}<p>Leave a position empty to omit that stage.</p></fieldset><fieldset class="panel"><legend>Moves people can make</legend>${moves || '<p>This lifecycle has no move a Board can offer.</p>'}<p>A move is offered only between chosen stages.</p></fieldset><fieldset class="panel"><legend>Card facts (up to three)</legend>${facts || '<p>No other field is available.</p>'}</fieldset>${target.retireOnly ? '<p>This List no longer offers a Board. You can retire this one.</p>' : '<button class="primary-action" name="lifecycle" value="active">Draft Board</button>'}${previous?.lifecycle === 'active' ? `<button class="${target.retireOnly ? 'primary-action' : 'secondary-action'}" name="lifecycle" value="retired">Draft retirement</button>` : ''}</form>`;
}
function boardSubmission(
  targets: readonly BoardTarget[],
  submission: CustomizeScreenSubmission,
) {
  const target = targets.find((t) => t.frame.listSurfaceId === submission.list);
  if (!target || boardOfferDigest(target) !== submission.source)
    throw new Error('The collection changed. Choose the Board again.');
  const previous = target.views.find((v) => v.surfaceId === submission.viewId);
  if (
    (submission.viewId && !previous) ||
    (previous?.revisionId ?? '') !== (submission.predecessor ?? '')
  )
    throw new Error('This Board revision has changed. Reopen it in Customize.');
  const positions = target.stages.flatMap((s) => {
    const value = submission['stage:' + s.stateId];
    return value ? [{ state: s.stateId, order: Number(value) }] : [];
  });
  if (
    !positions.every(
      (p) => Number.isInteger(p.order) && p.order >= 1 && p.order <= 64,
    ) ||
    new Set(positions.map((p) => p.order)).size !== positions.length
  )
    throw new Error('Give each stage its own position.');
  const stateIds = positions
    .sort((a, b) => a.order - b.order)
    .map((p) => p.state);
  return draftBoardRevision(
    target,
    submission.label ?? '',
    {
      stateIds,
      // An unchecked move, or one whose stages were omitted, is not offered.
      operationIds: target.moves
        .filter(
          (m) =>
            submission['move:' + m.operationId] === 'yes' &&
            stateIds.includes(m.fromStateId) &&
            stateIds.includes(m.toStateId),
        )
        .map((m) => m.operationId),
      factFieldIds: target.facts
        .filter((f) => submission['fact:' + f.fieldId] === 'yes')
        .map((f) => f.fieldId),
    },
    previous,
    submission.lifecycle === 'retired' ? 'retired' : 'active',
  );
}
function layoutPicker(targets: readonly LayoutTarget[]) {
  if (!targets.length) return '';
  return `<form method="get"><input type="hidden" name="customize" value=""><fieldset class="panel"><legend>Arrange a form or record page</legend><label for="customize-layout-page">Page</label> <select id="customize-layout-page" name="layout">${targets.map((t) => `<option value="${escapeHtml(t.body.surfaceId + '/' + t.body.mode)}">${escapeHtml(t.label)} · ${t.body.mode}</option>`).join('')}</select> <button class="primary-action">Choose page</button></fieldset></form>`;
}
const PART_SHOWS = {
  sentence: 'One sentence for each',
  table: 'A small table',
  figures: 'Names and figures',
  talk: 'A talk, with a box to write in',
  standing: 'By where each stands, with Stop',
  ticks: 'A list to tick off',
  tree: 'A tree to open and close',
} as const;
/** RECORD-PARTS-1: what a person says of one part: its title, the columns of
 * each thing it shows, their names and order, how it is shown, and when. */
function partFields(
  { known }: LayoutTarget,
  title: string,
  entries: readonly RecordPart['entries'][number][],
  /** The part itself, where it stands already. */
  standing?: { readonly id: string; readonly when?: RecordPart['when'] },
) {
  const entry = (one: RecordPart['entries'][number], at: number) => {
    const source = known?.sources.find((s) => s.sourceId === one.source);
    const name = `entry:${String(at)}`;
    const hidden = `<input type="hidden" name="${name}:source" value="${escapeHtml(one.source)}">`;
    if (!source)
      return `<fieldset class="panel">${hidden}<legend>No longer known here</legend><p>What this showed is turned off, so nothing stands here now. It comes back when it is turned on again.</p></fieldset>`;
    const chosen = one.columns.flatMap(({ columnId, label }) => {
      const column = source.columns.find((c) => c.columnId === columnId);
      return column ? [{ ...column, own: label ?? '', shown: true }] : [];
    });
    const rest = source.columns
      .filter((c) => !chosen.some(({ columnId }) => columnId === c.columnId))
      .map((c) => ({ ...c, own: '', shown: false }));
    return `<fieldset class="panel" data-part-entry="${escapeHtml(one.source)}">${hidden}<legend>${escapeHtml(source.label)}</legend><p>${escapeHtml(source.row)}</p>${
      entries.length > 1
        ? `<label><input type="checkbox" name="${name}:off" value="yes"> Leave this out of the part</label>`
        : ''
    }<label>Heading inside the part <input name="${name}:heading" maxlength="240" value="${escapeHtml(one.heading ?? '')}"></label> <label>Shown as <select name="${name}:show">${Object.entries(
      PART_SHOWS,
    )
      .filter(([value]) =>
        isSourceForm(value) ? value === source.form : !source.formOnly,
      )
      .map(
        ([value, label]) =>
          `<option value="${value}"${value === one.show ? ' selected' : ''}>${label}</option>`,
      )
      .join(
        '',
      )}</select></label><ol>${[...chosen, ...rest].map((c, k) => `<li><label><input type="checkbox" name="${name}:column:${escapeHtml(c.columnId)}" value="yes"${c.shown ? ' checked' : ''}> ${escapeHtml(c.label)}</label> <label>Own name <input name="${name}:label:${escapeHtml(c.columnId)}" maxlength="240" value="${escapeHtml(c.own)}"></label> <label>Position <input type="number" min="1" max="99" name="${name}:at:${escapeHtml(c.columnId)}" value="${String(k + 1)}"></label></li>`).join('')}</ol>${partWays(name, source.ways ?? [], one.ways)}</fieldset>`;
  };
  return `<label>Title <input name="label" required maxlength="240" value="${escapeHtml(title)}"></label>${entries.map(entry).join('')}${partCondition(known?.values ?? [], entries[0]?.source ?? '', standing)}`;
}
/** RECORD-PARTS-1: the links under an entry, as its columns are said. */
function partWays(
  name: string,
  offered: NonNullable<KnownForPage['sources'][number]['ways']>,
  kept: RecordPart['entries'][number]['ways'],
): string {
  if (!offered.length) return '';
  const chosen = (kept ?? offered).flatMap(({ wayId, label }) => {
    const way = offered.find((one) => one.wayId === wayId);
    return way ? [{ ...way, own: kept ? (label ?? '') : '', shown: true }] : [];
  });
  const rest = offered
    .filter(({ wayId }) => !chosen.some((one) => one.wayId === wayId))
    .map((one) => ({ ...one, own: '', shown: false }));
  return `<p>Links under it. Each opens a page and does nothing by itself.</p><ol>${[...chosen, ...rest].map(({ wayId, label, own, shown }, k) => `<li><label><input type="checkbox" name="${name}:way:${escapeHtml(wayId)}" value="yes"${shown ? ' checked' : ''}> ${escapeHtml(label)}</label> <label>Own name <input name="${name}:wayLabel:${escapeHtml(wayId)}" maxlength="240" value="${escapeHtml(own)}"></label> <label>Position <input type="number" min="1" max="99" name="${name}:wayAt:${escapeHtml(wayId)}" value="${String(k + 1)}"></label></li>`).join('')}</ol>`;
}
/** The links a form left there; absent while they stand as the engine has them. */
function waysAsked(
  form: Readonly<Record<string, string>>,
  name: string,
  offered: NonNullable<KnownForPage['sources'][number]['ways']>,
): Pick<RecordPart['entries'][number], 'ways'> {
  const ways = offered
    .filter(({ wayId }) => form[`${name}:way:${wayId}`] === 'yes')
    .map(({ wayId }, k) => ({
      wayId,
      at: Number(form[`${name}:wayAt:${wayId}`] ?? k + 1),
      label: form[`${name}:wayLabel:${wayId}`]?.trim(),
    }))
    .sort((a, b) => a.at - b.at)
    .map(({ wayId, label }) => ({ wayId, ...(label && { label }) }));
  return ways.length === offered.length &&
    ways.every((way, k) => !('label' in way) && way.wayId === offered[k]!.wayId)
    ? {}
    : { ways };
}
/** RECORD-PARTS-1: when a part shows, in the rows every condition is said in. */
function partCondition(
  values: readonly ConditionValue[],
  source: string,
  standing?: { readonly id: string; readonly when?: RecordPart['when'] },
): string {
  if (!values.length) return '';
  const now = standing?.when
    ? `<p>Now it shows only while ${escapeHtml(conditionWords(standing.when.where, values))}. Say another condition below to replace it.</p><label><input type="checkbox" name="partAlways" value="yes"> Show it always again</label>`
    : '';
  return `<details${now ? ' open' : ''}><summary>Show it only when</summary>${now}${conditionRows(
    values,
    true,
    undefined,
    {
      keep: 'Show this part when',
      id: `part-${standing?.id ?? source}`.replaceAll(/[^a-z0-9-]/giu, '-'),
    },
  )}</details>`;
}
const partOfSource = (
  source: KnownForPage['sources'][number],
): RecordPart['entries'][number] => ({
  source: source.sourceId,
  // One record has one of each: they read as figures, not as a table.
  show:
    source.form ??
    ([PAGE_FACTS, PAGE_FIGURES].includes(source.sourceId)
      ? 'figures'
      : 'table'),
  columns: source.columns.slice(0, 16).map(({ columnId }) => ({ columnId })),
});
/** The part a submitted form says, in the member the assistant drafts too. */
function partAsked(
  form: Readonly<Record<string, string>>,
  { known }: LayoutTarget,
  standing: readonly RecordPart['entries'][number][],
): PartAsked {
  const entries: RecordPart['entries'][number][] = [];
  for (let at = 0; form[`entry:${String(at)}:source`]; at += 1) {
    const name = `entry:${String(at)}`;
    const id = form[`${name}:source`]!;
    if (form[`${name}:off`] === 'yes') continue;
    const source = known?.sources.find((one) => one.sourceId === id);
    const stood = standing.find((one) => one.source === id);
    if (!source) {
      if (stood) entries.push(stood);
      continue;
    }
    const show = PartShowSchema.safeParse(form[`${name}:show`]);
    const heading = form[`${name}:heading`]?.trim();
    entries.push({
      source: id,
      show: show.success ? show.data : 'table',
      ...(heading && { heading }),
      columns: source.columns
        .filter(({ columnId }) => form[`${name}:column:${columnId}`] === 'yes')
        .map(({ columnId }, k) => ({
          columnId,
          at: Number(form[`${name}:at:${columnId}`] ?? k + 1),
          label: form[`${name}:label:${columnId}`]?.trim(),
        }))
        .sort((a, b) => a.at - b.at)
        .map(({ columnId, label }) => ({ columnId, ...(label && { label }) })),
      ...waysAsked(form, name, source.ways ?? []),
    });
  }
  const more = known?.sources.find(
    ({ sourceId }) => sourceId === form.addSource,
  );
  if (more) entries.push(partOfSource(more));
  return {
    label: form.label,
    entries,
    when:
      form.partAlways === 'yes'
        ? null
        : (conditionFromForm(form) as { conditions?: Condition }).conditions,
  };
}
/** What every form of a page's layout says: which page, as it was shown. */
const layoutSource = ({ body, predecessor }: LayoutTarget): string =>
  Object.entries({
    action: 'draft',
    kind: 'addLayoutRevision',
    layout: `${body.surfaceId}/${body.mode}`,
    source: layoutDigest(body),
    predecessor: predecessor ?? '',
  })
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`,
    )
    .join('');
function layoutEditor(target: LayoutTarget) {
  const { body, known } = target;
  const input = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  const source = layoutSource(target);
  const moveControls = (
    id: string,
    label: string,
    siblings: string[],
    field: boolean,
    rename: boolean,
  ) => {
    const i = siblings.indexOf(id);
    return (
      '<form method="post">' +
      source +
      input('member', id) +
      `<fieldset class="panel"><legend>${escapeHtml(label)}</legend>${rename ? `<label>New label <input name="label" maxlength="240" value="${escapeHtml(label)}"></label> <button class="primary-action" name="edit" value="rename">Rename</button>` : ''}
    ${i > 0 ? `<button class="${rename ? 'secondary-action' : 'primary-action'}" name="edit" value="up">Move up</button>` : ''}
    ${i + 1 < siblings.length ? `<button class="${rename || i > 0 ? 'secondary-action' : 'primary-action'}" name="edit" value="down">Move down</button>` : ''}
    ${
      field && body.sections.length > 1
        ? `<label>Destination <select name="destination">${body.sections
            .filter((s) => !s.fields.some((f) => f.id === id))
            .map(
              (s) =>
                `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label.text)}</option>`,
            )
            .join(
              '',
            )}</select></label> <button class="secondary-action" name="edit" value="move">Move field</button>`
        : ''
    }</fieldset></form>`
    );
  };
  // SCREENS-UPGRADE-1: which optional fields wait for an answer of another.
  const waitControls = (id: string, label: string, required: boolean) => {
    const stood = body.showWhen?.find((one) => one.field === id);
    const rule = stood && showWhenAnswers(stood);
    const offers = (target.answers ?? []).filter(
      (one) =>
        one.field !== id &&
        one.values.length <= 64 &&
        !body.showWhen?.some((r) => r.field === one.field),
    );
    if (
      required ||
      (!rule &&
        (!offers.length ||
          body.showWhen?.some((r) => showWhenAnswers(r)?.on === id)))
    )
      return '';
    const name = (field: string) =>
      body.sections.flatMap((s) => s.fields).find((f) => f.id === field)?.label
        .text ?? field;
    const start =
      '<form method="post" data-layout-wait>' + source + input('member', id);
    return `<details class="panel"${rule ? ' open' : ''}><summary>${rule ? `Shows only for some answers of “${escapeHtml(name(rule.on))}”` : 'Show only for some answers'}</summary><p>${escapeHtml(label)} stays out of sight until the answer is chosen. A field that holds something always shows.</p>${offers
      .map(
        (offer) =>
          `${start}${input('on', offer.field)}<fieldset><legend>When “${escapeHtml(name(offer.field))}” is</legend>${offer.values
            .map(
              (v) =>
                `<label><input type="checkbox" name="answer:${escapeHtml(v.value)}" value="yes"${rule?.on === offer.field && rule.values.includes(v.value) ? ' checked' : ''}> ${escapeHtml(v.label)}</label>`,
            )
            .join(
              ' ',
            )}</fieldset><button class="secondary-action" name="edit" value="showWhen">Show only then</button></form>`,
      )
      .join(
        '',
      )}${rule ? `${start}<button class="secondary-action" name="edit" value="showWhen">Always show</button></form>` : ''}</details>`;
  };
  const page = shownPage(target);
  const partEditor = (
    id: string,
    title: string,
    entries: readonly RecordPart['entries'][number][],
    siblings: string[],
    standing?: RecordPart,
  ) => {
    const stays =
      known?.sources.find(
        (one) =>
          one.stays && entries.some(({ source: its }) => its === one.sourceId),
      )?.stays ?? (comesBack(body, id) ? COMES_BACK : undefined);
    const more = (known?.sources ?? []).filter(
      ({ sourceId }) => !entries.some(({ source: one }) => one === sourceId),
    );
    return `<section data-layout-part="${escapeHtml(id)}"><h2>${escapeHtml(title)}</h2>${moveControls(id, title, siblings, false, false)}<details><summary>What it shows</summary><form method="post">${source}${input('member', id)}${partFields(target, title, entries, standing ?? { id })}${
      more.length
        ? `<label>Also show <select name="addSource"><option value="">Nothing more</option>${more.map((one) => `<option value="${escapeHtml(one.sourceId)}">${escapeHtml(one.label)}</option>`).join('')}</select></label> `
        : ''
    }<button class="primary-action" name="edit" value="changePart">Save this part</button></form></details>${stays ? `<p data-part-stays>${escapeHtml(stays)}</p>` : `<form method="post">${source}${input('member', id)}<button class="secondary-action" name="edit" value="removePart">Take off this page</button></form>`}</section>`;
  };
  const addForms = known?.sources.length
    ? `<section data-part-add><h2>Add what the system knows</h2>${known.sources
        .map(
          (one) =>
            `<details><summary>${escapeHtml(one.label)}</summary><form method="post">${source}${partFields(target, one.label, [partOfSource(one)])}<button class="primary-action" name="edit" value="addPart">Add to this page</button></form></details>`,
        )
        .join('')}</section>`
    : '';
  return (
    `${pageHeading('Arrange ' + target.label + ' · ' + body.mode)}${target.closed ? '<p>The fields of this page stay as they are. What the system knows can be added, named, placed and taken off.</p>' : `<form class="panel" method="post">${source}<label>Section name <input name="label" required maxlength="240"></label> <button class="primary-action" name="edit" value="create">Draft new section</button></form>`}` +
    (body.mode === 'detail'
      ? ''
      : `<form class="panel" method="post" data-layout-fill>${source}<p>${body.fillFromFile === false ? 'The "Fill from file" button is hidden on this form.' : 'People can fill this form from a file with "Fill from file", where file reading is set up. They check every value and save.'}</p><button class="secondary-action" name="edit" value="${body.fillFromFile === false ? 'showFill' : 'hideFill'}">${body.fillFromFile === false ? 'Show "Fill from file"' : 'Hide "Fill from file"'}</button></form>${target.asksName || body.sameName ? `<form class="panel" method="post" data-layout-same-name>${source}<p>${body.sameName ? 'When this form is saved, it says first whether a record that is called the same is there already. The person looks, and can save all the same.' : 'This form saves without saying whether a record that is called the same is there already.'}</p><button class="secondary-action" name="edit" value="${body.sameName ? 'skipSameName' : 'askSameName'}">${body.sameName ? 'Do not ask for the same name' : 'Ask for the same name'}</button></form>` : ''}`) +
    page.order
      .map((id) => {
        const standing = page.defaults.get(id);
        if (standing)
          return partEditor(id, standing.title, standing.entries, [
            ...page.order,
          ]);
        if (PAGE_MEMBER.test(id))
          return moveControls(
            id,
            pageMemberLabel(id),
            [...page.order],
            false,
            false,
          );
        const part = body.parts?.find((one) => one.id === id);
        if (part)
          return partEditor(
            id,
            part.label.text,
            part.entries,
            body.order,
            part,
          );
        const section = body.sections.find((s) => s.id === id);
        if (!section)
          return moveControls(
            id,
            body.blocks.find((b) => b.id === id)!.label.text,
            body.order,
            false,
            false,
          );
        if (target.closed)
          return `<section><h2>${escapeHtml(section.label.text)}</h2></section>`;
        const fields = arrangeableLayoutFields(body, section);
        return `<section><h2>${escapeHtml(section.label.text)}</h2>${moveControls(id, section.label.text, body.order, false, true)}${fields
          .map(
            (f) =>
              moveControls(
                f.id,
                f.label.text,
                fields
                  .filter((entry) => entry.tier === f.tier)
                  .map((entry) => entry.id),
                true,
                true,
              ) + waitControls(f.id, f.label.text, f.required),
          )
          .join('')}</section>`;
      })
      .join('') +
    addForms
  );
}
/** OPEN-MORE-1: each tree of records on each page it can stand on and does not
 * yet, as the whole form of parts adds it: the same boxes, the same press. */
function treesOnPages({ layouts = [] }: CustomizationTargets): string {
  const h = escapeHtml;
  const forms = layouts.flatMap((target) =>
    target.body.mode !== 'detail'
      ? []
      : (target.known?.sources ?? [])
          .filter(
            ({ sourceId, form }) =>
              form === 'tree' &&
              !target.body.parts?.some(({ entries }) =>
                entries.some(({ source }) => source === sourceId),
              ),
          )
          .map(
            (one) =>
              `<details><summary>${h(`“${one.label}” on ${target.label}`)}</summary><form method="post" data-tree-part="${h(target.body.surfaceId)}">${layoutSource(target)}${partFields(target, one.label, [partOfSource(one)])}<button class="primary-action" name="edit" value="addPart">Add to this page</button></form></details>`,
          ),
  );
  return forms.length
    ? `<section class="panel"><h3>Put a tree on a page</h3><p>People open and close it there, and move a record with all that stands under it.</p>${forms.join('')}</section>`
    : '';
}
function layoutSubmission(
  targets: readonly LayoutTarget[],
  form: Readonly<Record<string, string>>,
) {
  const target = targets.find(
    (t) => t.body.surfaceId + '/' + t.body.mode === form.layout,
  );
  if (
    !target ||
    layoutDigest(target.body) !== form.source ||
    (target.predecessor ?? '') !== form.predecessor
  )
    throw new Error(
      'The page has changed. Open its current layout and draft again.',
    );
  const standing =
    target.body.parts?.find((part) => part.id === form.member)?.entries ??
    shownPage(target).defaults.get(form.member ?? '')?.entries ??
    [];
  const { body } = target;
  const answers = Object.keys(form).flatMap((key) =>
    key.startsWith('answer:') && form[key] === 'yes'
      ? [key.slice('answer:'.length)]
      : [],
  );
  if (form.edit === 'showWhen' && form.on && !answers.length)
    throw new Error('Choose at least one answer.');
  return layoutCommand(target, {
    ...((form.edit === 'addPart' || form.edit === 'changePart') && {
      part: partAsked(form, target, standing),
    }),
    action: form.edit ?? '',
    member: form.member,
    destination: form.destination,
    label: form.label,
    when:
      form.edit === 'showWhen' && form.on
        ? showWhenCondition(
            form.on,
            answers,
            body.sections
              .flatMap((section) => section.fields)
              .find((field) => field.id === form.on)?.bindingType ===
              'booleanFieldType',
          )
        : null,
  });
}

/** TICK-ACT-1: the same button block, for the ticked rows of a list. */
function tickedEditor(o: TickedButtonOffer, actionId: string | null) {
  const prior = o.existing.find(
    ({ revision }) => revision.actionId === actionId,
  );
  if (actionId && !prior)
    return (
      pageHeading('Customize a button') + '<p>Choose an available button.</p>'
    );
  const { revision, idle } = prior ?? {};
  const own =
    revision?.target.kind === 'tickedRows' ? revision.target : undefined;
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  const choice = (val: string, label: string, selected: boolean) =>
    `<option value="${escapeHtml(val)}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  const { entries, figures } = o.type;
  const asked = tickedFields(o.type);
  const how = (id: string) =>
    own?.asks.find((ask) => ask.fieldId === id)?.per ?? '';
  return `${pageHeading(o.page + ' · over the ticked rows')}${idle ? `<p role="alert">${escapeHtml(idle)}</p>` : ''}<form class="panel" method="post">${hidden('action', 'draft')}${hidden('kind', 'addPopupActionRevision')}${hidden('popup', tickedOptionId(o))}${hidden('predecessor', revision?.revisionId ?? '')}${hidden('button', revision?.actionId ?? '')}<label>Button label <input name="label" required maxlength="80" value="${escapeHtml(revision?.label.text ?? '')}"></label><label>What it does on each ticked row <select name="ticked:action" required>${choice('', 'Choose…', !own)}${entries
    .map((entry) =>
      choice(
        entry.operationId,
        entry.name +
          (entry.ticked.together.length > 1
            ? ''
            : entry.ticked.together[0] === 'all'
              ? ' (all or none)'
              : ' (each by itself)'),
        entry.operationId === own?.operationId,
      ),
    )
    .join(
      '',
    )}</select></label><label>When one row is refused <select name="ticked:together" required>${choice('', 'Choose…', !own)}${choice('all', 'Nothing is done: all rows or none', own?.together === 'all')}${choice('each', 'The others are done: each row by itself', own?.together === 'each')}</select></label>${asked.length ? `<fieldset><legend>What the person types</legend>${asked.map((f) => `<label>${escapeHtml(f.label)} <select name="${escapeHtml(`ticked:ask:${f.fieldId}`)}">${choice('', 'Do not ask', how(f.fieldId) === '')}${choice('press', 'Once for all rows', how(f.fieldId) === 'press')}${choice('row', 'In each row', how(f.fieldId) === 'row')}</select></label>`).join('')}</fieldset>` : ''}${figures.length ? `<label>Add up this number of the rows <select name="ticked:addUp">${choice('', 'Nothing', !own?.figureFieldId)}${figures.map((f) => choice(f.fieldId, f.label, f.fieldId === own?.figureFieldId)).join('')}</select></label>` : ''}<button class="primary-action">Draft button</button>${revision ? '<button class="secondary-action" name="retire" value="yes" formnovalidate>Draft retirement</button>' : ''}</form>${backLink()}`;
}

function tickedSubmission(
  lists: readonly TickedButtonOffer[],
  form: CustomizeScreenSubmission,
) {
  const ask = (per: string) =>
    Object.entries(form).flatMap(([name, value]) =>
      name.startsWith('ticked:ask:') && value === per
        ? [name.slice('ticked:ask:'.length)]
        : [],
    );
  return popupCommand(
    [],
    {
      option: form.popup,
      label: form.label,
      inputs: [],
      ...(form.button ? { actionId: form.button } : {}),
      ...(form.predecessor ? { predecessor: form.predecessor } : {}),
      retire: form.retire === 'yes',
      ...(form['ticked:action'] && form['ticked:together']
        ? {
            ticked: {
              action: form['ticked:action'],
              together: form['ticked:together'],
              askOnce: ask('press'),
              askInRow: ask('row'),
              ...(form['ticked:addUp'] ? { addUp: form['ticked:addUp'] } : {}),
            },
          }
        : {}),
    },
    lists,
  );
}
const POPUP_PLACES = {
  record: 'on the page',
  line: 'beside each line',
  row: 'beside each row',
  list: 'above the list',
  tickedRows: 'over the ticked rows',
  everyPage: 'on every page',
} as const;
const popupPlace = ({ place }: PopupOption): string | undefined =>
  place && (POPUP_PLACES as Readonly<Record<string, string>>)[place];

function popupPicker(
  options: readonly PopupOption[],
  lists: readonly TickedButtonOffer[],
) {
  const link = (o: PopupOption, actionId: string) =>
    `/?customize&amp;popup=${encodeURIComponent(popupOptionId(o))}&amp;button=${encodeURIComponent(actionId)}`;
  const edit = options.flatMap((o) =>
    o.existing
      .filter(
        (r) =>
          r.status === 'active' &&
          (o.target.kind === 'engineAction' ||
            r.target.contractVersion === o.target.contractVersion),
      )
      .map((r) => {
        const changed =
          o.idle ??
          (r.target.contractVersion === o.target.contractVersion
            ? null
            : 'What it does changed since, so it is not shown to anybody. Open it, read it and draft it again.');
        return `<li><a href="${link(o, r.actionId)}">Edit ${escapeHtml(r.label.text)} on ${escapeHtml(o.page)}</a>${changed ? ` <small data-button-idle>${escapeHtml(changed)}</small>` : ''}</li>`;
      }),
  );
  const ticked = lists.flatMap((o) =>
    o.existing.map(
      ({ revision: { actionId, label }, idle }) =>
        `<li><a href="/?customize&amp;popup=${encodeURIComponent(tickedOptionId(o))}&amp;button=${encodeURIComponent(actionId)}">Edit ${escapeHtml(label.text)} over the ticked rows of ${escapeHtml(o.page)}</a>${idle ? ` <small data-button-idle>It does nothing now. ${escapeHtml(idle)}</small>` : ''}</li>`,
    ),
  );
  const choices = [
    ...options
      .filter(({ idle }) => !idle)
      .map((o) => ({
        id: popupOptionId(o),
        words: `${o.page} — ${o.label}${popupPlace(o) ? ` (${popupPlace(o)!})` : ''}`,
      })),
    ...lists
      .filter((o) => o.type.entries.length)
      .map((o) => ({
        id: tickedOptionId(o),
        words: `${o.page} — one action (${POPUP_PLACES.tickedRows})`,
      })),
  ];
  // BUTTON-ACTS-1: an engine a company turned on before its buttons were there
  // brings none by itself; here they are added in one press.
  const missing = missingButtons(actsWithoutButton(options));
  return `${missing}${choices.length ? `<form method="get"><fieldset class="panel"><legend>Add a button</legend><input type="hidden" name="customize" value=""><label>Page and action <select name="popup">${choices.map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.words)}</option>`).join('')}</select></label><button class="primary-action">Choose fields</button></fieldset></form>` : ''}${edit.length || ticked.length ? `<ul>${[...edit, ...ticked].join('')}</ul>` : ''}`;
}

/** The acts of engines that have no button yet, to be ticked. */
const missingButtons = (
  without: ReturnType<typeof actsWithoutButton>,
): string =>
  without.length
    ? `<form method="post" data-acts-without-button><fieldset class="panel"><legend>Actions without a button</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addPopupActionRevision"><input type="hidden" name="addButtons" value="yes">${without.map((o) => `<label><input type="checkbox" name="add:${escapeHtml(popupOptionId(o))}" value="yes"> ${escapeHtml(o.page)} — ${escapeHtml(o.label)} (${escapeHtml(popupPlace(o) ?? '')})</label>`).join('')}<small class="form-hint">Tick what your people should have. One press adds what fits in one change; the rest stays on this list.</small><button class="primary-action">Add these buttons</button></fieldset></form>`
    : '';

function popupEditor(
  options: readonly PopupOption[],
  key: string,
  actionId: string | null,
) {
  const o = options.find((v) => popupOptionId(v) === key);
  const prior = o?.existing.find(
    (r) => r.actionId === actionId && r.status === 'active',
  );
  if (!o || (actionId && !prior))
    return (
      pageHeading('Customize a record button') +
      '<p>Choose an available record action.</p>'
    );
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  const choice = (val: string, label: string, selected: boolean) =>
    `<option value="${escapeHtml(val)}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  const engine = o.engine?.button;
  const retire = prior
    ? '<button class="secondary-action" name="retire" value="yes" formnovalidate>Draft retirement</button>'
    : '';
  const head = `${hidden('action', 'draft')}${hidden('kind', 'addPopupActionRevision')}${hidden('popup', key)}${hidden('contract', o.target.contractVersion)}${hidden('predecessor', prior?.revisionId ?? '')}${hidden('button', prior?.actionId ?? '')}`;
  if (o.idle)
    return `${pageHeading(`${o.page} · ${prior?.label.text ?? o.label}`)}<p data-button-idle>${escapeHtml(o.idle)}</p><form class="panel" method="post">${head}${hidden('label', prior?.label.text ?? o.label)}${retire}</form>${backLink()}`;
  const placeOf = (id: string, at: number) => {
    const found = prior?.inputs.findIndex((i) => i.binding === id) ?? -1;
    return found < 0 ? at + 1 : found + 1;
  };
  // BOOKS-EASE-1: every column with a text, once on the page: a person types a
  // few letters of it. Worked out only where a question can be picked.
  const listed =
    engine && o.fields.some(({ type }) => type === 'text')
      ? pickOffers(o)
      : null;
  const pickFrom = (f: PopupOption['fields'][number]) => {
    const from = prior?.inputs.find((i) => i.binding === f.id)?.from;
    if (!listed || f.type !== 'text') return '';
    const box = (name: string, label: string, value: string, list: string) =>
      `<label>${label} <input name="${name}:${escapeHtml(f.id)}" list="${list}" autocomplete="off" value="${escapeHtml(value)}"></label>`;
    return `<details data-pick-from${from ? ' open' : ''}><summary>Picked from a list</summary>${box('pick', 'The list and the column that is the answer', from ? listed.wordsOf('answers', from.sourceId, from.columnId) : '', 'pick-answers')}${box('beside', 'What stands beside it, from the same list', from?.beside ? listed.wordsOf('beside', from.sourceId, from.beside) : '', 'pick-beside')}<small class="form-hint">Type a few letters and choose. The person then picks one that they may see on that list, and nothing else is taken. Empty: it is typed.</small></details>`;
  };
  const fields = o.fields.map((f, at) => {
    const input = prior?.inputs.find((i) => i.binding === f.id);
    const source = input?.source;
    const group = f.within && o.fields.find(({ id }) => id === f.within);
    // BUTTON-ACTS-1: what an act asks for, in the company's words and order.
    const own = engine
      ? `<label>What it is called <input name="words:${escapeHtml(f.id)}" maxlength="80" value="${escapeHtml(input?.label?.text ?? f.label)}"></label><label>Place on the form <input type="number" min="1" max="${String(o.fields.length)}" name="place:${escapeHtml(f.id)}" value="${String(placeOf(f.id, at))}"></label>`
      : '';
    const legend = `<legend>${escapeHtml(group ? `${group.label}: ${f.label}` : f.label)}</legend>`;
    if (engine && !f.automatic)
      return `<fieldset class="panel">${legend}${own}${hidden(`source:${f.id}`, 'entry')}${pickFrom(f)}</fieldset>`;
    const fits = engine
      ? o.sources.filter((s) => takesFrom(f, s))
      : o.sources.filter(
          (s) =>
            (s.maximumLength ?? Infinity) <= (f.maximumLength ?? Infinity) &&
            (!f.required || s.required),
        );
    const fixed = engine ? 'Fixed value' : 'Fixed text';
    return `<fieldset class="panel">${legend}${own}<label>Input source <select name="source:${escapeHtml(f.id)}">${o.target.kind === 'update' ? choice('', 'Leave out', !source) : ''}${choice('entry', 'Ask the person', source?.kind === 'userEntry')}${
      f.automatic
        ? choice('constant', fixed, source?.kind === 'constant') +
          fits
            .map((s) =>
              choice(
                s.id,
                'From record · ' + s.label,
                source?.kind === 'recordField' && source.fieldId === s.id,
              ),
            )
            .join('')
        : ''
    }</select></label>${f.automatic ? `<label>${fixed} <input name="constant:${escapeHtml(f.id)}" maxlength="${f.maximumLength ?? 2000}" value="${escapeHtml(source?.kind === 'constant' ? source.value : '')}"></label>` : ''}${engine ? `${['choice', 'record', 'company'].includes(f.type) ? '<small class="form-hint">Say it by its name, as the form lists it.</small>' : ''}<label><input type="checkbox" name="asked:${escapeHtml(f.id)}" value="yes"${input?.asked ? ' checked' : ''}> The person sees it and may change it</label>${pickFrom(f)}` : ''}</fieldset>`;
  });
  const words = engine
    ? `<label>Heading of its page <input name="title" maxlength="80" value="${escapeHtml(prior?.words?.title?.text ?? '')}" placeholder="As the button"></label><label>Words of the yes <input name="yes" maxlength="80" value="${escapeHtml(prior?.words?.yes?.text ?? '')}" placeholder="As the button"></label>`
    : '';
  return `${pageHeading(o.page + ' · ' + o.label)}${engine ? `<p data-button-does>${escapeHtml(engine.does)} It stands ${escapeHtml(popupPlace(o) ?? '')}.</p>` : ''}<form class="panel" method="post">${head}<label>Button label <input name="label" required maxlength="80" value="${escapeHtml(prior?.label.text ?? o.label)}"></label>${words}${
    o.parts?.length || o.everyPage
      ? `<label>Where it stands <select name="part">${choice('', `By itself: ${popupPlace(o) ?? 'on the page'}`, !prior?.part && prior?.place !== 'everyPage')}${o.everyPage ? choice(EVERY_PAGE, 'On every page', prior?.place === 'everyPage') : ''}${(o.parts ?? []).map((one) => choice(one.id, `In the part “${one.label}”`, prior?.part === one.id)).join('')}</select></label>`
      : ''
  }${fields.join('')}${listed?.html ?? ''}${scanFields(o, prior?.scan)}<button class="primary-action">Draft button</button>${retire}</form>${backLink()}`;
}

/** BOOKS-EASE-1: the columns a question can be picked by, as words: the list,
 * then the column. What was typed is found among them by its letters. */
function pickOffers({ lists }: Pick<PopupOption, 'lists'>) {
  const all = lists?.all() ?? [];
  const of = (what: 'answers' | 'beside') =>
    all.flatMap((list) =>
      list[what].map((column) => ({
        id: `${list.id} ${column.id}`,
        label: `${list.label}: ${column.label}`,
        list: list.id,
        column: column.id,
      })),
    );
  const [answers, beside] = [of('answers'), of('beside')];
  const by = { answers, beside };
  const datalist = (id: string, some: typeof answers) =>
    `<datalist id="${id}">${some.map((one) => `<option value="${escapeHtml(one.label)}"></option>`).join('')}</datalist>`;
  return {
    html: datalist('pick-answers', answers) + datalist('pick-beside', beside),
    wordsOf: (what: 'answers' | 'beside', list: string, column: string) =>
      by[what].find((one) => one.list === list && one.column === column)
        ?.label ?? '',
    find(
      what: 'answers' | 'beside',
      words: string,
      within?: string,
    ): (typeof answers)[number] {
      const some = by[what].filter(({ list }) => !within || list === within);
      const { one, having } = pickedOne(some, words);
      if (one) return one;
      throw new Error(
        having.length
          ? `${String(having.length)} columns have “${words}”: ${having
              .slice(0, 5)
              .map(({ label }) => label)
              .join('; ')}. Type more of the one you mean.`
          : `No list${within ? ' of the answer' : ''} has a column “${words}”. Choose one that is offered.`,
      );
    },
  };
}
/** What the form sends where a button stands on every page: no part has this ID. */
const EVERY_PAGE = 'everyPage';
/** SCAN-1: whether a scan starts this button too, and for which records. */
const SCAN_ANY = 'record:anyPage';
const SCAN_LINK = 'record:link';
const SCAN_BOTH = 'record:anyPage,link';
const SCAN_HERE = 'page:';
function scanFields(o: PopupOption, now: ScanStart | undefined): string {
  const asks = o.fields.filter(({ scanned }) => scanned);
  if (!o.compared && !asks.length) return '';
  const chosen = !now
    ? ''
    : now.on === 'page'
      ? `${SCAN_HERE}${now.fills}`
      : `record:${[...now.at].sort().join()}`;
  const option = (value: string, words: string) =>
    `<option value="${escapeHtml(value)}"${value === chosen ? ' selected' : ''}>${escapeHtml(words)}</option>`;
  const values = o.compared?.values() ?? [];
  return `<fieldset class="panel"><legend>When something is scanned</legend><label>A scan starts this button <select name="scan">${option('', 'Never')}${asks
    .map((f) =>
      option(
        `${SCAN_HERE}${f.id}`,
        `On this page: what was scanned is “${f.label}”`,
      ),
    )
    .join('')}${
    o.compared
      ? option(SCAN_ANY, 'On any page: for the record that was scanned') +
        option(SCAN_LINK, 'By a tag or a QR code that a phone opens') +
        option(SCAN_BOTH, 'On any page, and by a tag or a QR code')
      : ''
  }</select></label><small class="form-hint">The scan only opens it. Whatever it writes still waits for one press.</small>${
    o.compared
      ? `<details${now?.on === 'record' && now.when ? ' open' : ''}><summary>Only for some records</summary>${conditionRows(
          values,
          true,
          now?.on === 'record' ? now.when?.where : undefined,
          {
            keep: 'Start it when',
            id: 'scan-when',
            legend: 'Which records',
          },
        )}</details>`
      : ''
  }</fieldset>`;
}
function scanFromForm(form: CustomizeScreenSubmission) {
  const { scan } = form;
  if (!scan) return {};
  if (scan.startsWith(SCAN_HERE))
    return {
      scan: { on: 'page' as const, fills: scan.slice(SCAN_HERE.length) },
    };
  const { conditions: when } = conditionFromForm(form);
  return {
    scan: {
      on: 'record' as const,
      at: scan === SCAN_BOTH ? ['anyPage', 'link'] : [scan.split(':')[1]],
      ...(when && { when }),
    },
  };
}

/** The pages that can take the button of an act which fits everywhere. */
const onAnyPage = (
  options: readonly PopupOption[],
  act: 'addStock' | 'takeOffStock',
): PopupOption[] =>
  options.filter(
    ({ engine, idle, existing, full }) =>
      engine?.kind === act && !idle && !full && !existing.length,
  );

function plainButtonsSubmission(
  options: readonly PopupOption[],
  form: CustomizeScreenSubmission,
) {
  const change = addPlainButtons(
    [
      ...actsWithoutButton(options),
      ...onAnyPage(options, 'addStock'),
      ...onAnyPage(options, 'takeOffStock'),
    ].filter((o) => form[`add:${popupOptionId(o)}`] === 'yes'),
  );
  if (!change) throw new Error('Tick at least one action.');
  return change;
}

function popupSubmission(
  options: readonly PopupOption[],
  form: CustomizeScreenSubmission,
) {
  const o = options.find(
    (o) =>
      popupOptionId(o) === form.popup &&
      form.contract === o.target.contractVersion,
  );
  if (!o)
    throw new Error('The action contract changed. Reopen the button editor.');
  // The order of a button of a Task is the Task's own.
  const place = (id: string, at: number) =>
    (o.engine && Number(form['place:' + id])) || at + 1;
  const ordered = o.fields
    .map((field, at) => ({ id: field.id, place: place(field.id, at), at }))
    .sort((a, b) => a.place - b.place || a.at - b.at);
  let offers: ReturnType<typeof pickOffers> | undefined;
  const inputs = ordered.flatMap(({ id }) => {
    const source = form['source:' + id];
    if (!source) return [];
    const label = form['words:' + id]?.trim();
    const own = {
      ...(label && { label }),
      ...(source !== 'entry' && form['asked:' + id] === 'yes'
        ? { asked: true }
        : {}),
    };
    if (source === 'entry') {
      const words = form['pick:' + id]?.trim();
      if (!words) return [{ binding: id, source, ...own }];
      offers ??= pickOffers(o);
      const answer = offers.find('answers', words);
      const beside = form['beside:' + id]?.trim();
      return [
        {
          binding: id,
          source,
          ...own,
          pick: {
            list: answer.list,
            column: answer.column,
            ...(beside && {
              beside: offers.find('beside', beside, answer.list).column,
            }),
          },
        },
      ];
    }
    return [
      source === 'constant'
        ? {
            binding: id,
            source,
            value: form['constant:' + id] ?? '',
            ...own,
          }
        : { binding: id, source: 'record', fieldId: source, ...own },
    ];
  });
  return popupCommand(options, {
    option: form.popup,
    label: form.label,
    ...(o.engine && {
      title: form.title,
      yes: form.yes,
      ...(form.part === EVERY_PAGE ? { everyPage: true } : { part: form.part }),
    }),
    contract: form.contract,
    actionId: form.button,
    predecessor: form.predecessor,
    retire: form.retire === 'yes',
    ...scanFromForm(form),
    inputs,
  });
}

const kinds = [
  ['quote', 'Quote'],
  ['purchaseOrder', 'Purchase order'],
  ['invoice', 'Invoice'],
  ['workOrder', 'Work order'],
  ['contract', 'Contract'],
] as const;
const locale = [
  ['en-CA', 'English (Canada)'],
  ['fr-CA', 'French (Canada)'],
  ['en-US', 'English (United States)'],
] as const;

function documentTemplateSelector(targets: readonly DocumentTemplateTarget[]) {
  if (!targets.length) return '';
  return `<form method="get"><fieldset class="panel"><legend>Document templates</legend>
    <input type="hidden" name="customize" value="1">
    <label>Record type <select name="documentTemplate">${options(targets.map(({ entityId, label }) => [entityId, label]))}</select></label>
    <button class="primary-action">Open templates</button></fieldset></form>`;
}

function documentTemplateForm(
  target: DocumentTemplateTarget | undefined,
  revisionId: string | null,
): string {
  if (!target)
    return (
      pageHeading('Document templates') +
      '<p>This record type is unavailable.</p><a href="/?customize">Back to Customize</a>'
    );
  const current = target.templates.find(
    (revision) => revision.revisionId === revisionId,
  );
  const baseUrl = new URLSearchParams({
    customize: '1',
    documentTemplate: target.entityId,
  });
  const retireLinks = (revisionId: string) => {
    const links = target.linkedPublications?.filter(
      (l) => l.revisionId === revisionId,
    );
    return links?.length
      ? `<label><input type="checkbox" name="retireCustomerLinks" value="${escapeHtml(links.map((l) => l.definitionId).join(' '))}"> Retire customer links for this revision · ${escapeHtml(links.map((l) => l.label).join(', '))}</label>`
      : '';
  };
  const active = target.templates
    .map((revision) => {
      const revise = new URLSearchParams(baseUrl);
      revise.set('revision', revision.revisionId);
      return `<li>${escapeHtml(revision.label)} <a href="/?${escapeHtml(revise.toString())}">Revise</a>
      <form method="post"><input type="hidden" name="action" value="draft">
      <input type="hidden" name="kind" value="retireDocumentTemplate">
      <input type="hidden" name="templateId" value="${escapeHtml(revision.templateId)}">
      <input type="hidden" name="previousRevisionId" value="${escapeHtml(revision.revisionId)}">
      ${retireLinks(revision.revisionId)}
      <button class="primary-action">Draft retirement</button></form></li>`;
    })
    .join('');
  if (current && !canReviseTemplateInForm(current, target))
    return `${pageHeading('Document templates for ' + target.label)}
      <p>${unsupportedTemplateLayout}</p><ul>${active}</ul><a href="/?customize">Back to Customize</a>`;
  const identityOptions = target.queries.flatMap((query) =>
    query.fields
      .filter(
        ({ kind }) => kind === 'textFieldType' || kind === 'integerFieldType',
      )
      .map(
        ({ fieldId, label }) =>
          [
            query.queryId + '/' + fieldId,
            label + ' (' + queryTitle(query.queryId) + ')',
          ] as const,
      ),
  );
  const headerOptions = target.queries.flatMap((query) =>
    query.fields.map(
      ({ fieldId, label }) =>
        [
          query.queryId + '/' + fieldId,
          label + ' (' + queryTitle(query.queryId) + ')',
        ] as const,
    ),
  );
  // PAPER-NAMES-1: then the fields of the records this one links to.
  const headerPlaces = [
    ...headerOptions,
    ...target.queries.flatMap((query) =>
      // PAY-FILE-1: and every amount of them in words.
      [...(query.names ?? []), ...wordsChoices(query)].map(
        ({ fieldId, label }) =>
          [
            query.queryId + '/' + fieldId,
            label + ' (' + queryTitle(query.queryId) + ')',
          ] as const,
      ),
    ),
  ];
  const firstTable =
    current?.layout.findIndex(
      ({ kind }) =>
        kind === 'table' ||
        kind === 'row' ||
        kind === 'linkedTable' ||
        kind === 'worked',
    ) ?? -1;
  const fields =
    (firstTable < 0
      ? current?.layout
      : current?.layout.slice(0, firstTable)
    )?.filter((block) => block.kind === 'field') ?? [];
  const fieldSlots = Array.from(
    { length: Math.max(6, fields.length) },
    (_, index) =>
      `<label>Field ${index + 1} <select name="field_${index}"><option value="">Leave empty</option>
      ${options(headerPlaces, fields[index] ? current?.headerQueryId + '/' + printedToken(fields[index]) : undefined)}</select></label>${whenEmptySlot('empty', index, fields[index]?.empty)}`,
  ).join('');
  const table = current?.layout.find((block) => block.kind === 'table');
  const tableOptions = target.tables.flatMap(
    ({ queryId, relationId, label, fields }) =>
      fields.map(
        ({ fieldId, label: fieldLabel }) =>
          [
            queryId + '/' + relationId + '/' + fieldId,
            label + ' · ' + fieldLabel,
          ] as const,
      ),
  );
  const tablePlaces = [
    ...tableOptions,
    ...target.tables.flatMap(({ queryId, relationId, label, names }) =>
      (names ?? []).map(
        ({ fieldId, label: fieldLabel }) =>
          [
            queryId + '/' + relationId + '/' + fieldId,
            label + ' · ' + fieldLabel,
          ] as const,
      ),
    ),
  ];
  const tableSlots = tableOptions.length
    ? Array.from(
        { length: 6 },
        (_, index) =>
          `<label>Column ${index + 1} <select name="column_${index}"><option value="">Leave empty</option>
      ${options(tablePlaces, table?.columns[index] ? [table.queryId, table.parentRelationId, placeToken(table.columns[index])].join('/') : undefined)}
    </select></label><label><input type="checkbox" name="needed_${index}"${table?.columns[index]?.empty ? ' checked' : ''}> Needed (${index + 1})</label>`,
      ).join('')
    : '';
  const linkedPart = linkedTemplateFields(target, current, headerPlaces);
  const heading = current?.layout.find((block) => block.kind === 'heading');
  const code = (draw: 'qr' | 'bars' | 'link', words: string, starts = false) =>
    `<label><input type="checkbox" name="code_${draw}"${(current ? current.layout.some((block) => block.kind === 'code' && block.draw === draw) : starts) ? ' checked' : ''}> ${words}</label>`;
  const text = current?.layout.find((block) => block.kind === 'text');
  const value = (value: string | undefined) => escapeHtml(value ?? '');

  // SCAN-1: a label asks only what a label has.
  if (target.codes && (current ? isLabel(current) : revisionId === 'label'))
    return `${pageHeading('Labels for ' + target.label)}
    ${active ? `<ul>${active}</ul>` : ''}
    <form method="post" data-customize-form="addDocumentTemplateRevision"><fieldset class="panel">
    <legend>${current ? 'Revise label' : 'New label'}</legend>
    <input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addDocumentTemplateRevision">
    <input type="hidden" name="entity" value="${escapeHtml(target.entityId)}">
    <input type="hidden" name="previousRevisionId" value="${value(current?.revisionId)}">
    <input type="hidden" name="documentKind" value="label">
    <input type="hidden" name="identity" value="${escapeHtml((current?.headerQueryId ?? target.queries[0]!.queryId) + '/')}">
    ${(['currency', 'locale'] as const).map((name) => (current ? `<input type="hidden" name="${name}" value="${escapeHtml(current.format[name])}">` : `<input type="hidden" name="${name}" value="${name === 'currency' ? 'CAD' : 'en-CA'}">`)).join('')}
    <input type="hidden" name="timeZone" value="${value(current?.format.timeZone ?? 'UTC')}">
    <input type="hidden" name="dateStyle" value="${value(current?.format.dateStyle ?? DEFAULT_TEMPLATE_DATE_STYLE)}">
    <label>Name of the label <input name="label" required maxlength="80" value="${value(current?.label)}"></label>
    <label>Size <select name="pageSize">${options(
      LABEL_SIZE_IDS.map((size) => [size, labelSizeWords(size)] as const),
      current?.format.pageSize,
    )}</select></label>
    ${code('qr', 'Its code as a QR code', true)}
    ${code('link', 'Instead: a QR code with your address, which a phone opens for whoever is signed in')}
    ${code('bars', 'Its code as bars')}
    <label>Heading <input name="heading" required maxlength="80" value="${value(heading?.text)}"></label>
    <label>Text <textarea name="body" maxlength="500">${value(text?.text)}</textarea></label>
    ${fieldSlots}
    <p>A record without a code gets no label: add or make its code first. What does not fit on the size is refused when it is printed, never left out.</p>
    <button class="primary-action">Draft label</button></fieldset></form><a href="/?customize">Back to Customize</a>`;

  // YEAR-SLIPS-1: a layout for the rows of a report asks only what it has.
  if (current ? isRowPaper(current) : revisionId === 'reportRow') {
    const slots = (
      prefix: string,
      name: string,
      choices: readonly (readonly [string, string])[],
      shown: readonly string[],
      least: number,
    ) =>
      Array.from(
        { length: Math.max(least, shown.length) },
        (_, i) =>
          `<label>${name} ${String(i + 1)} <select name="${prefix}${String(i)}"><option value="">Leave empty</option>${options(choices, shown[i])}</select></label>`,
      ).join('');
    const under = (firstTable < 0 ? [] : current!.layout.slice(firstTable))
      .flatMap((block) => (block.kind === 'field' ? [placeToken(block)] : []))
      .map((place) => `${current!.headerQueryId}/${place}`);
    const row = current?.layout.find((block) => block.kind === 'row');
    return `${pageHeading('For the rows of a report: ' + target.label)}
    ${active ? `<ul>${active}</ul>` : ''}
    <form method="post" data-customize-form="addDocumentTemplateRevision"><fieldset class="panel">
    <legend>${current ? 'Revise layout' : 'New layout for the rows of a report'}</legend>
    <input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addDocumentTemplateRevision">
    <input type="hidden" name="entity" value="${escapeHtml(target.entityId)}">
    <input type="hidden" name="previousRevisionId" value="${value(current?.revisionId)}">
    <input type="hidden" name="documentKind" value="reportRow">
    <input type="hidden" name="identity" value="${escapeHtml((current?.headerQueryId ?? target.queries[0]!.queryId) + '/')}">
    <p>A report that names this layout makes one paper for each of its rows. The figures come from the report, by the names it gives them.</p>
    <label>Name of the layout <input name="label" required maxlength="80" value="${value(current?.label)}"></label>
    <label>Heading <input name="heading" required maxlength="80" value="${value(heading?.text)}"></label>
    <label>Text <textarea name="body" maxlength="500">${value(text?.text)}</textarea></label>
    ${slots(
      'company_',
      'Of your company',
      (target.company ?? []).map((one) => [one.fieldId, one.label] as const),
      (current?.layout ?? []).flatMap((block) =>
        block.kind === 'company' ? [block.fieldId] : [],
      ),
      4,
    )}
    ${fieldSlots}
    <label>What the report divides the figures by stands under <input name="rowLabel" maxlength="80" value="${value(row?.label ?? ROW_LABEL)}"></label>
    ${slots('under_', 'Under the figures', headerPlaces, under, 3)}
    <label>Currency field <select name="currencyField"><option value="">None</option>${options(headerOptions, current?.currencyFieldId ? current.headerQueryId + '/' + current.currencyFieldId : undefined)}</select></label>
    <label>Locale <select name="locale">${options(locale, current?.format.locale)}</select></label>
    <label>Time zone <input name="timeZone" required maxlength="64" value="${escapeHtml(current?.format.timeZone ?? 'UTC')}"></label>
    <label>Currency <select name="currency">${plainOptions(['CAD', 'USD', 'EUR', 'GBP'], current?.format.currency)}</select></label>
    <label>Date format <select name="dateStyle">${plainOptions(['short', 'medium', 'long'], current?.format.dateStyle ?? DEFAULT_TEMPLATE_DATE_STYLE)}</select></label>
    <label>Page size <select name="pageSize">${plainOptions(['LETTER', 'A4'], current?.format.pageSize)}</select></label>
    <label><input type="checkbox" name="numberGrouping"${current?.format.numberGrouping !== false ? ' checked' : ''}> Group digits</label>
    <label><input type="checkbox" name="pageNumbers"${current?.pageNumbers !== false ? ' checked' : ''}> Page numbers</label>
    <button class="primary-action">Draft layout</button></fieldset></form><a href="/?customize">Back to Customize</a>`;
  }

  return `${pageHeading('Document templates for ' + target.label)}
    ${active ? `<ul>${active}</ul>` : ''}
    ${current ? '' : `<p><a href="/?${escapeHtml(new URLSearchParams({ ...Object.fromEntries(baseUrl), revision: 'reportRow' }).toString())}">New layout for the rows of a report</a></p>`}
    ${target.codes && !current ? `<p><a href="/?${escapeHtml(new URLSearchParams({ ...Object.fromEntries(baseUrl), revision: 'label' }).toString())}">New label with its code</a></p>` : ''}
    <form method="post" data-customize-form="addDocumentTemplateRevision"><fieldset class="panel">
    <legend>${current ? 'Revise template' : 'New template'}</legend>
    <input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addDocumentTemplateRevision">
    <input type="hidden" name="entity" value="${escapeHtml(target.entityId)}">
    <input type="hidden" name="previousRevisionId" value="${value(current?.revisionId)}">
    ${current ? retireLinks(current.revisionId) : ''}
    <label>Template name <input name="label" required maxlength="80" value="${value(current?.label)}"></label>
    <label>Document kind <select name="documentKind" ${current ? 'disabled' : ''}>${options(kinds, current?.documentKind)}</select></label>
    <label>Issued number <select name="identity" required>${options(current?.identityFieldId === null ? [[current.headerQueryId + '/', 'No number'], ...identityOptions] : identityOptions, current ? current.headerQueryId + '/' + (current.identityFieldId ?? '') : undefined)}</select></label>
    <label>Heading <input name="heading" required maxlength="80" value="${value(heading?.text)}"></label>
    <label>Text <textarea name="body" maxlength="500">${value(text?.text)}</textarea></label>
    ${target.codes ? code('qr', 'Print its code as a QR code') + code('bars', 'Print its code as bars') : ''}
    ${fieldSlots}
    ${headerPlaces.length > headerOptions.length || tablePlaces.length > tableOptions.length ? NAMES_WORDS : ''}
    <label>Currency field <select name="currencyField"><option value="">None</option>${options(headerOptions, current?.currencyFieldId ? current.headerQueryId + '/' + current.currencyFieldId : undefined)}</select></label>
    ${
      tableSlots
        ? `<details><summary>Line table</summary><label>Table heading <input name="tableLabel" maxlength="80" value="${value(table?.label)}"></label>
      ${tableSlots}<p>Without a tick an empty cell stays empty. With “Needed”, a paper with that cell empty is not made, and the person is told which.</p>
      <label>Sort lines by <select name="lineOrder"><option value="">Their own order</option>${options(tablePlaces, table?.order ? [table.queryId, table.parentRelationId, placeToken(table.order)].join('/') : undefined)}</select></label>
      <label>Which comes first <select name="lineOrderDirection">${options(
        [
          ['ascending', 'Lowest or earliest'],
          ['descending', 'Highest or latest'],
        ],
        table?.order?.direction,
      )}</select></label>
      <label>Line currency field <select name="lineCurrency"><option value="">None</option>
      ${options(tableOptions, table?.currencyFieldId ? [table.queryId, table.parentRelationId, table.currencyFieldId].join('/') : undefined)}</select></label></details>`
        : ''
    }
    ${linkedPart}
    <label>Locale <select name="locale">${options(locale, current?.format.locale)}</select></label>
    <label>Time zone <input name="timeZone" required maxlength="64" value="${escapeHtml(current?.format.timeZone ?? 'UTC')}"></label>
    <label>Currency <select name="currency">${plainOptions(['CAD', 'USD', 'EUR', 'GBP'], current?.format.currency)}</select></label>
    <label>Date format <select name="dateStyle">${plainOptions(['short', 'medium', 'long'], current?.format.dateStyle ?? DEFAULT_TEMPLATE_DATE_STYLE)}</select></label>
    <label>Page size <select name="pageSize">${plainOptions(['LETTER', 'A4'], current?.format.pageSize)}</select></label>
    <label><input type="checkbox" name="numberGrouping"${current?.format.numberGrouping !== false ? ' checked' : ''}> Group digits</label>
    <label><input type="checkbox" name="pageNumbers"${current?.pageNumbers !== false ? ' checked' : ''}> Page numbers</label>
    <button class="primary-action">Draft template revision</button></fieldset></form><a href="/?customize">Back to Customize</a>`;
}

/** PAPERS-GAPS-1: what a printed field does when it is empty. */
const whenEmptySlot = (
  name: 'empty' | 'underEmpty',
  index: number,
  chosen: string | undefined,
): string =>
  `<label>If empty (${name === 'empty' ? '' : 'under '}${String(index + 1)}) <select name="${name}_${String(index)}">${options(
    [
      ['', 'Print its name with nothing'],
      ['leaveOut', 'Leave the line out'],
      ['stop', 'Needed: make no paper'],
    ],
    chosen ?? '',
  )}</select></label>`;

/** PAPER-NAMES-1. */
const NAMES_WORDS =
  '<p>A choice such as “Customer · Name” prints a field of the record that link names, as the person who makes the paper may see it. What they may not see stays empty, and they are told so first. An issued invoice or bill prints it as it was when it was issued.</p>';

/** PAPERS-LINKED-1: records that link here, and what stands under the tables. */
function linkedTemplateFields(
  target: DocumentTemplateTarget,
  current: DocumentTemplateTarget['templates'][number] | undefined,
  headerOptions: readonly (readonly [string, string])[],
): string {
  const table = current?.layout.find((block) => block.kind === 'linkedTable');
  const at = (...parts: (string | undefined)[]) =>
    parts.every((part) => part !== undefined) ? parts.join('/') : undefined;
  const linkedOptions = (target.linked ?? []).flatMap((entry) =>
    entry.fields.map(
      ({ fieldId, label }) =>
        [
          `${entry.queryId}/${entry.relationId}/${fieldId}`,
          `${entry.label} · ${label}`,
        ] as const,
    ),
  );
  const lineOptions = (target.linked ?? []).flatMap((entry) =>
    entry.lines.flatMap((line) =>
      line.fields.map(
        ({ fieldId, label }) =>
          [
            `${entry.queryId}/${entry.relationId}/${line.queryId}/${line.relationId}/${fieldId}`,
            `${entry.label} · ${line.label} · ${label}`,
          ] as const,
      ),
    ),
  );
  /** PAPER-NAMES-1: the same choices, with fields of the records these name. */
  const linkedPlaces = [
    ...linkedOptions,
    ...(target.linked ?? []).flatMap((entry) =>
      (entry.names ?? []).map(
        ({ fieldId, label }) =>
          [
            `${entry.queryId}/${entry.relationId}/${fieldId}`,
            `${entry.label} · ${label}`,
          ] as const,
      ),
    ),
  ];
  const linePlaces = [
    ...lineOptions,
    ...(target.linked ?? []).flatMap((entry) =>
      entry.lines.flatMap((line) =>
        (line.names ?? []).map(
          ({ fieldId, label }) =>
            [
              `${entry.queryId}/${entry.relationId}/${line.queryId}/${line.relationId}/${fieldId}`,
              `${entry.label} · ${line.label} · ${label}`,
            ] as const,
        ),
      ),
    ),
  ];
  const token = (
    column: Parameters<typeof placeToken>[0] | undefined,
  ): string | undefined => column && placeToken(column);
  const own = (fieldId: string | undefined) =>
    at(table?.queryId, table?.relationId, fieldId);
  const line = (fieldId: string | undefined) =>
    at(
      table?.queryId,
      table?.relationId,
      table?.lines?.queryId,
      table?.lines?.relationId,
      fieldId,
    );
  const select = (
    label: string,
    name: string,
    empty: string,
    choices: readonly (readonly [string, string])[],
    selected: string | undefined,
  ) =>
    `<label>${label} <select name="${name}"><option value="">${empty}</option>${options(choices, selected)}</select></label>`;
  const direction = (label: string, name: string, chosen: string | undefined) =>
    `<label>${label} <select name="${name}">${options(
      [
        ['ascending', 'Lowest or earliest first'],
        ['descending', 'Highest or latest first'],
      ],
      chosen,
    )}</select></label>`;
  const slots = (label: string, name: string, each: (i: number) => string) =>
    Array.from({ length: 6 }, (_, index) =>
      each(index)
        .replace('@@', `${label} ${index + 1}`)
        .replace('##', name + index),
    ).join('');
  const leaveOptions = (target.linked ?? []).flatMap((entry) =>
    (entry.stages ?? []).map(
      ({ stateId, label }) =>
        [
          `${entry.queryId}/${entry.relationId}/${stateId}`,
          `${entry.label} · ${label}`,
        ] as const,
    ),
  );
  const lineLeaveOptions = (target.linked ?? []).flatMap((entry) =>
    entry.lines.flatMap((under) =>
      (under.stages ?? []).map(
        ({ stateId, label }) =>
          [
            `${entry.queryId}/${entry.relationId}/${under.queryId}/${under.relationId}/${stateId}`,
            `${entry.label} · ${under.label} · ${label}`,
          ] as const,
      ),
    ),
  );
  /** Nothing is guessed from a stage: the owner names what is not printed. */
  const leaveOut = (
    name: string,
    choices: readonly (readonly [string, string])[],
    chosen: readonly (string | undefined)[],
  ) =>
    choices.length
      ? `<fieldset><legend>Leave out records in these stages</legend><p>Choose none and every record is printed, cancelled ones too, each with its stage beside it.</p>${slots('Stage', name, (index) => select('@@', '##', 'None', choices, chosen[index]))}</fieldset>`
      : '';
  const workedOptions = target.queries.flatMap((query) =>
    (query.worked ?? []).map(
      ({ fieldId, label }) =>
        [
          `${query.queryId}/${fieldId}`,
          `${label}, worked out (${queryTitle(query.queryId)})`,
        ] as const,
    ),
  );
  const start =
    current?.layout.findIndex(
      ({ kind }) =>
        kind === 'table' || kind === 'linkedTable' || kind === 'worked',
    ) ?? -1;
  const under =
    start < 0
      ? []
      : current!.layout
          .slice(start)
          .flatMap((block) =>
            block.kind === 'field' || block.kind === 'worked'
              ? [
                  `${current!.headerQueryId}/${block.kind === 'field' ? printedToken(block) : block.fieldId}`,
                ]
              : [],
          );
  const underEmpty =
    start < 0
      ? []
      : current!.layout
          .slice(start)
          .flatMap((block) =>
            block.kind === 'field'
              ? [block.empty]
              : block.kind === 'worked'
                ? [undefined]
                : [],
          );
  const linked = linkedOptions.length
    ? `<details${table ? ' open' : ''}><summary>Records that link here</summary>
      <p>Prints every record that links to this one through the link you choose. A person who may not see them is told so before the paper is made.</p>
      <label>Table heading <input name="linkedLabel" maxlength="80" value="${escapeHtml(table?.label ?? '')}"></label>
      ${slots('Column', 'linked_', (index) => select('@@', '##', 'Leave empty', linkedPlaces, own(token(table?.columns[index]))))}
      ${select('In order of', 'linkedOrder', 'The first column', linkedOptions, own(table?.order?.fieldId))}
      ${direction('Order', 'linkedOrderDirection', table?.order?.direction)}
      ${leaveOut('linkedLeave_', leaveOptions, (table?.leaveOut ?? []).map(own))}
      ${select('Add up', 'linkedSum', 'Nothing', linkedOptions, own(table?.sum?.fieldId))}
      <label>Name of the sum <input name="linkedSumLabel" maxlength="80" value="${escapeHtml(table?.sum?.label ?? '')}" placeholder="Total"></label>
      ${
        lineOptions.length
          ? `<fieldset><legend>Under each of them</legend>
      ${slots('Line column', 'linkedLine_', (index) => select('@@', '##', 'Leave empty', linePlaces, line(token(table?.lines?.columns[index]))))}
      ${select('Lines in order of', 'linkedLineOrder', 'The line number, or the first column', lineOptions, line(table?.lines?.order?.fieldId))}
      ${leaveOut('linkedLineLeave_', lineLeaveOptions, (table?.lines?.leaveOut ?? []).map(line))}
      ${direction('Order of the lines', 'linkedLineOrderDirection', table?.lines?.order?.direction)}</fieldset>`
          : ''
      }</details>`
    : '';
  return `${linked}
    <details${under.length ? ' open' : ''}><summary>Under the tables</summary>
      <p>A worked-out figure prints as the record’s page shows it.</p>
      ${slots('Figure', 'under_', (index) => select('@@', '##', 'Leave empty', [...workedOptions, ...headerOptions], under[index]) + whenEmptySlot('underEmpty', index, underEmpty[index]))}</details>`;
}

function queryTitle(id: string) {
  return id.split(':query.')[1]?.replaceAll('_', ' ') ?? id;
}

function plainOptions(
  choices: readonly string[],
  selected: string | undefined,
) {
  return options(
    choices.map((value) => [value, value]),
    selected,
  );
}

function options(
  choices: readonly (readonly [string, string])[],
  selected?: string,
) {
  return choices
    .map(
      ([value, label]) =>
        `<option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`,
    )
    .join('');
}

/**
 * OWNER-ACTIVATION-3: the owner's go-live setting. A design made in Customize
 * goes live when another person approves it; this decides whether an upgrade
 * that was reviewed and approved the same way goes live automatically
 * (Recommended) or waits for an operator. Only a staff owner may change it.
 */
/**
 * STAFF-APPROVAL-MERGE-1 (review M2): what the status line's Withdraw button
 * did, in one sentence, with the way back.
 */
export function renderStaffReviewWithdrawn(
  withdrawn: boolean,
  stylesheetHref: string,
) {
  return renderPage(
    stylesheetHref,
    'Review request',
    pageHeading('Review request') +
      (withdrawn
        ? '<p class="panel" role="status" data-review-withdrawn>Withdrawn. It no longer counts against your limit, and nobody can approve it. Open the change again and choose Send for review to send it again.</p>'
        : '<p class="panel" role="status" data-review-not-withdrawn>Nothing was withdrawn: the request was already decided, refused or lapsed.</p>'),
  );
}

export function renderStaffActivationSettings(
  settings: {
    readonly upgrades: 'automatic' | 'hold';
    readonly owner: boolean;
    readonly housekeeping?: HousekeepingShown;
  },
  stylesheetHref: string,
  saved: boolean,
) {
  // SIGNIN-CARE-1: what runs here without a press; only the deployment opens it.
  const words =
    settings.housekeeping && housekeepingWords(settings.housekeeping);
  const housekeeping = words
    ? `<section class="panel" data-housekeeping><h2>Done without a press</h2><ul>${words.jobs.map((job) => `<li data-housekeeping-job="${job.job}" data-on="${job.on ? 'yes' : 'no'}">${escapeHtml(job.text)}</li>`).join('')}</ul>${words.waiting ? `<p data-housekeeping-overdue>${escapeHtml(words.waiting)}</p>` : ''}<p>Whoever runs this installation opens and closes these, and names your ruling when they do.</p></section>`
    : '';
  const choice = (value: 'automatic' | 'hold', label: string) =>
    `<label><input type="radio" name="activationUpgrades" value="${value}"${settings.upgrades === value ? ' checked' : ''}${settings.owner ? '' : ' disabled'}> ${label}</label>`;
  return renderPage(
    stylesheetHref,
    'Go-live settings',
    pageHeading('Go-live settings') +
      (saved
        ? '<p class="panel" role="status" data-activation-settings-saved>Saved.</p>'
        : '') +
      '<form class="panel" method="post"><fieldset><legend>When a reviewed upgrade is approved by another person</legend>' +
      choice('automatic', 'Make it live automatically (Recommended)') +
      choice('hold', 'Wait until an operator makes it live') +
      '</fieldset><p>Designs you make in Customize always go live once another person approves them. A deployment can still hold upgrades whatever this says.</p>' +
      (settings.owner
        ? '<button class="primary-action" type="submit">Save</button>'
        : '<p>Only an owner can change this.</p>') +
      '</form>' +
      housekeeping,
    `data-activation-upgrades="${settings.upgrades}"`,
  );
}

/**
 * LOT-SERIAL-2: the owner's switch, company by company. Turning it on takes
 * two steps: choose the company, then read the permanent sentence, tick it and
 * confirm. The database refuses anyone but the owner whatever is posted.
 */
export function renderStockTrackingSettings(
  settings: StockTrackingSettings,
  companies: StaffNameList,
  stylesheetHref: string,
  chosen: string | null,
  turnedOn: boolean,
  reasons = '',
) {
  const h = escapeHtml;
  const { words } = settings;
  const company = companies.rows.find((row) => row.id === chosen);
  const heading = pageHeading('Lot and serial numbers');
  const alert = settings.refusal
    ? `<p class="panel" role="alert" data-stock-tracking-refused>${h(settings.refusal)}</p>`
    : '';
  if (
    settings.owner &&
    company &&
    !turnedOn &&
    !settings.enabledAt.has(company.id)
  )
    return renderPage(
      stylesheetHref,
      'Lot and serial numbers',
      heading +
        alert +
        `<form class="panel" method="post" data-stock-tracking-confirm><h2>${h(words.label)} for ${h(company.name)}</h2><p>${h(words.screenText)}</p><input type="hidden" name="stockTrackingCompany" value="${h(company.id)}"><label><input type="checkbox" name="stockTrackingConfirmation" value="${h(words.confirmation)}" required> ${h(words.confirmation)}</label><button class="primary-action" type="submit">Turn on for ${h(company.name)}, for good</button></form><p class="panel"><a href="/?customize=stock-tracking">Back without turning it on</a></p>`,
    );
  const rows = companies.rows
    .map((row) => {
      const since = settings.enabledAt.get(row.id);
      const state = since
        ? `On since ${h(since.slice(0, 10))}`
        : settings.owner
          ? `Off <form method="post"><input type="hidden" name="stockTrackingCompany" value="${h(row.id)}"><button type="submit" class="secondary-action">Turn on for ${h(row.name)}</button></form>`
          : 'Off';
      return `<li data-stock-tracking-company="${h(row.id)}"><strong>${h(row.name)}</strong>${row.detail ? ' · ' + h(row.detail) : ''}: ${state}</li>`;
    })
    .join('');
  return renderPage(
    stylesheetHref,
    'Lot and serial numbers',
    heading +
      alert +
      (turnedOn && company
        ? `<p class="panel" role="status" data-stock-tracking-on>${h(words.label)} is on for ${h(company.name)}. Choose Tracking on an item before its first stock movement.</p>`
        : '') +
      `<section class="panel"><p>${h(words.screenText)}</p><ul>${rows}</ul>${companies.more ? '<p>Only the first companies are listed.</p><form method="get"><input type="hidden" name="customize" value="stock-tracking"><label>Company <input name="search"></label><button type="submit">Search</button></form>' : ''}${settings.owner ? '' : '<p>Only the owner can turn this on.</p>'}</section>` +
      reasons,
  );
}

/**
 * STOCK-REASON-1: on the same page, whether each company asks why its stock is
 * corrected, and its history. The first press changes nothing: it leads to
 * `renderStockReasonYes`, which says in words what changes and for whom.
 */
export function stockReasonSection(
  { owner, companies: known, refusal, words }: StockReasonSettings,
  companies: StaffNameList,
  changed: string | null,
): string {
  const h = escapeHtml;
  const rows = companies.rows.flatMap((row) => {
    const now = known.get(row.id);
    if (!now) return [];
    const press = owner
      ? ` <form method="post"><input type="hidden" name="stockReasonCompany" value="${h(row.id)}"><input type="hidden" name="stockReasonAsks" value="${now.asks ? 'no' : 'yes'}"><button type="submit" class="secondary-action">${now.asks ? 'Stop asking' : 'Ask'} in ${h(row.name)}</button></form>`
      : '';
    const history = now.changes?.length
      ? `<ul data-stock-reason-history>${now.changes.map((one) => `<li>${h(one.at.slice(0, 16).replace('T', ' '))} UTC, ${h(one.by ?? 'somebody whose name is gone')}: ${one.asks ? 'asks why' : 'does not ask'}</li>`).join('')}</ul>`
      : '';
    return [
      `<li data-stock-reason-company="${h(row.id)}" data-asks="${now.asks ? 'yes' : 'no'}"><strong>${h(row.name)}</strong>${row.detail ? ' · ' + h(row.detail) : ''}: ${now.asks ? 'Asks why' : 'Does not ask'}${press}${history}</li>`,
    ];
  });
  if (!rows.length && !refusal) return '';
  const done = companies.rows.find((row) => row.id === changed);
  return `<section class="panel" id="stock-reason" data-stock-reason><h2>${h(words.label)}</h2>${refusal ? `<p role="alert" data-stock-reason-refused>${h(refusal)}</p>` : done && known.has(done.id) ? `<p role="status" data-stock-reason-changed>${h(words.yes[known.get(done.id)!.asks ? 'on' : 'off'](done.name))}</p>` : ''}<p>${h(words.screenText)}</p><p>${h(words.screenLimits)}</p><ul>${rows.join('')}</ul>${owner ? '' : '<p>Only the owner can change this.</p>'}</section>`;
}

/** The one yes: what changes, and for which company. */
export function renderStockReasonYes(
  { words }: StockReasonSettings,
  company: { readonly id: string; readonly name: string },
  asks: boolean,
  stylesheetHref: string,
) {
  const h = escapeHtml;
  return renderPage(
    stylesheetHref,
    words.label,
    pageHeading(words.label) +
      `<form class="panel" method="post" action="/?customize=stock-tracking#stock-reason" data-stock-reason-confirm><p>${h(words.yes[asks ? 'on' : 'off'](company.name))}</p><input type="hidden" name="stockReasonCompany" value="${h(company.id)}"><input type="hidden" name="stockReasonAsks" value="${asks ? 'yes' : 'no'}"><input type="hidden" name="stockReasonYes" value="yes"><button class="primary-action" type="submit">Yes, ${asks ? 'ask' : 'stop asking'} in ${h(company.name)}</button></form><p class="panel"><a href="/?customize=stock-tracking#stock-reason">Back without changing it</a></p>`,
  );
}

/** STAFF-PICKERS-1: each name links back to Staff or Decisions, vouched for. */
export async function renderStaffNames(
  listed: StaffNameList,
  identityOrigin: string,
  seal: NonNullable<StaffTransport['sealNames']>,
  stylesheetHref: string,
) {
  const { kind, rows } = listed;
  const h = escapeHtml;
  const sealed = rows.length
    ? await seal(
        rows.map(({ id, name, detail }) => ({ kind, id, name, detail })),
      )
    : [];
  const page = identityOrigin + (kind === 'contact' ? '/staff' : '/decisions');
  const title =
    kind === 'contact'
      ? 'Choose the contact a sign-in belongs to'
      : 'Choose the company for a staff role';
  const items = rows.map((row, index) => {
    const words = `${h(row.name)}${row.detail ? ' · ' + h(row.detail) : ''}`;
    const state =
      row.state === null
        ? ''
        : row.state === 'Not linked'
          ? ' · No sign-in linked'
          : row.state === 'Not eligible'
            ? ' · Cannot be linked: this contact does not have the active role a sign-in needs'
            : ` · Linked to ${h(row.state)}`;
    const id = ` <small>ID ${h(row.id)}</small>`;
    return row.state === 'Not eligible'
      ? `<li data-staff-name="${h(row.id)}">${words}${state}${id}</li>`
      : `<li data-staff-name="${h(row.id)}"><a href="${h(
          page +
            '#' +
            new URLSearchParams({ chosen: sealed[index]! }).toString(),
        )}">${words}</a>${state}${id}</li>`;
  });
  return renderPage(
    stylesheetHref,
    title,
    pageHeading(title) +
      `<form class="panel" method="get"><input type="hidden" name="staff-names" value="${kind}"><label>Search by name<input name="search" maxlength="64" value="${h(listed.search)}"></label><button class="primary-action">Search</button></form>` +
      (items.length
        ? `<ul class="panel">${items.join('')}</ul>`
        : '<p class="panel">Nothing you may read matches.</p>') +
      (listed.more
        ? '<p>More names match. Type part of the name to find the others.</p>'
        : '') +
      `<p><a href="${h(page)}">Back without choosing</a></p>`,
  );
}

export function renderCompanyAddressSettings(
  companies: readonly { id: string; label: string }[],
  accounts: readonly AddressInstallation[],
  stylesheetHref: string,
) {
  const options = companies.map(
    ({ id, label }) =>
      `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`,
  );
  const active = accounts
    .map(
      (i) =>
        `<li>${escapeHtml(i.account)} · ${i.provider === 'fake' ? 'Demo Maps' : 'Google Maps'} · ${i.enrichment ? 'Geocoding enabled' : 'Suggestions only'}</li>`,
    )
    .join('');
  return renderPage(
    stylesheetHref,
    'Address and Maps',
    pageHeading('Address and Maps') +
      '<a href="/?customize">Customize</a><p>Local demo company settings</p>' +
      (active ? '<ul>' + active + '</ul>' : '<p>No enabled accounts.</p>') +
      '<form class="panel" method="post"><label>Company<select name="companyId" required>' +
      options.join('') +
      '</select></label>' +
      '<label>Provider<select name="provider"><option value="fake">Demo Maps</option><option value="google">Google Maps (supported non-EEA demo)</option></select></label>' +
      '<label>Provider account reference<input name="account" required pattern="[A-Za-z0-9_.\\-]+" maxlength="120" value="demo"></label>' +
      '<label>Monthly lookup limit<input name="calls" type="number" min="1" max="10000" value="100" required></label>' +
      '<label>Monthly spend limit (USD)<input name="budget" type="number" min="0" max="1000" step="0.01" value="0" required></label>' +
      '<label><input name="enrichment" type="checkbox" checked> Locate saved addresses</label><button class="primary-action" name="action" value="enable">Enable for this company</button><button class="secondary-action" name="action" value="pause">Pause</button></form>',
  ).html;
}

function mapEditor(t: MapTarget, prior?: MapTarget['views'][number]) {
  const h = escapeHtml,
    b = prior?.body;
  const field = (
    label: string,
    name: string,
    choices: readonly { fieldId: string; label: string }[],
    value: string | undefined,
    optional = false,
  ) =>
    '<label>' +
    label +
    ' <select name="' +
    name +
    '">' +
    (optional ? '<option value="">None</option>' : '') +
    choices
      .map(
        (c) =>
          '<option value="' +
          h(c.fieldId) +
          '"' +
          (c.fieldId === value ? ' selected' : '') +
          '>' +
          h(c.label) +
          '</option>',
      )
      .join('') +
    '</select></label>';
  const hidden = (k: string, v: string) =>
    '<input type="hidden" name="' + k + '" value="' + h(v) + '">';
  return (
    pageHeading(prior ? 'Edit Map' : 'Add Map view') +
    t.views
      .map(
        (v) =>
          '<a href="/?customize=&amp;map=' +
          encodeURIComponent(t.frame.listSurfaceId) +
          '&amp;editMap=' +
          encodeURIComponent(v.surfaceId) +
          '">Edit ' +
          h(v.label) +
          '</a>',
      )
      .join(' ') +
    '<form class="panel" method="post">' +
    hidden('action', 'draft') +
    hidden('kind', 'addMapViewRevision') +
    hidden('surface', t.frame.listSurfaceId) +
    (prior
      ? hidden('viewId', prior.surfaceId) +
        hidden('predecessor', prior.revisionId)
      : '') +
    '<label>View name <input required maxlength="80" name="label" value="' +
    h(prior?.label ?? t.listLabel + ' map') +
    '"></label>' +
    field('Address', 'addressFieldId', t.addresses, b?.addressFieldId) +
    field('Group by', 'groupFieldId', t.groups, b?.group?.fieldId, true) +
    field('Route order', 'orderFieldId', t.orders, b?.order.field.fieldId) +
    '<label>Direction <select name="direction"><option value="asc">Ascending</option><option value="desc"' +
    (b?.order.direction === 'desc' ? ' selected' : '') +
    '>Descending</option></select></label>' +
    field(
      'Day field',
      'dayFieldId',
      t.dates,
      b?.defaultScope.kind === 'day' ? b.defaultScope.fieldId : undefined,
      true,
    ) +
    '<label>Day time zone <input name="timeZone" value="' +
    h(b?.defaultScope.kind === 'day' ? b.defaultScope.timeZone : 'UTC') +
    '"></label>' +
    field(
      'Saved filter',
      'savedViewId',
      t.savedViews.map((id) => ({ fieldId: id, label: id })),
      b?.savedViewId,
      true,
    ) +
    '<button class="primary-action" name="lifecycle" value="active">Draft Map</button>' +
    (prior?.lifecycle === 'active'
      ? '<button class="secondary-action" name="lifecycle" value="retired">Draft retirement</button>'
      : '') +
    '</form>'
  );
}
function mapSubmission(
  targets: readonly MapTarget[],
  s: CustomizeScreenSubmission,
) {
  const t = targets.find((t) => t.frame.listSurfaceId === s.surface),
    prior = t?.views.find((v) => v.surfaceId === s.viewId);
  if (
    !t ||
    (s.viewId && !prior) ||
    (prior?.revisionId ?? '') !== (s.predecessor ?? '')
  )
    throw new Error('Reopen the current Map revision.');
  return draftMapRevision(
    t,
    MapDraftSchema.parse({
      kind: s.kind,
      surface: s.surface,
      label: s.label,
      addressFieldId: s.addressFieldId,
      orderFieldId: s.orderFieldId,
      direction: s.direction,
      ...(s.groupFieldId && { groupFieldId: s.groupFieldId }),
      ...(s.savedViewId && { savedViewId: s.savedViewId }),
      ...(s.dayFieldId && { dayFieldId: s.dayFieldId, timeZone: s.timeZone }),
    }),
    prior,
    s.lifecycle === 'retired',
  );
}

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`;
const option = (value: string, label: string, selected: boolean) =>
  `<option value="${escapeHtml(value)}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;

/** BOOKS-REPORT-1: the form of a report over what an engine lists, when the
 * address asks for one, and otherwise the ways to it from this list. */
function sourceReportPage(
  { sources, layouts }: SourceReportTargets,
  host: SourceReportHost,
  asked: URLSearchParams,
): { readonly form: string | null; readonly links: string } {
  const reportId = asked.get('editReport');
  const previous = host.reports.find(
    (r) => r.revision.reportId === reportId && r.lifecycle === 'active',
  );
  const body = previous?.revision.body;
  const engine = body?.version === SOURCE_REPORT_VERSION ? body.engine : null;
  const reads = engine?.sourceId ?? asked.get('reads');
  if (!reads)
    return {
      form: null,
      links: reportId
        ? ''
        : sourceReportLinks(host, sources, READY_SOURCE_REPORTS),
    };
  const source = sources.of(reads);
  if (!source && previous)
    return {
      form: `${pageHeading('Edit report')}${goneSourceReportForm(host, previous)}`,
      links: '',
    };
  if (!source) throw new Error('What this report reads is not offered here.');
  const start = READY_SOURCE_REPORTS.find(
    (one) =>
      !previous &&
      one.id === asked.get('start') &&
      one.choices.sourceId === reads,
  );
  // REPORT-TWO-1: what stands beside it, as saved or as just chosen; an empty
  // choice takes a saved second side off.
  const chosen = asked.get('beside') ?? engine?.beside?.sourceId;
  const beside = chosen ? sources.of(chosen) : undefined;
  if (chosen && !beside && previous && !asked.has('beside'))
    return {
      form: `${pageHeading('Edit report')}${goneSourceReportForm(host, previous)}`,
      links: '',
    };
  if (chosen && !beside)
    throw new Error('What should stand beside it is not offered here.');
  const editor = sourceReportEditor(
    host,
    source,
    {
      label: previous?.label ?? start?.label ?? '',
      choices: engine ?? start?.choices,
      layouts,
      ...(beside && { beside }),
      ...(previous && {
        reportId: previous.revision.reportId,
        revisionId: previous.revision.revisionId,
      }),
    },
    sources.names,
  );
  return {
    form: `${pageHeading(previous ? 'Edit report' : 'Add report')}${editor}`,
    links: '',
  };
}

function reportEditor(target: ReportTarget, reportId: string | null) {
  const previous = target.reports.find(
    (r) => r.revision.reportId === reportId && r.lifecycle === 'active',
  );
  if (reportId && !previous) throw new Error('Report unavailable.');
  const body = previous?.revision.body;
  const visible = target.reports.filter((r) => r.lifecycle === 'active');
  const existing = visible
    .map(
      (r) =>
        `<a href="/?${escapeHtml(new URLSearchParams({ customize: '', report: target.source.listSurfaceId, editReport: r.revision.reportId }).toString())}">${escapeHtml(r.label)}</a>`,
    )
    .join(' ');
  const ageDim =
    body?.dimensions.find((d) => d.kind === 'age') ??
    (body?.version === 'grouped-report/v4' && body.columns?.kind === 'age'
      ? body.columns
      : undefined);
  const edges = ageDim
    ? ageDim.bands
        .slice(1, -1)
        .map((b) => String(b.through))
        .join(',')
    : '30,60,90';
  const dims = dimensionChoices(target, edges);
  const groups = Array.from({ length: 4 }, (_, i) => {
    const chosen = body?.dimensions[i]
      ? dims.find((d) => same(d.value, body.dimensions[i]))
      : undefined;
    return `<label>Group ${i + 1}<select name="group${i}">${option('', 'Choose a field', !chosen)}${dims.map((d) => option(JSON.stringify(d.value), d.label, d === chosen)).join('')}</select></label>`;
  }).join('');
  // RB-1: one optional column axis and first-dimension subtotals.
  const axis = body?.version === 'grouped-report/v4' ? body.columns : undefined;
  const columns = columnChoices(target, edges);
  const chosenColumn = axis
    ? columns.find((c) => same(c.value, axis))
    : undefined;
  const pivot = `<label>Columns<select name="columns">${option('', 'No columns', !chosenColumn)}${columns.map((c) => option(JSON.stringify(c.value), c.label, c === chosenColumn)).join('')}</select></label><label><input type="checkbox" name="subtotals"${body?.version === 'grouped-report/v4' && body.subtotals ? ' checked' : ''}>Subtotals for each first group</label>`;
  const filters = allFields(target)
    .map((f) => {
      const selected = body?.filters.find((c) =>
        same(
          'via' in c && c.via
            ? { fieldId: c.fieldId, via: c.via }
            : { fieldId: c.fieldId },
          at(f),
        ),
      )?.kind;
      const name = 'filter:' + JSON.stringify(at(f));
      return `<label>${escapeHtml(f.label)}<select name="${escapeHtml(name)}">${option('', 'None', !selected)}${option('equals', 'Equals', selected === 'equals')}${f.operand.type === 'choice' ? option('membership', 'One of', selected === 'membership') : ''}${f.operand.basis && !f.operand.via ? option('dateRange', 'Date range', selected === 'dateRange') : ''}</select></label>`;
    })
    .join('');
  const measures = measureChoices(target);
  const chosen = new Set(
    body
      ? body.measures.flatMap((m) => {
          const c = pick(measures, m);
          return c ? [c] : [];
        })
      : [measures[0]],
  );
  const grain =
    target.grain === 'line' ? 'One row per line' : 'One row per record';
  return `${pageHeading(previous ? 'Edit report' : 'Add report')}${existing && '<nav aria-label="Reports">' + existing + '</nav>'}<form class="panel" method="post">${hidden('action', 'draft')}${hidden('kind', 'addReportRevision')}${hidden('surface', target.source.listSurfaceId)}${hidden('reportId', reportId ?? '')}${hidden('prior', previous?.revision.revisionId ?? '')}<p>${escapeHtml(grain)}</p><label>Report name <input name="label" value="${escapeHtml(previous?.label ?? '')}" required maxlength="240"></label><fieldset class="panel"><legend>Group by</legend>${groups}${pivot}<label>Age band edges in days <input name="ageEdges" value="${escapeHtml(edges)}" maxlength="80"></label></fieldset><fieldset class="panel"><legend>Measures</legend>${measures.map((m, i) => `<label><input type="checkbox" name="measure${i}" value="${escapeHtml(JSON.stringify(m.value))}"${chosen.has(m) ? ' checked' : ''}>${escapeHtml(m.label)}</label>`).join('')}</fieldset><details><summary>Filter parameters</summary>${filters}</details><label><input type="checkbox" name="csv"${!body || body.outputs.some((o) => o.kind === 'csv') ? ' checked' : ''}>Allow audited CSV</label>${voidPapersChoice(target, body)}${chartChoice(body, measures)}<button class="primary-action" name="status" value="active">Draft report</button>${previous ? COPY_REPORT + '<button class="secondary-action" name="status" value="retired">Draft retirement</button>' : ''}</form>${measureEditor(target)}`;
}

/** REPORT-OPENS-1: money of papers leaves void ones out, unless ticked. */
function voidPapersChoice(
  target: ReportTarget,
  body: ReportTarget['reports'][number]['revision']['body'] | undefined,
) {
  if (!target.voidPapers) return '';
  const counted =
    body &&
    !('voidPapers' in body && body.voidPapers) &&
    body.operands.some((o) => o.currency);
  return `<label><input type="checkbox" name="voidPapers"${counted ? ' checked' : ''}>Count void papers too</label><p>Without this tick, a report of money leaves void papers out and says so. Whoever reads it can still ask for them on its page.</p>`;
}

/** BUDGET-CHARTS-1: a chart beside the table, of one of its measures. */
function chartChoice(
  body: ReportTarget['reports'][number]['revision']['body'] | undefined,
  measures: ReturnType<typeof measureChoices>,
) {
  const chart = body && reportChartOf(body);
  return `<fieldset class="panel"><legend>Chart</legend><label>Chart beside the table<select name="chart">${option('', 'No chart', !chart)}${option('bars', 'Bars, one for each group', chart?.shape === 'bars')}${option('line', 'Line over time (one group, by day, week or month)', chart?.shape === 'line')}${option('stacked', 'Stacked bars (two groups: a bar for each first one, divided by the second)', chart?.shape === 'stacked')}${option('heat', 'Shaded grid (two groups: rows by columns)', chart?.shape === 'heat')}</select></label><label>Of the measure<select name="chartMeasure">${option('', 'The first one chosen above', !chart)}${measures.map((m) => option(String(m.value.measureId), m.label, chart?.measureId === m.value.measureId)).join('')}</select></label></fieldset>`;
}

/** Trial a named measure on authorized data, then approve exactly that. */
function measureEditor(target: ReportTarget) {
  const operators = measureChoices(target).filter(
    (m) => m.value.kind === 'inline',
  );
  const current = target.namedMeasures
    .filter((m) => m.lifecycle === 'active')
    .map(
      (m) =>
        `<li>${escapeHtml(m.label)} · ${m.revision.status === 'approved' ? 'approved' : 'trial'}<form method="post">${hidden('action', 'draft')}${hidden('kind', 'addMeasureRevision')}${hidden('surface', target.source.listSurfaceId)}${hidden('measureId', m.revision.measureId)}${hidden('prior', m.revision.revisionId)}${hidden('label', m.label)}${m.revision.status === 'trial' ? '<button class="primary-action" name="status" value="approved">Approve this measure</button>' : ''}<button class="${m.revision.status === 'trial' ? 'secondary-action' : 'primary-action'}" name="status" value="retired">Retire</button></form></li>`,
    )
    .join('');
  return `<section aria-label="Named measures"><h2>Named measures</h2>${current && '<ul>' + current + '</ul>'}<form class="panel" method="post">${hidden('action', 'draft')}${hidden('kind', 'addMeasureRevision')}${hidden('surface', target.source.listSurfaceId)}<label>Measure name <input name="label" required maxlength="240"></label><label>Calculation<select name="operator">${operators.map((m) => option(JSON.stringify(m.value.operator), m.label, false)).join('')}</select></label><button class="primary-action" name="status" value="trial">Draft a trial</button></form></section>`;
}

// X14 slice 2 · Customize: ask a named contact for files. One form per files
// field with customer categories; each checked category is one slot.
export function customerUploadForm(target: CustomerUploadTarget): string {
  const h = escapeHtml;
  return `<form method="post"><fieldset class="panel"><legend>Request files from a contact</legend>
  <p>${h(target.label)} · ${h(target.fieldLabel)}</p>
  <input type="hidden" name="kind" value="declareCustomerLink"><input type="hidden" name="action" value="draft">
  <input type="hidden" name="fieldId" value="${h(target.fieldId)}">
  ${target.categories
    .slice(0, 4)
    .map(
      (c, index) =>
        `<label><input type="checkbox" name="slot${String(index)}" value="${h(c.id)}" checked> ${h(c.label)}</label>`,
    )
    .join('')}
  <label>Action label <input name="label" maxlength="80" required></label>
  <label>Named recipient <select name="contactRelationId">${target.recipients
    .map(
      (r) =>
        `<option value="${h(r.relationId)}">${h(r.label + ' · ' + r.relationId)}</option>`,
    )
    .join('')}</select></label>
  <label>Expires after (hours) <input name="maximumLifetimeHours" type="number" min="1" max="24" value="8" required></label>
  <button>Review file request</button></fieldset></form>`;
}

export function customerUploadSubmission(
  targets: readonly CustomerUploadTarget[],
  form: Readonly<Record<string, string>>,
) {
  return draftCustomerUploadLink(targets, {
    kind: 'declareCustomerLink',
    label: form.label ?? '',
    fieldId: form.fieldId ?? '',
    categoryIds: [0, 1, 2, 3].flatMap((index) => {
      const value = form['slot' + String(index)];
      return value ? [value] : [];
    }),
    contactRelationId: form.contactRelationId ?? '',
    maximumLifetimeHours: Number(form.maximumLifetimeHours),
  });
}

/** RESOURCE-ALLOCATION-1 (review fix): the plan a form submission names. */
function resourcePlanFrom(form: Readonly<Record<string, string | undefined>>) {
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => form[`day:${d}`] === 'on');
  const [entityId, relationId] = (form.timeOff ?? '').split('|');
  return {
    ...(days.length && form.from && form.to
      ? { calendar: { days, from: form.from, to: form.to } }
      : {}),
    ...(entityId && relationId && form.offFrom && form.offTo
      ? {
          timeOff: {
            entityId,
            relationId,
            fromFieldId: form.offFrom,
            toFieldId: form.offTo,
          },
        }
      : {}),
    ...(form.capacityFieldId ? { capacityFieldId: form.capacityFieldId } : {}),
    ...(form.overbook === 'on' ? { overbook: true as const } : {}),
  };
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** RESOURCE-ALLOCATION-1 (review fix): what the form says of every plan. */
export const RESOURCE_PLAN_FORM_NOTES = [
  "A booking must fit inside one day's working hours; it cannot run past closing time or overnight. Buffer time counts as booked time.",
  'Up to that many at once applies to holding and confirming; handing over (In use) still takes one at a time.',
] as const;
/**
 * RESOURCE-ALLOCATION-1 (review fix): "When is {resource} available?" per
 * named resource. The current plan is said in the approval preview's
 * sentences and filled in; a new plan replaces it, and a status block on the
 * resource stays either way (draftResourcePlanChange).
 */
function resourcePlanForms(blocks: BookingRuleTargets['blocks']): string {
  return blocks
    .filter((t) => t.canPlan)
    .map((t) => {
      const head = `<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareResourceBlock"><input type="hidden" name="resourceEntity" value="${escapeHtml(t.resourceEntity)}">`;
      const current = t.current as
        { predicate?: unknown; plan?: ResourcePlanTerms } | undefined;
      const plan = current?.plan;
      const off = plan?.timeOff as
        | {
            entityId: string;
            relationId: string;
            fromFieldId: string;
            toFieldId: string;
          }
        | undefined;
      const source = off
        ? t.timeOffSources.find(
            (x) =>
              x.entityId === off.entityId && x.relationId === off.relationId,
          )
        : undefined;
      const dateLabel = (fieldId: string) =>
        source?.dates.find((d) => d.fieldId === fieldId)?.label ?? fieldId;
      const said = plan
        ? [
            ...resourcePlanSentences(plan, {
              resource: t.label,
              ...(off && {
                timeOff: {
                  entity: source?.label ?? off.entityId,
                  from: dateLabel(off.fromFieldId),
                  to: dateLabel(off.toFieldId),
                },
              }),
              ...(plan.capacityFieldId && {
                capacity:
                  t.capacityFields.find(
                    (f) => f.fieldId === plan.capacityFieldId,
                  )?.label ?? plan.capacityFieldId,
              }),
            }),
            ...(plan.overbook
              ? [
                  'Overbooking is allowed under its own permission. No role holds it, not even roles with every permission, until it is granted by name.',
                ]
              : []),
          ]
        : [];
      const option = (value: string, label: string, selected: boolean) =>
        `<option value="${escapeHtml(value)}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
      const dates = t.timeOffSources.flatMap((x) => x.dates);
      const days = plan?.calendar?.days ?? [];
      const keeps = current?.predicate
        ? `<p>The status block on ${escapeHtml(t.label)} stays.</p>`
        : '';
      const takeOff = plan
        ? `<form method="post" data-resource-plan-retire="${escapeHtml(t.resourceEntity)}">${head}<input type="hidden" name="planAction" value="retire"><button>Review taking the plan off</button></form>`
        : '';
      return `<form method="post" data-resource-plan="${escapeHtml(t.resourceEntity)}"><fieldset class="panel"><legend>When is ${escapeHtml(t.label)} available?</legend>${said.length ? `<ul>${said.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}${keeps}${head}<input type="hidden" name="planAction" value="declare"><p>Working days: ${WEEKDAYS.map((d, i) => `<label><input type="checkbox" name="day:${i + 1}"${days.includes(i + 1) ? ' checked' : ''}> ${d}</label>`).join(' ')}</p><p><label>From <input type="time" name="from"${plan?.calendar ? ` value="${escapeHtml(plan.calendar.from)}"` : ''}></label> <label>to <input type="time" name="to"${plan?.calendar ? ` value="${escapeHtml(plan.calendar.to)}"` : ''}></label></p><p>${escapeHtml(RESOURCE_PLAN_FORM_NOTES[0])}</p>${
        t.timeOffSources.length
          ? `<p><label>Days off kept in <select name="timeOff"><option value="">None</option>${t.timeOffSources.map((x) => option(`${x.entityId}|${x.relationId}`, x.label, x === source)).join('')}</select></label> <label>from <select name="offFrom">${dates.map((d) => option(d.fieldId, d.label, d.fieldId === off?.fromFieldId)).join('')}</select></label> <label>to <select name="offTo">${dates.map((d) => option(d.fieldId, d.label, d.fieldId === off?.toFieldId)).join('')}</select></label></p>`
          : ''
      }${
        t.capacityFields.length
          ? `<p><label>How many at once <select name="capacityFieldId"><option value="">One</option>${t.capacityFields.map((f) => option(f.fieldId, f.label, f.fieldId === plan?.capacityFieldId)).join('')}</select></label> <label><input type="checkbox" name="overbook"${plan?.overbook ? ' checked' : ''}> Allow overbooking (its own permission; no role holds it, not even roles with every permission, until you grant it by name)</label></p><p>${escapeHtml(RESOURCE_PLAN_FORM_NOTES[1])}</p>`
          : ''
      }<button>Review when it is available</button></fieldset></form>${takeOff}`;
    })
    .join('');
}

/** BOOKING-SLOT-UI slice 3 (§3.7): "When can {role} be booked?" per role. */
function bookingStatesForms(targets: readonly BookingStatesTarget[]): string {
  return targets
    .map((t) => {
      const head = `<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="limitBookingStates"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}">`;
      const open = t.current
        ? `<form method="post">${head}<input type="hidden" name="bookingAction" value="open"><button>Allow booking in every state</button></form>`
        : '';
      return `<form method="post" data-booking-states="${escapeHtml(t.slotId)}"><fieldset class="panel"><legend>When can ${escapeHtml(t.roleLabel)} be booked on a ${escapeHtml(t.ownerLabel)}?</legend><p>${escapeHtml(bookingStatesSentence(t))}</p>${head}<input type="hidden" name="bookingAction" value="limit">${t.states.map((s) => `<label><input type="checkbox" name="state:${escapeHtml(s.stateId)}"${t.current?.includes(s.stateId) ? ' checked' : ''}> ${escapeHtml(s.label)}</label>`).join(' ')}${t.canRelease ? `<label><input type="checkbox" name="release"${t.releases ? ' checked' : ''}> Cancel or return the booking before the ${escapeHtml(t.ownerLabel)} leaves these states</label>` : ''}<button>Review when it can be booked</button></fieldset></form>${open}`;
    })
    .join('');
}

/** TIME-CLOCK §5.4: "Add to this record type: Time entries". */
function timeEntriesForm(targets: CustomizationTargets): string {
  const open = (targets.timeEntries ?? []).filter((t) => t.change);
  if (!open.length) return '';
  return `<form method="post"><fieldset class="panel"><legend>Time entries</legend><p>Let people clock in and out on a record type you built: who worked, from when to when, and hours.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addTimeEntries"><label>Record type <select name="entityId">${open.map((t) => `<option value="${escapeHtml(t.entityId)}">${escapeHtml(hostName(t))}</option>`).join('')}</select></label><button>Add Time entries</button></fieldset></form>`;
}

interface StageOffer {
  readonly relationId: string;
  readonly child: string;
  readonly parent: { readonly entityId: string; readonly label: string };
  readonly link: string;
  readonly stages: readonly string[];
  readonly fields: readonly { fieldId: string; label: string }[];
}

// Current record lists provide direct, named links and their selectable
// fields. Rebuild the same offers at submission, including the stages.
function stageOffers(targets: CustomizationTargets): Map<string, StageOffer> {
  const records = new Map(
    targets.recordTypes
      .filter((r) => r.tenantAuthored)
      .map((r) => [r.entityId, r]),
  );
  const offers = new Map<string, StageOffer>();
  for (const report of targets.reports ?? []) {
    if (report.grain !== 'record') continue;
    const child = records.get(report.sourceV2.entityId);
    const stages = targets.childLifecycles?.find(
      (l) => l.entityId === child?.entityId,
    )?.stages;
    if (!child || !stages?.length) continue;
    const fields = report.fields.flatMap(({ operand, label }) =>
      operand.type === 'decimal' && operand.presence === 'required'
        ? [{ fieldId: operand.fieldId, label }]
        : [],
    );
    for (const { link, label } of report.links) {
      const relationId = link.via[0];
      const parent = records.get(link.entityId);
      if (
        !parent ||
        !relationId ||
        link.via.length !== 1 ||
        offers.has(relationId)
      )
        continue;
      offers.set(relationId, {
        relationId,
        child: child.label,
        parent,
        link: label,
        stages,
        fields,
      });
    }
  }
  return offers;
}

function stageTotalPicker(targets: CustomizationTargets): string {
  const options = [...stageOffers(targets).values()]
    .map(
      ({ relationId, child, parent, link }) =>
        `<option value="${escapeHtml(relationId)}">${escapeHtml(child + ' → ' + parent.label + (link === parent.label ? '' : ' via ' + link))}</option>`,
    )
    .join('');
  if (!options) return '';
  return `<form method="get" data-customize-form="stageTotalPicker"><fieldset class="panel"><legend>Total by stage</legend>
    <p>Count linked records or add up a field for selected stages.</p>
    <input type="hidden" name="customize" value="">
    <label>Linked records <select name="stageTotal" required>${options}</select></label>
    <p><button class="primary-action">Set up total</button></p></fieldset></form>`;
}

/** TOTALS-SHOWN-1: the two boxes of every form that makes a total. */
const SHOW_TOTAL_BOXES =
  '<input type="hidden" name="showAsked" value="1"><label><input type="checkbox" name="show:page" checked> Show it on the record page</label><label><input type="checkbox" name="show:list" checked> Show it in the list</label><p class="hint">On the page a total stands under the lines it adds up. A list that shows a total has at most 25 rows a page. A person who may not read those lines does not see the figure.</p>';

/** The boxes as the person left them on a form that is shown again. */
const boxesFor = (input: Readonly<Record<string, string>>) =>
  TOTAL_PLACES.reduce(
    (html, place) =>
      input.showAsked === undefined || input['show:' + place] === 'on'
        ? html
        : html.replace(`name="show:${place}" checked`, `name="show:${place}"`),
    SHOW_TOTAL_BOXES,
  );

/** The ticked boxes; nothing when the form was drawn before they existed. */
const shownOn = (form: Readonly<Record<string, string | undefined>>) =>
  form.showAsked === undefined
    ? {}
    : {
        showOn: TOTAL_PLACES.filter((place) => form['show:' + place] === 'on'),
      };

/** What a record type's lines, or records linking to it, can be added up by. */
function lineTotalOffers(targets: CustomizationTargets) {
  return (targets.validationTargets ?? []).flatMap((target) => {
    const numbers = target.collections ?? [];
    const counted = new Map(numbers.map((n) => [n.relationId, n.collection]));
    return [
      ...numbers
        .filter((n) => !n.optional)
        .map((n) => ({
          key: `${n.relationId} ${n.fieldId}`,
          entity: target.entityId,
          relationId: n.relationId,
          aggregandFieldId: n.fieldId as string | undefined,
          text: `${target.label}: ${n.label} of its ${n.collection}, added up`,
        })),
      ...[...counted].map(([relationId, collection]) => ({
        key: relationId,
        entity: target.entityId,
        relationId,
        aggregandFieldId: undefined as string | undefined,
        text: `${target.label}: how many ${collection}`,
      })),
    ];
  });
}

/** How a condition of a total compares, in the words of its form. */
const TOTAL_COMPARES = [
  ['equal', 'is'],
  ['notEqual', 'is not'],
  ['lessThan', 'is less than, or before'],
  ['lessThanOrEqual', 'is at most, or on or before'],
  ['greaterThan', 'is more than, or after'],
  ['greaterThanOrEqual', 'is at least, or on or after'],
  ['present', 'is filled in'],
  ['absent', 'is empty'],
] as const;
const TOTAL_CONDITION_ROWS = ['1', '2'] as const;

/**
 * TOTALS-LINE-1: which rows a total counts, as the assistant can say it too: a
 * field of theirs beside a value, or beside another field of the same row.
 */
function totalConditionRows(targets: CustomizationTargets): string {
  const h = escapeHtml;
  const all = targets.validationTargets ?? [];
  const groups = new Map<string, string>();
  for (const { relationId, collection } of all.flatMap(
    ({ collections = [] }) => collections,
  )) {
    if (groups.has(relationId)) continue;
    // A collection is called what its type is; of two types called the same
    // none is guessed, and the total can be made without a condition.
    const called = all.filter(({ label }) => label === collection);
    const fields = (called.length === 1 ? called[0]!.fields : []).filter(
      ({ valueType }) =>
        ['text', 'integer', 'decimal', 'date', 'boolean'].includes(
          valueType.kind,
        ),
    );
    groups.set(
      relationId,
      fields.length
        ? `<optgroup label="${h(collection)}">${fields.map(({ fieldId, label }) => `<option value="${h(`${relationId} ${fieldId}`)}">${h(label)}</option>`).join('')}</optgroup>`
        : '',
    );
  }
  const fields = [...groups.values()].join('');
  return fields
    ? `<details><summary>Count only some of them</summary>${TOTAL_CONDITION_ROWS.map(
        (at) =>
          `<p><label>Only where <select name="whereField.${at}"><option value="">every one counts</option>${fields}</select></label> <label>compares <select name="whereIs.${at}">${TOTAL_COMPARES.map(([is, words]) => `<option value="${is}">${h(words)}</option>`).join('')}</select></label> <label>with this value <input name="whereValue.${at}" maxlength="80" placeholder="10.5, 2026-04-30 or yes"></label> <label>or with this field <select name="whereOther.${at}"><option value="">no field</option>${fields}</select></label></p>`,
      ).join('')}</details>`
    : '';
}

/** The conditions a form states, or what is wrong with them. */
function totalConditionsOf(
  form: Readonly<Record<string, string | undefined>>,
  relationId: string,
): string | NonNullable<TotalValue['where']> {
  const where: NonNullable<TotalValue['where']> = [];
  for (const at of TOTAL_CONDITION_ROWS) {
    const [link, fieldId] = (form[`whereField.${at}`] ?? '').split(' ');
    const said = (form[`whereValue.${at}`] ?? '').trim();
    const [otherLink, otherFieldId] = (form[`whereOther.${at}`] ?? '').split(
      ' ',
    );
    if (!link || !fieldId) {
      // Never a total over all of them where only some were meant.
      if (said || otherLink)
        return 'Choose which field of the counted records is compared.';
      continue;
    }
    if (link !== relationId || (otherLink && otherLink !== relationId))
      return 'A condition asks a field of the records this total counts.';
    const operator = TOTAL_COMPARES.find(
      ([is]) => is === form[`whereIs.${at}`],
    )?.[0];
    if (!operator) return 'Choose how the field is compared.';
    if (operator === 'present' || operator === 'absent') {
      where.push({ fieldId, operator });
      continue;
    }
    if (!said === !otherFieldId)
      return 'Compare with one value or with one other field.';
    where.push({
      fieldId,
      operator,
      ...(otherFieldId
        ? { otherFieldId }
        : { value: { yes: 'true', no: 'false' }[said.toLowerCase()] ?? said }),
    });
  }
  return where;
}
type TotalValue = Extract<
  Extract<CustomizationPatch, { kind: 'addDerivedValue' }>['value'],
  { kind: 'total' }
>;

/** TOTALS-SHOWN-1: the total of a record's lines, or of what links to it. */
function lineTotalForm(targets: CustomizationTargets): string {
  const options = lineTotalOffers(targets)
    .map(
      ({ key, text }) =>
        `<option value="${escapeHtml(key)}">${escapeHtml(text)}</option>`,
    )
    .join('');
  return options
    ? `<form method="post" data-customize-form="addLineTotal"><fieldset class="panel"><legend>Total of its lines</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLineTotal"><label>What to total <select name="offer" required>${options}</select></label><label>Name of the total <input name="label" maxlength="80" required></label>${totalConditionRows(targets)}${SHOW_TOTAL_BOXES}<p><button class="primary-action">Draft the total</button></p></fieldset></form>`
    : '';
}

/** TOTALS-SHOWN-1: place a live total people cannot see everywhere yet. */
function showTotalForm(targets: CustomizationTargets): string {
  const options = (targets.unshownTotals ?? [])
    .map(
      ({ fieldId, label, recordType, missing }) =>
        `<option value="${escapeHtml(fieldId)}">${escapeHtml(`${recordType}: ${label} (not ${missing.map((place) => (place === 'page' ? 'on the record page' : 'in the list')).join(', not ')})`)}</option>`,
    )
    .join('');
  return options
    ? `<form method="post" data-customize-form="showTotal"><fieldset class="panel"><legend>${SHOW_TOTAL_FORM}</legend><p>It is not made again: only shown where it is not yet.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="showTotal"><label>Total <select name="total" required>${options}</select></label>${SHOW_TOTAL_BOXES}<p><button class="primary-action">Draft showing it</button></p></fieldset></form>`
    : '';
}

function stageTotalForm(offer: StageOffer): string {
  const options = offer.fields
    .map(
      ({ fieldId, label }) =>
        `<option value="${escapeHtml(fieldId)}">Sum of ${escapeHtml(label)}</option>`,
    )
    .join('');
  const boxes = offer.stages
    .map(
      (stage) =>
        `<label><input type="checkbox" name="stage:${escapeHtml(stage)}"> ${escapeHtml(stage)}</label>`,
    )
    .join('');
  return `${pageHeading('Total by stage')}<form method="post" data-customize-form="addStageTotal"><fieldset class="panel">
    <legend>New total on ${escapeHtml(offer.parent.label)}</legend>
    <input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addStageTotal">
    <input type="hidden" name="relationId" value="${escapeHtml(offer.relationId)}">
    <p>Include ${escapeHtml(offer.child)} records linked through ${escapeHtml(offer.link)}.</p>
    <label>Name <input name="label" maxlength="80" required></label>
    <label>Measure <select name="measure"><option value="count">Number of records</option>${options}</select></label>
    <fieldset><legend>Only records in these stages</legend><p class="hint">Choose 1 to 12 stages.</p>${boxes}</fieldset>
    ${SHOW_TOTAL_BOXES}
    <p><button class="primary-action">Draft this total</button></p></fieldset></form>${backLink()}`;
}

/** LINE-HOST-1: a type in a list to pick from; lines name their record. */
const hostName = (type: {
  readonly label: string;
  readonly lineOf?: string;
}) =>
  type.lineOf === undefined
    ? type.label
    : `${type.label} (lines of ${type.lineOf})`;

/**
 * TIME-TOTALS-1 (FAB-GAPS-3 F4): "Add a total" of the time clocked on a
 * record type that has Time entries: hours (or a count of entries), shown on
 * the record and addable by a parent's total.
 */
function timeTotalForm(targets: CustomizationTargets): string {
  const offers = (targets.timeEntries ?? []).filter(
    (t) => t.declared && !t.day,
  );
  if (!offers.length) return '';
  return `<form method="post" data-customize-form="addTimeTotal"><fieldset class="panel"><legend>Add a total</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addTimeTotal"><label>Of what <select name="entityId">${offers.map((t) => `<option value="${escapeHtml(t.entityId)}">Time clocked on this ${escapeHtml(hostName(t))}</option>`).join('')}</select></label><label>Name <input name="label" maxlength="80" required value="Actual hours"></label><label>Show <select name="measure"><option value="hours" selected>Hours</option><option value="entries">Number of entries</option></select></label><label>Decimal places (hours) <input name="scale" type="number" min="0" max="4" value="${String(DEFAULT_TIME_TOTAL_SCALE)}"></label><p class="hint">${escapeHtml(TIME_TOTAL_OPEN_NOTE)} People who cannot see a record's time see Hidden.</p>${SHOW_TOTAL_BOXES}<button class="primary-action">Draft this total</button></fieldset></form>`;
}

/**
 * MADE-PLAN-1: "Total of what its button made": billed so far, and what is left
 * of an amount of the record, in one change.
 */
function madeTotalForm(targets: CustomizationTargets): string {
  const offers = targets.madeTotals ?? [];
  if (!offers.length) return '';
  const option = (value: string, label: string) =>
    `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  const all = offers.flatMap((offer) =>
    offer.makes.map((made) => ({ offer, made })),
  );
  const left = all.flatMap(({ offer, made }) =>
    made.leftOf.map((l) =>
      option(`${offer.entityId}|${l.label}`, `${offer.label}: ${l.label}`),
    ),
  );
  return `<form method="post" data-customize-form="addMadeTotal"><fieldset class="panel"><legend>Total of what its button made</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addMadeTotal"><label>Of what <select name="of">${all
    .flatMap(({ offer, made }) => {
      const at = `${offer.entityId}|${made.entityId}|`;
      const named = `${offer.label}: ${made.label}`;
      return [
        ...(made.billed
          ? [option(`${at}amount`, `${named}, amount billed`)]
          : []),
        ...made.fields.map((f) =>
          option(`${at}${f.id}`, `${named}, ${f.label}`),
        ),
        option(`${at}count`, `${named}, how many`),
      ];
    })
    .join(
      '',
    )}</select></label><label>Name <input name="label" maxlength="80" required value="Billed so far"></label>${
    left.length
      ? `<label>Also show what is left of <select name="leftOf"><option value="">Nothing</option>${[...new Set(left)].join('')}</select></label><label>Name of what is left <input name="leftLabel" maxlength="80" value="Left to bill"></label>`
      : ''
  }<p class="hint">Invoices count once they are issued and no longer when they are voided; a draft counts nothing, and an issued credit note takes its part off. Other records count until they are archived or cancelled.</p>${SHOW_TOTAL_BOXES}<button class="primary-action">Draft this total</button></fieldset></form>`;
}

/**
 * FACTS-OF-DATES-1: "Time of a booking": months, weeks and days from hand-over
 * to return, and what that time allows.
 */
function bookedTimeForm(targets: CustomizationTargets): string {
  const offers = targets.bookedTimes ?? [];
  if (!offers.length) return '';
  const name = (label: string, field: string, value: string) =>
    `<label>${label} <input name="${field}" maxlength="80" required value="${value}"></label>`;
  const number = (label: string, field: string) =>
    `<label>${label} <input name="${field}" inputmode="decimal" maxlength="14"></label>`;
  return `<form method="post" data-customize-form="addBookedTime"><fieldset class="panel"><legend>Time of a booking</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookedTime"><label>Of what <select name="of">${offers
    .flatMap(({ entityId, label, roles }) =>
      roles.map(
        (role) =>
          `<option value="${escapeHtml(`${entityId}|${role.slotId}`)}">${escapeHtml(`${label}: ${role.label}`)}</option>`,
      ),
    )
    .join(
      '',
    )}</select></label>${name('Name of the whole months', 'months', 'Months out')}${name('Name of the weeks left', 'weeks', 'Weeks out')}${name('Name of the days left', 'days', 'Days out')}<label>Name of what this time allows (leave empty for none) <input name="allowance" maxlength="80"></label>${number('Allowed for a month', 'perMonth')}${number('for a week', 'perWeek')}${number('for a day', 'perDay')}<p class="hint">Counted from hand-over to return on the company’s clock, as prices are: months by the calendar, then weeks, then days, and a started day is a day. From 3 June to 20 July is 1 month, 2 weeks and 3 days. It follows a corrected hand-over or return; what is already billed stays. Empty while it is still out. People who cannot see the bookings read Hidden.</p>${SHOW_TOTAL_BOXES}<button class="primary-action">Draft this time</button></fieldset></form>`;
}

/**
 * LINE-HOST-1: "Hours of its lines", for each record whose lines people clock
 * on and which does not show those hours yet. Offered, never added by itself.
 */
function lineHoursForm(targets: CustomizationTargets): string {
  return (targets.clockedLines ?? [])
    .filter(lineHoursOffered)
    .map(
      ({ entityId, label, parent }) =>
        `<form method="post" data-customize-form="addLineHours"><fieldset class="panel"><legend>${escapeHtml(`Hours of its lines, ${parent.label}: ${label}`)}</legend><p>${escapeHtml(`The hours of these lines are not shown on the ${parent.label} yet. This adds them up there. People who may not see the time of the ${label} read Hidden.`)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLineHours"><input type="hidden" name="entityId" value="${escapeHtml(entityId)}"><label>Name of the total <input name="label" maxlength="80" required value="${escapeHtml(`Hours on ${label}`)}"></label>${SHOW_TOTAL_BOXES}<button class="primary-action">Draft this total</button></fieldset></form>`,
    )
    .join('');
}

/** TIME-TOTALS-1: the preview sentence of a total of clocked time. */
export function timeTotalSentence(
  type: string,
  label: string,
  count: boolean,
  places: number,
): string {
  return count
    ? `“${label}” on ${type} counts the time entries clocked on it that have ended.`
    : `“${label}” on ${type} adds the hours clocked on it, rounded once to ${String(places)} decimal places. ${TIME_TOTAL_OPEN_NOTE}`;
}

/** TIME-CLOCK §5.4: Settings → Time rules (slice 1 offers one job at a time). */
function timeRulesForm(targets: CustomizationTargets): string {
  if (!targets.timeEntries?.length) return '';
  const rules = targets.timeClockRules ?? RECOMMENDED_TIME_CLOCK_RULES;
  return `<form method="post"><fieldset class="panel"><legend>Time rules</legend><p>${escapeHtml(timeClockRulesSentence(rules))}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="setTimeClockRules"><p>One job at a time: a person clocked in on one record cannot clock in on another until they clock out there.</p><label>Mark entries open longer than (hours) <input name="flagOpenAfterHours" type="number" min="1" max="24" required value="${String(rules.flagOpenAfterHours)}"></label><button>Review time rules</button></fieldset></form>`;
}

/** BOOKING-EDGES-1 (N8): the owner's choice for a rule on an action. */
const OTHERWISE =
  '<label>Otherwise <select name="otherwise"><option value="refuse">Refuse the action</option><option value="warn">Warn, and let the person confirm</option></select></label>';

/**
 * CROSS-RECORD-RULES §2.4: "Add to this record type: Rule on an action", one
 * form per record type and link: an action, the linked record's stages and an
 * optional sentence. The empty link is said in words (A9). A type with a
 * signature slot gets the same rule waiting for that signature.
 */
/** GREEN-TAG-1: what an action waits for on the record itself, as chosen. */
export function ownWorkSubmission(
  target: GuardMoveTarget,
  form: CustomizeScreenSubmission,
): GuardMovePatch['requires'] | null {
  const fact = recordFactSubmission(target, form);
  if (fact) return fact;
  // JOB-GAPS-276: a place for files, such as photos.
  const files =
    form.requires === 'filesGiven'
      ? target.files?.find((one) => one.fieldId === form.files)
      : undefined;
  if (files) return { kind: 'filesGiven', field: files.fieldId };
  if (form.requires === 'whenThen' && target.facts)
    return { kind: 'whenThen', ...whenThenSubmitted(form) };
  const credit = creditLimitSubmission(target, form);
  if (credit) return credit;
  const paid = billsPaidSubmission(target, form);
  if (paid) return paid;
  if (form.requires === 'partsTaken' && target.parts)
    return { kind: 'partsTaken' };
  if (form.requires === 'partsBack' && target.parts)
    return { kind: 'partsBack' };
  if (form.requires === 'partsBilled' && target.partsBill)
    return { kind: 'partsBilled' };
  if (form.requires === 'clocksStopped' && target.clocks)
    return { kind: 'clocksStopped' };
  const table =
    form.requires === 'linesIn'
      ? target.lineAnswers?.find((one) => one.relationId === form.lines)
      : undefined;
  const choice = table?.choices.find((one) => one.fieldId === form.field);
  const answers = (choice?.options ?? []).filter(
    (option) => form[`answer:${option.id}`] !== undefined,
  );
  if (!table || !choice || !answers.length) return null;
  return {
    kind: 'linesIn',
    lines: table.relationId,
    ...(form.when ? { when: String(form.when) } : {}),
    field: choice.fieldId,
    answers: answers.map((option) => option.label),
    ...(form.whenNone === 'allow' ? { whenNone: 'allow' as const } : {}),
    ...(table.stays && form.stays === 'yes' ? { stays: true as const } : {}),
  };
}

export function ownWorkForms(target: GuardMoveTarget): string[] {
  const form = (
    legend: string,
    about: string,
    requires: string,
    body = '',
    alone = false,
    refuses = alone,
  ) =>
    `<form method="post"><fieldset class="panel"><legend>Rule on an action: ${escapeHtml(legend)}</legend><p>${escapeHtml(about)}${alone ? '' : ' Every action into the same stage is looked at too.'}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="requires" value="${requires}"><label>Action <select name="operationId">${target.moves.map((m) => `<option value="${escapeHtml(m.operationId)}">${escapeHtml(m.label)} (to ${escapeHtml(m.to)})</option>`).join('')}</select></label>${body}${refuses ? '' : OTHERWISE}<button>Add rule on an action</button></fieldset></form>`;
  return [
    ...(target.facts
      ? [
          form(
            `an action on ${target.label} asks for something first`,
            `For example: when a choice has one option, a link must be filled in; when it has another, that link must be empty; or the linked record is in one of these stages.`,
            'whenThen',
            whenThenFields(target.facts, 'action'),
            false,
            true,
          ),
        ]
      : []),
    ...(target.files ?? []).map((files) =>
      form(
        `an action on ${target.label} needs a file under “${files.label}”`,
        `The action is refused while “${files.label}” on the record holds no file, for example no photo.`,
        'filesGiven',
        `<input type="hidden" name="files" value="${escapeHtml(files.fieldId)}">`,
        false,
        true,
      ),
    ),
    ...(target.lineAnswers ?? []).flatMap((table) =>
      table.choices.map((choice) =>
        form(
          `${target.label} waits for the ${choice.label} on its ${table.label}`,
          `Before an action on ${target.label}, its ${table.label} are looked at. The ones without a good ${choice.label} are named.`,
          'linesIn',
          `<input type="hidden" name="lines" value="${escapeHtml(table.relationId)}"><input type="hidden" name="field" value="${escapeHtml(choice.fieldId)}">${table.flags.length ? `<label>Which lines <select name="when"><option value="">Every line</option>${table.flags.map((flag) => `<option value="${escapeHtml(flag.fieldId)}">Only lines marked ${escapeHtml(flag.label)}</option>`).join('')}</select></label>` : ''}<p>${escapeHtml(choice.label)} must be:</p>${choice.options.map((option) => `<label><input type="checkbox" name="${escapeHtml(`answer:${option.id}`)}"> ${escapeHtml(option.label)}</label>`).join(' ')}<label><input type="checkbox" name="whenNone" value="allow"> A ${escapeHtml(target.label)} without any line may still go ahead</label>${table.stays ? `<label><input type="checkbox" name="stays" value="yes"> ${escapeHtml(staysLabel(target.label, table.label))}</label>` : ''}`,
        ),
      ),
    ),
    ...(target.parts
      ? [
          form(
            `${target.label} waits for its parts`,
            `Before an action on ${target.label}, what its lines ask for is compared with what was taken from stock.`,
            'partsTaken',
          ),
          form(
            `${target.label} waits until its parts are back`,
            `Before an action on ${target.label}, it is looked at whether something taken from stock for it is still out. The parts are named with their value.`,
            'partsBack',
          ),
        ]
      : []),
    ...(target.partsBill
      ? [
          form(
            `${target.label} waits until its parts are billed`,
            `Before an action on ${target.label}, it is looked at whether something taken from stock for it, and not put back, is on no issued invoice. The parts are named with their value.`,
            'partsBilled',
          ),
        ]
      : []),
    ...(target.clocks
      ? [
          form(
            `${target.label} waits for running clocks`,
            `Before an action on ${target.label}, it is looked at whether anybody is clocked in on it.`,
            'clocksStopped',
          ),
        ]
      : []),
    // FACTS-1: the records that link here, and a count of the lines.
    ...recordFactForms(target).map(
      ({
        legend,
        about,
        requires,
        given: [name, value],
        ask,
        choices = [],
        words,
        boxes,
        number,
        alone,
      }) =>
        form(
          legend,
          about,
          requires,
          `<input type="hidden" name="${name}" value="${escapeHtml(value)}">${words ? `<label>What they are called <input name="wordsTitle" maxlength="120" required></label><label>The words, as plain text of 20 to 4000 characters <textarea name="wordsText" rows="8" maxlength="4000" required></textarea></label><label>Language <select name="wordsLocale">${words.languages.map((one) => `<option>${escapeHtml(one)}</option>`).join('')}</select></label>` : ''}${ask ? `<p>${escapeHtml(ask)}</p>` : ''}${choices.map((one) => `<p>${escapeHtml(one.ask)}</p>${one.selects.map((select) => `<label>${escapeHtml(select.label)} <select name="${escapeHtml(select.name)}">${select.required ? '' : '<option value="">Not looked at</option>'}${select.options.map((option) => `<option value="${escapeHtml(option.id)}">${escapeHtml(option.label)}</option>`).join('')}</select></label>`).join(' ')}`).join('')}${number ? `<label>${escapeHtml(number.label)} <input type="number" name="${number.name}" required min="1" max="${String(number.most)}" value="${String(number.value)}"></label>` : ''}${boxes.map((box) => `<label><input type="checkbox" name="${escapeHtml(box.name)}"${box.value ? ` value="${box.value}"` : ''}> ${escapeHtml(box.label)}</label>`).join(' ')}`,
          alone,
        ),
    ),
  ];
}

const creditOption = (value: string, label: string) =>
  `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;

const PAID_SHARE =
  '<label>How much has to be paid, in percent (leave empty for all of it) <input name="share" inputmode="decimal" maxlength="8"></label>';
/** OUTSIDE-1-A7: a share of the bills, an amount, or an amount of the record;
 * `type` is escaped already. */
const howMuchPaid = (
  offer: NonNullable<GuardMoveTarget['billsPaid']>,
  type: string,
): string =>
  `${offer.unbilled ? '' : PAID_SHARE}<fieldset><legend>${offer.unbilled ? 'So much has to be paid' : 'Or so much has to be paid, also before there is a bill'}</legend><label>An amount <input name="paidAmount" inputmode="decimal" maxlength="20" placeholder="500.00"></label> <label>Its currency, by three letters <input name="paidCurrency" maxlength="3" placeholder="CAD"></label>${
    offer.amounts?.length
      ? `<label>Or the amount this ${type} has in <select name="paidField"><option value="">None</option>${offer.amounts.map((one) => `<option value="${escapeHtml(one.fieldId)}">${escapeHtml(one.label)}</option>`).join('')}</select></label>`
      : ''
  }<p class="hint">Only money in the same currency counts. Fill in ${offer.unbilled ? 'one of these' : 'a share, an amount or an amount of the record, never two of them'}.</p></fieldset>`;

/** GOING-OUT-1: the form of the rule that waits for the bills of a record. */
export function billsPaidForms(target: GuardMoveTarget): string[] {
  const offer = target.billsPaid;
  if (!offer) return [];
  const option = (value: string, label: string) =>
    `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  const actions = target.moves
    .map((move) => option(move.operationId, `${move.label} (to ${move.to})`))
    .join('');
  const type = escapeHtml(target.label);
  return [
    `<form method="post" data-customize-form="billsPaid"><fieldset class="panel"><legend>Rule on an action: ${type} only when it is paid</legend><p>Before the action, it is looked at ${offer.unbilled ? `what is held for this ${type}` : `what the issued bills of this ${type} still owe (${escapeHtml(offer.bills.join(', '))}), or whether so much is paid. A bill in draft is not enough`}. If something is missing, the action is refused and the person reads what. Every action into the same stage is looked at too.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="requires" value="billsPaid"><label>Action <select name="operationId">${actions}</select></label>${howMuchPaid(offer, type)}${offer.held.length ? `<fieldset><legend>Money held for it that counts as paid</legend><p class="hint">Tick only money that pays the price. A security that comes back, such as a damage deposit, pays nothing. What is not ticked is named and left out.</p>${offer.held.map((kind) => `<label><input type="checkbox" name="${escapeHtml(HELD_TICK + kind.entityId)}" value="yes"${kind.partOfPrice ? ' checked' : ''}> ${escapeHtml(kind.label)}</label>`).join(' ')}</fieldset>` : ''}${offer.goesOut ? '<label><input type="checkbox" name="atOut" value="yes" checked> Ask again when it is handed over, exchanged for another one, or its stock is taken, so that a payment taken back meanwhile stops it</label>' : ''}<label>Somebody may let one ${type} go unpaid with <select name="letThrough"><option value="">Nobody</option>${actions}</select></label><p class="hint">Add an action of its own for this first, for example “Let go unpaid”${offer.goesOut ? `, with a stage of its own that no other action leads to. One that was let go and then moves on to another stage is asked again when it goes out` : ''}. Only the roles you give that action to can press it, and it moves only that one ${type}.</p>${target.texts?.length ? `<label>The reason stands in <select name="reason">${target.texts.map((text) => option(text.fieldId, text.label)).join('')}</select></label>` : `<p class="hint">Letting one go needs a text for the reason. Add an optional text to ${type} first.</p>`}<button>Add rule on an action</button></fieldset></form>`,
  ];
}

/** CREDIT-LIMIT-2: one form for each customer link of a record type. */
export function creditLimitForms(target: GuardMoveTarget): string[] {
  const offer = target.creditLimit;
  if (!offer) return [];
  const actions = target.moves.map((move) =>
    creditOption(move.operationId, `${move.label} (to ${move.to})`),
  );
  const type = escapeHtml(target.label);
  return offer.customers.map(
    (customer) =>
      `<form method="post" data-customize-form="creditLimit"><fieldset class="panel"><legend>Rule on an action: ${type} stops at the credit limit of ${escapeHtml(customer.label)}</legend><p>Before the action, three figures are added up: what the customer has open on invoices less payments and credits, what is agreed and not billed, and this ${type}. If that is more than the limit, the action is refused and the person reads the figures. No limit filled in is no limit; 0.00 is nothing on credit.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="requires" value="creditLimit"><input type="hidden" name="customer" value="${escapeHtml(customer.relationId)}"><label>Action <select name="operationId">${actions.join('')}</select></label><label>The limit on the customer <select name="limit">${customer.limits.map((limit) => creditOption(limit.fieldId, limit.label)).join('')}</select></label><label>What a ${type} is worth <select name="amount">${offer.amounts.map((amount, index) => creditOption(String(index), amount.linesLabel ? `${amount.label}, added up over its ${amount.linesLabel}` : amount.label)).join('')}</select></label><fieldset><legend>A ${type} counts as agreed work while it is</legend><p class="hint">Tick the stage the action leads to and those after it, until the work is finished or cancelled. The first stage cannot be one. Every other action that leads into one of them is stopped too.</p>${offer.stages.map((stage, index) => `<label><input type="checkbox" name="agreed${String(index)}"> ${escapeHtml(stage)}</label>`).join(' ')}</fieldset><label>Somebody may let one ${type} through with <select name="letThrough"><option value="">Nobody</option>${actions.join('')}</select></label><p class="hint">Add an action of its own for this first, for example “Confirm over the limit”. Only the roles you give that action to can press it, and it moves only that one ${type}.</p>${target.texts?.length ? `<label>The reason stands in <select name="reason">${target.texts.map((text) => creditOption(text.fieldId, text.label)).join('')}</select></label>` : `<p class="hint">Letting one through needs a text for the reason. Add an optional text to ${type} first.</p>`}<button>Add rule on an action</button></fieldset></form>`,
  );
}

/** SELL-HOME-1: "nothing else has it", and for stock the slip that takes it. */
const nobodyHasBoxes = (target: GuardMoveTarget): string =>
  `<label><input type="checkbox" name="nobodyHas" value="yes"> Also while anything else has it now (for selling it or writing it off)</label><p class="hint">${escapeHtml(target.holders ?? '')}</p>${
    target.stocked
      ? `<label>With that box: its stock leaves by <select name="stockLeaves"><option value="">It stays: nothing is said</option><option value="sale">The slip of a sale</option><option value="adjustment">A stock adjustment</option></select></label><p class="hint">The action itself takes nothing out of stock. If it leaves for good, choose the slip: the person then reads before the yes that it is still to be made.</p>`
      : ''
  }`;
export function notBookedRequirement(
  form: CustomizeScreenSubmission,
): Extract<GuardMovePatch['requires'], { kind: 'notBooked' }> {
  const by = StockLeaves.safeParse(form.stockLeaves);
  return {
    kind: 'notBooked',
    ...(form.nobodyHas === 'yes' ? { nobodyHas: true as const } : {}),
    ...(by.success ? { stockLeaves: by.data } : {}),
  };
}

/** OUTSIDE-1-A1: beside every rule on an action, of which records it asks. */
const RULE_BUTTON = '<button>Add rule on an action</button>';
const ASKED_OF =
  '<label>Asked of <select name="askedOf"><option value="">every record</option><option value="some">only some records (say which on the next page)</option><option value="every">every record again, where only some are asked now</option></select></label>';
/** What was chosen: nothing said, the condition, or the page that asks it. */
export function askedOfRecords(
  target: GuardMoveTarget | undefined,
  form: CustomizeScreenSubmission,
):
  | null
  | { readonly askedWhen: Condition | null }
  | { readonly title: string; readonly ask: string } {
  if (form.askedOf === 'every') return { askedWhen: null };
  const values = target?.askedBy ?? [];
  if (form.askedOf !== 'some' || !target) return null;
  const typed = form.askedSaid ? typedCondition(form, 'asked') : undefined;
  const said =
    typed &&
    withNamers(
      conditionOfRows(typed.rows, typed.match, values),
      typed.match,
      target,
      form,
    );
  if (said) return { askedWhen: said };
  const own = new Set([
    'askedSaid',
    ...conditionNames('asked'),
    ...NAMER_NAMES,
  ]);
  const move = target.moves.find((m) => m.operationId === form.operationId);
  return {
    title: 'Asked only of some records',
    ask: `${pageHeading('Of which records is it asked?')}<form method="post" data-customize-form="askedOf">${Object.entries(
      form,
    )
      .filter(([name]) => !own.has(name))
      .map(
        ([name, value]) =>
          `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
      )
      .join(
        '',
      )}<input type="hidden" name="askedSaid" value="yes"><p>The rule on “${escapeHtml(move?.label ?? 'the action')}” of ${escapeHtml(target.label)} is asked of a record only when this is so at the moment of the action.</p>${typed ? '<p role="alert">Say at least one condition, or go back and ask it of every record.</p>' : ''}${conditionRows(
      values,
      target.askedByDay === true,
      undefined,
      {
        keep: 'Ask it only when',
        id: 'asked',
        legend: 'Asked only when',
        prefix: 'asked',
        known: true,
        note: 'What cannot be told, such as an amount that is empty or in another currency, is asked. Rows about the same list are asked of one and the same line, where all of them have to be true.',
        ...(typed && { typed }),
      },
    )}${namerRows(target, form)}${RULE_BUTTON}</form>`,
  };
}

function guardMoveForms(targets: CustomizationTargets): string {
  return ruleForms(targets).replaceAll(RULE_BUTTON, ASKED_OF + RULE_BUTTON);
}
function ruleForms(targets: CustomizationTargets): string {
  return (targets.guardMoves ?? [])
    .flatMap((target) => [
      ...(target.booked
        ? [
            `<form method="post"><fieldset class="panel"><legend>Rule on an action: ${escapeHtml(target.label)} while it is booked</legend><p>Before an action on ${escapeHtml(target.label)}, its bookings are looked at: held, confirmed or handed over. Every action into the same stage is looked at too. The record that booked it is named only to a person who may read it.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="notBooked" value="yes"><label>Action <select name="operationId">${target.moves.map((m) => `<option value="${escapeHtml(m.operationId)}">${escapeHtml(m.label)} (to ${escapeHtml(m.to)})</option>`).join('')}</select></label>${nobodyHasBoxes(target)}${OTHERWISE}<button>Add rule on an action</button></fieldset></form>`,
          ]
        : []),
      ...ownWorkForms(target),
      ...creditLimitForms(target),
      ...billsPaidForms(target),
      ...target.linkedLifecycles.map(
        (link) =>
          `<form method="post"><fieldset class="panel"><legend>Rule on an action: ${escapeHtml(target.label)} waits for the linked ${escapeHtml(link.targetLabel)}</legend><p>An action on ${escapeHtml(target.label)} is refused until the linked ${escapeHtml(link.targetLabel)} is in a stage you choose. Every action into the same stage waits too. If no ${escapeHtml(link.targetLabel)} is linked, the action is refused. You can leave such records out below.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="link" value="${escapeHtml(link.link)}"><label>Action <select name="operationId">${target.moves.map((m) => `<option value="${escapeHtml(m.operationId)}">${escapeHtml(m.label)} (to ${escapeHtml(m.to)})</option>`).join('')}</select></label><p>The linked ${escapeHtml(link.targetLabel)} must be:</p>${link.states.map((state) => `<label><input type="checkbox" name="stage:${escapeHtml(state.stateId)}"> ${escapeHtml(state.label)}</label>`).join(' ')}${OTHERWISE}<label><input type="checkbox" name="whenEmpty" value="allow"> Not for a record with no ${escapeHtml(link.targetLabel)} linked (a warning never is)</label><label>Your own sentence (optional, only when it refuses with nothing linked too) <input name="message" maxlength="240"></label><button>Add rule on an action</button></fieldset></form>`,
      ),
      // SIGNED-MOVE-1: one form per signature slot of the record type.
      ...(target.signatures ?? []).map(
        (signature) =>
          `<form method="post"><fieldset class="panel"><legend>Rule on an action: ${escapeHtml(target.label)} waits for “${escapeHtml(signature.label)}”</legend><p>An action on ${escapeHtml(target.label)} is refused until “${escapeHtml(signature.label)}” is signed on a document made from the record as it is then. Every action into the same stage waits too. A person still presses the action. The preview says in which stages ${escapeHtml(target.label)} can then no longer be edited.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="signature" value="${escapeHtml(signature.field)}"><label>Action <select name="operationId">${target.moves.map((m) => `<option value="${escapeHtml(m.operationId)}">${escapeHtml(m.label)} (to ${escapeHtml(m.to)})</option>`).join('')}</select></label><label>Your own sentence (optional) <input name="message" maxlength="240"></label><p>Your own sentence replaces the usual one, which also says what to do when an earlier version was signed: ${escapeHtml(SIGNED_MOVE_WAY_OUT)}</p><button>Add rule on an action</button></fieldset></form>`,
      ),
    ])
    .join('');
}

/** WORK-LOG §5.3: "Add to this record type: Work log", four plain questions. */
function workLogForm(targets: CustomizationTargets): string {
  const open = (targets.workLogs ?? []).filter(
    (t) => !t.declared && !t.counted,
  );
  if (!open.length) return '';
  const suggested = SUGGESTED_WORK_LOG_CHOICES.categories.labels.join(', ');
  return `<form method="post"><fieldset class="panel"><legend>Work log</legend><p>Let people keep a work log on a record type you built: each entry records who wrote it and when, and is never edited or deleted. Customers never see it.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addWorkLog"><label>Record type <select name="entityId">${open.map((t) => `<option value="${escapeHtml(t.entityId)}">${escapeHtml(hostName(t))}</option>`).join('')}</select></label><label>What is the section called? <input name="label" maxlength="40" value="Work log"></label><label>Do entries need a kind? <select name="kinds"><option value="none">No</option><option value="optional" selected>Optional</option><option value="required">Required</option></select></label><label>Kinds (up to 8, separated by commas) <input name="kindNames" value="${escapeHtml(suggested)}"></label><label>Who can add entries? <select name="writers"><option value="permitted" selected>Anyone given permission</option><option value="permittedLinkedWorkers">Only people linked to a worker</option></select></label><button>Add Work log</button></fieldset></form>`;
}

/** BOM-1: "Fill lines from a linked record", one link per listed offer. */
function lineFillForm(targets: CustomizationTargets): string {
  const offers = targets.lineFills ?? [];
  if (!offers.length) return '';
  return `<fieldset class="panel"><legend>Fill lines from a linked record</legend><p>Let a record you built fill its lines from the lines of the record one of its links names, multiplied by a quantity: a work order from its parts list, a quote from a kit.</p><ul>${offers
    .map(
      (o) =>
        `<li><a href="/?customize&amp;lineFill=${encodeURIComponent(o.key)}">${escapeHtml(`${o.recordLabel}: fill from its ${o.sourceLabel}`)}</a></li>`,
    )
    .join('')}</ul></fieldset>`;
}

/** BOM-1: the questions for one offer (design §3.1). */
export function lineFillEditor(offer: LineFillOffer): string {
  const options = (choices: readonly { id: string; label: string }[]) =>
    choices
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`,
      )
      .join('');
  const pairs = offer.pairs
    .map(
      (p, i) =>
        `<label>${escapeHtml(p.label)} <select name="pair${String(i)}"><option value="copy"${p.number ? '' : ' selected'}>${p.amount ? 'Copy where the currency is the same' : 'Copy'}</option>${p.number ? '<option value="multiply" selected>Multiply</option>' : ''}<option value="skip">Leave out</option></select></label>${p.cost ? `<p class="hint">${escapeHtml(FILL_COST_WORDS(p.label, offer.recordLabel))}</p>` : ''}`,
    )
    .join('');
  const states = offer.states
    .map(
      (s, i) =>
        `<label><input type="checkbox" name="state${String(i)}" value="${escapeHtml(s.id)}"${i === 0 ? ' checked' : ''}> ${escapeHtml(s.label)}</label>`,
    )
    .join(' ');
  return `<form method="post"><fieldset class="panel"><legend>${escapeHtml(`${offer.recordLabel}: fill lines from its ${offer.sourceLabel}`)}</legend><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareLineFill"><input type="hidden" name="offer" value="${escapeHtml(offer.key)}"><label>How many to make <select name="quantity">${options(offer.quantities)}</select></label><label>How many one ${escapeHtml(offer.sourceLabel)} makes <select name="batch"><option value="">One</option>${options(offer.batches)}</select></label>${pairs}<label>When the ${escapeHtml(offer.recordLabel)} already has lines <select name="mode"><option value="emptyOnly" selected>Fill only a ${escapeHtml(offer.recordLabel)} with no filled lines</option><option value="append">Add after its lines (the same ${escapeHtml(offer.sourceLabel)} once until it changes)</option></select></label><label>Rounding <select name="round"><option value="halfUp" selected>To the nearest (half up)</option><option value="up">Up, to whole units</option></select></label><p>Offer the button while the ${escapeHtml(offer.recordLabel)} is</p>${states}<button class="primary-action">Review fill</button></fieldset></form>${backLink()}`;
}

/**
 * BILL-LINES-STAGE-1: "Billed in these stages", the same boxes for lines and
 * for clocked time. The names carry the stage, so a box is never read as one
 * of another record.
 */
const billStageBoxes = (legend: string, stages: readonly BillStage[]) =>
  `<fieldset><legend>${escapeHtml(legend)}</legend><p>${escapeHtml(BILL_STAGES_HINT)}</p>${stages
    .map(
      (s) =>
        `<label><input type="checkbox" name="billStage_${escapeHtml(s.id)}" value="${escapeHtml(s.id)}"> ${escapeHtml(s.label)}</label>`,
    )
    .join(' ')}</fieldset>`;

/** One group of boxes for each record type that has stages. */
function lineBillingStages(targets: readonly LineBillingTarget[]): string {
  const groups = new Map(
    targets.flatMap((t) => (t.stages?.length ? [[t.source, t] as const] : [])),
  );
  return [...groups.values()]
    .map((t) =>
      billStageBoxes(
        `${t.description.split(' → ')[0]!}: billed in these stages`,
        t.stages!,
      ),
    )
    .join('');
}

/** The ticked stages; undefined when none is. */
export function billStageAnswers(
  submission: Readonly<Record<string, unknown>>,
): readonly string[] | undefined {
  const chosen = Object.entries(submission).flatMap(([name, value]) =>
    name.startsWith('billStage_') && typeof value === 'string' && value
      ? [value]
      : [],
  );
  return chosen.length ? chosen : undefined;
}

function lineBillingForm(targets: readonly LineBillingTarget[]): string {
  if (!targets.length) return '';
  return `<form method="post"><fieldset class="panel"><legend>Bill lines on an invoice</legend><p>Add a button to a record you built. After confirmation, it drafts the amounts of its lines for that customer in the record’s currency, earned on the day you press it. A choice that says “what was taken” bills the quantity its confirmed slips took, times the price, earned on the day it was taken. This creates a separate draft for this record. It does not issue an invoice or add to another record’s draft.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><label>Record, invoice, amount, customer and currency <select name="billMapping" required><option value="">Choose a billing rule</option>${options(targets.map((t) => [lineBillingKey(t), t.description] as const))}</select></label>${targets.some((t) => t.words) ? lineWordsMode('billWords', true) : ''}<label>Button name <input required name="label" maxlength="60" placeholder="Bill lines"></label>${lineBillingStages(targets)}<button type="submit">Preview change</button></fieldset></form>`;
}

/** SMALL-GAPS-275: one form for each button that bills the lines of a record. */
function readyButtonForms(buttons: readonly ReadyButton[]): string {
  return buttons
    .map(
      (one) =>
        `<form method="post"><fieldset class="panel"><legend>Ready to bill: ${escapeHtml(one.description)}</legend><p>Tick the stages that mean the work is done. The list “Ready to bill” then holds the records in them that “${escapeHtml(one.label)}” has not billed in full, and what is still to bill. You make that list under “Save a list view”. Tick none to take them off it.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="readyButton" value="${escapeHtml(one.button)}">${one.stages.map((stage) => `<label><input type="checkbox" name="stage:${escapeHtml(stage.id)}"${one.now.includes(stage.id) ? ' checked' : ''}> ${escapeHtml(stage.label)}</label>`).join(' ')}<button type="submit">Preview change</button></fieldset></form>`,
    )
    .join('');
}

/** FACTS-OF-DATES-1: one form for each button that makes something. */
function conditionButtonForms(buttons: readonly ConditionButton[]): string {
  return buttons
    .map(
      (one) =>
        `<form method="post"><fieldset class="panel"><legend>When a button is there: ${escapeHtml(one.description)}</legend><p>Say what must be so of the record itself. The page leaves “${escapeHtml(one.label)}” out otherwise, and a press by the assistant or another action is refused with the same words. Choose nothing to have it there always.${one.now ? ` Now: ${escapeHtml(one.now)}` : ''}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="conditionButton" value="${escapeHtml(one.button)}">${factFields('only1', 'Only while', one.facts, 'action', 'Always')}${factFields('only2', 'and', one.facts, 'action', 'Nothing else')}${factFields('only3', 'and', one.facts, 'action', 'Nothing else')}<button type="submit">Preview change</button></fieldset></form>`,
    )
    .join('');
}
/**
 * STAGE-BILLS-1: what the lines of a live billing button are. Every answer is a
 * listed value; one form for each choice of the line that can say it.
 */
const BILL_MEANINGS = [
  ['', 'an ordinary line'],
  ['agreed', 'the agreed total: it stands for everything on the record'],
  ['extra', 'an extra on top of an agreed total'],
  ['never', 'never billed'],
] as const;
const picked = (
  entries: readonly (readonly [string, string])[],
  now: string | undefined,
) => options(entries, now ?? '');
const WAIT_STAGES = 3;
function billRuleForms(buttons: readonly BillRuleButton[]): string {
  return buttons
    .flatMap((one) => {
      const { now } = one;
      const amounts = (of: readonly { id: string; label: string }[]) => [
        ['', 'Not charged on'] as const,
        ...of.map(({ id, label }) => [id, label] as const),
      ];
      const rest = [
        ...(one.costs.length > 1
          ? [
              `<fieldset><legend>A cost that comes in higher</legend><p>The difference is billed as a line of its own, once. Only where the line is billed at the expected cost plus the same percentage. The customer never reads a cost.</p><label>Expected cost <select name="differenceExpected">${picked(amounts(one.costs), now?.difference?.expectedFieldId)}</select></label><label>What it did cost <select name="differenceActual">${picked(amounts(one.costs), now?.difference?.actualFieldId)}</select></label>${one.bought.length ? `<label>Where nobody typed it, what the supplier billed for <select name="differenceBought">${picked([['', 'Nothing: only what a person types'], ...one.bought.map(({ id, label }) => [id, label] as const)], now?.difference?.bought?.relationId)}</select></label>` : ''}<label>Percent on top <input name="differencePercent" inputmode="decimal" maxlength="6" value="${escapeHtml(now?.difference?.percent ?? '')}"></label><label>Words on the bill, after the line’s own <input name="differenceWords" maxlength="40" placeholder="difference" value="${escapeHtml(now?.difference?.words ?? '')}"></label></fieldset>`,
            ]
          : []),
        ...(one.deposits.length
          ? [
              `<label>A deposit that follows these lines <select name="deposit">${picked(
                [
                  ['', 'None'],
                  ...one.deposits.map(
                    (d) => [`${d.id} ${d.link ?? ''}`, d.label] as const,
                  ),
                ],
                now?.deposit &&
                  `${now.deposit.fieldId} ${now.deposit.relationId ?? ''}`,
              )}</select></label>`,
            ]
          : []),
        ...one.stages.map(
          (stage) =>
            `<label>An action that leads to “${escapeHtml(stage.label)}” bills up to <input name="upTo:${escapeHtml(stage.id)}" inputmode="decimal" maxlength="6" value="${escapeHtml(now?.upTo?.find(({ stateId }) => stateId === stage.id)?.percent ?? '')}"> % of each line</label>`,
        ),
      ].join('');
      const waits = [
        ...(one.books
          ? [['back', 'what is booked here is back'] as const]
          : []),
        ...one.waitsFor.flatMap((link) =>
          link.stages.map(
            (stage) =>
              [
                `${link.id} ${stage.id}`,
                `the ${link.label} is ${stage.label}`,
              ] as const,
          ),
        ),
      ];
      const form = (choice?: BillRuleButton['choices'][number]) => {
        const marks =
          choice && now?.marks?.fieldId === choice.id ? now.marks : undefined;
        const rows = (choice?.options ?? []).map((option) => {
          const is = (['agreed', 'extra', 'never'] as const).find((kind) =>
            marks?.[kind]?.includes(option.id),
          );
          const until = marks?.waits?.find(
            ({ optionId }) => optionId === option.id,
          )?.until;
          const chosen =
            until?.kind === 'back'
              ? ['back']
              : until
                ? until.stateIds.map((id) => `${until.relationId} ${id}`)
                : [];
          return `<fieldset><legend>${escapeHtml(option.label)}</legend><label>Such a line is <select name="is:${escapeHtml(option.id)}">${picked(
            BILL_MEANINGS.filter(([kind]) => kind !== 'agreed' || one.mayTotal),
            is,
          )}</select></label>${
            waits.length
              ? Array.from(
                  { length: WAIT_STAGES },
                  (_, at) =>
                    `<label>${at ? 'or once' : 'It is billed only once'} <select name="wait${String(at)}:${escapeHtml(option.id)}">${picked([['', at ? 'no other' : 'at any time'], ...waits], chosen[at])}</select></label>`,
                ).join('')
              : ''
          }</fieldset>`;
        });
        return `<form method="post"><fieldset class="panel"><legend>What the lines of a bill are: ${escapeHtml(one.description)}${choice ? escapeHtml(` · ${choice.label}`) : ''}</legend><p>${choice ? `Say what each “${escapeHtml(choice.label)}” means for the bill. While a line is the agreed total, nothing else of its record is billed but the extras, by no button. ` : ''}Nothing is worked out from a name. What you leave out is taken off.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="billRules" value="${escapeHtml(one.button)}">${choice ? `<input type="hidden" name="billChoice" value="${escapeHtml(choice.id)}">` : ''}${rows.join('')}${rest}<button type="submit">Preview change</button></fieldset></form>`;
      };
      return one.choices.length ? one.choices.map(form) : rest ? [form()] : [];
    })
    .join('');
}
/** The answers of that form as the rules it means; null when nothing is said. */
export function billRulesSubmission(
  buttons: readonly BillRuleButton[],
  form: Readonly<Record<string, string>>,
): {
  readonly button: string | undefined;
  readonly rules: Readonly<Record<string, unknown>> | null;
} {
  const given = (name: string) => (form[name] ?? '').trim();
  const button = buttons.find((one) => one.button === form.billRules);
  const options =
    button?.choices.find((one) => one.id === form.billChoice)?.options ?? [];
  const kind = (is: string) => {
    const of = options.filter((one) => given(`is:${one.id}`) === is);
    return of.length ? { [is]: of.map((one) => one.id) } : {};
  };
  const waits = options.flatMap((option) => {
    const once = Array.from({ length: WAIT_STAGES }, (_, at) =>
      given(`wait${String(at)}:${option.id}`),
    ).filter(Boolean);
    if (!once.length) return [];
    if (once.includes('back')) {
      if (once.some((one) => one !== 'back'))
        throw new Error(
          `“${option.label}” waits for what is booked, or for another record: choose one of the two.`,
        );
      return [{ optionId: option.id, until: { kind: 'back' } }];
    }
    const links = new Set(once.map((one) => one.split(' ')[0]!));
    if (links.size > 1)
      throw new Error(
        `“${option.label}” waits for one other record, in one of its stages: choose stages of the same record.`,
      );
    return [
      {
        optionId: option.id,
        until: {
          kind: 'linked',
          relationId: [...links][0]!,
          stateIds: [...new Set(once.map((one) => one.split(' ')[1]!))],
        },
      },
    ];
  });
  const marks = {
    ...kind('agreed'),
    ...kind('extra'),
    ...kind('never'),
    ...(waits.length ? { waits } : {}),
  };
  const [expected, actual] = [
    given('differenceExpected'),
    given('differenceActual'),
  ];
  if (!expected !== !actual)
    throw new Error(
      'A difference needs both amounts: what a line was to cost, and what it did cost.',
    );
  const [fieldId, relationId] = given('deposit').split(' ');
  const deposit = button?.deposits.find(
    (one) => one.id === fieldId && (one.link ?? '') === (relationId ?? ''),
  );
  const upTo = (button?.stages ?? []).flatMap((stage) =>
    given(`upTo:${stage.id}`)
      ? [{ stateId: stage.id, percent: given(`upTo:${stage.id}`) }]
      : [],
  );
  const rules = {
    // TIME-PRICE-1: this form does not show it, so it does not take it off.
    ...(button?.now?.workedOut && { workedOut: button.now.workedOut }),
    ...(Object.keys(marks).length
      ? { marks: { fieldId: form.billChoice, ...marks } }
      : {}),
    ...(expected
      ? {
          difference: {
            expectedFieldId: expected,
            actualFieldId: actual,
            ...(given('differenceBought')
              ? { bought: { relationId: given('differenceBought') } }
              : {}),
            percent: given('differencePercent') || '0',
            ...(given('differenceWords')
              ? { words: given('differenceWords') }
              : {}),
          },
        }
      : {}),
    ...(deposit
      ? {
          deposit: {
            fieldId: deposit.id,
            ...(deposit.link ? { relationId: deposit.link } : {}),
            ...(deposit.currency ? { currencyFieldId: deposit.currency } : {}),
          },
        }
      : {}),
    ...(upTo.length ? { upTo } : {}),
  };
  return {
    button: form.billRules,
    rules: Object.keys(rules).length ? rules : null,
  };
}

/** STAGE-BILLS-1: "When this stage is reached, prepare the bill". */
function stageBillForms(targets: readonly StageBillTarget[]): string {
  return targets
    .map((target) => {
      const backs = [
        ...new Set(
          target.actions.flatMap((one) => one.backs.map((back) => back.action)),
        ),
      ];
      return `<form method="post"><fieldset class="panel"><legend>When this stage is reached, prepare the bill: ${escapeHtml(target.label)}</legend><p>Whoever confirms the action reads on the same page what is still to bill, and the same yes makes the draft. Nothing is issued and nothing is sent. From then on only a person on the page can confirm that action; an automation that presses it is refused.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLinkedStep"><input type="hidden" name="stageBill" value="${escapeHtml(target.entity)}"><label>When a person confirms <select name="move">${options(target.actions.map((one) => [one.action, `${one.action} · ${one.from} → ${one.to}: ${one.bills.join(', ')}`]))}</select></label>${target.actions.flatMap((one) => one.leftOut.map((why) => `<p>${escapeHtml(why)}</p>`)).join('')}${backs.length ? `<label>Taken back by <select name="back">${options([['', 'no action'], ...backs.map((back) => [back, `${back}, while nobody issued the draft`] as const)])}</select></label>` : ''}<button type="submit">Preview change</button></fieldset></form>`;
    })
    .join('');
}

/** INVOICE-WORDS-1: a live button's words, chosen on a page of their own. */
function wordedButtonForm(buttons: readonly WordedButton[]): string {
  if (!buttons.length) return '';
  return `<form method="post"><fieldset class="panel"><legend>Words on the invoice line of a button you already have</legend><p>Say what each invoice line is for, or change it. The amounts and who may use the button stay as they are.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><label>Billing button <select name="wordsButton" required><option value="">Choose a button</option>${options(buttons.map((b) => [wordedButtonKey(b), `${b.description}: ${b.now ? 'says what is billed' : 'says only the amount'}`] as const))}</select></label><button type="submit">Choose the words</button></fieldset></form>`;
}
function wordedButtonFields(button: WordedButton): string {
  return `${pageHeading('Words on the invoice line', 'Nothing is drafted yet')}<form method="post"><p>${escapeHtml(button.description)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="wordsButton" value="${escapeHtml(wordedButtonKey(button))}">${lineWordsFields('billWords', { ...button.offer, suggested: button.now ?? button.offer.suggested })}<button type="submit">Preview change</button></form>`;
}

/**
 * HOURS-TO-BILL-1: the Customize form for a button that bills clocked time.
 * It offers exactly what the AI drafter may draft, and its submission is the
 * drafter's `time` choice, so both reach the one builder.
 */
const timeOptions = (choices: readonly TimeBillingChoice[]) =>
  choices
    .map(
      (c) =>
        `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`,
    )
    .join('');
const timeWords = (of: Readonly<Record<string, string>>) =>
  timeOptions(Object.entries(of).map(([id, label]) => ({ id, label })));

/** LINE-HOST-1: why the time of these lines is in no list above. */
const lineTimeNotBilled = (targets: CustomizationTargets) =>
  (targets.clockedLines ?? [])
    .map(
      ({ label, parent }) =>
        `<p data-line-time-not-billed>${escapeHtml(LINE_HOURS_SENTENCES.notBilled(label, parent.label))}</p>`,
    )
    .join('');

export function timeBillingForms(
  targets: readonly TimeBillingTarget[],
): string {
  return targets
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>Bill clocked time: ${escapeHtml(t.description)}</legend><p>Add a button to the record. After a person confirms, it drafts the time clocked on the record that is not billed yet onto the customer’s invoice, at a selling rate per hour. Each time entry is billed once; voiding the invoice frees it. The selling rate is a number you keep on a record. It is never the pay rate, and a pay rate is never shown on the invoice. The rate is read each time the button is pressed and is fixed when the invoice is issued: after you change a rate, time clocked earlier and not issued yet is billed at the new rate. A rate that a formula works out changes only when somebody saves the record: the bill takes the amount the record shows. A plain number is an amount in the record’s own currency.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="timeMapping" value="${escapeHtml(t.mapping)}"><label>Selling rate per hour <select name="timeRate" required><option value="">Choose a rate</option>${timeOptions(t.rates)}</select></label><label>Rounding <select name="timeRounding">${timeWords(TIME_ROUNDING_WORDS)}</select></label><label>What the customer sees <select name="timeDetail">${timeWords(TIME_DETAIL_WORDS)}</select></label><label>Written in the invoice line’s <select name="timeDescribe">${timeOptions(t.describe)}</select></label>${
          t.states.length
            ? `<p>Bill only approved time: the record must be in one of these, and the time must have ended before it got there. Tick none to bill all finished time.</p>${t.states
                .map(
                  (s, i) =>
                    `<label><input type="checkbox" name="timeApproved${String(i)}" value="${escapeHtml(s.id)}"> ${escapeHtml(s.label)}</label>`,
                )
                .join(' ')}`
            : ''
        }${t.stages?.length ? billStageBoxes('Billed in these stages', t.stages) : ''}${t.roles ? `<label>Posts to <select name="timeRole" required><option value="">Choose an account role</option>${timeOptions(t.roles)}</select></label>` : ''}${t.taxed ? '<label>Tax code <input required name="timeTax" maxlength="64"></label>' : ''}<label>Button name <input required name="label" maxlength="60" placeholder="Bill time"></label><button type="submit">Preview change</button></fieldset></form>`,
    )
    .join('');
}

/** The ticked stages, carried through a further question. */
const stageAnswers = (stages: readonly string[] | undefined) =>
  (stages ?? [])
    .map(
      (s) =>
        `<input type="hidden" name="billStage_${escapeHtml(s)}" value="${escapeHtml(s)}">`,
    )
    .join('');

/**
 * PRICED-SUPPLY-1: which discount of the lines goes into each discount field
 * of the invoice. A field whose only value has the same name comes filled in,
 * and the page says so; any other is an open question.
 */
function lineBillingDiscounts(
  target: LineBillingTarget,
  label: string,
  stages: readonly string[] | undefined,
  asksWords: boolean,
  wordsMode: string,
): string {
  const NONE = ['none', 'None: leave it blank'] as const;
  const fields = (target.discounts ?? []).map((d, i) => {
    if (!d.from.length)
      return `<p>${escapeHtml(`${d.intoLabel} stays blank: no value of the lines fits it.`)}</p>`;
    const said =
      d.preselected === undefined
        ? ''
        : `<p>${escapeHtml(`${d.from[0]!.label} is filled in, because it is the only value that fits and has the same name.`)}</p>`;
    return `<label>${escapeHtml(`What fills ${d.intoLabel} on the invoice`)} <select name="billDiscount${String(i)}" required>${d.preselected === undefined ? '<option value="">Choose one</option>' : ''}${options([...d.from.map((f) => [f.id, f.label] as const), NONE], d.preselected)}</select></label>${said}`;
  });
  const discounted = fields.length > 0;
  return `${pageHeading(asksWords ? 'Words on the invoice line' : 'Choose the discount', 'Nothing is drafted yet')}<form method="post"><fieldset class="panel"><legend>${discounted ? 'Discounts on the invoice' : 'What each line says'}</legend><p>${escapeHtml(target.description)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="billMapping" value="${escapeHtml(lineBillingKey(target))}"><input type="hidden" name="label" value="${escapeHtml(label)}">${stageAnswers(stages)}${asksWords ? lineWordsFields('billWords', target.words!) : `<input type="hidden" name="billWords" value="${escapeHtml(wordsMode)}">`}${fields.join('')}${discounted ? '<p>Choose the discount the customer gets, not one you get from a supplier. A line is billed only when the invoice then comes to exactly the amount you chose to bill.</p>' : ''}<button type="submit">Preview change</button></fieldset></form>`;
}

/** BILL-TAKEN-1: which amount of the line is its total, when it keeps several. */
export function lineBillingTotal(
  target: LineBillingTarget,
  label: string,
  stages: readonly string[] | undefined,
): string {
  return `${pageHeading('Choose the line total', 'Nothing is drafted yet')}<form method="post"><fieldset class="panel"><legend>The total of a line</legend><p>${escapeHtml(target.description)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="billMapping" value="${escapeHtml(lineBillingKey(target))}"><input type="hidden" name="label" value="${escapeHtml(label)}">${stageAnswers(stages)}<label>What was agreed for the whole line <select name="billTotal" required><option value="">Choose one</option>${options(openTotals(target).map((t) => [t.id, t.label] as const))}</select></label><p>It is compared, not billed: before and after each press, a line whose total is not its quantity times its price is named with both amounts.</p><button type="submit">Preview change</button></fieldset></form>`;
}

/**
 * PAIRS-FIX-1: which account the billed lines are posted to, when the lines of
 * the bill choose one. Every answer given before is carried along.
 */
export function lineBillingAccount(
  target: LineBillingTarget,
  answers: Readonly<Record<string, unknown>>,
): string {
  const carried = Object.entries(answers)
    .flatMap(([name, value]) =>
      (name === 'label' || name.startsWith('bill')) &&
      name !== 'billRole' &&
      typeof value === 'string'
        ? [
            `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
          ]
        : [],
    )
    .join('');
  return `${pageHeading('Choose the account', 'Nothing is drafted yet')}<form method="post"><fieldset class="panel"><legend>The account of the billed lines</legend><p>${escapeHtml(target.description)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration">${carried}<label>Posts to <select name="billRole" required><option value="">Choose an account role</option>${options((target.roles ?? []).map((r) => [r.id, r.label] as const))}</select></label><p>Every line this button drafts is posted there when the bill is issued.</p><button type="submit">Preview change</button></fieldset></form>`;
}

/** The answers of that form, by the invoice's discount field. */
function discountAnswers(
  target: LineBillingTarget | undefined,
  submission: Readonly<Record<string, unknown>>,
): DiscountAnswers {
  return Object.fromEntries(
    (target?.discounts ?? []).flatMap((d, i) => {
      const answer = submission[`billDiscount${String(i)}`];
      return typeof answer === 'string' && answer !== ''
        ? [[d.into, answer === 'none' ? null : answer] as const]
        : [];
    }),
  );
}

/** BOM-1: the member and its preview from the answers, or a sentence. */
export function lineFillSubmission(
  offer: LineFillOffer,
  form: Readonly<Record<string, string>>,
):
  | {
      readonly member: CustomizationPatch;
      readonly sentences: readonly string[];
    }
  | string {
  const quantity = offer.quantities.find((c) => c.id === form.quantity);
  const batch = form.batch
    ? offer.batches.find((c) => c.id === form.batch)
    : undefined;
  if (!quantity || (form.batch && !batch))
    return 'Choose a listed quantity and batch.';
  const chosen = offer.pairs.flatMap((p, i) => {
    const answer = form['pair' + String(i)] ?? 'skip';
    return answer === 'skip'
      ? []
      : [{ pair: p, scaled: answer === 'multiply' && p.number }];
  });
  const states = offer.states.filter(
    (s, i) => form['state' + String(i)] === s.id,
  );
  const copied = chosen.filter((c) => !c.pair.amount);
  const amounts = chosen.filter((c) => c.pair.amount).map((c) => c.pair);
  if (!copied.length)
    return amounts.length
      ? 'Choose at least one field to copy beside the amounts.'
      : 'Choose at least one field to copy.';
  if (!states.length) return 'Choose at least one state.';
  const append = form.mode === 'append';
  const roundUp = form.round === 'up';
  const member = parseCustomizationPatch({
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: offer.recordType,
    lines: offer.lines,
    sourceLink: offer.sourceLink,
    sourceLines: offer.sourceLines,
    quantity: quantity.id,
    ...(batch ? { batch: batch.id } : {}),
    map: copied.map(({ pair, scaled }) => ({
      from: pair.from,
      to: pair.id,
      scaled,
    })),
    states: states.map((s) => s.id),
    ...(append ? { mode: 'append' } : {}),
    ...(roundUp ? { round: 'up' } : {}),
    ...(amounts.length
      ? { amounts: amounts.map(({ from, id }) => ({ from, to: id })) }
      : {}),
  });
  if (member.status !== 'parsed') return 'This fill cannot be drafted.';
  return {
    member: member.patch,
    sentences: lineFillSentences({
      recordLabel: offer.recordLabel,
      sourceLabel: offer.sourceLabel,
      quantityLabel: quantity.label,
      batchLabel: batch?.label ?? null,
      multiplied: chosen.filter((c) => c.scaled).map((c) => c.pair.label),
      copied: copied.filter((c) => !c.scaled).map((c) => c.pair.label),
      amounts: amounts.map((one) => one.label),
      costs: amounts.filter((one) => one.cost).map((one) => one.label),
      stateLabels: states.map((s) => s.label),
      append,
      roundUp,
    }),
  };
}

/*
 * CUSTOMIZE-FORMS-1: the screen forms for a linked step, lines that take
 * stock and a rate plan binding. Each lists only what the shared catalog
 * offers (targets.ts) and is turned into the member by the same draft
 * function the AI drafter uses, so the screen and the drafter cannot differ.
 * One form per record type, as the customer link forms are, because a
 * plain form cannot narrow one select by another.
 */
const pair = (a: string, b: string) => `${a} ${b}`;
const unpair = (value: unknown): [string, string] => {
  const [a = '', b = ''] = String(value ?? '').split(' ');
  return [a, b];
};

/** LOST-UNIT-1B: what a listed step acts on, carried whole in its value. */
const pressOut = (press: unknown): string =>
  press === undefined
    ? ''
    : `  ${Buffer.from(JSON.stringify(press), 'utf8').toString('base64url')}`;
function pressIn(value: unknown): unknown {
  const packed = String(value ?? '').split(' ')[3];
  if (!packed) return undefined;
  try {
    return JSON.parse(Buffer.from(packed, 'base64url').toString('utf8'));
  } catch {
    return undefined;
  }
}

function linkedStepForms(targets: readonly LinkedStepTarget[]): string {
  return targets
    .filter(({ steps }) => steps.length)
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>A move on ${escapeHtml(t.label)} also does a step on a linked record</legend><p>When a person confirms the move, the same confirmation also does the step on the record the link names, or on the record itself where the list says so. A step that makes a draft shows it first and runs after the moves. Time recorded: when they confirm. If the link is empty, the move stops. A move does up to ten steps, one after the other in the order you add them, all of them or none. If you let a step stay undone, everything else is still done together, or none of it.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLinkedStep"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><label>When a person moves <select name="move">${options(t.moves.map((m) => [m.action, `${m.action} · ${m.from} → ${m.to}${m.needsApproval ? ', needs an approval' : ''}${m.does?.length ? `, after ${m.does.map(({ words }) => words).join(', ')}` : ''}`]))}</select></label><label>Also do <select name="step">${options(t.steps.map((x) => [pair(x.link ?? '', x.operation) + pressOut(x.press), x.words ? `${x.words}${x.onlyAfter ? `, after ${x.onlyAfter.join(' or ')}` : ''}` : `${x.above ? `${x.operationLabel} on the ${x.targetLabel} it belongs to` : x.link ? `${x.operationLabel} on the ${x.linkLabel} (${x.targetLabel})` : `${x.operationLabel} on the ${x.targetLabel} itself`}${x.onlyAfter ? `, after ${x.onlyAfter.join(' or ')}` : ''}${x.needsApproval ? ', with its own approval' : ''}${x.movesStock ? ', and its stock moves with it' : ''}`]))}</select></label>${t.steps.some((x) => x.mayStayUndone) ? '<label><input type="checkbox" name="whenRefused" value="goOn"> Go on when the linked record’s own rules refuse the move (never when the person may not do it)</label>' : ''}${t.steps.some((x) => x.mayFindNothing) ? '<label><input type="checkbox" name="whenNothing" value="goOn"> Go on when a slip has nothing to take, no line has an amount to bill or no charge is due; the step that would post it is passed over then</label>' : ''}${(t.leftOut ?? []).map(({ why }) => `<p data-step-left-out>${escapeHtml(why)}</p>`).join('')}<button>Review linked step</button></fieldset></form>`,
    )
    .join('');
}

/**
 * STEPS-2 (a): a move that also sets a field. Every answer is one listed line:
 * the record, the field and the value; a day of the owner's own, or a text, is
 * typed beside it.
 */
const TYPED = 'typed';
/** BILL-FIRST-1: before the ID of the date a day is copied from. */
const DAY_OF = 'dayOf:';
/**
 * STEPS-2 (b), (c): an action that makes a slip or a draft invoice may also
 * take or issue it. Offered only where the action makes it already.
 */
function postForms(targets: readonly LinkedStepTarget[]): string {
  return targets
    .filter(({ posts }) => posts?.length)
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>A move on ${escapeHtml(t.label)} also goes on with what it makes</legend><p>In the same confirmation, after the step that makes it: it moves the new record, makes the next one of it, takes its slip, receives its goods or issues it. Add the steps in the order a person would press them. Of one that posts, the person reads the same figures as before that button and needs the same right; exactly those figures are posted, or nothing of the move happens. Nothing is sent to the customer. An automation cannot press such a move: nothing is posted without a person. It can prepare the record, and a person then confirms.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLinkedStep"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><label>When a person moves <select name="move">${options(
          t.moves
            .filter(({ does }) =>
              does?.some((done) =>
                t.posts!.some(
                  (x) =>
                    x.madeBy === done.operation &&
                    x.link === (done.madeBy ? undefined : done.link),
                ),
              ),
            )
            .map((m) => [
              m.action,
              `${m.action} · ${m.from} → ${m.to}, after ${m.does!.map(({ words }) => words).join(', ')}`,
            ]),
        )}</select></label><label>Also do <select name="step">${options(t.posts!.map((x) => [[x.link ?? '', x.operation, x.madeBy!].join(' '), `${x.operationLabel} on the ${x.targetLabel} that ${x.makerLabel!} makes`]))}</select></label>${t.posts!.some(({ dates }) => dates) ? '<label><input type="checkbox" name="dateIt" value="yes" checked> When it issues an invoice, also set the document date to the day they confirm. A new invoice has no date, and the books need one; leave this out only if somebody always dates the draft by hand first</label>' : ''}<button>Review going on with it</button></fieldset></form>`,
    )
    .join('');
}

function setFieldForms(targets: readonly LinkedStepTarget[]): string {
  return targets
    .map((t) => {
      const choices = (t.sets ?? []).flatMap((x) =>
        [
          ...(x.fields ?? []),
          // BILL-FIRST-1: a date with a time takes a day of the record only.
          ...(x.days?.into ?? []).filter(
            ({ fieldId }) => !x.fields?.some((f) => f.fieldId === fieldId),
          ),
        ].flatMap((f) => {
          const plain = x.fields?.includes(f) ?? false;
          const on = x.makerLabel
            ? `on the ${x.targetLabel} that ${x.makerLabel} makes`
            : x.link
              ? `on the ${x.linkLabel} (${x.targetLabel})`
              : `on the ${x.targetLabel} itself`;
          const choice = (value: string, words: string) =>
            [
              [
                x.link ?? '',
                x.operation,
                f.fieldId,
                value,
                x.madeBy ?? '',
              ].join(' '),
              `${f.label} ${words}, ${on}`,
            ] as const;
          return [
            ...(f.kind === 'date' && plain
              ? [choice('today', 'to the day they confirm')]
              : []),
            ...(x.days?.into.some(({ fieldId }) => fieldId === f.fieldId)
              ? x.days.from.map((day) =>
                  choice(
                    `${DAY_OF}${day.fieldId}`,
                    `to the day in ${day.label} of the ${t.label}`,
                  ),
                )
              : []),
            ...(f.kind === 'yesNo'
              ? [choice('yes', 'to yes'), choice('no', 'to no')]
              : []),
            ...(f.options ?? []).map((o) =>
              choice(o.optionId, `to “${o.label}”`),
            ),
            ...((f.kind === 'date' && plain) || f.kind === 'text'
              ? [choice(TYPED, 'to what you type below')]
              : []),
          ];
        }),
      );
      return choices.length
        ? `<form method="post"><fieldset class="panel"><legend>A move on ${escapeHtml(t.label)} also sets a field</legend><p>When a person confirms the move, the field is set first, or on a record the move makes before that record is posted, with the same checks as editing by hand; they read the value before they confirm. If it cannot be set, the move does not happen either. Amounts, quantities and calculated values cannot be set.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLinkedStep"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><label>When a person moves <select name="move">${options(t.moves.map((m) => [m.action, `${m.action} · ${m.from} → ${m.to}${m.needsApproval ? ', needs an approval' : ''}${m.does?.length ? `, after ${m.does.map(({ words }) => words).join(', ')}` : ''}`]))}</select></label><label>Set <select name="setField">${options(choices)}</select></label><label>What you type (a text, or a date as YYYY-MM-DD) <input name="setValue" maxlength="240"></label><button>Review setting the field</button></fieldset></form>`
        : '';
    })
    .join('');
}

function setFieldSubmission(form: CustomizeScreenSubmission) {
  const [link = '', operation = '', fieldId = '', value = '', madeBy = ''] =
    String(form.setField).split(' ');
  const typed = String(form.setValue ?? '').trim();
  return {
    ...(link ? { link } : {}),
    ...(madeBy ? { madeBy } : {}),
    operation,
    setField: {
      fieldId,
      value:
        value === 'today'
          ? { kind: 'today' }
          : value.startsWith(DAY_OF)
            ? { kind: 'field', fieldId: value.slice(DAY_OF.length) }
            : {
                kind: 'fixed',
                value:
                  value === 'yes' || value === 'no'
                    ? value === 'yes'
                    : value === TYPED
                      ? typed
                      : value,
              },
    },
  };
}

function linkedStepRemovalForms(
  removals: readonly LinkedStepRemoval[],
): string {
  return removals
    .map(
      (r) =>
        `<form method="post"><fieldset class="panel"><legend>Take a linked step off ${escapeHtml(r.label)}</legend><p>${escapeHtml(r.action)} on a ${escapeHtml(r.label)} also does ${escapeHtml(r.operationLabel)} on ${escapeHtml(stepOnWords(r))}. ${r.operation ? 'The other steps stay.' : 'To change the step, take it off first.'}</p>${r.operation ? `<input type="hidden" name="step" value="${escapeHtml(pair(r.link ?? '', r.operation) + pressOut(r.press))}">${r.fieldId ? `<input type="hidden" name="field" value="${escapeHtml(r.fieldId)}">` : ''}${r.madeBy ? `<input type="hidden" name="madeBy" value="${escapeHtml(r.madeBy)}">` : ''}` : ''}<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLinkedStep"><input type="hidden" name="remove" value="true"><input type="hidden" name="entity" value="${escapeHtml(r.entityId)}"><input type="hidden" name="move" value="${escapeHtml(r.action)}"><button>Review taking it off</button></fieldset></form>`,
    )
    .join('');
}

/** GREEN-TAG-1: one form per step and the record type it can open. */
export function openedRecordForms(
  targets: readonly OpenedRecordTarget[],
): string {
  const fills = (list: OpenedRecordTarget['header'], prefix: string) =>
    list
      .filter((fill) => fill.from.length)
      .map((fill) => {
        const same = fill.from.find((one) =>
          fill.suggested === undefined
            ? one.label.toLowerCase() === fill.label.toLowerCase()
            : one.id === fill.suggested,
        );
        return `<label>${escapeHtml(fill.label)}${fill.required ? ' (required)' : ''} <select name="${escapeHtml(`${prefix}:${fill.id}`)}">${fill.required && !same ? '<option value="">Choose</option>' : fill.required ? '' : '<option value="">Leave empty</option>'}${fill.from.map((one) => `<option value="${escapeHtml(one.id)}"${one === same ? ' selected' : ''}>${escapeHtml(one.label)}</option>`).join('')}</select></label>`;
      })
      .join('');
  return targets
    .map((t) => {
      const lines = t.lines
        .map(
          (table) =>
            `<fieldset><legend><label><input type="radio" name="lines" value="${escapeHtml(table.key)}"> Copy ${escapeHtml(table.fromLabel)} into ${escapeHtml(table.toLabel)}</label></legend>${fills(table.fills, `line ${table.key}`)}${table.choices.map((choice) => `<p>Only lines whose ${escapeHtml(choice.label)} is (none ticked: every line):</p>${choice.options.map((option) => `<label><input type="checkbox" name="${escapeHtml(`only ${table.key} ${choice.id} ${option.id}`)}"> ${escapeHtml(option.label)}</label>`).join(' ')}`).join('')}</fieldset>`,
        )
        .join('');
      return [
        `<form method="post"><fieldset class="panel"><legend>${escapeHtml(t.action)} on ${escapeHtml(t.label)} also opens ${escapeHtml(t.opens.label)}</legend><p>When a person confirms ${escapeHtml(t.action)}, the same confirmation opens one ${escapeHtml(t.opens.label)} record${t.piece ? ' of the finished piece, for an item followed by unit. Copy its lot or serial number' : ''}. If it cannot be opened, ${escapeHtml(t.action)} is refused and nothing changes. The person needs their own permission to add it.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLinkedStep"><input type="hidden" name="openStep" value="${escapeHtml(t.operation)}"><input type="hidden" name="record" value="${escapeHtml(t.opens.id)}"><label>Its link to the ${escapeHtml(t.label)} <select name="link">${options(t.links.map((l) => [l.id, l.label]))}</select></label>${t.booked && t.bookedLinks.length ? `<label>Its link to the ${escapeHtml(t.booked.label)} that ${t.confirms ? 'is booked' : 'came back'} <select name="bookedLink">${options(t.bookedLinks.map((l) => [l.id, l.label]))}<option value="">Do not link it</option></select></label>` : ''}`,
        `<p>Copied from the ${escapeHtml(t.label)}:</p>${fills(t.header, 'copy')}${lines ? `<p>Lines:</p><label><input type="radio" name="lines" value="" checked> No lines</label>${lines}` : ''}`,
        `${t.moves.length ? `<p>Then it makes its own first move. With more than one, they are tried from the top, and the first that is possible is made:</p>${t.moves.map((m) => `<label><input type="checkbox" name="${escapeHtml(`first:${m.id}`)}"> ${escapeHtml(m.label)}</label>`).join(' ')}` : ''}<button>Review opening a record</button></fieldset></form>`,
      ].join('');
    })
    .join('');
}

function openedRecordRemovalForms(
  removals: readonly OpenedRecordRemoval[],
): string {
  return removals
    .map(
      (r) =>
        `<form method="post"><fieldset class="panel"><legend>${escapeHtml(r.action)} on ${escapeHtml(r.label)} opens ${escapeHtml(r.opensLabel)}</legend><p>To change what is opened, take it off first.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addLinkedStep"><input type="hidden" name="remove" value="true"><input type="hidden" name="openStep" value="${escapeHtml(r.operation)}"><button>Review taking it off</button></fieldset></form>`,
    )
    .join('');
}

/** The choices of `openedRecordForms`, as the draft function takes them. */
export function openedRecordSubmission(form: CustomizeScreenSubmission) {
  const entries = Object.entries(form);
  const chosen = (prefix: string) =>
    entries.flatMap(([name, value]) =>
      name.startsWith(`${prefix}:`) && typeof value === 'string' && value
        ? [{ to: name.slice(prefix.length + 1), from: value }]
        : [],
    );
  const key = String(form.lines ?? '');
  // Each table's fields carry its key, so another table's are left out.
  const only = `only ${key} `;
  const ticked = entries.flatMap(([name]) => {
    const [field, answer] = name.startsWith(only)
      ? name.slice(only.length).split(' ')
      : [];
    return key && field && answer ? [{ field, answer }] : [];
  });
  const moves = entries.flatMap(([name]) =>
    name.startsWith('first:') ? [name.slice('first:'.length)] : [],
  );
  return {
    record: String(form.record ?? ''),
    link: String(form.link ?? ''),
    ...(form.bookedLink ? { bookedLink: String(form.bookedLink) } : {}),
    copies: chosen('copy'),
    ...(key
      ? {
          lines: {
            key,
            copies: chosen(`line ${key}`),
            ...(ticked.length
              ? {
                  only: {
                    field: ticked[0]!.field,
                    answers: ticked
                      .filter((one) => one.field === ticked[0]!.field)
                      .map((one) => one.answer),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(moves.length ? { moves } : {}),
  };
}

function linkedStepSubmission(form: CustomizeScreenSubmission) {
  const [link, operation] = unpair(form.step);
  const madeBy = String(form.step ?? '').split(' ')[2];
  const on = {
    kind: 'addLinkedStep',
    entity: String(form.entity ?? ''),
    action: String(form.move ?? ''),
  };
  if (form.setField !== undefined)
    return { ...on, ...setFieldSubmission(form) };
  return {
    ...on,
    ...(link ? { link } : {}),
    operation,
    ...(form.keeps === 'yes' || form.keeps === 'no'
      ? { keeps: form.keeps === 'yes' }
      : {}),
    ...(madeBy ? { madeBy } : {}),
    ...(pressIn(form.step) ? { press: pressIn(form.step) } : {}),
    ...(form.whenRefused === 'goOn' ? { whenRefused: 'goOn' } : {}),
    ...(form.whenNothing === 'goOn' ? { whenNothing: 'goOn' } : {}),
  };
}

/** Why an answer is proposed, and what yes means where nothing lets it go. */
const keepsProposal = (record: string, target: string, goesOn: boolean) =>
  goesOn
    ? `A later action of ${record} still moves the ${target}, so yes is proposed.`
    : `No later action of ${record} moves the ${target}, so no is proposed. With yes, the ${record} has it until the record is cancelled or archived, its link is changed, or you add an action that lets it go.`;

/**
 * BOOKING-EDGES-1 (round 6): "When can {resource} not be booked?", one form
 * for each status that can decide it. The answers for steps in use are asked
 * on the next page, one question for each (`resourceStatusQuestion`).
 */
function resourceStatusForms(blocks: BookingRuleTargets['blocks']): string {
  return blocks
    .flatMap((t) =>
      t.fields.map((field) => {
        const stands:
          | { readonly values: string[]; readonly later?: string[] | undefined }
          | undefined =
          t.current?.predicate?.fieldId === field.fieldId
            ? t.current.predicate
            : undefined;
        const current = stands?.values ?? [];
        // HIRE-RIGHT-1: only where a booking names the one it takes.
        const passing = field.values.filter((v) =>
          t.laterValues.includes(v.valueId),
        );
        const lasting = field.values.filter((v) => !passing.includes(v));
        const later = passing.length
          ? `<p>Which of these pass by themselves? A booking that begins later can then be made meanwhile. Whoever books is told, and nothing is handed over until it has passed. Leave out one that ${escapeHtml(t.label)} may not come back from, such as a loss.</p>${passing.map((v) => `<label><input type="checkbox" name="later:${escapeHtml(v.valueId)}"${stands?.later?.includes(v.valueId) ? ' checked' : ''}> ${escapeHtml(v.label)}: can be booked for later</label>`).join(' ')}${lasting.map((v) => `<p class="hint">${escapeHtml(LATER_NOT_OFFERED(v.label))}</p>`).join('')}`
          : '';
        return `<form method="post" data-resource-status="${escapeHtml(t.resourceEntity)}"><fieldset class="panel"><legend>When can ${escapeHtml(t.label)} not be booked?</legend><p>While its ${escapeHtml(field.label)} is one of these, it takes no new booking. Bookings it has stay.${t.current?.predicate && !current.length ? ' This replaces the status that stops bookings now.' : ''}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareResourceBlock"><input type="hidden" name="resourceEntity" value="${escapeHtml(t.resourceEntity)}"><input type="hidden" name="statusField" value="${escapeHtml(field.fieldId)}">${field.values.map((v) => `<label><input type="checkbox" name="status:${escapeHtml(v.valueId)}"${current.includes(v.valueId) ? ' checked' : ''}> ${escapeHtml(v.label)}</label>`).join(' ')}${later}<button>Review when it cannot be booked</button></fieldset></form>`;
      }),
    )
    .join('');
}

/** What the form above says, and the answers that came with it. */
function resourceStatusFrom(
  form: CustomizeScreenSubmission,
  block: BookingRuleTargets['blocks'][number] | undefined,
) {
  const values = Object.keys(form)
    .filter((key) => key.startsWith('status:') && form[key] === 'on')
    .map((key) => key.slice('status:'.length));
  const later = Object.keys(form)
    .filter((key) => key.startsWith('later:') && form[key] === 'on')
    .map((key) => key.slice('later:'.length));
  if (later.some((value) => !values.includes(value)))
    throw new Error(
      'A status that can be booked for later has to be ticked as one that stops bookings too.',
    );
  const predicate = values.length
    ? {
        fieldId: String(form.statusField),
        values,
        ...(later.length && { later }),
      }
    : undefined;
  const asked = block ? askedByBlock(block, predicate) : [];
  const given = asked.flatMap(({ entity, action, link }, index) => {
    const said = form[`keeps:${String(index)}`];
    // The page names the step it asked about: another list meanwhile asks anew.
    return (said === 'yes' || said === 'no') &&
      form[`step:${String(index)}`] === pair(pair(entity, link), action)
      ? [{ entity, action, link, keeps: said === 'yes' }]
      : [];
  });
  return { predicate, asked, given };
}

/** One question for each step in use whose meaning the new list leaves open. */
function resourceStatusQuestion(
  form: CustomizeScreenSubmission,
  block: BookingRuleTargets['blocks'][number],
  { asked, given, predicate }: ReturnType<typeof resourceStatusFrom>,
): string | null {
  if (!asked.length || given.length === asked.length) return null;
  const stage = (valueId: string) =>
    block.fields.flatMap((f) => f.values).find((v) => v.valueId === valueId)
      ?.label ?? valueId;
  const hidden = Object.entries(form)
    .filter(([name]) => !/^(?:keeps|step):/u.test(name))
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}">`,
    )
    .join('');
  const questions = asked
    .map((step, index) => {
      const proposed = proposesToKeep(step, predicate);
      const yes = step.answered ?? proposed;
      const answer = (keeps: boolean) =>
        `<label><input type="radio" name="keeps:${String(index)}" value="${keeps ? 'yes' : 'no'}"${keeps === yes ? ' checked' : ''}> ${keeps ? 'Yes, it keeps it.' : 'No, it passes it on.'} ${escapeHtml(keepsSentence(step.record, step.target, keeps))}</label>`;
      return `<fieldset class="panel" data-linked-step-keeps><legend>${escapeHtml(`${step.action} on ${step.record}: ${keepsQuestion(step.target)}`)}</legend><p>${escapeHtml(`${step.action} also does ${step.operationLabel} on the ${step.target}, from ${stage(step.from)} to ${stage(step.to)}. It cannot be booked in either. ${step.answered === undefined ? keepsProposal(step.record, step.target, proposed) : `Its answer now is ${step.answered ? 'yes' : 'no'}.`}`)}</p><input type="hidden" name="step:${String(index)}" value="${escapeHtml(pair(pair(step.entity, step.link), step.action))}">${answer(true)}${answer(false)}</fieldset>`;
    })
    .join('');
  return `<form method="post"><p>${escapeHtml(asked.length === 1 ? 'An action in use changes its meaning with this list.' : 'Actions in use change their meaning with this list.')}</p>${hidden}${questions}<button>Review when it cannot be booked</button></form>`;
}

/**
 * BOOKING-EDGES-1: a step between two stages in which the linked record cannot
 * be booked does not say who has it afterwards, so the owner is asked, with a
 * proposal: yes when the record goes on from there. Asked for no other step.
 */
function linkedStepQuestion(
  targets: readonly LinkedStepTarget[],
  member: ReturnType<typeof linkedStepSubmission>,
): string | null {
  // STEPS-2: a step that sets a field takes and gives nothing back.
  if ('setField' in member) return null;
  const target = targets.find((t) => t.entityId === member.entity);
  const step = target?.steps.find(
    (s) => s.link === member.link && s.operation === member.operation,
  );
  const move = target?.moves.find((m) => m.action === member.action);
  if (!target || !move || !step?.asksKeeps || member.keeps !== undefined)
    return null;
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  // Yes only where a later action still moves it: a closed hire keeps nothing.
  const goesOn =
    step.link !== undefined && move.movesLater?.includes(step.link) === true;
  const answer = (keeps: boolean) =>
    `<label><input type="radio" name="keeps" value="${keeps ? 'yes' : 'no'}"${keeps === goesOn ? ' checked' : ''}> ${keeps ? 'Yes, it keeps it.' : 'No, it passes it on.'} ${escapeHtml(keepsSentence(target.label, step.targetLabel, keeps))}</label>`;
  return `<form method="post"><fieldset class="panel" data-linked-step-keeps><legend>${escapeHtml(keepsQuestion(step.targetLabel))}</legend><p>${escapeHtml(`${move.action} on ${target.label} also does ${step.operationLabel} on the ${step.targetLabel}, between two stages in which it cannot be booked. ${keepsProposal(target.label, step.targetLabel, goesOn)}`)}</p>${hidden('action', 'draft')}${hidden('kind', member.kind)}${hidden('entity', member.entity)}${hidden('move', member.action)}${hidden('step', pair(member.link ?? '', member.operation))}${member.whenRefused ? hidden('whenRefused', member.whenRefused) : ''}${answer(true)}${answer(false)}<button>Review linked step</button></fieldset></form>`;
}

function lineStockForms(targets: readonly LineStockTarget[]): string {
  return targets
    .map((t) =>
      // COST-OBJECT-SOURCES-2 (review L5): the lines already take stock with
      // cost; the form repeats the recorded choices and adds only the link.
      // RETURN-PART-2: or only that part of a slip can come back.
      t.adds !== undefined
        ? `<form method="post"><fieldset class="panel"><legend>${escapeHtml(t.label)} ${escapeHtml(t.linesLabel)} take stock</legend><p>${escapeHtml(lineStockSentence(t))}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareLineStock"><input type="hidden" name="lines" value="${escapeHtml(t.lines)}"><input type="hidden" name="item" value="${escapeHtml(t.items[0]!.id)}"><input type="hidden" name="quantity" value="${escapeHtml(t.quantities[0]!.id)}">${t.units[0] ? `<input type="hidden" name="unit" value="${escapeHtml(t.units[0].id)}">` : ''}<input type="hidden" name="location" value="${escapeHtml(pair(t.locations[0]!.on, t.locations[0]!.id))}"><input type="hidden" name="costing" value="${t.costings[0]!}">${t.adds === 'partReturns' ? '<input type="hidden" name="partReturns" value="1"><button>Review putting back part of a slip</button>' : `<input type="hidden" name="costObjectLink" value="record"><button>Review recording part costs in each ${escapeHtml(t.label)}'s profit</button>`}</fieldset></form>`
        : `<form method="post"><fieldset class="panel"><legend>${escapeHtml(t.label)} ${escapeHtml(t.linesLabel)} take stock</legend><p>${escapeHtml(lineStockSentence(t))}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareLineStock"><input type="hidden" name="lines" value="${escapeHtml(t.lines)}"><label>What the lines hold <input name="noun" maxlength="40" placeholder="${escapeHtml(t.linesLabel.toLowerCase())}"></label><label>Item <select name="item">${options(t.items.map((c) => [c.id, c.label]))}</select></label><label>How many <select name="quantity">${options(t.quantities.map((c) => [c.id, c.label]))}</select></label><label>Unit <select name="unit"><option value="">No unit field</option>${options(t.units.map((c) => [c.id, c.label]))}</select></label><label>Stock location <select name="location">${options(t.locations.map((c) => [pair(c.on, c.id), `${c.label} (on the ${c.on === 'line' ? 'lines' : 'record'})`]))}</select></label>${t.enteredQuantities.length && t.enteredUnits.length ? `<label>Entered in another unit: how many <select name="enteredQuantity"><option value="">Stock unit only</option>${options(t.enteredQuantities.map((c) => [c.id, c.label]))}</select></label><label>Entered unit <select name="enteredUnit"><option value="">Stock unit only</option>${options(t.enteredUnits.map((c) => [c.id, c.label]))}</select></label>` : ''}${t.costings.includes('withCost') ? `<label>Cost <select name="costing"><option value="quantityOnly">Quantity only</option><option value="withCost">Charge each slip to the record at moving average cost</option></select></label>${t.recordsCost ? `<label><input type="checkbox" name="costObjectLink" value="record"> Record part costs in each ${escapeHtml(t.label)}'s profit (with cost only)</label>` : ''}<p>Taken when a person presses Take.</p>` : '<p>Taken when a person presses Take; quantity only.</p>'}<label><input type="checkbox" name="partReturns" value="1" checked> Part of a slip can come back</label>${lineStockTakeInChoices(t)}${lineStockHoldChoices(t)}<button>Review lines take stock</button></fieldset></form>`,
    )
    .join('');
}

/**
 * HOLD-EDIT-1: "How <record> holds stock", one form per lines table that
 * takes stock: for each move, whether it holds, releases or leaves held
 * stock (today's answer chosen), the steps where Take works and, with an
 * approval, what may run before it. Each answer as shown is posted too, so
 * a form opened before another change only sends what the owner changed.
 */
export function lineStockEditForms(
  targets: readonly LineStockEditTarget[],
): string {
  return targets
    .map((t) => {
      const roles = ['holds', 'releases', 'leaves'] as const;
      const moveRows = t.moves
        .map((m) => {
          const fixed = m.cancels
            ? ' (it cancels the record, so it always releases)'
            : m.ends
              ? ' (it ends the record, so it must release)'
              : '';
          const choices = roles
            .filter(
              (r) =>
                !(r === 'holds' && (m.toStart || m.ends || m.cancels)) &&
                !(r !== 'releases' && m.cancels),
            )
            .map(
              (r) =>
                `<label><input type="radio" name="does:${escapeHtml(m.label)}" value="${r}"${m.does === r ? ' checked' : ''}> ${escapeHtml(LINE_STOCK_ROLE_WORDS[r])}</label>`,
            )
            .join('');
          return `<fieldset><legend>${escapeHtml(m.label)} (${escapeHtml(m.from)} to ${escapeHtml(m.to)})${escapeHtml(fixed)}</legend><input type="hidden" name="shown:${escapeHtml(m.label)}" value="${m.does}">${choices}</fieldset>`;
        })
        .join('');
      // Review M1: what was shown is posted too, so an answer the owner did
      // not change is not sent, and a stale one is refused.
      const shownBox = (name: string, value: string) =>
        `<input type="hidden" name="${name}:${escapeHtml(value)}" value="1">`;
      const steps =
        '<input type="hidden" name="take_shown" value="1">' +
        t.states
          .filter((st) => st.take)
          .map((st) => shownBox('shown_take', st.label))
          .join('') +
        t.states
          .map(
            (st) =>
              `<label><input type="checkbox" name="take_in:${escapeHtml(st.label)}" value="1"${st.take ? ' checked' : ''}> ${escapeHtml(st.approved ? `${st.label} (after approval)` : st.label)}</label>`,
          )
          .join('');
      const early = t.approval
        ? `<fieldset><legend>Allowed before the approval</legend><input type="hidden" name="before_shown" value="1">${t.beforeApproval.take
            .map((label) => shownBox('shown_take_early', label))
            .join('')}${t.beforeApproval.hold
            .map((label) => shownBox('shown_hold_early', label))
            .join('')}${t.states
            .filter((st) => !st.approved)
            .map(
              (st) =>
                `<label><input type="checkbox" name="take_early:${escapeHtml(st.label)}" value="1"${t.beforeApproval.take.includes(st.label) ? ' checked' : ''}> Take at ${escapeHtml(st.label)}</label>`,
            )
            .join('')}${t.moves
            .filter((m) => !m.toStart && !m.ends && !m.cancels && !m.approved)
            .map(
              (m) =>
                `<label><input type="checkbox" name="hold_early:${escapeHtml(m.label)}" value="1"${t.beforeApproval.hold.includes(m.label) ? ' checked' : ''}> The hold on ${escapeHtml(m.label)}</label>`,
            )
            .join('')}</fieldset>`
        : '';
      // WAITING-STOCK-1: said beside the step that holds, never guessed.
      const waits = t.waits
        ? `<input type="hidden" name="shown_waits_from" value="${escapeHtml(t.waits.from ?? '')}"><label>Its lines wait for stock from this step on <select name="waits_from"><option value="">Only where a move holds stock</option>${t.waits.steps.map((step) => `<option value="${escapeHtml(step)}"${step === t.waits!.from ? ' selected' : ''}>${escapeHtml(step)}</option>`).join('')}</select></label><p>Goods that come in for nobody are then held for the line that was made first. Leave it as it is where a first step is an offer: an offer takes no stock.</p>`
        : '';
      // LINES-FOLLOW-1: three answers about a line that changes later.
      const follow = Object.values(t.mayFollow).includes(true)
        ? `<fieldset><legend>When a line is changed later</legend><input type="hidden" name="follow_shown" value="1">${(
            [
              [
                'held',
                'Its held stock follows it: lowered, the rest is free; raised, more is held as far as it is free',
              ],
              [
                'putBack',
                'Lowered below what was taken, the page asks what goes back and where, and one yes does both',
              ],
              [
                'help',
                'Lines of the same record help each other before anybody else gets the stock',
              ],
            ] as const
          )
            .map(([key, words]) =>
              t.mayFollow[key] || t.follow[key]
                ? `${t.follow[key] ? `<input type="hidden" name="shown_follow:${key}" value="1">` : ''}<label><input type="checkbox" name="follow:${key}" value="1"${t.follow[key] ? ' checked' : ''}> ${escapeHtml(words)}</label>`
                : '',
            )
            .join('')}</fieldset>`
        : '';
      const later = `<fieldset><legend>Lines without an item</legend>${
        t.itemLater === null
          ? '<label><input type="checkbox" name="item_later" value="1"> A line may be written in words alone, and its item chosen later. This is not taken back.</label>'
          : `<p>A line may be written in words alone (“${escapeHtml(t.itemLater)}”), and its item chosen later.</p>`
      }</fieldset>`;
      // SETS-1: which other lines stand for the parts these lines take.
      const sets =
        t.sets.ways.length || t.sets.chosen !== null
          ? `<fieldset><legend>One line that stands for a set</legend><input type="hidden" name="shown_sets" value="${escapeHtml(t.sets.chosen ?? '')}"><label>Its parts are taken from stock by <select name="sets"><option value="">No line stands for a set</option>${t.sets.ways.map(({ value, label }) => `<option value="${escapeHtml(value)}"${value === t.sets.chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select></label><p>That line keeps its one price. Its parts are written on ${escapeHtml(t.linesLabel)} when it is saved, as its parts list says then.</p></fieldset>`
          : '';
      return `<form method="post" data-customize-form="editLineStock"><fieldset class="panel"><legend>How ${escapeHtml(t.label)} holds stock for its ${escapeHtml(t.linesLabel)}</legend><p>Say what each move does to the stock the record holds. A move you do not change keeps what it does now; a hold is never dropped unless you choose it. ${escapeHtml(HOLD_EDIT_SENTENCES.inFlightCard)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="editLineStock"><input type="hidden" name="lines" value="${escapeHtml(t.lines)}">${moveRows}<fieldset><legend>Take only while the record is</legend>${steps}</fieldset>${early}${waits}${follow}${later}${sets}<button class="primary-action">Review how stock is held</button></fieldset></form>`;
    })
    .join('');
}

/** A submitted "How <record> holds stock" form, by label. */
export function lineStockEditSubmission(
  form: CustomizeScreenSubmission,
): LineStockEditChoice {
  const pick = (prefix: string) =>
    Object.fromEntries(
      Object.keys(form)
        .filter(
          (key) =>
            key.startsWith(prefix) &&
            ['holds', 'releases', 'leaves'].includes(String(form[key])),
        )
        .map((key) => [
          key.slice(prefix.length),
          String(form[key]) as 'holds' | 'releases' | 'leaves',
        ]),
    );
  const ticked = (prefix: string) =>
    Object.keys(form)
      .filter(
        (key) =>
          key.startsWith(prefix) && ['1', 'on'].includes(String(form[key])),
      )
      .map((key) => key.slice(prefix.length));
  const followTicks = (prefix: string) => {
    const keys = ticked(prefix);
    return {
      held: keys.includes('held'),
      putBack: keys.includes('putBack'),
      help: keys.includes('help'),
    };
  };
  const takeIn = ticked('take_in:');
  const takeShown = form.take_shown === '1';
  return {
    lines: String(form.lines ?? ''),
    moves: pick('does:'),
    shown: pick('shown:'),
    ...((takeIn.length || takeShown) && { takeIn }),
    ...(takeShown && { shownTakeIn: ticked('shown_take:') }),
    ...(typeof form.waits_from === 'string' && {
      waitsFrom: form.waits_from || null,
      shownWaitsFrom: String(form.shown_waits_from ?? '') || null,
    }),
    ...(form.follow_shown === '1' && {
      linesFollow: followTicks('follow:'),
      shownLinesFollow: followTicks('shown_follow:'),
    }),
    ...(form.item_later === '1' && { itemLater: true }),
    ...(typeof form.sets === 'string' && {
      sets: form.sets || null,
      shownSets: String(form.shown_sets ?? '') || null,
    }),
    ...(form.before_shown === '1' && {
      beforeApproval: {
        take: ticked('take_early:'),
        hold: ticked('hold_early:'),
      },
      shownBeforeApproval: {
        take: ticked('shown_take_early:'),
        hold: ticked('shown_hold_early:'),
      },
    }),
  };
}

/**
 * CUSTOM-RESERVATION-SOURCE-1: "Hold stock when", one box per move (a plain
 * form posts one value per name, so each move has its own box). Nothing is
 * held unless the owner ticks a move.
 */
function lineStockHoldChoices(t: LineStockTarget): string {
  if (!t.moves.length) return '';
  if (t.heldLines !== undefined)
    return `<p>${escapeHtml(LINE_STOCK_SENTENCES.secondHold(t.label, t.heldLines, t.linesLabel))}</p>`;
  const box = (name: string, id: string, label: string, checked = false) =>
    `<label><input type="checkbox" name="${name}:${escapeHtml(id)}" value="1"${checked ? ' checked' : ''}> ${escapeHtml(label)}</label>`;
  // APPROVAL-COMPOSES-1 (review round 4, rule A): the release boxes of the
  // moves that end the record and the moves back to the start are pre-ticked
  // as a suggestion; only the boxes ticked when the owner submits are stored.
  const suggested = (m: LineStockTarget['moves'][number]) =>
    m.ends || m.toStart;
  // MOVE-KIND-1: a move declared as cancelling the record always releases;
  // its box is shown ticked and fixed (apply adds it whatever is posted).
  const fixed = (m: LineStockTarget['moves'][number]) =>
    `<label><input type="checkbox" checked disabled> Release at ${escapeHtml(m.label)} (it cancels the record, so it always releases)</label>`;
  return `<fieldset><legend>Hold stock for open lines (optional)</legend><p>Held stock is kept for this record and nobody else can use it until a confirmed slip takes it. Only the moves you tick hold or release it, and a move that cancels the record always releases it. A move that ends the record must release it; those and the moves back to the start are ticked for you. Every way into a step where Take works must pass a move that holds after the last move that releases. A declined approval releases a hold placed before it only for a move on toward such a step (declining a move that releases, such as one that cancels the record, keeps it); the next approved move holds again for that record only. What is put back is held again only at a step the record reaches holding on every way in.</p>${t.moves
    .filter((m) => !m.toStart && !m.ends && !m.cancels)
    .map((m) => box('hold_on', m.id, `Hold at ${m.label}`))
    .join('')}${t.moves
    .map((m) =>
      m.cancels
        ? fixed(m)
        : box('hold_release', m.id, `Release at ${m.label}`, suggested(m)),
    )
    .join('')}</fieldset>`;
}

/**
 * APPROVAL-COMPOSES-1: the steps in which Take works, one box per state.
 * None ticked: Take works at every step, as before. With an approval on the
 * lifecycle the steps are required, a step is marked "(after approval)" only
 * when every way into it crosses the approval, and the owner may allow, by
 * name, a step or hold move to run before it (review fix).
 */
export function lineStockTakeInChoices(t: LineStockTarget): string {
  if (!t.states.length) return '';
  const box = (name: string, id: string, label: string) =>
    `<label><input type="checkbox" name="${name}:${escapeHtml(id)}" value="1"> ${escapeHtml(label)}</label>`;
  const steps = t.states
    .map((st) =>
      box(
        'take_in',
        st.id,
        st.approved ? `${st.label} (after approval)` : st.label,
      ),
    )
    .join('');
  if (!t.approval)
    return `<fieldset><legend>Take only while the record is (optional)</legend><p>Take and Put back work only at these steps. While a slip waits, the record cannot leave them.</p>${steps}</fieldset>`;
  const early = [
    ...t.states
      .filter((st) => !st.approved)
      .map((st) =>
        box(
          'take_early',
          st.id,
          `Allow Take before the approval at ${st.label}`,
        ),
      ),
    ...t.moves
      .filter((m) => !m.toStart && !m.ends && !m.approved)
      .map((m) =>
        box(
          'hold_early',
          m.id,
          `Allow the hold before the approval on ${m.label}`,
        ),
      ),
  ].join('');
  return `<fieldset><legend>Take only while the record is (required: this lifecycle has an approval)</legend><p>Take and Put back work only at these steps. While a slip waits, the record cannot leave them. Stock is taken and held only after the approval, unless you allow a step or move below by name. The approval covers the record as it was when approved; its lines can still change after it.</p>${steps}${early}</fieldset>`;
}

export function lineStockSubmission(form: CustomizeScreenSubmission) {
  const [on, link] = unpair(form.location);
  const noun = String(form.noun ?? '').trim();
  const unit = String(form.unit ?? '');
  const costing = String(form.costing ?? '');
  const ticked = (prefix: string) =>
    Object.keys(form)
      .filter((key) => key.startsWith(`${prefix}:`) && form[key] === '1')
      .map((key) => key.slice(prefix.length + 1))
      .sort();
  const holdOn = ticked('hold_on');
  const releaseOn = ticked('hold_release');
  const takeIn = ticked('take_in');
  const takeEarly = ticked('take_early');
  const holdEarly = ticked('hold_early');
  const enteredQuantity = String(form.enteredQuantity ?? '');
  const enteredUnit = String(form.enteredUnit ?? '');
  return {
    kind: 'declareLineStock',
    ...((enteredQuantity || enteredUnit) && {
      enteredUnits: { quantity: enteredQuantity, unit: enteredUnit },
    }),
    ...((costing === 'withCost' || costing === 'quantityOnly') && {
      costing,
    }),
    lineTable: String(form.lines ?? ''),
    ...(noun && { noun }),
    item: String(form.item ?? ''),
    quantity: String(form.quantity ?? ''),
    ...(unit && { unit }),
    location: { on, link },
    ...(holdOn.length && {
      hold: { on: holdOn, ...(releaseOn.length && { releaseOn }) },
    }),
    ...(takeIn.length && { takeIn }),
    ...((takeEarly.length || holdEarly.length) && {
      beforeApproval: {
        ...(takeEarly.length && { take: takeEarly }),
        ...(holdEarly.length && { hold: holdEarly }),
      },
    }),
    ...(form.costObjectLink === 'record' && {
      costObjectLink: 'record' as const,
    }),
    ...(form.partReturns === '1' && { partReturns: true as const }),
  };
}

function ratePlanForms(targets: RatePlanBindingTargets | undefined): string {
  if (!targets?.plans.length) return '';
  const plans = options(
    targets.plans.map((p) => [
      JSON.stringify([p.id, p.version]),
      `${p.id} version ${p.version}`,
    ]),
  );
  // One choice per invoice and posting role, so a role is only ever offered
  // with the invoice that allows it (a plain form cannot narrow one select by
  // another).
  const invoices = targets.invoices.flatMap((i) =>
    i.roleIds.length
      ? i.roleIds.map(
          (r) =>
            [
              pair(i.entityId, r),
              `${i.label}, each charge posted as ${postingRoleLabel(r)}`,
            ] as const,
        )
      : [[i.entityId, i.label] as const],
  );
  // Start and end are pre-selected by what their labels say, never by field
  // order; otherwise the owner chooses (an empty choice is refused).
  // Strong words first ("Starts at" over "Read from"); a weak word only
  // when no field says it outright.
  const START = [/\b(start|starts|begin|begins)\b/iu, /\b(from|out)\b/iu];
  const END = [/\b(end|ends|until)\b/iu, /\b(to|due|return|returns|back)\b/iu];
  const byMeaning = (
    choices: readonly { id: string; label: string }[],
    meaning: readonly RegExp[],
    other: readonly RegExp[],
  ) => {
    for (const words of meaning) {
      const found = choices.filter(
        (c) => words.test(c.label) && !other.some((o) => o.test(c.label)),
      );
      if (found.length) return found.length === 1 ? found[0]!.id : undefined;
    }
    return undefined;
  };
  const dateSelect = (
    name: string,
    choices: readonly { id: string; label: string }[],
    meaning: readonly RegExp[],
    other: readonly RegExp[],
  ) => {
    const selected = byMeaning(choices, meaning, other);
    return `<select name="${name}" required>${selected ? '' : '<option value="">Choose…</option>'}${options(
      choices.map((c) => [c.id, c.label]),
      selected,
    )}</select>`;
  };
  return targets.billedTypes
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>Bill ${escapeHtml(t.label)} by a rate plan</legend><p>Quotes the plan on each ${escapeHtml(t.label)}, adds the person-confirmed price actions and, with an invoice type, a person-confirmed Generate charges action. Prices are published separately.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="bindRatePlan"><input type="hidden" name="billedType" value="${escapeHtml(t.entityId)}">${t.boundAs ? `<label>Binding name (${escapeHtml(t.label)} is billed already: name this way of billing it, such as fees) <input name="binding" required maxlength="23" pattern="[a-z][a-z0-9]*(_[a-z0-9]+)*"></label>` : ''}<label>Rate plan <select name="plan">${plans}</select></label><label>Customer <select name="customer">${options(t.customers.map((c) => [c.id, c.label]))}</select></label><label>Currency <select name="currency">${options(t.currencies.map((c) => [c.id, c.label]))}</select></label><label>Starts ${dateSelect('start', t.dateTimes, START, END)}</label><label>Ends ${dateSelect('end', t.dateTimes, END, START)}</label>${t.quantities.length ? `<label>Quantity <select name="quantity"><option value="">None</option>${options(t.quantities.map((c) => [c.id, c.label]))}</select></label>` : ''}<label>Time zone <input name="zone" required maxlength="100" placeholder="America/Edmonton"></label><label>What is billed <select name="source"><option value="">The agreed start to end</option>${options(t.slots.map((c) => [c.id, `Each hand-over to its return of ${c.label}`]))}</select></label>${t.pricedBy ? `<label>Its prices are <select name="pricedBy"><option value="">The same for everything</option>${options(t.pricedBy.map((o) => [o.id, `Can differ for ${o.label}`]))}</select></label><label><input type="checkbox" name="fillGaps" value="1">When a price is left out, use the price for everyone</label><p>${escapeHtml(PRICED_BY_ORDER)} ${escapeHtml(GAPS_WORDS.leave)}</p>` : ''}<label>When charges are billed <select name="timing"><option value="">As the plan says</option><option value="advance">In advance</option>${targets.invoices.some((i) => i.credit) ? '<option value="advanceUnusedBack">In advance; after an early end, time that was not used is given back</option>' : ''}<option value="arrears">In arrears</option></select></label><label>How often it is billed <select name="rhythm"><option value="">As the plan says, for everybody</option><option value="follows">${escapeHtml(RHYTHM_CHOICE)}</option>${targets.invoices.some((i) => i.credit) ? `<option value="ahead">${escapeHtml(`${RHYTHM_CHOICE}. ${RHYTHM_AHEAD_CHOICE}`)}</option>` : ''}</select></label><label>Generate charges onto <select name="documentType"><option value="">No invoice (quote only)</option>${options(invoices)}</select></label>${
          targets.invoices.some((i) => i.taxed)
            ? `<label>Tax code for every charge (taxed invoices: ${escapeHtml(
                targets.invoices
                  .filter((i) => i.taxed)
                  .map((i) => i.label)
                  .join(', '),
              )}) <input name="taxCode" maxlength="32"></label>`
            : ''
        }<button>Review rate plan binding</button></fieldset></form>`,
    )
    .join('');
}

/** One member by itself, or both in one change. */
const ratePlanChange = (
  members: ReturnType<typeof withUnusedTimeCredit>,
): CustomizationPatch =>
  members.length === 1
    ? members[0]!
    : ({ kind: 'changeSet', patches: [...members] } as CustomizationPatch);

function ratePlanSubmission(
  targets: RatePlanBindingTargets,
  form: CustomizeScreenSubmission,
) {
  let plan: unknown;
  try {
    plan = JSON.parse(String(form.plan ?? ''));
  } catch {
    plan = null;
  }
  const [id = '', version = ''] = Array.isArray(plan) ? (plan as string[]) : [];
  const chosen = targets.plans.find(
    (p) => p.id === id && p.version === version,
  );
  const components = chosen?.components ?? [];
  // A one-off fee and a percentage take no time of their own.
  const timed = components.filter((c) => chosen?.kinds?.[c] !== 'other');
  const value = (key: string) => String(form[key] ?? '').trim();
  const unusedBack = value('timing') === 'advanceUnusedBack';
  const timing = unusedBack ? 'advance' : value('timing');
  // The invoice choice carries its posting role (`invoice role`); a role or
  // tax code with no invoice is refused, never dropped.
  const [documentType, chosenRole] = unpair(value('documentType'));
  const roleId = chosenRole || value('roleId');
  const taxCode = value('taxCode');
  const missing = [
    [id, 'the rate plan'],
    [value('customer'), 'the customer'],
    [value('currency'), 'the currency'],
    [value('start'), 'when it starts'],
    [value('end'), 'when it ends'],
    [value('zone'), 'the time zone'],
  ].flatMap(([given, name]) => (given ? [] : [name]));
  if (missing.length)
    throw new Error(`Choose ${missing.join(', ')} before reviewing.`);
  if (!documentType && (roleId || taxCode))
    throw new Error(
      'A posting role or tax code applies to drafted charges: choose an invoice to generate charges onto, or leave them empty.',
    );
  const pricedBy = value('pricedBy') ? pricedByOf(value('pricedBy')) : null;
  // Its lines then say which price was used, in their first text field.
  const words = targets.invoices.find((i) => i.entityId === documentType)
    ?.lineTexts?.[0]?.id;
  return {
    kind: 'bindRatePlan',
    ...(value('binding') && { binding: value('binding') }),
    plan: { id, version },
    billedType: value('billedType'),
    roles: {
      customer: value('customer'),
      currency: value('currency'),
      start: value('start'),
      end: value('end'),
      ...(value('quantity') && { quantity: value('quantity') }),
      zone: value('zone'),
    },
    source: value('source')
      ? {
          kind: 'bookingPossession',
          slotId: value('source'),
          // Time ahead asks what an early return is billed to; giving back
          // what was not used bills to the return.
          ...((unusedBack || value('rhythm') === 'ahead') && {
            earlyReturn: { bill: 'actualEnd' },
          }),
        }
      : { kind: 'agreedInterval' },
    ...(pricedBy && {
      pricedBy: {
        ...pricedBy,
        ...(value('fillGaps') && { gaps: 'fromList' }),
      },
    }),
    ...(value('rhythm') && {
      rhythm: value('rhythm') === 'ahead' ? { ahead: true } : {},
    }),
    ...(timing && {
      timing: Object.fromEntries(
        timed.map((componentId) => [
          componentId,
          {
            when: timing,
            ...(unusedBack &&
              (chosen?.kinds?.[componentId] ?? 'time') === 'time' && {
                earlyEnd: 'prorateAndRefund',
              }),
          },
        ]),
      ),
    }),
    ...(documentType && {
      drafts: {
        documentType,
        ...(pricedBy && words && { wordsField: words }),
        ...((roleId || taxCode) && {
          lines: components.map((componentId) => ({
            componentId,
            ...(roleId && { roleId }),
            ...(taxCode && { taxCode: { code: taxCode } }),
          })),
        }),
      },
    }),
  };
}

/*
 * CUSTOMIZE-FORMS-2: the screen forms for a button that creates one record
 * from another and for a booking role's missing Tasks. Each lists only what
 * the shared catalog offers and is turned into the member by the same draft
 * function the AI drafter uses. One form per pair of record types; each field
 * of the new record has its own "copy from" select.
 */
function documentGenerationForms(
  targets: readonly DocumentGenerationTarget[],
): string {
  // Never pre-select the first by field order: a choice is preselected only
  // when it is the one choice or the one whose label matches; otherwise the
  // owner is asked ("Choose...").
  const choose = (
    choices: readonly (readonly [string, string])[],
    match: string,
    matchOf: (id: string) => string,
  ) => {
    if (choices.length === 1) return options(choices);
    const same = choices.filter(
      ([id]) => matchOf(id).toLowerCase() === match.toLowerCase(),
    );
    return `<option value="">Choose...</option>${options(choices, same.length === 1 ? same[0]![0] : undefined)}`;
  };
  const copySelect = (
    name: string,
    copy: DocumentGenerationTarget['header'][number],
  ) =>
    `<label>${escapeHtml(copy.toLabel)}${copy.required ? ' (required)' : ''} <select name="${escapeHtml(name)}">${
      copy.required
        ? choose(
            copy.from.map((f) => [f.id, `from ${f.label}`] as const),
            copy.toLabel,
            (id) => copy.from.find((f) => f.id === id)?.label ?? '',
          )
        : `<option value="">Not copied</option>${options(copy.from.map((f) => [f.id, `from ${f.label}`]))}`
    }</select></label>${answerFields(name.slice(0, -copy.to.length), copy)}`;
  return targets
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>A button on ${escapeHtml(t.sourceLabel)} creates a ${escapeHtml(t.entityLabel)}${t.forEach ? ` for each ${escapeHtml(t.forEach.entityLabel)}` : ''}</legend>${
          t.forEach
            ? `<p>A person presses it on a ${escapeHtml(t.sourceLabel)} to create a ${escapeHtml(t.entityLabel)} for every ${escapeHtml(t.forEach.entityLabel)} that names it through ${escapeHtml(t.forEach.linkLabel)} and has none yet. The names are shown first. All are made or none, at most 50 in one press; pressing again makes only the missing ones. One the person may not see is counted, never named. Where a ${escapeHtml(t.forEach.entityLabel)} has a button of its own that creates a ${escapeHtml(t.entityLabel)} with lines, the same lines go with each. One without lines, in a stage where that button is not available, or whose button the person may not press gets none and is named with the reason.</p><input type="hidden" name="forEachLink" value="${escapeHtml(t.forEach.link)}">`
            : `<p>A person presses it on a ${escapeHtml(t.sourceLabel)} to create a ${escapeHtml(t.entityLabel)}${t.builtIn ? '' : ' that links back'}, with the values below copied. It never sets an amount you did not copy.</p>`
        }${t.beside === undefined ? '' : `<p>“${escapeHtml(t.beside)}” is there already. ${t.whole ? `This second button writes a choice of its own${t.lineTables.length ? ', or copies lines of its own' : ''}` : 'This second button copies lines of its own'}, each button once per ${escapeHtml(t.sourceLabel)}.</p>`}<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="raiseFrom" value="${escapeHtml(t.source)}"><input type="hidden" name="creates" value="${escapeHtml(t.entity)}"><label>Button name <input name="label" maxlength="60" required value="${escapeHtml(t.forEach ? forEachName(t) : t.beside === undefined ? `Create ${t.entityLabel.toLowerCase()}` : secondButtonName(t, t.lineTables[0]))}"></label>${
          // DOCUMENT-FROM-SOURCE-1: a built-in document needs no link back;
          // BUILTIN-LINKS-1: an owner link on it to the source may be one.
          t.builtIn && t.backLinks.length
            ? `<label>Link back (optional) <select name="backLink"><option value="">No link back</option>${options(t.backLinks.map((b) => [b.id, b.label]))}</select></label><p>The new ${escapeHtml(t.entityLabel)} is a draft that goes through its own review and approval. Pressing again names the one it made.</p>`
            : t.builtIn
              ? `<input type="hidden" name="backLink" value=""><p>The new ${escapeHtml(t.entityLabel)} is a draft that goes through its own review and approval. Pressing again names the one it made.</p>`
              : `<label>Link back <select name="backLink">${choose(
                  t.backLinks.map((b) => [b.id, b.label] as const),
                  t.forEach?.entityLabel ?? t.sourceLabel,
                  (id) => t.backLinks.find((b) => b.id === id)?.label ?? '',
                )}</select></label>`
        }<fieldset><legend>Copy into the ${escapeHtml(t.entityLabel)}</legend>${t.header.map((c) => copySelect(`copy ${c.to}`, c)).join('')}</fieldset>${generationMarkFields(t)}${
          t.lineTables.length
            ? `<label>Copy lines <select name="lines">${t.beside === undefined || t.whole ? '<option value="">No lines</option>' : ''}${options(t.lineTables.map((l) => [pair(l.from, l.to), `each ${l.fromLabel} line as a ${l.toLabel} line`]))}</select></label>${t.builtIn ? '' : moreListFields(t.lineTables)}${t.lineTables
                .map(
                  (l) =>
                    `<fieldset><legend>${escapeHtml(l.fromLabel)} into ${escapeHtml(l.toLabel)} (when chosen above)</legend>${l.copies.map((c) => copySelect(`line ${l.from} ${l.to} ${c.to}`, c)).join('')}${onlyFields(l)}${
                      l.short
                        ? `<fieldset><legend>Only lines short of what they need (optional)</legend><label>What a line needs <select name="${escapeHtml(`short ${l.from} ${l.to} needed`)}"><option value="">Copy every line</option>${options(shortNumbers(l.short))}</select></label><label>What it has <select name="${escapeHtml(`short ${l.from} ${l.to} have`)}"><option value="">Choose...</option>${options(shortNumbers(l.short))}${shortTotals(l.short)}</select></label>${shortTotalsHint(l.short)}<label>Put the difference in <select name="${escapeHtml(`short ${l.from} ${l.to} into`)}"><option value="">Choose...</option>${options(l.short.map((n) => [n.id, n.label]))}</select></label></fieldset>`
                        : ''
                    }</fieldset>`,
                )
                .join('')}`
            : ''
        }${
          t.forEach
            ? `<fieldset><legend>For each ${escapeHtml(t.forEach.entityLabel)} that is (tick at least one)</legend>${t.forEach.states.map((st, i) => `<label><input type="checkbox" name="linked state ${String(i)}" value="${escapeHtml(st.id)}"> ${escapeHtml(st.label)}</label>`).join('')}</fieldset>`
            : ''
        }${
          t.states.length
            ? `<fieldset><legend>Only while the ${escapeHtml(t.sourceLabel)} is ${t.raisesItself ? '(tick at least one: a new one starts elsewhere)' : '(none ticked: in every state, a draft or cancelled one included)'}</legend>${t.states.map((st, i) => `<label><input type="checkbox" name="state ${String(i)}" value="${escapeHtml(st.id)}"> ${escapeHtml(st.label)}</label>`).join('')}</fieldset>`
            : ''
        }${t.forEach ? '' : `<label>How often <select name="repeat"><option value="once">Once per ${escapeHtml(t.sourceLabel)}</option>${t.builtIn ? '' : '<option value="eachPress">Every press creates another</option>'}</select></label>`}${t.builtIn ? `<p class="hint">Once means once: lines added to the ${escapeHtml(t.sourceLabel)} after the press are not copied.</p>` : ''}<button>Review button</button></fieldset></form>`,
    )
    .join('');
}

/** RECORD-FOLLOWS-2: what the button writes into a choice of the new record,
 * and what the first one writes where it writes nothing yet. */
function generationMarkFields(t: DocumentGenerationTarget): string {
  if (!t.marks?.length || t.builtIn || t.forEach) return '';
  const choices = options(
    t.marks.flatMap((m) =>
      m.options.map(
        (o) => [pair(m.field, o.id), `${m.label}: ${o.label}`] as const,
      ),
    ),
  );
  const needed = t.marks.some((m) => m.required);
  const select = (name: string, label: string, none: string) =>
    `<label>${escapeHtml(label)} <select name="${name}"><option value="">${none}</option>${choices}</select></label>`;
  return `<fieldset><legend>Told apart from others in the same list</legend>${select('mark', `Every ${t.entityLabel} it makes gets`, needed || (t.whole && !t.lineTables.length) ? 'Choose...' : 'Nothing')}${t.whole?.writes === null ? select('markFirst', `and every one “${t.beside!}” makes from now on gets`, 'Choose...') : ''}</fieldset>`;
}

/** Every number any difference field takes, once, in field order. */
function shortNumbers(
  short: NonNullable<DocumentGenerationTarget['lineTables'][number]['short']>,
): (readonly [string, string])[] {
  const seen = new Map<string, string>();
  for (const n of short.flatMap((i) => i.numbers)) seen.set(n.id, n.label);
  return [...seen];
}

/** COPY-LEFT-1: what a line has, worked out from the records that link to it. */
function shortTotals(
  short: NonNullable<DocumentGenerationTarget['lineTables'][number]['short']>,
): string {
  const seen = new Map(
    short.flatMap((i) => i.totals ?? []).map((n) => [n.id, n.label]),
  );
  return seen.size
    ? `<optgroup label="Worked out at the press">${options([...seen])}</optgroup>`
    : '';
}
const shortTotalsHint = (
  short: NonNullable<DocumentGenerationTarget['lineTables'][number]['short']>,
): string =>
  short.some((i) => i.totals)
    ? '<p class="hint">A figure that is worked out is read at the moment of the press, and two presses at once never both take the rest. What the button made counts as soon as that figure counts it, so choose one that counts drafts too where the new record starts as a draft. Nothing left: the button says so and makes nothing.</p>'
    : '';

function documentGenerationSubmission(
  targets: readonly DocumentGenerationTarget[],
  form: CustomizeScreenSubmission,
) {
  const value = (key: string) => String(form[key] ?? '').trim();
  const link = value('forEachLink');
  const target = generationTargetFor(
    targets,
    value('raiseFrom'),
    value('creates'),
    link || undefined,
  );
  const [fromLines, toLines] = unpair(value('lines'));
  const tables = target?.lineTables ?? [];
  // The one chosen first, then the ticked ones (OUTSIDE-1-A5).
  const [first, ...more] = [
    ...new Set([
      ...tables.filter((l) => l.from === fromLines && l.to === toLines),
      ...submittedMoreLists(value, tables),
    ]),
  ];
  const listOf = (l: (typeof tables)[number]) => {
    const short = (key: string) => value(`short ${l.from} ${l.to} ${key}`);
    return {
      from: l.from,
      to: l.to,
      ...submittedCopies(value, l.copies, `line ${l.from} ${l.to} `),
      ...submittedOnly(value, l),
      // DOCUMENT-FROM-SOURCE-1: "What a line needs" chosen turns it on.
      ...(short('needed') && {
        onlyShort: {
          needed: short('needed'),
          have: short('have'),
          into: short('into'),
        },
      }),
    };
  };
  const ticked = (prefix: string) =>
    Object.keys(form)
      .filter((key) => key.startsWith(prefix))
      .map((key) => value(key))
      .filter(Boolean);
  const states = ticked('state ');
  const repeat = value('repeat');
  const [markField, markOption] = unpair(value('mark'));
  const [, markFirst] = unpair(value('markFirst'));
  return {
    kind: 'declareDocumentGeneration',
    label: value('label'),
    raiseFrom: value('raiseFrom'),
    creates: value('creates'),
    backLink: value('backLink'),
    ...(states.length && { whenStates: states }),
    ...submittedCopies(value, target?.header ?? [], 'copy '),
    ...(first
      ? { copyLines: listOf(first) }
      : fromLines
        ? { copyLines: { from: fromLines, to: toLines, copy: [] } }
        : {}),
    ...(more.length && { moreLines: more.map(listOf) }),
    ...(repeat && { repeat }),
    ...(markField && {
      writesChoice: {
        field: markField,
        option: markOption,
        ...(markFirst && { first: markFirst }),
      },
    }),
    ...(link && {
      forEachLinked: { link, states: ticked('linked state ') },
    }),
  };
}

function bookingSlotTasksForms(
  targets: readonly BookingSlotTasksTarget[],
): string {
  return targets
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>Book ${escapeHtml(t.roleLabel)} from the ${escapeHtml(t.ownerLabel)} page</legend><p>${escapeHtml(bookingSlotTasksSentence(t))}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><button>Review booking Tasks</button></fieldset></form>`,
    )
    .join('');
}

/** UNIT-STOCK-2: the form for a booking role (`declareBookingSlot`), offered
 * for record types whose page can carry its buttons. */
function bookingRoleForm(targets: CustomizationTargets): string {
  const owners = (targets.bookingOwners ?? []).filter((o) => o.recordPage);
  const resources = targets.bookableResources ?? [];
  if (!owners.length || !resources.length) return '';
  const choices = (offers: readonly { entityId: string; label: string }[]) =>
    `<option value="">Choose a record type</option>${options(
      [...offers]
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((o) => [o.entityId, o.label] as const),
    )}`;
  return `<form method="post"><fieldset class="panel"><legend>Let one record book another</legend><p>A record you built books one named record of another type for the hours a person chooses; nobody else can book it for the same hours. Its page gets Hold, Confirm and Cancel. With hand-over and return tracked it also gets those two, each confirmed by a person. The name of the booking and whether it is tracked are permanent.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareBookingSlot"><label>Record that books <select name="bookOwner" required>${choices(owners)}</select></label><label>Record it books <select name="bookResource" required>${choices(resources)}</select></label><label>Name of the booking <input name="roleLabel" required maxlength="40"></label><label><input type="checkbox" name="tracked"> Track hand-over and return</label><label>Days a hand-over or return may be recorded late <input name="lateDays" type="number" min="0" max="31" value="0"></label><button>Review booking</button></fieldset></form>`;
}

/** UNIT-STOCK-2: what stock a tracked role's Hand over and Return move. */
function bookingSlotStockForms(targets: readonly SlotStockTarget[]): string {
  return targets
    .map((t) => {
      const head = `<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}">`;
      const legend = `<legend>Stock moved by ${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}</legend>`;
      const pick = (
        label: string,
        name: string,
        of: SlotStockTarget['items'],
        chosen: string | undefined,
      ) =>
        `<label>${escapeHtml(label)} <select name="${name}" required><option value="">Choose a link of the ${escapeHtml(t.resourceLabel)}</option>${of.map((l) => `<option value="${escapeHtml(l.id)}"${l.id === chosen ? ' selected' : ''}>${escapeHtml(l.label)}</option>`).join('')}</select></label>`;
      const link = t.problem
        ? `<fieldset class="panel">${legend}<p>${escapeHtml(t.problem)}</p></fieldset>`
        : `<form method="post"><fieldset class="panel">${legend}<p>${escapeHtml(slotStockSentence(t))}</p>${head}<input type="hidden" name="stockAction" value="linkStock">${pick('Which item it is in stock', 'stockItem', t.items, t.linked?.item)}${pick('Where it sits when it is available', 'stockLocation', t.locations, t.linked?.location)}${pick('Where it is when it is out', 'stockOutLocation', t.locations, t.linked?.outLocation)}<label>Its own number, for an item followed by lot or serial number <select name="stockNumber">${t.numbers.map((f) => `<option value="${escapeHtml(f.id)}"${f.id === (t.linked?.trackingNumber ?? t.numbers[0]?.id) ? ' selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}</select></label><label><input type="checkbox" name="placeChanges"${t.linked?.placeChanges ? ' checked' : ''}> Where it sits may be changed on a saved record</label><button>Review stock moved</button></fieldset></form>`;
      const stop = t.linked
        ? `<form method="post"><fieldset class="panel"><legend>Stop moving stock with ${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}</legend><p>Hand over and Return stay, and move no stock. This cannot go live while a ${escapeHtml(t.resourceLabel)} is handed over: return it first.</p>${head}<input type="hidden" name="stockAction" value="unlinkStock"><button>Review removal</button></fieldset></form>`
        : '';
      return link + stop;
    })
    .join('');
}

/** BOOKING-EDGES-1 (N3): the two dates of the record a role's Hold takes. */
function bookingSlotPeriodForms(targets: readonly SlotPeriodTarget[]): string {
  return targets
    .map((t) => {
      const head = `<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}">`;
      const on = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      const pick = (label: string, name: string, chosen: string | undefined) =>
        `<label>${label} <select name="${name}" required><option value="">Choose a date of the ${escapeHtml(t.ownerLabel)}</option>${t.dates.map((d) => `<option value="${escapeHtml(d.id)}"${d.id === chosen ? ' selected' : ''}>${escapeHtml(d.label)}</option>`).join('')}</select></label>`;
      return `<form method="post"><fieldset class="panel"><legend>Hours of ${on}</legend><p>${escapeHtml(slotPeriodSentence(t))}</p>${head}<input type="hidden" name="periodAction" value="takePeriod">${pick('When the booking starts', 'periodStart', t.taken?.start)}${pick('When the booking ends', 'periodEnd', t.taken?.end)}<button>Review booking hours</button></fieldset></form>${
        t.taken
          ? `<form method="post"><fieldset class="panel"><legend>Stop taking the hours of ${on} from its dates</legend><p>Hold asks for both times again. Bookings stay as they are.</p>${head}<input type="hidden" name="periodAction" value="leavePeriod"><button>Review removal</button></fieldset></form>`
          : ''
      }`;
    })
    .join('');
}

/** EXCHANGE-ASKS-1: the posted choices of the exchange form. The parts of a
 * record type carry its place in the list, so only the chosen one counts. */
function exchangeChoice(
  submission: Readonly<Record<string, unknown>>,
): Parameters<typeof draftSlotExchange>[1] {
  const text = (name: string) => String(submission[name] ?? '');
  const at = text('exchangeRecord').split(' ');
  const [place, record] = at;
  const part = (name: string) => text(`exchange_${String(place)}_${name}`);
  const optional = (key: string, value: string) =>
    value ? { [key]: value } : {};
  const prefix = `exchange_${String(place)}_copy_`;
  const copies = Object.keys(submission)
    .filter((name) => name.startsWith(prefix) && text(name))
    .map((name) => ({ to: name.slice(prefix.length), from: text(name) }));
  return {
    action: 'allowExchange',
    slotId: text('slotId'),
    ...optional('sameLink', text('exchangeSame')),
    ...(submission.exchangeReason ? { askReason: true } : {}),
    ...(record
      ? {
          writeDown: {
            record,
            link: part('link'),
            cameBack: part('back'),
            ...optional('wentOut', part('out')),
            ...(copies.length ? { copies } : {}),
            ...optional('day', part('day')),
            ...optional('reason', part('reason')),
            ...optional('undo', part('undo')),
          },
        }
      : {}),
  };
}

/** EXCHANGE-ASKS-1: what an exchange asks, each off until it is chosen. */
function exchangeAsksFields(t: SlotExchangeTarget): string {
  const { asks } = t;
  const select = (
    name: string,
    label: string,
    options: readonly { readonly id: string; readonly label: string }[],
    chosen: string | undefined,
    none: string,
  ) =>
    `<label>${escapeHtml(label)} <select name="${escapeHtml(name)}"><option value="">${escapeHtml(none)}</option>${options.map((one) => `<option value="${escapeHtml(one.id)}"${one.id === chosen ? ' selected' : ''}>${escapeHtml(one.label)}</option>`).join('')}</select></label>`;
  const records = t.records ?? [];
  const parts = records
    .map((offer, index) => {
      const now = asks?.record?.entityId === offer.id ? asks.record : undefined;
      const name = (part: string) => `exchange_${String(index)}_${part}`;
      const own = [
        select(
          name('link'),
          `Its link to the ${t.ownerLabel}`,
          offer.links,
          now?.ownerRelationId ?? offer.links[0]?.id,
          'Choose a link',
        ),
        select(
          name('back'),
          `Its link to the ${t.resourceLabel} that comes back`,
          offer.bookedLinks,
          now?.backRelationId,
          'Choose a link',
        ),
        select(
          name('out'),
          `Its link to the ${t.resourceLabel} that goes out`,
          offer.bookedLinks,
          now?.outRelationId,
          'Not filled',
        ),
        select(
          name('day'),
          'The day of the exchange goes into',
          offer.days,
          now?.dayFieldId,
          'Not filled',
        ),
        select(
          name('reason'),
          'The reason goes into',
          offer.texts,
          now?.reasonFieldId,
          'Not filled',
        ),
        ...offer.header.map((fill) =>
          select(
            name(`copy_${fill.id}`),
            `Copy into ${fill.label}`,
            fill.from,
            now?.header?.find((pair) => pair.to === fill.id)?.from,
            fill.required ? 'Choose what is copied' : 'Not copied',
          ),
        ),
        select(
          name('undo'),
          `When the exchange is undone, press on the ${offer.label}`,
          offer.undos,
          now?.undoOperationId,
          'Nothing: every exchange gets a record of its own',
        ),
      ];
      return `<details${now ? ' open' : ''}><summary>${escapeHtml(offer.label)}: what is filled</summary>${own.join('')}</details>`;
    })
    .join('');
  return [
    t.sameLinks?.length
      ? select(
          'exchangeSame',
          `Only for a ${t.resourceLabel} with the same`,
          t.sameLinks,
          asks?.sameRelationId,
          'Any other one may take its place',
        )
      : '',
    `<label><input type="checkbox" name="exchangeReason" value="yes"${asks?.reason ? ' checked' : ''}> A reason must be typed</label>`,
    records.length
      ? select(
          'exchangeRecord',
          'Write each exchange down as a record of its own',
          records.map((offer, index) => ({
            id: `${String(index)} ${offer.id}`,
            label: offer.label,
          })),
          asks?.record &&
            `${String(records.findIndex((one) => one.id === asks.record!.entityId))} ${asks.record.entityId}`,
          'No',
        ) + parts
      : '',
  ].join('');
}

/** UNIT-EXCHANGE-1: whether a tracked role's booked record can be exchanged. */
function bookingSlotExchangeForms(
  targets: readonly SlotExchangeTarget[],
): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      const form = (
        action: string,
        legend: string,
        words: string,
        button: string,
        choices = '',
      ) =>
        `<form method="post"><fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(words)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="exchangeAction" value="${action}">${choices}<button>${button}</button></fieldset></form>`;
      if (t.allowed)
        return (
          form(
            'allowExchange',
            `What an exchange of ${name} asks`,
            t.asked?.join(' ') ??
              'It asks neither for the same kind nor for a reason, and is not written down as a record of its own.',
            'Review what it asks',
            exchangeAsksFields(t),
          ) +
          form(
            'stopExchange',
            `Stop exchanging ${name}`,
            `The Exchange button goes. A ${t.resourceLabel} that is out stays out, and its Return works as before.`,
            'Review removal',
          )
        );
      return t.problem
        ? `<fieldset class="panel"><legend>Exchange ${name}</legend><p>${escapeHtml(t.problem)}</p></fieldset>`
        : form(
            'allowExchange',
            `Exchange ${name}`,
            slotExchangeSentence(t),
            'Review exchange',
            exchangeAsksFields(t),
          );
    })
    .join('');
}

/** GOING-OUT-1: whether what a role books can go out after its booked end. */
function bookingSlotLateForms(targets: readonly SlotLateTarget[]): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      const [action, legend, words, button] = t.allowed
        ? ([
            'stopLate',
            `No hand-over of ${name} after its booked end`,
            `A ${t.resourceLabel} whose booked end has passed then has to be booked again before it is handed over. What is out stays out.`,
            'Review removal',
          ] as const)
        : ([
            'allowLate',
            `Hand over ${name} after its booked end`,
            slotLateSentence(t),
            'Review late hand-over',
          ] as const);
      return t.problem && !t.allowed
        ? `<fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(t.problem)}</p></fieldset>`
        : `<form method="post"><fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(words)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="lateAction" value="${action}"><button>${button}</button></fieldset></form>`;
    })
    .join('');
}

/** HIRE-CORRECT-1: whether what was recorded of a tracked role's hand-over or
 * return can be put right on its page. */
function bookingSlotCorrectionsForms(
  targets: readonly SlotCorrectionsTarget[],
): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      const form = (
        action: string,
        legend: string,
        words: string,
        button: string,
      ) =>
        `<form method="post"><fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(words)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="correctionsAction" value="${action}"><button>${button}</button></fieldset></form>`;
      if (t.allowed)
        return form(
          'stopCorrections',
          `Stop correcting hand-overs and returns of ${name}`,
          'The three buttons go. What was corrected stays, and Hand over and Return work as before.',
          'Review removal',
        );
      return t.problem
        ? `<fieldset class="panel"><legend>Correct hand-overs and returns of ${name}</legend><p>${escapeHtml(t.problem)}</p></fieldset>`
        : form(
            'allowCorrections',
            `Correct hand-overs and returns of ${name}`,
            slotCorrectionsSentence(t),
            'Review corrections',
          );
    })
    .join('');
}

/** LOST-UNIT-1B: whether what a tracked role books can be reported lost. */
function bookingSlotLossesForms(targets: readonly SlotLossesTarget[]): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      const [action, legend, words, button] = t.allowed
        ? ([
            'stopLosses',
            `No more report of a loss: ${name}`,
            slotLossesStopped(t),
            'Review removal',
          ] as const)
        : ([
            'allowLosses',
            `What is booked can be reported lost: ${name}`,
            slotLossesSentence(t),
            'Review losses',
          ] as const);
      return `<form method="post"><fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(words)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="lossesAction" value="${action}"><button>${button}</button></fieldset></form>`;
    })
    .join('');
}

/** LOST-UNIT-1B: one more action, which may ask for fields of the record. */
function lifecycleActionForms(
  targets: readonly LifecycleActionTarget[],
): string {
  return targets
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>One more action on ${escapeHtml(t.label)}</legend><p>It moves the record from one stage to another, or to a new one, after a person confirms it. The steps it also does are added afterwards.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="extendLifecycle"><input type="hidden" name="entity" value="${escapeHtml(t.entity)}"><label>Its name <input name="lifecycleAction" maxlength="80" required></label><label>From <select name="from">${options(t.states.map((s) => [s, s]))}</select></label><label>To (a stage it has, or a new one) <input name="to" maxlength="80" required></label>${t.fields.length ? `<fieldset><legend>The person fills in first</legend>${t.fields.map((f, at) => `<label><input type="checkbox" name="asks${String(at)}" value="${escapeHtml(f.id)}"> ${escapeHtml(f.label)}</label>`).join('')}</fieldset>` : ''}${t.editRight ? `<label><input type="checkbox" name="sharesEditRight" value="yes"> Whoever may edit a ${escapeHtml(t.label)} may do it. Leave it out and the action gets a right of its own</label>` : ''}<button>Review the action</button></fieldset></form>`,
    )
    .join('');
}

/** CHANGE-ACT: what each action that is there asks for, and what of it has to be
 * filled in. The form says all of it, as it stands today. */
function actionAskingForms(targets: readonly LifecycleActionTarget[]): string {
  const box = (name: string, id: string, on: boolean, words: string) =>
    `<label><input type="checkbox" name="${name}" value="${escapeHtml(id)}"${on ? ' checked' : ''}> ${words}</label>`;
  return targets
    .flatMap((t) =>
      t.fields.length
        ? (t.actions ?? []).map(
            (action) =>
              `<form method="post"><fieldset class="panel"><legend>What “${escapeHtml(action.label)}” on ${escapeHtml(t.label)} asks for</legend><p>Whoever makes the action fills it in with it. What is not ticked is asked for no more; what was filled in stays.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="extendLifecycle"><input type="hidden" name="entity" value="${escapeHtml(t.entity)}"><input type="hidden" name="actionAsking" value="${escapeHtml(action.label)}">${t.fields
                .map(
                  (f, at) =>
                    `<fieldset><legend>${escapeHtml(f.label)}</legend>${box(`asks${String(at)}`, f.id, action.asks.includes(f.id), 'It asks for it')}${box(`must${String(at)}`, f.id, action.mustFill.includes(f.id), 'It has to be filled in')}</fieldset>`,
                )
                .join(
                  '',
                )}<button>Review what it asks for</button></fieldset></form>`,
          )
        : [],
    )
    .join('');
}

/** PAUSE-RENT-1: whether a role's charge can stop before the return. */
function bookingSlotStopForms(targets: readonly SlotStopTarget[]): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      if (!t.allowed && t.problem)
        return `<fieldset class="panel"><legend>Stop the charge before the return: ${name}</legend><p>${escapeHtml(t.problem)}</p></fieldset>`;
      const [action, legend, words, button] = t.allowed
        ? ([
            'removeChargeStop',
            `No more stop before the return: ${name}`,
            slotStopRemovedSentence(t),
            'Review removal',
          ] as const)
        : ([
            'allowChargeStop',
            `Stop the charge before the return: ${name}`,
            slotStopSentence(t),
            'Review stop',
          ] as const);
      return `<form method="post"><fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(words)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="chargeStopAction" value="${action}"><button>${button}</button></fieldset></form>`;
    })
    .join('');
}

/** RENT-STOPS-1: whether what a role books is collected before its return, and
 * what the company calls the places it can be. */
function bookingSlotMomentsForms(
  targets: readonly SlotMomentsTarget[],
): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      if (!t.allowed && t.problem)
        return `<fieldset class="panel"><legend>It is collected before it is back: ${name}</legend><p>${escapeHtml(t.problem)}</p></fieldset>`;
      const hidden = (action: string) =>
        `<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="momentsAction" value="${action}">`;
      if (t.allowed)
        return `<form method="post"><fieldset class="panel"><legend>No more collection before the return: ${name}</legend><p>${escapeHtml(slotMomentsRemovedSentence(t))}</p>${hidden('removeCollection')}<button>Review removal</button></fieldset></form>`;
      const input = (field: string, words: string, value: string) =>
        `<label>${words} <input name="${field}" maxlength="60" required value="${escapeHtml(value)}"></label>`;
      return `<form method="post"><fieldset class="panel"><legend>It is collected before it is back: ${name}</legend><p>${escapeHtml(slotMomentsSentence(t, BOOKING_PLACES))}</p>${hidden('allowCollection')}${input('placeOut', 'While it is out, its page says', BOOKING_PLACES.out)}${input('placeOnTheWay', 'Once it is collected', BOOKING_PLACES.onTheWay)}${input('placeHome', 'Once it is back', BOOKING_PLACES.home)}<button>Review collection</button></fieldset></form>`;
    })
    .join('');
}

/** HIRE-CORRECT-1: whether the page changes the dates of a role's booking, and
 * which two dates of the record follow. */
function bookingSlotDatesForms(targets: readonly SlotDatesTarget[]): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      const head = `<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}">`;
      if (t.allowed)
        return `<form method="post"><fieldset class="panel"><legend>Stop changing the dates of ${name}</legend><p>The Change dates button goes. Bookings stay as they are.</p>${head}<input type="hidden" name="datesAction" value="stopDates"><button>Review removal</button></fieldset></form>`;
      if (t.problem)
        return `<fieldset class="panel"><legend>Change the dates of ${name}</legend><p>${escapeHtml(t.problem)}</p></fieldset>`;
      const pick = (label: string, field: string, chosen: string | undefined) =>
        `<label>${label} <select name="${field}"><option value="">None: only the booking changes</option>${t.dates.map((d) => `<option value="${escapeHtml(d.id)}"${d.id === chosen ? ' selected' : ''}>${escapeHtml(d.label)}</option>`).join('')}</select></label>`;
      return `<form method="post"><fieldset class="panel"><legend>Change the dates of ${name}</legend><p>${escapeHtml(slotDatesWords(t, t.suggested))}</p>${head}<input type="hidden" name="datesAction" value="allowDates">${t.dates.length > 1 ? `${pick('Date that follows the start', 'datesStart', t.suggested?.start)}${pick('Date that follows the end', 'datesEnd', t.suggested?.end)}` : ''}<button>Review change of dates</button></fieldset></form>`;
    })
    .join('');
}

/** KIND-COUNT-1: the company says it; nothing is chosen for it. */
function askedShort(value: unknown): 'stop' | 'warn' {
  if (value === 'stop' || value === 'warn') return value;
  throw new Error(
    'Choose what happens when more are booked than there are: it is refused, or it is only said.',
  );
}

/** KIND-COUNT-1: whether a role also asks for some of a kind. */
function bookingSlotKindForms(targets: readonly SlotKindTarget[]): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      const form = (
        action: string,
        legend: string,
        words: string,
        button: string,
        fields = '',
      ) =>
        `<form method="post"><fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(words)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="kindAction" value="${action}">${fields}<button>${button}</button></fieldset></form>`;
      if (t.problem && !t.byKind)
        return `<fieldset class="panel"><legend>Ask for ${name} by kind</legend><p>${escapeHtml(t.problem)}</p></fieldset>`;
      const option = (id: string, label: string, chosen: boolean) =>
        `<option value="${escapeHtml(id)}"${chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`;
      const fields = [
        `<label>The kinds are the records of <select name="kindOf" required><option value="">Choose a record type</option>${t.kinds.map((k) => option(k.id, k.label, k.id === t.byKind?.kind)).join('')}</select></label>`,
        `<label>When more are booked than there are <select name="kindShort" required><option value="">Choose</option>${option('stop', 'Refuse the booking', t.byKind?.short === 'stop')}${option('warn', 'Say so, and make it all the same', t.byKind?.short === 'warn')}</select></label>`,
        t.days.length
          ? `<label>It counts from <select name="kindDay"><option value="">Today: each one is here</option>${t.days.map((d) => option(d.id, d.label, d.id === t.byKind?.countsFrom)).join('')}</select></label>`
          : '',
      ].join('');
      return (
        form(
          'askByKind',
          `Ask for ${name} by kind`,
          slotKindSentence(t),
          'Review asking by kind',
          fields,
        ) +
        (t.byKind
          ? form(
              'stopByKind',
              `Stop asking for ${name} by kind`,
              'Nothing more can be asked for by kind. What was asked for already stays, is counted, and can still be picked, changed or cancelled.',
              'Review removal',
            )
          : '')
      );
    })
    .join('');
}

/** PAUSE-RENT-1: whether it is recorded when a role's booked record is down. */
function bookingSlotPauseForms(targets: readonly SlotPauseTarget[]): string {
  return targets
    .map((t) => {
      const name = `${escapeHtml(t.role)} on a ${escapeHtml(t.ownerLabel)}`;
      if (!t.recorded && t.problem)
        return `<fieldset class="panel"><legend>Down time of ${name}</legend><p>${escapeHtml(t.problem)}</p></fieldset>`;
      const [action, legend, words, button] = t.recorded
        ? ([
            'stopDownTime',
            `Stop recording down time of ${name}`,
            slotPauseStopSentence(t),
            'Review removal',
          ] as const)
        : ([
            'recordDownTime',
            `Down time of ${name}`,
            slotPauseSentence(t),
            'Review down time',
          ] as const);
      return `<form method="post"><fieldset class="panel"><legend>${legend}</legend><p>${escapeHtml(words)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addBookingSlotTasks"><input type="hidden" name="slotId" value="${escapeHtml(t.slotId)}"><input type="hidden" name="downTimeAction" value="${action}"><button>${button}</button></fieldset></form>`;
    })
    .join('');
}

/**
 * SANDBOXED-LOGIC-1: the Customize form for a calculation. The owner (or the
 * assistant's proposal, opened here) edits the description, inputs, outputs,
 * code and examples; "Run examples" checks them in the sandbox without
 * recording anything; "Draft calculation" records the change for a different
 * person to review and approve.
 */
export interface LogicBlockExampleView {
  readonly label: string;
  readonly passed: boolean;
  readonly expected: Readonly<Record<string, unknown>>;
  readonly actual:
    | { readonly values: Readonly<Record<string, unknown>> }
    | { readonly message: string };
}

export type LogicBlockCheckView =
  | {
      readonly status: 'passed' | 'failed';
      readonly examples: readonly LogicBlockExampleView[];
      /** What the code compiled to; a trial with real rows runs it. */
      readonly executable?: string;
    }
  | { readonly status: 'refused'; readonly message: string };

const EMPTY: LogicBlockForm = {
  id: '',
  label: '',
  description: '',
  inputs: '',
  outputs: '',
  body: '',
  examples: '',
  uses: '',
  draws: '',
  looksUp: '',
  ring: '',
};

/** CODE-READ-1: what a trial gives: rows as the person sees them, or why not. */
export type QueryTrial = (block: LogicBlockDefinition) => Promise<{
  readonly answer: CompanyAnswer;
  /** The one company it was tried in, by name. */
  readonly company: string;
}>;
/** BANK-RULES-1: with the rows of each company this person opens, by name. */
export type RuleTrial = (rules: DraftedRules) => Promise<{
  readonly shown: readonly {
    readonly company: string;
    readonly tried: readonly RuleTried[];
  }[];
  /** Companies that are not on this page, by name. */
  readonly left: readonly string[];
}>;
const TRIAL_ROWS = 10;
const trialRefused = (words: string) =>
  `<section class="panel" aria-label="First rows" data-query-trial="refused"><p role="alert">${escapeHtml(words)}</p></section>`;
/** The first ten rows, drawn by the platform. A record is a link by its name. */
export function queryTrialRows({
  answer,
  company,
}: Awaited<ReturnType<QueryTrial>>): string {
  if (answer.outcome === 'refused') return trialRefused(answer.words);
  const { columns, rows, about } = answer;
  const cell = (
    row: (typeof rows)[number],
    { key, value }: (typeof columns)[number],
  ): string => {
    const one = row.values[key] ?? null;
    if (one === null) return '';
    if (value.kind === 'record')
      return escapeHtml(row.titles[key] ?? 'A record without a name');
    if (typeof one === 'boolean') return one ? 'Yes' : 'No';
    const beside =
      value.kind === 'money'
        ? typeof value.currency === 'string'
          ? value.currency
          : row.values[value.currency.column]
        : value.kind === 'quantity'
          ? typeof value.unit === 'string'
            ? value.unit
            : row.values[value.unit.column]
          : value.kind === 'count'
            ? value.unit
            : null;
    return escapeHtml(
      typeof beside === 'string'
        ? value.kind === 'money'
          ? `${beside} ${one}`
          : `${one} ${beside}`
        : one,
    );
  };
  const table = rows.length
    ? `<table><thead><tr>${columns.map(({ label }) => `<th>${escapeHtml(label)}</th>`).join('')}</tr></thead><tbody>${rows
        .slice(0, TRIAL_ROWS)
        .map(
          (row) =>
            `<tr>${columns.map((column) => `<td>${cell(row, column)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table>`
    : '<p>No rows now.</p>';
  return `<section class="panel" aria-label="First rows" data-query-trial="done"><p role="status">${rows.length > TRIAL_ROWS ? `The first ${String(TRIAL_ROWS)} of ${String(rows.length)} rows` : `${String(rows.length)} ${rows.length === 1 ? 'row' : 'rows'}`}, as you may see them in ${escapeHtml(company)}, as at ${escapeHtml(about.asAt.slice(11, 16))} UTC.${about.onlyOwn ? ' Only your own records.' : ''} They are shown here and kept nowhere; another person may see others.</p>${table}</section>`;
}

function results(check: LogicBlockCheckView): string {
  if (check.status === 'refused')
    return `<section class="panel" aria-label="Example results" data-logic-check="refused"><p role="alert">${escapeHtml(check.message)}</p></section>`;
  const rows = check.examples
    .map(
      (example) =>
        `<tr data-example-passed="${String(example.passed)}"><td>${escapeHtml(example.label)}</td><td>${example.passed ? 'Passed' : 'Failed'}</td><td><code>${escapeHtml(canonicalJson(example.expected))}</code></td><td>${
          'values' in example.actual
            ? `<code>${escapeHtml(canonicalJson(example.actual.values))}</code>`
            : escapeHtml(example.actual.message)
        }</td></tr>`,
    )
    .join('');
  return `<section class="panel" aria-label="Example results" data-logic-check="${check.status}"><p role="status">${check.status === 'passed' ? 'Every example passed.' : 'An example failed. Fix the code or the example and run them again; a failing example cannot be drafted or approved.'}</p><table><thead><tr><th>Example</th><th>Result</th><th>Expected</th><th>Returned</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

export function logicBlockEditor(
  form: Partial<LogicBlockForm> = {},
  check?: LogicBlockCheckView,
  problem?: string,
  trial = '',
): string {
  const value = { ...EMPTY, ...form };
  const field = (name: keyof LogicBlockForm) => escapeHtml(value[name]);
  // CODE-SCREEN-1: the same form; a drawing says which view it draws.
  if (value.draws.trim()) return drawingEditor(field, check, problem);
  return `<h1>Add a calculation</h1><p>A calculation the settings do not cover, written as a small piece of code with examples. It only reads the inputs you list and only returns the outputs you list; it cannot save, post or approve anything. A query also says what it looks up, and gives rows to lists and reports. Money is a whole number of the smallest unit (cents).</p>${
    problem
      ? `<p role="alert" data-logic-problem>${escapeHtml(problem)}</p>`
      : ''
  }${check ? results(check) : ''}${trial}<form class="panel" method="post" data-customize-form="logicBlock"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="saveLogicBlock"><label>Name <input name="label" required maxlength="80" value="${field('label')}" placeholder="Rental charge"></label><label>Short ID <input name="id" required pattern="[a-z][a-z0-9\\-]{0,63}" value="${field('id')}" placeholder="rental-charge"></label><label>What it calculates <textarea name="description" required rows="3">${field('description')}</textarea></label><label>Inputs (one per line: key | integer, text, boolean, date or rows | Label; a list's columns indented under it) <textarea name="inputs" required rows="6">${field('inputs')}</textarea></label><label>Outputs (same form) <textarea name="outputs" required rows="4">${field('outputs')}</textarea></label><label>Code (the inside of compute(input), returning the outputs) <textarea name="body" required rows="12" spellcheck="false">${field('body')}</textarea></label><label>Examples (one per line: Label | {inputs} | {expected outputs}) <textarea name="examples" required rows="6" spellcheck="false">${field('examples')}</textarea></label><label>Where it is used (optional JSON: the record type, the field each input reads, the fields it sets always or only when left empty, and yes-or-no guards that refuse a save; every value is checked against its field before it is saved; a rule of an action may also read whether a link is filled in: the link's ID as fieldId, with link "filled") <textarea name="uses" rows="8" spellcheck="false">${field('uses')}</textarea></label><label>What it looks up (optional JSON, for a query: the lists it reads, with their columns and what narrows them; the questions it asks and how each starts; and what each column of its rows is. It reads as the person who asks, and changes nothing. Invent the examples: they are part of the design and travel with a copy.) <textarea name="looksUp" rows="8" spellcheck="false">${field('looksUp')}</textarea></label><label>What it states (optional JSON: the fields it reads and those it needs, all that each output may be, every reason for a no with what helps then, and whether it asks for a yes. The system holds it to that every time it runs: another answer is not taken and nothing is saved. A field it needs is marked on every form. Without this it runs as it is, and what it may do is not known.) <textarea name="ring" rows="8" spellcheck="false">${field('ring')}</textarea></label><p><button name="intent" value="state">Propose what it states</button> <button name="intent" value="check">Run examples</button> <button name="intent" value="try">Try it with your records</button> <button class="primary-action" name="intent" value="draft">Draft calculation</button></p></form>`;
}

function drawingEditor(
  field: (name: keyof LogicBlockForm) => string,
  check?: LogicBlockCheckView,
  problem?: string,
): string {
  const area = (
    name: keyof LogicBlockForm,
    words: string,
    rows: number,
    required = true,
  ) =>
    `<label>${words} <textarea name="${name}"${required ? ' required' : ''} rows="${String(rows)}" spellcheck="false">${field(name)}</textarea></label>`;
  return `<h1>Draw a view</h1><p>This program gets the rows of the view that the person looking may see, and gives back a picture. It can read nothing else and change nothing. Write invented names in the examples: they are part of the design and travel with a copy.</p>${
    problem
      ? `<p role="alert" data-logic-problem>${escapeHtml(problem)}</p>`
      : ''
  }${check ? results(check) : ''}<form class="panel" method="post" data-customize-form="logicBlock"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="saveLogicBlock"><label>Name <input name="label" required maxlength="80" value="${field('label')}"></label><label>Short ID <input name="id" required pattern="[a-z][a-z0-9\\-]{0,63}" value="${field('id')}"></label>${area('description', 'What it shows', 3)}${area('body', 'Code: rows.map(...) to parts { tag, class, style, attributes, record, children }; a part with the record of its row opens it. HTML and SVG parts; rules give classes a style, also on hover, dark, narrow, wide and print. A place without a row reads “nothing you can see here”, never “free”.', 24)}${area('examples', 'Examples (one per line: Label | {inputs} | {"drawing": {"links": [records in order], "texts": [words in it]}})', 6)}${area('inputs', 'What it gets (one per line: key | text, integer, date or boolean, with ? where it may be empty | Label)', 10)}${area('outputs', 'What it gives', 1)}${area('draws', 'The view it draws, which column fills what, and how tall it stands (small, medium, large, long, veryLong). “hidden” names the yes-or-no column that says a value is not shown to the person; without it, that person is shown the table.', 16)}<p><button name="intent" value="check">Run examples</button> <button class="primary-action" name="intent" value="draft">Draft drawing</button></p></form>`;
}

/** How a person writes this field in a formula. */
const formulaName = ({
  label,
  link,
  relationId,
}: Pick<
  ReturnType<typeof formulaFields>['picker'][number],
  'label' | 'link' | 'relationId'
>): string =>
  link !== undefined
    ? `[${link}].[${label}]`
    : relationId
      ? `header[${label}]`
      : `[${label}]`;

/** UNIVERSAL-CALCULATIONS-1: what the owner typed in the formula editor. */
type FormulaInput = Readonly<Record<string, string>>;

export function formulaSelector(
  targets: readonly LiteralValidationTarget[] | undefined,
): string {
  const offered = (targets ?? []).filter(
    (target) => formulaFields(target).fillable.length,
  );
  if (!offered.length) return '';
  const options = offered
    .map(
      ({ entityId, label }) =>
        `<option value="${escapeHtml(entityId)}">${escapeHtml(label)}</option>`,
    )
    .join('');
  return `<form method="get" data-customize-form="formulaPicker"><fieldset class="panel"><legend>Calculate a field with a formula</legend><p>Amounts, discounts, margins, commissions, hours and rental days: the system computes the field from a formula and keeps it up to date.</p><input type="hidden" name="customize" value=""><label>Record type <select name="formula" required>${options}</select></label><p><button class="primary-action">Write a formula</button></p></fieldset></form>`;
}

const HELP =
  'Use [Field name], header[Field name] for a field of the record this line belongs to, [Link].[Field name] for a field of the record a link points to (read when this record is saved; a later change there does not recalculate it), + − * / ^, & to join texts, "text" in quotes, yes and no, =, <>, <, <=, >, >=. Write the names you know from Excel, in any case, with a comma or a semicolon between.';
/** FORMULAS-1: every name, by what it is for, with one line where ours has a
 * rule of its own. */
const FUNCTION_HELP: readonly (readonly [string, string])[] = [
  [
    'Numbers',
    'sum(a, b) and average(a, b) leave empty values out; min(a, b), max(a, b), round(x, 2) or round(x, 2, half_even | half_up | up | down), roundup(x, 2), rounddown(x, 2), abs(x), int(x), mod(x, 7), power(x, 2) or x ^ 2, sqrt(x), divide(a, b, 4). Divisions and averages inside a function or a rounding are exact until the one rounding at the end.',
  ],
  [
    'Conditions',
    'if(condition, then, otherwise), and(...), or(...), not(...), ifs(condition, answer, ..., true, otherwise), switch([Field], "value", answer, ..., otherwise), iferror(formula, instead), isblank([Field]). A comparison with an empty value answers “no”, so ask isblank([Field]) first where a missing amount must not count.',
  ],
  [
    'Dates',
    'date + 30, date − date, today(), year(d), month(d), day(d), edate(d, 1), eomonth(d, 0), date(2026, 12, 31), days(end, start) with the end first as in Excel, weekdays(start, end), weekend_days(start, end), networkdays(start, end) with the last day, datedif(start, end, "m"), months(start, end), then_weeks(start, end), then_days(start, end), duration(start, end, hours, 2, up), shift(d, 365, days). today() works only in a new value that is worked out when somebody looks, not in a saved field.',
  ],
  [
    'Texts',
    'concat(a, " ", b), left(t, 3), right(t, 3), mid(t, 2, 3), upper(t), lower(t), trim(t), len(t), find("x", t), substitute(t, "old", "new"), text(x, "0.00") or text(d, "dd-mm-yyyy"), value(t). Texts are compared without regard to capitals; find(...) and the conditions of sumif, countif and the like look at them.',
  ],
  [
    'Records of a collection',
    'sum([Lines].[Amount]), average([Lines].[Amount]) (empty while one of the lines has no amount, where Excel would leave that line out), count([Lines]), lowest(...), highest(...), sumif([Lines].[Kind], "x", [Lines].[Amount]), sumifs, countif([Lines].[Kind], "x"), countifs, averageif, xlookup("x", [Lines].[Kind], [Lines].[Price]), vlookup and index([Lines].[Price], match("x", [Lines].[Kind], 0)) for the number of the record that fits: empty when none does, or when several do with different numbers. A formula over totals is a new value of the record, worked out when it is read.',
  ],
];

/** The editor, with the owner's last input, a message and a sample result. */
export function formulaForm(
  target: LiteralValidationTarget | undefined,
  input: FormulaInput = {},
  outcome = '',
): string {
  if (!target)
    return '<h1>Choose a record type</h1><p><a href="/?customize">Back to Customize</a></p>';
  const { picker, fillable } = formulaFields(target);
  const targets =
    fillable
      .map(
        ({ fieldId, label }) =>
          `<option value="${escapeHtml(fieldId)}"${input.fieldId === fieldId ? ' selected' : ''}>${escapeHtml(label)}</option>`,
      )
      .join('') +
    `<option value="${NEW_VALUE}"${input.fieldId === NEW_VALUE ? ' selected' : ''}>A new value (worked out when somebody looks)</option>`;
  const names = picker
    .map(
      ({ label, relationId, link, collection, holds, date }) =>
        `<li><code>${escapeHtml(collection !== undefined ? (holds || date ? `countif([${collection}].[${label}], …)` : `sum([${collection}].[${label}])`) : link !== undefined ? `[${link}].[${label}]` : relationId ? `header[${label}]` : `[${label}]`)}</code></li>`,
    )
    .join('');
  // A collection's numbers are sampled as the totals the formula uses.
  const used = parseFormula(
    input.formula ?? '',
    picker,
    fillable.find(({ fieldId }) => fieldId === input.fieldId),
    true,
  );
  const totalSamples = (
    used.status === 'parsed' ? (used.aggregates ?? []) : []
  ).map(({ label }) => {
    const key = `sample:${formulaSampleId(label)}`;
    return `<label>${escapeHtml(label)} <input name="${escapeHtml(key)}" value="${escapeHtml(input[key] ?? '')}" maxlength="40" inputmode="decimal" placeholder="number"></label>`;
  });
  const samples = picker
    .filter(({ collection }) => collection === undefined)
    .map((entry) => ({ ...entry, fieldId: formulaSampleKey(entry) }))
    .map(
      ({ fieldId, label, relationId, link, date, holds, options }) =>
        `<label>${escapeHtml(link !== undefined ? `${link} ${label}` : relationId ? `Header ${label}` : label)} <input name="${escapeHtml(`sample:${fieldId}`)}" value="${escapeHtml(input[`sample:${fieldId}`] ?? '')}" maxlength="${holds === 'text' ? '400' : '40'}" inputmode="${date || holds ? 'text' : 'decimal'}" placeholder="${escapeHtml(date ? 'YYYY-MM-DD' : holds === 'text' ? 'text' : holds === 'yesNo' ? 'yes or no' : holds === 'choice' ? (options ?? []).map((one) => one.label).join(' | ') : 'number')}"></label>`,
    )
    .concat(totalSamples)
    .join('');
  return `<header class="surface-heading customize-heading"><a class="secondary-action" href="/">Back to the application</a><div><h1>${escapeHtml(`Calculate a field of ${target.label}`)}</h1></div></header><form class="panel" method="post" data-customize-form="formula"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addFormula"><input type="hidden" name="entity" value="${escapeHtml(target.entityId)}"><label>Field the formula fills <select name="fieldId" required>${targets}</select></label><label>Name of the new value <input name="newLabel" value="${escapeHtml(input.newLabel ?? '')}" maxlength="80"></label><label>Decimal places of the new value <input name="newScale" value="${escapeHtml(input.newScale ?? '2')}" maxlength="2" inputmode="numeric"></label><fieldset><legend>Where a new value is shown</legend>${boxesFor(input)}</fieldset><label for="formula-text">Formula</label><textarea id="formula-text" name="formula" rows="3" maxlength="2000" required>${escapeHtml(input.formula ?? '')}</textarea><p class="hint">${escapeHtml(HELP)}</p><details><summary>Functions</summary><dl class="formula-functions">${FUNCTION_HELP.map(([title, words]) => `<dt>${escapeHtml(title)}</dt><dd>${escapeHtml(words)}</dd>`).join('')}</dl></details><label class="checkbox"><input type="checkbox" name="emptyZero" value="yes"${input.emptyZero === 'yes' ? ' checked' : ''}> Empty numbers count as 0.</label><label class="checkbox"><input type="checkbox" name="saved" value="keep"${input.saved === 'keep' ? ' checked' : ''}> Records that are saved already keep what was typed, until something in the formula is changed on them. Without this the formula cannot go live while there are records.</label><details open><summary>Fields you can use</summary><ul class="formula-fields">${names}</ul></details><fieldset><legend>Sample values</legend>${samples}</fieldset>${outcome}<p><button name="step" value="check">Check with samples</button> <button class="primary-action" name="step" value="draft">Draft formula</button></p></form><p><a href="/?customize">Back to Customize</a></p>`;
}

/** FORMULAS-1: why what the formula gives cannot fill this field. */
function unfitting(
  fill: { readonly holds?: ReadAs | undefined },
  gives: ReadAs | undefined,
): string | null {
  if (fill.holds === gives) return null;
  switch (fill.holds) {
    case 'text':
      return 'This field is a text: make a text of the answer with TEXT or CONCAT.';
    case 'yesNo':
      return 'This field is a yes/no: fill it with a condition, such as [Amount] > 0.';
    case 'date':
      return 'This field is a date; the formula gives something else.';
    case 'choice':
      return 'A choice is filled with one of its options.';
    default:
      return gives === 'choice'
        ? CHOICE_IN_TEXT
        : NOT_A_NUMBER[gives ?? 'text'];
  }
}

export type FormulaSubmission =
  | { readonly status: 'form'; readonly html: string }
  | {
      readonly status: 'draft';
      /** One addDerivedValue member, or a changeSet of them (b). */
      readonly member: FormulaPatch;
      readonly preview: string;
    };

/**
 * Read one submission: re-show the editor with the reason or the sample
 * result (Check, or any refusal), or the member to draft (Draft).
 */
export function formulaSubmission(
  target: LiteralValidationTarget | undefined,
  submission: FormulaInput,
  /** The company's day. */
  today: string = new Date().toISOString().slice(0, 10),
): FormulaSubmission {
  if (!target) return { status: 'form', html: formulaForm(undefined) };
  const { picker, fillable } = formulaFields(target);
  const message = (text: string) =>
    `<p role="alert" data-formula-refusal>${escapeHtml(text)}</p>`;
  const again = (text: string): FormulaSubmission => ({
    status: 'form',
    html: formulaForm(target, submission, message(text)),
  });
  // UNIVERSAL-CALCULATIONS-2 (b): a formula over totals fills a new value of
  // the record (a derived total, computed when read), named here.
  const fresh = submission.fieldId === NEW_VALUE;
  const newLabel = (submission.newLabel ?? '').trim();
  const newScale = Number((submission.newScale ?? '2').trim());
  let fill: ReturnType<typeof formulaFields>['fillable'][number] | undefined =
    fresh
      ? newLabel && Number.isInteger(newScale) && newScale >= 0 && newScale <= 6
        ? {
            fieldId: NEW_VALUE,
            label: newLabel,
            precision: 18,
            scale: newScale,
          }
        : undefined
      : fillable.find(({ fieldId }) => fieldId === submission.fieldId);
  if (!fill)
    return again(
      fresh
        ? 'Name the new value and give it 0 to 6 decimal places.'
        : 'Choose the field the formula fills.',
    );
  const formula = submission.formula ?? '';
  const parsed = parseFormula(formula, picker, fill, true);
  if (parsed.status === 'refused') return again(parsed.message);
  // FORMULAS-1: a new value takes the kind the formula gives.
  if (fresh && parsed.gives && parsed.gives !== 'choice') {
    fill = {
      fieldId: NEW_VALUE,
      label: newLabel,
      precision: parsed.gives === 'text' ? 400 : 1,
      scale: 0,
      holds: parsed.gives,
    };
  }
  const unfit = unfitting(fill, fresh ? undefined : parsed.gives);
  if (unfit && !(fresh && parsed.gives !== 'choice')) return again(unfit);
  if (!fresh && readsToday(parsed.term)) return again(TODAY_IN_STORED);
  const aggregates = parsed.aggregates ?? [];
  // UNIVERSAL-CALCULATIONS-2 ruling 3: a formula over a total of the
  // record's lines may also fill one of its number fields: stored,
  // recomputed at every save and line change while a draft, frozen once
  // posted or issued. (The compile refuses a total it cannot keep current.)
  const samples = Object.fromEntries(
    [
      ...picker.map((entry) => ({ ...entry, key: formulaSampleKey(entry) })),
      ...aggregates.map(({ label }) => ({ key: formulaSampleId(label) })),
    ].flatMap(({ key, ...entry }) => {
      const value = (submission[`sample:${key}`] ?? '').trim();
      return value ? [[key, sampleOf(value, entry)]] : [];
    }),
  );
  // "Empty numbers count as 0": the numbers of the record this formula reads.
  const zeros = submission.emptyZero === 'yes' ? numbersRead(parsed.term) : [];
  const result = previewFormula(
    parsed.term,
    fill,
    { ...Object.fromEntries(zeros.map((id) => [id, '0'])), ...samples },
    today,
  );
  const more = {
    // Kept only where it is not what the names of today would print.
    ...(formula.trim() === formulaText(parsed.term, picker, aggregates)
      ? {}
      : { typed: formula.trim() }),
    ...(zeros.length
      ? { absentAs: zeros.map((fieldId) => ({ fieldId, value: '0' })) }
      : {}),
  };
  const sample =
    result.status === 'value'
      ? `<p role="status" data-formula-sample="${escapeHtml(result.value)}">With these samples, ${escapeHtml(fill.label)} is ${escapeHtml(result.value)}.</p>`
      : result.status === 'empty'
        ? `<p role="status" data-formula-sample="">With these samples, ${escapeHtml(fill.label)} stays empty${result.why ? `. ${escapeHtml(result.why)}` : ': give every value the formula reads.'}</p>`
        : message(result.message);
  if (submission.step !== 'draft')
    return { status: 'form', html: formulaForm(target, submission, sample) };
  const totalMembers = aggregates.map((entry) => ({
    kind: 'addDerivedValue' as const,
    schemaVersion: 'v6' as const,
    entity: target.entityId,
    value: {
      kind: 'total' as const,
      label: entry.label,
      relationId: entry.relationId,
      operator: entry.operator,
      ...(entry.aggregandFieldId
        ? { aggregandFieldId: entry.aggregandFieldId }
        : {}),
      ...(entry.where ? { where: [...entry.where] } : {}),
    },
  }));
  const members = fresh
    ? [
        ...aggregates.map((entry) => ({
          kind: 'addDerivedValue' as const,
          schemaVersion: 'v6' as const,
          entity: target.entityId,
          value: {
            kind: 'total' as const,
            label: entry.label,
            relationId: entry.relationId,
            operator: entry.operator,
            ...(entry.aggregandFieldId
              ? { aggregandFieldId: entry.aggregandFieldId }
              : {}),
            ...(entry.where ? { where: [...entry.where] } : {}),
            // It only feeds the new value, which is the one shown.
            ...(submission.showAsked === undefined ? {} : { showOn: [] }),
          },
        })),
        {
          kind: 'addDerivedValue' as const,
          schemaVersion: 'v6' as const,
          entity: target.entityId,
          value: {
            kind: 'derivedTotal' as const,
            label: fill.label,
            scale: fill.scale,
            expression: parsed.term,
            ...(fill.holds && fill.holds !== 'choice'
              ? { gives: fill.holds }
              : {}),
            ...more,
            ...shownOn(submission),
          },
        },
      ]
    : [
        ...totalMembers,
        {
          kind: 'addDerivedValue' as const,
          schemaVersion: 'v6' as const,
          entity: target.entityId,
          value: {
            kind: 'derived' as const,
            fieldId: fill.fieldId,
            expression: parsed.term,
            ...more,
            ...(submission.saved === 'keep'
              ? { savedRecords: 'keep' as const }
              : {}),
          },
        },
      ];
  return {
    status: 'draft',
    member: (members.length === 1
      ? members[0]!
      : { kind: 'changeSet', patches: members }) as FormulaPatch,
    preview: `<section class="panel" aria-label="Formula preview"><p>${escapeHtml(`${fill.label} = ${more.typed ?? formulaText(parsed.term, picker, aggregates)}`)}</p>${Object.keys(samples).length ? sample : ''}</section>`,
  };
}

/**
 * SERVICE-DUE-1: a way to each declarative form its kind asks to be listed,
 * one choice per record type it can be used on.
 */
function listedChangeKindForms(
  targets: CustomizationTargets,
  /** SCREENS-UPGRADE-1: what is of the whole company, not of a record type. */
  ofTheCompany = false,
): string {
  return CHANGE_KINDS.map((kind) => {
    const descriptor: AnyChangeKindDescriptor = kind;
    return (descriptor.kind === 'declareCompanyLook') === ofTheCompany
      ? listedChangeKindForm(descriptor, targets)
      : '';
  }).join('');
}
/** The way to one of them, with what it can be used on. */
function listedChangeKindForm(
  descriptor: AnyChangeKindDescriptor,
  targets: CustomizationTargets,
): string {
  const h = escapeHtml;
  const { listed, reviewLabel, offerLabel, offered } = descriptor.builder;
  // Its number is that among all offers, for the form opens it by that.
  const offers = listed
    ? changeKindOffers(descriptor, targets as ServiceTargets)
        .map((offer, at) => ({ offer, at }))
        .filter(({ offer }) => offered?.(offer) !== false)
    : [];
  return offers.length
    ? `<form method="get" action="/"><fieldset class="panel"><legend>${h(reviewLabel(''))}</legend><input type="hidden" name="customize" value=""><input type="hidden" name="changeKind" value="${h(descriptor.kind)}"><label>On <select name="offer">${offers.map(({ offer, at }) => `<option value="${String(at)}">${h(offerLabel?.(offer) ?? `Choice ${String(at + 1)}`)}</option>`).join('')}</select></label><button class="primary-action">Continue</button></fieldset></form>`
    : '';
}

/**
 * CHANGE-KIND-SCAFFOLD-1: the declarative Customize form of a change kind
 * whose descriptor lists `builder.fields`. It is opened on one listed offer
 * (`/?customize&changeKind=<kind>&offer=<n>`), carries the offer's content
 * hash so a changed release is refused, and submits the same drafter input
 * the AI drafter would emit (changeKindFormInput). It lives in this module
 * because the surface seam (SURF001) admits Customize markup here only.
 */
export function renderChangeKindForm(
  descriptor: AnyChangeKindDescriptor,
  targets: ServiceTargets,
  offerIndex: number,
): string {
  const offers = changeKindOffers(descriptor, targets);
  const offer = offers[offerIndex];
  const fields = descriptor.builder.fields ?? [];
  if (offer === undefined || !descriptor.builder.fields)
    return '<p>This change is not available here.</p>';
  const name =
    descriptor.builder.offerLabel?.(offer) ?? `Choice ${offerIndex + 1}`;
  const note = descriptor.builder.offerNote?.(offer);
  const h = escapeHtml;
  const hidden = (key: string, value: string) =>
    `<input type="hidden" name="${h(key)}" value="${h(value)}">`;
  const byCompany =
    descriptor.kind === 'declareEnginePart'
      ? (offer as OfferedPart)
      : undefined;
  if (byCompany?.companies?.length) {
    const choices = byCompany.companies
      .map(({ company, label, state }) => {
        const selected =
          state === 'begun' ? 'begun' : state === 'chosen' ? 'chosen' : 'away';
        const options = [
          ['begun', 'Have it now'],
          ['chosen', 'Choose it for later'],
          ['away', 'Leave it out'],
        ]
          .map(
            ([value, words]) =>
              `<option value="${value!}"${value === selected ? ' selected' : ''}>${words!}</option>`,
          )
          .join('');
        return `<label>${h(label)} <select name="partCompany:${h(company)}">${options}</select></label>`;
      })
      .join('');
    const alone = byCompany.byCompany
      ? byCompany.companies
          .map(({ company, label, state }) =>
            companyPartButton(
              byCompany.part,
              company,
              state === 'begun' ? 'ending' : 'begun',
              `${state === 'begun' ? 'End' : 'Begin'} in ${label}`,
            ),
          )
          .join('')
      : '';
    return `<form method="post" class="panel" aria-label="${h(name)}">${hidden('action', 'draft')}${hidden('kind', descriptor.kind)}${hidden('offer', String(offerIndex))}${hidden('source', canonicalizeAndHash(offer).contentHash)}<fieldset><legend>${h(name)}</legend><p>Choose every company that will have this part. Work that is already open can still be finished where the part ends.</p>${choices}<button class="primary-action">Draft change</button></fieldset></form>${alone ? `<h2>Change just one company</h2><p>Check the open work before you decide. No new version is needed.</p>${alone}` : ''}`;
  }
  const waiting = (field: (typeof fields)[number]) =>
    field.when
      ? ` data-show-when="${h(field.when.field)}" data-show-values="${h(JSON.stringify([field.when.value]))}"`
      : '';
  const controls = fields
    .map((field) => {
      const options = field.options?.(offer) ?? [];
      if (field.control === 'colour')
        return `<label${waiting(field)}>${h(field.label)} <input type="color" name="${h(field.name)}" value="${h(field.value?.(offer) ?? '')}"></label>`;
      // Nothing to choose from, and nothing that must be chosen.
      if (field.options && !options.length && !field.required) return '';
      if (field.shown?.(offer) === false) return '';
      const stands = field.now?.(offer) ?? '';
      // A form that states a whole starts from what is there: what is not
      // sent back is taken off.
      const ticked = field.chosen?.(offer) ?? [];
      if (field.control === 'checkboxes')
        return `<fieldset${waiting(field)}><legend>${h(field.label)}</legend>${options
          .map(
            (o) =>
              `<label><input type="checkbox" name="${h(`${field.name}:${o.value}`)}" value="yes"${ticked.includes(o.value) ? ' checked' : ''}> ${h(o.label)}</label>`,
          )
          .join('')}</fieldset>`;
      if (field.control === 'places' && typeof field.places === 'function')
        return placesControl(field.name, field.places(offer));
      if (field.control === 'ordered') {
        return `<fieldset${waiting(field)}><legend>${h(field.label)}</legend>${Array.from(
          { length: placesOf(field, offer) },
          (_, at) =>
            `<label>${String(at + 1)}. <select name="${h(`${field.name}:${String(at + 1)}`)}"><option value="">Nothing</option>${options
              .map(
                (o) =>
                  `<option value="${h(o.value)}"${o.value === ticked[at] ? ' selected' : ''}>${h(o.label)}</option>`,
              )
              .join('')}</select></label>`,
        ).join('')}</fieldset>`;
      }
      if (field.control === 'select')
        return `<label>${h(field.label)} <select name="${h(field.name)}"${field.required ? ' required' : ''}><option value="">Choose…</option>${options
          .map(
            (o) =>
              `<option value="${h(o.value)}"${o.value === stands ? ' selected' : ''}>${h(o.label)}</option>`,
          )
          .join('')}</select></label>`;
      if (field.control === 'texts')
        return `<fieldset><legend>${h(field.label)}</legend>${Array.from(
          { length: placesOf(field, offer) },
          (_, at) =>
            `<label>${String(at + 1)}. <textarea name="${h(`${field.name}:${String(at + 1)}`)}"${field.maxLength ? ` maxlength="${field.maxLength}"` : ''}>${h(ticked[at] ?? '')}</textarea></label>`,
        ).join('')}</fieldset>`;
      if (field.control === 'groups') {
        const standing = field.groups?.(offer) ?? [];
        return Array.from({ length: placesOf(field, offer) }, (_, at) => {
          const boxes = (field.of ?? []).map((box) => {
            const name = h(`${field.name}:${String(at + 1)}:${box.name}`);
            const value = standing[at]
              ? (standing[at][box.name] ?? '')
              : (box.starts ?? '');
            return box.control === 'select'
              ? `<label>${h(box.label)} <select name="${name}"><option value="">Nothing</option>${(
                  box.options?.(offer) ?? []
                )
                  .map(
                    (o) =>
                      `<option value="${h(o.value)}"${o.value === value ? ' selected' : ''}>${h(o.label)}</option>`,
                  )
                  .join('')}</select></label>`
              : `<label>${h(box.label)} <input name="${name}"${box.control === 'number' ? ' inputmode="numeric"' : ''}${value ? ` value="${h(value)}"` : ''}${box.maxLength ? ` maxlength="${box.maxLength}"` : ''}></label>`;
          });
          return `<fieldset><legend>${h(`${field.label} ${String(at + 1)}`)}</legend>${boxes.join('')}</fieldset>`;
        }).join('');
      }
      if (field.control === 'textarea')
        return `<label>${h(field.label)} <textarea name="${h(field.name)}" rows="8"${field.required ? ' required' : ''}${field.maxLength ? ` maxlength="${field.maxLength}"` : ''}>${h(stands)}</textarea></label>`;
      return `<label${waiting(field)}>${h(field.label)} <input name="${h(field.name)}"${stands ? ` value="${h(stands)}"` : ''}${field.required ? ' required' : ''}${field.maxLength ? ` maxlength="${field.maxLength}"` : ''}></label>`;
    })
    .join('');
  const seen = descriptor.builder.seeHref?.(offer);
  const see = seen
    ? `<p><a href="${h(seen)}">See it as it stands now</a></p>`
    : '';
  return `<form method="post" class="panel" aria-label="${h(name)}">${hidden('action', 'draft')}${hidden('kind', descriptor.kind)}${hidden('offer', String(offerIndex))}${hidden('source', canonicalizeAndHash(offer).contentHash)}<p>${h(name)}</p>${see}${note ? `<p data-offer-note>${h(note)}</p>` : ''}${controls}<button class="primary-action">Draft change</button></form>`;
}

type OfferedPart = NonNullable<ServiceTargets['enginePartOffers']>[number];
function companyPartButton(
  part: string,
  company: string,
  becomes: 'begun' | 'ending',
  label: string,
  review?: string,
) {
  const hidden = (key: string, value: string) =>
    `<input type="hidden" name="${key}" value="${escapeHtml(value)}">`;
  return `<form method="post">${hidden('action', 'companyPart')}${hidden('part', part)}${hidden('company', company)}${hidden('becomes', becomes)}${review ? hidden('review', review) : ''}<button type="submit">${escapeHtml(label)}</button></form>`;
}

/** The drafter input a submitted declarative form stands for. */
export function changeKindSubmission(
  descriptor: AnyChangeKindDescriptor,
  targets: ServiceTargets,
  form: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const offer = changeKindOffers(descriptor, targets)[Number(form.offer)];
  if (
    offer === undefined ||
    canonicalizeAndHash(offer).contentHash !== form.source
  )
    throw new Error('The record type changed. Reopen the form.');
  if (descriptor.kind === 'declareEnginePart') {
    const part = offer as OfferedPart;
    if (part.companies) {
      const keys = new Set(
        part.companies.map(({ company }) => 'partCompany:' + company),
      );
      if (
        Object.keys(form).some(
          (key) => key.startsWith('partCompany:') && !keys.has(key),
        )
      )
        throw new Error('Choose from the current companies.');
      const companies = part.companies.flatMap(({ company }) => {
        const state = form['partCompany:' + company];
        if (state === 'away') return [];
        if (state !== 'begun' && state !== 'chosen')
          throw new Error('Choose once for every company.');
        return [{ company, state }];
      });
      return {
        kind: descriptor.kind,
        part: part.part,
        show: companies.length > 0,
        companies,
      };
    }
  }
  return changeKindFormInput(descriptor, offer, form);
}
