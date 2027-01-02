import { shortfallHasCondition } from '../../canonical-model/src/shortfall-total.js';
import {
  buttonNamed,
  whereButton,
} from '../../canonical-model/src/button-words.js';
import { serviceEndSentences } from './service-ends.js';
import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import type { FileLayout } from '../../canonical-model/src/file-layout.js';
import { placesText } from './file-layout-text.js';
import { AMOUNT_WORDS } from '../../canonical-model/src/amount-words.js';
import type { ReceiptComparison } from '../../canonical-model/src/receipt-comparison.js';
import {
  limitWords,
  lineLimitOffers,
  unitWords,
  type LineLimit,
} from '../../canonical-model/src/approval-lines.js';
import {
  isLabel,
  isLabelSize,
  labelSizeWords,
} from '../../canonical-model/src/label-paper.js';
import { isRowPaper } from '../../canonical-model/src/row-papers.js';
import { showWhenAnswers } from '../../canonical-model/src/layout.js';
import type {
  ButtonLook,
  ButtonMenu,
  NextStepChoice,
} from '../../canonical-model/src/surface-presentation-schema.js';
import {
  pageParts,
  type PageParts,
} from '../../canonical-model/src/surface-page-look.js';
import { engineSourceIndex } from '../../canonical-model/src/engine-sources.js';
import { keepsToPerson } from '../../canonical-model/src/notice-source.js';
import { SOURCE_REPORT_VERSION } from '../../canonical-model/src/source-report.js';
import { sourceReportWords } from '../../canonical-model/src/source-report-words.js';
import {
  PAGE_MEMBER,
  pageMemberLabel,
  sourcesOf,
} from '../../canonical-model/src/record-parts.js';
import { knownForPages } from './known-for-page.js';
import { isPageEntry } from '../../canonical-model/src/page-entries.js';
import { linesEditedBy } from '../../canonical-model/src/own-lines.js';
import { ownLinesSentence } from './own-lines-words.js';
import { resultMarkSentences } from './result-mark-words.js';
import {
  printsLinkedRecords,
  stagesOf,
  type PaperDefinition,
} from '../../canonical-model/src/linked-paper.js';
import {
  isLinkedPlace,
  linkedLabelOf,
  printsLinkedNames,
  type PaperVia,
} from '../../canonical-model/src/linked-names.js';
import {
  conditionValuesOf,
  hasSource,
} from '../../canonical-model/src/source-list.js';
import { partlySeenFigures } from './linked-paper-words.js';
import type { DocumentTaxRulesDeclaration } from '../../canonical-model/src/document-tax-schema.js';
import { staysOpenForDays } from '../../canonical-model/src/documents.js';
import { documentTaxLineMakers } from './apply/document-tax.js';
import { compiledApprovalAmount } from '../../canonical-model/src/approval-amount.js';
import {
  compiledStepsInOrder,
  type ApprovalInOrder,
} from '../../canonical-model/src/approval-steps.js';
import { startingValueChangeSentences } from './starting-value-offers.js';
import { UNANSWERED_COUNTS_AS_NO } from './validation-draft.js';
import {
  mergedSteps,
  stepsOfMove,
  type RuleOfStep,
} from '../../canonical-model/src/merged-steps.js';
import { directSentence, orderedOnSentence } from './ordered-on-words.js';
import { directNames } from './record-additions.js';
import {
  linkedFilterMeaning,
  linkedFilterWords,
  type LinkedViewFilter,
} from '../../canonical-model/src/linked-view-filter.js';
import {
  engineCatalogue,
  type EngineCatalogue,
} from '../../canonical-model/src/engine-sources.js';
import { conditionWords } from '../../canonical-model/src/condition.js';
import type { BoundCondition } from '../../canonical-model/src/condition.js';
import { CONDITION_MEANING } from '../../canonical-model/src/list-conditions.js';
import { linkedViewChoices } from './apply/list-view.js';
import { PART_RETURNS_SENTENCE } from '../../canonical-model/src/line-stock.js';
import { billStageChanges } from './bill-stage-words.js';
import { chargeStagesSentence, lineStagesSentence } from './charge-stages.js';
import {
  BY_NAME_COPIES_SENTENCE,
  BY_NAME_SENTENCE,
} from './apply/declare-permission-by-name.js';
import {
  bookingDetailIds,
  bookingWindowIds,
} from './resource-rows-revision.js';
import { openedRecordLines } from './opened-record.js';
import { unpostedEntrances } from '../../canonical-model/src/posting-entrances.js';
import { takeBackSentence } from '../../canonical-model/src/press-undo.js';
import { lineMoveSentence } from '../../canonical-model/src/line-move.js';
import { customerOnLine } from '../../canonical-model/src/document-generation.js';
import { givesTimeBack } from '../../canonical-model/src/document-generation-schema.js';
import { keptRecordLines } from '../../canonical-model/src/kept-records.js';
import { editStageSentences } from './edit-stages.js';
import {
  guardAskedLines,
  guardMoveRuleSentence,
  ruledActions,
  moveConditionLines,
  signedGuardRemovedSentence,
} from './guard-move.js';
import { editLimitChanges, RECEIPT_NAMES } from './signed-terms.js';
import { isCustomizableRecordType } from '../../canonical-model/src/layout.js';
import { isTenantId } from './apply/shared.js';
import {
  settableFields,
  type StepFieldValue,
} from '../../canonical-model/src/linked-step.js';
import { signedMoveGuards } from '../../canonical-model/src/formula-validation-bindings.js';
import type { DocumentGenerationLineWords } from '../../canonical-model/src/document-generation-schema.js';
import {
  declaresLineWords,
  draftNameField,
  draftNameSentence,
} from '../../canonical-model/src/line-words.js';
import { lifecycleStateField } from './booking-rules.js';
import { PAID_AHEAD_ACCOUNT, postingRoleLabel } from './open-item-posting.js';
import { paidAheadTypes } from '../../canonical-model/src/open-item.js';
import { bindingNameOf, bindingWords } from './billing-binding.js';
import {
  billedAmountWords,
  chosenDiscounts,
  otherAmounts,
  takenAmountWords,
  takenLineTotals,
} from './priced-bill-copies.js';
import { emptyStockLinks, placeChange } from './booking-slot-stock.js';
import { approvedStepSentences } from './approved-step-words.js';
import {
  goesOnSentence,
  setFieldWords,
  stepListSentences,
  storedActionSentence,
  storedStepPlace,
} from './step-list-words.js';
import {
  actionAskingSentence,
  askingOf,
  lifecycleActionSentence,
} from './lifecycle-action.js';
import {
  slotLossesSentence,
  slotLossesStopped,
  slotLossesTargets,
} from './booking-slot-losses.js';
import {
  slotCorrectionsSentence,
  slotCorrectionsTargets,
} from './booking-slot-corrections.js';
import { slotLateSentence, slotLateTargets } from './booking-slot-late.js';
import { slotDatesTargets, slotDatesWords } from './booking-slot-dates.js';
import {
  slotExchangeAsksSentence,
  slotExchangeSentence,
  slotExchangeTargets,
} from './booking-slot-exchange.js';
import { slotKindChangeSentences } from './booking-slot-kind.js';
import { slotPauseChangeSentences } from './booking-slot-pause.js';
import { slotMakingChangeSentences } from './booking-slot-making.js';
import { slotMomentsChangeSentences } from './booking-slot-moments.js';
import { slotStopChangeSentences } from './booking-slot-stop.js';
import { tickActionsOf } from '../../canonical-model/src/tick-actions.js';
import { tickedButtonOffers } from './ticked-button.js';
import { relationLabels } from './relation-labels.js';
import { factOffers, factWords, whenThenSentence } from './when-then.js';
import { RETURN_CREDIT_SENTENCE } from './return-credit-draft.js';
import { UNUSED_TIME_SENTENCE } from './unused-time-draft.js';
import {
  askedStep,
  asksWhoHas,
  betweenStopped,
  keepsSentence,
  liveMoveSteps,
  stepEdge,
  stepStockSentence,
} from './linked-step.js';
import { engineTransitionMoves } from '../../canonical-model/src/engine-transition-moves.js';
import { stepDoes } from '../../canonical-model/src/record-hold.js';
import { formulaText } from './formula-text.js';
import type { DerivedValueTerm } from './derived-value.js';
import {
  childrenOf,
  derivedOperandIds,
  termHeaderReads,
  MAXIMUM_QUOTIENT_SCALE,
} from '../../canonical-model/src/line-totals.js';
import { UNREAD_TOTALS } from '../../canonical-model/src/made-totals.js';
import { MAXIMUM_TIMED_RECORDS } from '../../canonical-model/src/time-totals.js';
import type {
  DerivedDecimalDeclaration,
  DerivedTerm,
} from '../../canonical-model/src/line-totals-schema.js';
import {
  pricingBehind,
  type RoleChoice,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import type {
  DocumentGenerationDeclaration,
  DocumentGenerationMapping,
  DocumentGenerationRelationLines,
  DocumentGenerationTakenLines,
  PostingRuleDeclaration,
} from '@north-star/canonical-model';
import {
  POSTING_RULE_SWITCHES_ON_SENTENCE,
  postingRuleAccountsSentence,
  postingRuleLegRows,
  postingRuleSentence,
} from '@north-star/canonical-model';
import {
  canonicalize,
  CONTEXT_OPERAND_IDS,
  createdLists,
  DOCGEN_PER_LINE_CAP,
  DOCGEN_PER_LINKED_CAP,
  itemFlowsOf,
} from '@north-star/canonical-model';
import {
  BOOKING_AVAILABILITY_CAPABILITY,
  type BookingOperationBinding,
} from '@north-star/canonical-model';
import type { RecordTemplateBinding } from '@north-star/canonical-model';
import {
  billedWithTime,
  hasBillingPriceReached,
  type BillingPlan,
  type BillingSchedule,
} from '../../canonical-model/src/billing.js';
import type {
  MeasureRevision,
  LinkedReportBody,
  ReportRevision,
} from '@north-star/canonical-model';
import type { PopupRevision } from '../../canonical-model/src/popup-actions.js';
import {
  engineButtonSentences,
  lostPickSentences,
  scanStartSentences,
} from './engine-button-words.js';
import { companyRuleReviewLines } from './company-rule-review.js';
import { companyQueryLabels } from '../../canonical-model/src/company-query.js';
import {
  standingWishWords,
  WISH_ALLOWS_NOTHING,
} from '../../canonical-model/src/standing-wish.js';
import { logicBlockReviewLines } from './logic-block-review.js';
import type { LogicBlockDefinition } from '../../canonical-model/src/logic-block.js';
import {
  pageLayout,
  type LayoutBody,
  type LayoutDefinition,
  type SurfaceLayout,
  type SurfaceBoard,
  type SurfaceCalendar,
  type TimelineBody,
  boardPresentation,
  type BoardSource,
} from '@north-star/canonical-model';
import { arrangeableLayoutFields, partInWords } from './layout-revision.js';
import { relationLinkLabel } from './signature-slot-draft.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from './line-stock.js';
import {
  MOVE_KIND_SENTENCES,
  looksLikeCancellation,
} from './apply/move-meaning.js';
import {
  billingCautions,
  olderRecordsBillingSentence,
} from './existing-record-cautions.js';
import { costSourceSentences } from './cost-source-words.js';
import { stockActionStopSentences } from './stock-action-meaning.js';
import { preparedBillsSentences } from './apply/declare-prepared-bills.js';
import { orderedCostSentences } from './apply/declare-ordered-cost.js';
import { buyingOrdersSentences } from './apply/declare-buying-orders.js';
import {
  oldBillsNotAsked,
  openingBillsSentences,
} from './apply/opening-bills.js';
import { dueTermsSentences } from './due-terms-offers.js';
import { madeTotalOffers, madeTotalWords } from './made-totals-draft.js';
import { bookedRoleWords } from './booked-time-draft.js';
import {
  bookedTimeWords,
  type BookedTimeCount,
} from '../../canonical-model/src/booked-time.js';
import { costPlanSentences } from './apply/declare-cost-plan.js';
import { linkLaterSentences } from './apply/declare-link-later.js';
import { madePlanSentences } from './apply/declare-made-plan.js';
import { expectedNeedSentences } from './apply/declare-expected-need.js';
import { stockCostChangeSentences } from './stock-cost-words.js';
import { costsOf } from '../../canonical-model/src/role-reads.js';
import { lineFillSentences } from './line-fill.js';
import { documentEmailChangeSentences } from './document-email-offers.js';
import { farDatesSentences } from './change-kinds/declare-far-dates.js';
import { takenLimitSentences } from './change-kinds/declare-taken-limit.js';
import { newBesideSentences } from './change-kinds/declare-new-beside.js';
import { matchingSentences } from './change-kinds/declare-matching.js';
import { rowRuleSentences } from './row-rule-words.js';
import { placePlanSentences } from './place-plan-words.js';
import { linkLabel } from '../../canonical-model/src/place-plan.js';
import { changeHistorySentences } from './change-kinds/declare-change-history.js';
import { fileImportSentences } from './change-kinds/declare-file-import.js';
import { pastReadyTextsSentences } from '../../canonical-model/src/searched-texts.js';
import { otherNamesSentences } from './change-kinds/declare-other-names.js';
import { partnerCodesSentences } from './change-kinds/declare-partner-codes.js';
import { recordTreeSentences } from './change-kinds/declare-record-tree.js';
import { recordCodesSentences } from './change-kinds/declare-record-codes.js';
import { oddRuleSentences } from './odd-rule-words.js';
import { recordCopySentences } from './change-kinds/declare-record-copy.js';
import { readyBeforeSentences } from './change-kinds/declare-ready-before.js';
import { reportChartOf } from '../../canonical-model/src/report-chart.js';
import { voidPapersOf } from '../../canonical-model/src/report-papers.js';
import { budgetSentences } from './change-kinds/declare-budget.js';
import { tickedButtonSentences } from './ticked-button.js';
import { noBillYetSentences } from './change-kinds/declare-no-bill-yet.js';
import { enginePartSentences } from './change-kinds/declare-engine-part.js';
import { goesWithPart } from './part-away-words.js';
import { readySetSentences } from './change-kinds/declare-ready-set.js';
import { monthlyBooksSentences } from './change-kinds/declare-monthly-books.js';
import { ownCompanyBillsSentences } from './change-kinds/declare-own-company-bills.js';
import { heldMoneySentences } from './change-kinds/declare-held-money.js';
import { dueAgainChangeSentences } from './due-again-offers.js';
import { followerChangeSentences } from './follower-words.js';
import { firstPageSentences } from './first-page-words.js';
import { outsideFormSentences } from './outside-form-words.js';
import { erasingSentences } from './erasing-words.js';
import { outsidePageSentences } from './outside-page-words.js';
import { outsideViewSentences } from './outside-view-words.js';
import { menuCountSentences } from './menu-count-words.js';
import { menuSentences } from './menu-words.js';
import { companyLookSentences } from './company-look-words.js';
import { numberingChangeSentences } from './own-numbering.js';
import { billRulesSentences } from './bill-rules-draft.js';
import { billDaySentence } from './bill-day.js';
import { readySentence } from './ready-to-bill-draft.js';
import { buttonConditionSentence } from './button-condition-draft.js';
import {
  answerLabels,
  changedAnswerSentences,
  choiceWords,
} from './created-lists-words.js';
import { changedFilesSentences } from './button-files-draft.js';
import { takesNewParts } from '../../canonical-model/src/created-lists.js';
import { lineStockChangeSentences } from './line-stock-edit-draft.js';
import {
  CORRECTED_TIME_SENTENCE,
  correctingOperations,
  timeCorrectionSentences,
} from './time-correction-words.js';
import { clockStageChangeSentences } from './clock-stage-words.js';
import { clockAsksChangeSentences } from './clock-ask-words.js';
import { clockStartChangeSentences } from './clock-start-words.js';
import { timeClockChangeSentences } from './time-clock.js';
import { workLogChangeSentences } from './work-log.js';
import { bookingStatesChangeSentences } from './booking-states.js';
import {
  currencyHolderEntity,
  deriveLogicalFieldBindings,
  type LogicalFieldBinding,
} from '../../canonical-model/src/logical-field-bindings.js';
import { createHash } from 'node:crypto';

import type { CalculatedDisplayField } from '@north-star/canonical-model';
import type {
  CustomerLinkDefinition,
  DocumentTemplatePointer,
  DocumentTemplateRevision,
} from '../../canonical-model/src/document-template-schema.js';
import { workPlanSentences } from './work-plan-revision.js';
import {
  timelineExtraWords,
  timelineLinkLabel,
  timelineNotShown,
} from './timeline-view-revision.js';
import type { WorkflowDefinition } from '../../canonical-model/src/schemas.js';
import type {
  RuleOperand,
  RulePredicate,
  ValidationPredicate,
} from '../../canonical-model/src/formula-validation.js';
import type { ReleaseDiffEnvelope } from '@north-star/compiler';
import { pricedBySentences } from './priced-by-words.js';
import { rhythmSentences } from './rhythm-words.js';
import { EARLY_START_EFFECTS } from './early-start-words.js';
import {
  calendarMonthWords,
  closingDayWords,
  HOUR_BLOCK_WORDS,
  combinationWords,
  monthCountWords,
  PERCENTAGES_REMADE_WORDS,
  FIRST_TIME_BILL_WORDS,
  PRICE_REACHED_WORDS,
  PRICING_WINDOW_WORDS,
} from './pricing-window-words.js';
import { sharedNamesOpens } from './shared-name-words.js';
import { ROLE_CHOICE_LABELS, roleChoicesOpen } from './role-choice-words.js';
import { roleReadLines } from './role-read-words.js';
import { actWords, workflowStartWords } from './workflow-start-words.js';
import {
  WORKFLOW_LOST_ITS_GROUND,
  workflowRestsBecause,
  workflowRestsLine,
} from '../../canonical-model/src/workflow-rests.js';
import { readName } from '../../canonical-model/src/company-query.js';
import { statesWords } from '../../canonical-model/src/workflow-ring.js';
import { unshownFlowTypes } from '../../canonical-model/src/workflow-sources.js';

/**
 * The plain-language release diff an approver reads (plan §11.9 item 9). It is
 * rendered from the compiler's diff envelope and the two normalized
 * definitions, never from the patch, so what the approver sees is what the
 * release actually changes. The rendered digest hashes exactly these bytes and
 * the approval binds it beside the canonical diff digest.
 */
export const RENDERED_DIFF_VERSION =
  'northstar.customization-rendered-diff/v1' as const;

type Json = Record<string, unknown>;

export interface DiffDefinition extends LayoutDefinition {
  readonly openItems?:
    | readonly {
        readonly entityId: string;
        readonly states?: {
          readonly machineId: string;
          readonly open: string;
          readonly partiallySettled: string;
          readonly settled: string;
        };
        readonly direction?: string | undefined;
        readonly credits?: { readonly invoiceRelationId: string } | undefined;
        readonly returned?:
          | {
              readonly returnRelationId: string;
              readonly quantityFieldId: string;
            }
          | undefined;
      }[]
    | undefined;
  readonly resolvedValues?:
    | readonly {
        readonly entityId: string;
        readonly selectionPolicy?:
          { readonly overridePermissionId: string } | undefined;
      }[]
    | undefined;
  readonly customerLinks?: readonly CustomerLinkDefinition[] | undefined;
  readonly documentTemplatePointers?:
    readonly DocumentTemplatePointer[] | undefined;
  readonly documentTemplateRevisions?:
    readonly DocumentTemplateRevision[] | undefined;
  readonly workflows?: readonly WorkflowDefinition[];
  readonly logicBlocks?: readonly LogicBlockDefinition[];
  readonly documentFields?: readonly (
    | {
        readonly type: 'files';
        readonly fieldId: string;
        readonly entityId: string;
        readonly label: string;
        readonly maxCount: number;
        readonly required: boolean;
        readonly allowedCategoryIds: readonly string[];
      }
    | {
        readonly type: 'signature';
        readonly fieldId: string;
        readonly entityId: string;
        readonly label: string;
        readonly lifecycle?: 'retired' | undefined;
        readonly consent: {
          readonly revision: number;
          readonly locale: string;
          readonly title: string;
          readonly text: string;
        };
        readonly signers?: readonly {
          readonly label: string;
          readonly capacityLabel: string;
          readonly party: { readonly relationId?: string };
        }[];
      }
  )[];
  readonly documentCategories?: readonly {
    readonly categoryId: string;
    readonly label: string;
  }[];
  readonly billingPlans?: readonly BillingPlan[];
  /** TIME-CLOCK slice 1: the business's time rules (setTimeClockRules). */
  readonly timeClockRules?: unknown;
  /** TAX-2: document tax declarations (declareDocumentTax). */
  readonly costObjects?: readonly Json[] | undefined;
  readonly ledgerDimensions?: readonly Json[] | undefined;
  readonly openItemPostings?:
    | readonly {
        id: string;
        openItemEntityId: string;
        receiptComparison?: ReceiptComparison | undefined;
        counterRole: {
          defaultRoleId: string;
          allowedRoleIds: readonly string[];
          lineRoleFieldId?: string | undefined;
          lineAccountFieldId?: string | undefined;
          recognition?:
            | {
                startFieldId?: string | undefined;
                endFieldId?: string | undefined;
                periodsFieldId?: string | undefined;
                creditsRelationId?: string | undefined;
                holdingRoleId?: string | undefined;
              }
            | undefined;
          stockLines?:
            | {
                itemFieldId: string;
                quantityFieldId: string;
                receiptLink: string;
              }
            | undefined;
        };
      }[]
    | undefined;
  /** X5-DOCGEN: declared generations (declareDocumentGeneration). */
  readonly documentGenerations?: readonly DocumentGenerationDeclaration[];
  /** POSTING-RULES-1: posting rules (addPostingRule, endPostingRule). */
  readonly postingRules?: readonly PostingRuleDeclaration[] | undefined;
  /** P2P-1: match rules (declareDocumentMatch). */
  readonly documentMatches?: readonly {
    readonly entityId: string;
    readonly priceBasis: string;
    readonly delivery?: unknown;
  }[];
  readonly documentTaxes?: readonly {
    readonly entityId: string;
    readonly lineTaxCodeFieldId?: string | undefined;
    readonly lineExemptionReasonFieldId?: string | undefined;
    readonly lineExemptComponentsFieldId?: string | undefined;
    readonly taxPointFieldId?: string | undefined;
    readonly taxTotalFieldId: string;
    readonly rules?: DocumentTaxRulesDeclaration | undefined;
    readonly printedTaxFieldId?: string | undefined;
    readonly printedTaxLimitMinor?: number | undefined;
  }[];
  readonly entities: readonly Json[];
  readonly fields: readonly Json[];
  readonly operations?: readonly Json[];
  readonly calculatedDisplayFields?: readonly CalculatedDisplayField[];
  /** X12: computed values (ADR-0094 declarations). */
  readonly derivedDecimals?: readonly Json[];
  readonly rollups?: readonly Json[];
  readonly derivedTotals?: readonly Json[];
  readonly createOnlyFields?: readonly Json[];
  readonly formulaRules?: readonly {
    readonly ruleId: string;
    readonly targetId: string;
    readonly message: string;
    readonly taken?: true | undefined;
  }[];
  readonly operationRoleNarrowings?: readonly {
    readonly operationId: string;
    readonly roleKey: string;
    readonly own?: true | undefined;
  }[];
  readonly surfaces: readonly Json[];
  readonly relations?: readonly Json[];
  readonly stateMachines?: readonly Json[];
  /** BOM-1: fills of a record's lines from a linked record (declareLineFill). */
  readonly lineFills?: readonly Json[];
  readonly progressLinks?: readonly Json[];
  readonly progressMeasures?: readonly Json[];
  /** Staff roles: the preview names who can use generated actions. */
  readonly permissions?: readonly Json[];
  readonly staffRoles?:
    | readonly {
        readonly roleKey?: string;
        readonly label: string;
        readonly manageStaff?: boolean;
        readonly sharedNames?: true | undefined;
        readonly choices?: readonly RoleChoice[] | undefined;
        readonly applicationPermissions: 'all' | readonly string[];
      }[]
    | undefined;
}

export interface StorageChange {
  readonly kind: string;
}

export interface RenderedReleaseDiff {
  readonly lines: readonly string[];
  readonly renderedDigest: string;
  readonly text: string;
}

/**
 * DOC-GRANTS-1: go-live gives the owner seat the rights a customer link needs
 * (staff_owner_seat_sync), so approving the link approves that access change.
 */
/** LINK-DAYS-1: what the approver says yes to when a link lasts for days. */
const LINK_DAYS_WORDS =
  'What the company risks: the customer can accept the amount as it was sent until the last day, and whoever holds the customer’s unlocked device while the page is open can read it and answer until midnight. Until the link ends, the customer can open it again with the same passkey, as often as they need, and answers once. The page stays open at most 24 hours at a time, and an answer on a later day asks for the passkey again. The company can withdraw it at any time. When the record or the company’s own details change after it was sent, the earlier version can no longer be approved or declined. A newer link for the same record and person ends the earlier one, and so does every change published in Customize: the list of these records then shows “Links to send again”, and nothing is sent by itself.';
/** READ-LINK-90-1: what the approver reads of a link that stays readable. */
const linkReadWords = (link: {
  readonly maximumLifetimeHours: number;
  readonly readableDays: number;
  readonly purpose: { readonly kind: string };
}): string => {
  const decides = link.purpose.kind === 'decide';
  const answers = staysOpenForDays(link)
    ? counted(link.maximumLifetimeHours / 24, 'day')
    : counted(link.maximumLifetimeHours, 'hour');
  const reads = counted(link.readableDays, 'day');
  return [
    decides
      ? `What the company risks: the customer can accept the amount as it was sent for ${answers} from the sending. After that nobody can approve or decline it any more, and the customer can still read it, with their own answer and its day, until ${reads} from the sending.`
      : `The customer can read it for ${reads} from the sending.`,
    'What they read is always the document as it was sent, also when the record has changed since.',
    `They open it with their own passkey, as often as they need, one page at a time and at most 24 hours at a time, and whoever holds their unlocked device while the page is open can read it${decides ? ' and answer until midnight' : ''}.`,
    ...(decides
      ? [
          'An answer on a later day asks for the passkey again. When the record or the company’s own details change after it was sent, it can no longer be approved or declined.',
        ]
      : []),
    `When a newer document is sent to the same person, the earlier one says so${decides ? ', takes no answer any more' : ''} and stays readable.`,
    'It ends for good when the company withdraws it, which it can do at any time, when the same document is sent again, when the customer on the record is changed, when that contact gets a new passkey, and with every change published in Customize or rolled back: the list of these records then shows “Links to send again”, and nothing is sent by itself.',
    'It stops, and works again when that is undone within its days, when the record or the contact is archived, and when the person who sent it is closed or may no longer send it.',
    'Whoever holds the passkey of that contact can read it to the last day, also after they have left the customer; a new passkey for the contact, or archiving the contact, ends that.',
  ].join(' ');
};
const counted = (n: number, unit: string) =>
  `${String(n)} ${unit}${n === 1 ? '' : 's'}`;
const customerLinkAccess = (label: string, fields: readonly string[]) =>
  `Access change: when this goes live, the person in the owner seat gets the right to enroll the customer and to send “${label}”, showing ${
    fields.length
      ? `the company name and exactly these fields: ${fields.join(', ')}`
      : 'the company name'
  }. No other role gets this right from this change. The owner keeps it after the link is retired.`;

type BookingResourceBlocksTerms = {
  readonly fieldId: string;
  readonly values: readonly string[];
  readonly later?: readonly string[] | undefined;
};
/** HIRE-RIGHT-1: whether a rule compares a yes/no field or a yes/no. */
function readsYesNo(
  predicate: unknown,
  fields: DiffDefinition['fields'],
): boolean {
  const term = predicate as Json;
  if (Array.isArray(term.terms))
    return term.terms.some((one) => readsYesNo(one, fields));
  if (term.kind === 'not') return readsYesNo(term.term, fields);
  return (
    term.kind === 'comparison' &&
    [term.left, term.right].some((side) => {
      const operand = side as Json;
      return operand.kind === 'literal'
        ? (operand.scalar as Json).kind === 'boolean'
        : (
            fields.find((f) => f.fieldId === operand.fieldId)?.fieldType as
              Json | undefined
          )?.kind === 'booleanFieldType';
    })
  );
}

const takesTax = (to: DiffDefinition, documentEntityId: string): boolean =>
  to.documentTaxes?.some((tax) => tax.entityId === documentEntityId) === true;
/** A button that names no tax code, on a document that has tax. */
const NO_TAX_CODE =
  ', without a tax code: whoever issues it is stopped until one is typed on the line';

/** The charges and buttons of one definition that draft lines of a taxed type of `to`. */
/** What whoever approves reads when tax rules are turned on. */
function taxRulesSentence(
  labels: {
    readonly field: (fieldId: string) => string;
    readonly entity: (entityId: string) => string;
  },
  entityId: string,
  rules: DocumentTaxRulesDeclaration,
): string {
  const name = (fieldId: string) => `“${labels.field(fieldId)}”`;
  const places = (rules.sources ?? []).map(
    (source) =>
      `${name(source.fieldId)} of the “${labels.entity(source.entityId)}” it was drafted from`,
  );
  return `Each line of “${labels.entity(entityId)}” takes its tax code from the company's own tax rules, by its kind in ${name(rules.lineKindFieldId)} and its place: ${[...places, `${name(rules.placeFieldId)} of the document`].join(', else ')}. The rules are entered on the Sales tax page and start empty. A line without an answer stops the issue, by name; nothing is guessed. A person may choose another code only with a reason in ${name(rules.lineReasonFieldId)}. The rule or the reason is kept with the issued document, and whoever may read the document reads it, with the place. What is issued already stays as it is; open drafts are asked the rules.`;
}

function taxLineCodes(within: DiffDefinition, to: DiffDefinition) {
  return (to.documentTaxes ?? []).flatMap(({ entityId }) =>
    documentTaxLineMakers(
      within as unknown as Record<string, unknown>,
      entityId,
    ).map((one) => ({ ...one, type: entityId })),
  );
}

/**
 * RECORD-PARTS-1: a page its company arranged never changes by itself, so
 * whoever approves an engine reads on which pages it is not going to be seen.
 * Each design is asked once for what its engines know, and only when such a
 * page stands in it.
 */
function unseenOnArrangedPages(
  from: DiffDefinition,
  to: DiffDefinition,
): string[] {
  const arranged = (surface: unknown) =>
    (
      (surface as Json | undefined)?.layouts as SurfaceLayout[] | undefined
    )?.find(({ body }) => body.parts)?.body.parts;
  const pages = to.surfaces.filter(arranged);
  if (!pages.length) return [];
  const [before, after] = [knownForPages(from), knownForPages(to)];
  return pages.flatMap((page) => {
    const was = from.surfaces.find((one) => one.surfaceId === page.surfaceId);
    // A page arranged in this very change is described with its parts.
    if (!was || !arranged(was)) return [];
    const knew = new Set(before(was).sources.map(({ sourceId }) => sourceId));
    const shown = sourcesOf(arranged(page)!);
    const fresh = after(page).sources.filter(
      ({ sourceId }) =>
        !knew.has(sourceId) && !shown.has(sourceId) && !isPageEntry(sourceId),
    );
    const one = fresh.length === 1;
    return fresh.length
      ? [
          `${String(page.label)} is arranged by your company and does not change by itself: ${fresh.map(({ label }) => `“${label}”`).join(', ')} can be shown there now, and ${one ? 'is' : 'are'} not on it until somebody adds ${one ? 'it' : 'them'} in Customize.`,
        ]
      : [];
  });
}

const paperStages = (definition: DiffDefinition, entityId: string) =>
  stagesOf(
    {
      stateMachines: definition.stateMachines ?? [],
    } as unknown as PaperDefinition,
    entityId,
  );

/** TOTALS-RULE-1: the totals a rule reads, and those it wants so much of. */
function totalsOfRule(definition: Json, rule: Json) {
  const labels = new Map(
    ((definition.rollups ?? []) as readonly Json[]).map((one) => [
      String(one.fieldId),
      String(one.label),
    ]),
  );
  const fields = new Map(
    ((definition.fields ?? []) as readonly Json[]).map((one) => [
      String(one.fieldId),
      String(one.label),
    ]),
  );
  const [read, atLeast] = [new Set<string>(), new Set<string>()];
  /** The record's own fields that the rule wants empty. */
  const empty = new Set<string>();
  const visit = (part: Json): void => {
    for (const one of (part.terms ?? []) as readonly Json[]) visit(one);
    const term = part.term as Json | undefined;
    if (term) visit(term);
    const asked = term?.kind === 'required' && (term.operand as Json);
    const label_ = asked && fields.get(String(asked.fieldId));
    if (part.kind === 'not' && label_ && asked.kind === 'field')
      empty.add(label_);
    const operator = String(part.operator);
    for (const [side, more] of [
      ['operand', ''],
      ['left', 'greaterThan'],
      ['right', 'lessThan'],
    ] as const) {
      const label = labels.get(
        String((part[side] as Json | undefined)?.fieldId ?? ''),
      );
      if (label === undefined) continue;
      read.add(label);
      if (more && operator.startsWith(more)) atLeast.add(label);
    }
  };
  visit(rule.predicate as Json);
  return { read, atLeast, empty };
}

/** TOTALS-RULE-1: a rule of the company's own that is asked at an action. */
export function actionRuleSentence(
  definition: Json,
  rule: Json,
): string | null {
  const bound = rule.boundOperationIds as readonly string[] | undefined;
  const action = ruledActions(definition, String(rule.targetId)).find(
    ({ operationIds }) => bound?.some((id) => operationIds.includes(id)),
  );
  const type = (definition.entities as readonly Json[]).find(
    ({ entityId }) => entityId === rule.targetId,
  );
  if (!action) return null;
  const { atLeast, empty, read } = totalsOfRule(definition, rule);
  // Only a total can change by the steps, so only such a rule is asked again.
  const again = read.size
    ? `, and again, as everything then stands, when the action's own steps are done`
    : '';
  const usedUp = [...atLeast].map(
    (total) =>
      ` This rule wants at least so much of “${total}” after those steps, too: if they use it up themselves, “${action.label}” can never be done.`,
  );
  if (read.size)
    usedUp.push(
      ...[...empty].map(
        (field) =>
          ` This rule wants “${field}” empty after those steps, too: if the action fills it in itself, “${action.label}” can never be done.`,
      ),
    );
  return `“${action.label}” on ${String(type?.label ?? rule.targetId)} is refused, with “${String(rule.message)}”, until the check passes. It is asked of the record as it is saved${again}.${usedUp.join('')} Saving the record is not stopped.`;
}

/** CODE-FLOW-1: why a workflow rests, or null: its own look, and what the
 * release says of one whose start or grant is gone. */
function restsBecause(
  design: DiffDefinition,
  workflow: NonNullable<DiffDefinition['workflows']>[number],
  resting: readonly string[] = [],
): string | null {
  return (
    workflowRestsBecause(design, workflow) ??
    (resting.includes(workflow.workflowId) ? WORKFLOW_LOST_ITS_GROUND : null)
  );
}

export function renderReleaseDiff(input: {
  readonly diff: ReleaseDiffEnvelope;
  readonly from: DiffDefinition;
  readonly storage: readonly StorageChange[];
  readonly to: DiffDefinition;
  /** A rollback reads its forward diff backwards. */
  readonly direction?: 'forward' | 'reverse';
  /** CODE-FLOW-1: the workflows each of the two releases names as resting. */
  readonly resting?: {
    readonly from: readonly string[];
    readonly to: readonly string[];
  };
}): RenderedReleaseDiff {
  // COMPANY-RULES-1: the approver reads each action's whole list.
  const diff = {
    ...input.diff,
    changes: input.diff.changes.filter(
      (change) => !goesWithPart(change, input.from, input.to),
    ),
  };
  const from = mergedSteps(input.from);
  const to = mergedSteps(input.to);
  const reverse = input.direction === 'reverse';
  const added = (kind: string) =>
    diff.changes.filter(
      (change) =>
        change.constructKind === kind && change.changeKind === 'added',
    );
  const changed = (kind: string) =>
    diff.changes.filter(
      (change) =>
        change.constructKind === kind && change.changeKind === 'changed',
    );
  const removed = diff.changes.filter(
    (change) =>
      change.changeKind === 'removed' && change.constructKind !== 'projection',
  );
  const entityLabel = (definition: DiffDefinition, entityId: string) =>
    String(
      definition.entities.find((entity) => entity.entityId === entityId)
        ?.label ?? entityId,
    );
  const lines: string[] = [];
  const classes = (d: DiffDefinition) =>
    (d.operations ?? []).flatMap((op) => {
      const b = op.booking as Json | undefined;
      return b?.bindingVersion === 'booking.class/v1' &&
        b.operation === 'assignUnit' &&
        op.lifecycle !== 'retired'
        ? [b]
        : [];
    });
  const beforeClasses = classes(from),
    afterClasses = classes(to);
  for (const b of afterClasses)
    if (
      !beforeClasses.some(
        (old) => old.declarationRevision === b.declarationRevision,
      )
    )
      lines.push(
        `Makes “${entityLabel(to, String(b.resourceEntity))}” a reservable class of “${entityLabel(to, String(b.memberEntity))}” records. “${entityLabel(to, String(b.ownerEntity))}” owns each reservation.`,
      );
  for (const b of beforeClasses)
    if (
      !afterClasses.some(
        (next) => next.declarationRevision === b.declarationRevision,
      )
    )
      lines.push(
        `Retires the reservable class on “${entityLabel(from, String(b.resourceEntity))}”.`,
      );
  // BOOKING-SLOT-1 (§7.1): a named-unit role, who may hold, and the minted
  // availability read, which only all-permission roles receive (review DEFECT 3).
  const TASK_NAMES: Record<string, string> = {
    hold: 'Hold',
    confirm: 'Confirm',
    cancel: 'Cancel',
    changeInterval: 'Change hours',
    start: 'Hand over',
    return: 'Return',
  };
  const unitRoles = (d: DiffDefinition) => {
    const roles = new Map<string, { b: Json; verbs: string[]; role: string }>();
    for (const op of d.operations ?? []) {
      const b = op.booking as Json | undefined;
      if (
        op.lifecycle === 'retired' ||
        (b?.bindingVersion !== 'booking.commitment/v1' &&
          b?.bindingVersion !== 'booking.fulfilment/v1') ||
        b.kind !== 'unit' ||
        // RESOURCE-ALLOCATION-1: an Overbook twin is the plan's (below).
        b.overbook !== undefined
      )
        continue;
      const slotId = String(b.slotId);
      const entry = roles.get(slotId) ?? {
        b,
        verbs: [],
        role: slotId.split(':slot.').at(-1)!,
      };
      const verb = String(b.operation);
      entry.verbs.push(
        TASK_NAMES[verb] ?? verb.charAt(0).toUpperCase() + verb.slice(1),
      );
      if (verb === 'hold' && typeof op.label === 'string')
        entry.role = op.label.replace(/^Hold /u, '');
      roles.set(slotId, entry);
    }
    return roles;
  };
  const beforeRoles = unitRoles(from);
  const order = Object.values(TASK_NAMES);
  for (const [slotId, { b, verbs, role }] of unitRoles(to)) {
    if (beforeRoles.has(slotId)) continue;
    const owner = entityLabel(to, String(b.ownerEntity)),
      resource = entityLabel(to, String(b.resourceEntity));
    const tasks = [...verbs].sort(
      (x, y) => order.indexOf(x) - order.indexOf(y),
    );
    lines.push(
      `${owner} can book one ${resource} in the role “${role}”: adds ${tasks.join(', ')}.`,
    );
    if (tasks.length === 3)
      lines.push(
        `Anyone allowed to change a ${owner} and see ${resource} may hold, confirm and cancel its ${resource}.`,
        `Restricting Edit on ${owner} does not stop Hold, Confirm or Cancel; restrict those three separately.`,
      );
    else {
      // BOOKING-SLOT-2: every task of the role, in plain words.
      const listed = (items: string[], last: string) =>
        items.slice(0, -1).join(', ') + ' ' + last + ' ' + items.at(-1)!;
      lines.push(
        `Anyone allowed to change a ${owner} and see ${resource} may use ${listed(tasks, 'and')} on its ${resource}.`,
        `Restricting Edit on ${owner} does not stop ${listed(tasks, 'or')}; restrict each of them separately.`,
      );
    }
    if (b.fulfilmentMode === 'tracked') {
      const days = Number(b.maxBackdateDays);
      lines.push(
        `A person confirms each hand-over and return of the ${resource}. ` +
          (days > 0
            ? `It can be recorded up to ${String(days)} day${days === 1 ? '' : 's'} late, with a reason.`
            : 'It is recorded as it happens. It can be recorded later the same day, with a reason; not on a later day.'),
      );
    }
  }
  // X17-S4b1 §2.7: a booking set, who may act on it, and its revisions.
  const exactSets = (d: DiffDefinition) => {
    const sets = new Map<string, { hold?: Json; b: Json }>();
    for (const op of d.operations ?? []) {
      const b = op.booking as Json | undefined;
      if (b?.bindingVersion !== 'booking.exactSet/v1') continue;
      const entry = sets.get(String(b.setId)) ?? { b };
      if (b.operation === 'hold') entry.hold = op;
      sets.set(String(b.setId), entry);
    }
    return sets;
  };
  const roleLabel = (d: DiffDefinition, slotId: string) => {
    const hold = (d.operations ?? []).find((op) => {
      const b = op.booking as Json | undefined;
      return (
        b?.bindingVersion === 'booking.commitment/v1' &&
        b.slotId === slotId &&
        b.operation === 'hold'
      );
    });
    return String(hold?.label ?? slotId).replace(/^Hold /u, '');
  };
  const resourceOf = (d: DiffDefinition, slotId: string) => {
    const hold = (d.operations ?? []).find(
      (op) =>
        (op.booking as Json | undefined)?.slotId === slotId &&
        (op.booking as Json).bindingVersion === 'booking.commitment/v1',
    );
    return entityLabel(d, String((hold?.booking as Json).resourceEntity));
  };
  const listed = (items: readonly string[]) =>
    items.slice(0, -1).join(', ') + ' and ' + items.at(-1)!;
  // ROUTES-3B: whether its times can be changed, and what its links name.
  const setTimes = (d: DiffDefinition, setId: string) =>
    (d.operations ?? []).some((op) => {
      const b = op.booking as Json | undefined;
      return (
        op.lifecycle !== 'retired' &&
        b?.bindingVersion === 'booking.exactSet/v1' &&
        b.setId === setId &&
        b.operation === 'changeInterval'
      );
    });
  const setLinks = (d: DiffDefinition, b: Json) =>
    new Map(
      ((b.links ?? []) as readonly Json[]).map((one) => [
        String(one.slotId),
        `When all are booked together, ${roleLabel(d, String(one.slotId))} is what “${linkLabel(d, String(one.relationId))}” of the ${entityLabel(d, String(b.ownerEntity))} names.${one.mayBeEmpty === true ? ' While that is empty it is left out.' : ' While that is empty they cannot be held together.'} The role’s own Hold can still book another one.`,
      ]),
    );
  const setsBefore = exactSets(from);
  for (const [setId, { hold, b }] of exactSets(to)) {
    const was = setsBefore.get(setId);
    const name = String(hold?.label ?? setId).replace(/^Hold /u, '');
    const slots = b.slots as string[];
    const owner = entityLabel(to, String(b.ownerEntity));
    const [linkedBefore, linkedNow] = [
      was ? setLinks(from, was.b) : new Map<string, string>(),
      setLinks(to, b),
    ];
    const more = [
      ...slots.flatMap((slot) =>
        linkedNow.get(slot) === linkedBefore.get(slot)
          ? []
          : [
              `“${name}”: ${linkedNow.get(slot) ?? `${roleLabel(to, slot)} is chosen by hand again.`} Bookings held before keep what they were held by.`,
            ],
      ),
      ...(setTimes(to, setId) && !setTimes(from, setId)
        ? [
            `The times of all that “${name}” books can be changed together, each to its own, while they are held or confirmed: all of them or none, and only where each one is free. The dates of the ${owner} follow where they follow a booking of one role today. An invoice that was issued does not change.`,
            `New permission: Change times of ${name}. It is given by name only: no role has it until you give it to one, not even a role with every permission. Whoever uses it also needs the right to change the hours of each role in it.`,
          ]
        : []),
      ...(!setTimes(to, setId) && setTimes(from, setId)
        ? [`The times of what “${name}” books can no longer be changed.`]
        : []),
    ];
    if (!was) {
      lines.push(
        `${owner} books “${name}” together: ${slots.map((s) => roleLabel(to, s)).join(', ')}. Hold, Confirm and Cancel apply to all of them or none.`,
        `New permissions: Hold ${name}, Confirm ${name}, Cancel ${name}. Roles with every permission receive them; no other role does.`,
        `To hold, confirm or cancel “${name}”, a person needs ${listed([
          "that action's permission",
          `Edit ${owner}`,
          `See ${owner}`,
          `See ${owner} bookings`,
          ...[...new Set(slots.map((s) => resourceOf(to, s)))].flatMap((r) => [
            `See ${r}`,
            `See ${r} availability`,
          ]),
        ])}.`,
        "A person confirms every Hold, Confirm and Cancel of this set, including the assistant's. Holding one role on its own still needs no confirmation.",
        ...more,
      );
      continue;
    }
    const before = was.b.slots as string[];
    for (const slot of slots)
      if (!before.includes(slot))
        lines.push(
          `Adds ${roleLabel(to, slot)} to “${name}”. Bookings held before keep their roles; confirm or cancel them as they were held.`,
        );
    lines.push(...more);
    if (was.hold?.lifecycle !== 'retired' && hold?.lifecycle === 'retired')
      lines.push(
        `Stops new holds and confirmations of “${name}”. Held and confirmed sets can still be cancelled.`,
      );
  }
  const stewardPermissions = (d: DiffDefinition) =>
    new Set(
      (d.operations ?? []).flatMap((op) => {
        const b = op.booking as Json | undefined;
        return op.lifecycle !== 'retired' &&
          b?.bindingVersion === 'booking.fulfilment/v1' &&
          b.kind === 'unit'
          ? [String(b.stewardPermission)]
          : [];
      }),
    );
  const stewardsBefore = stewardPermissions(from);
  for (const permissionId of stewardPermissions(to)) {
    if (stewardsBefore.has(permissionId)) continue;
    const label = (
      (to as { permissions?: readonly Json[] }).permissions ?? []
    ).find((p) => p.permissionId === permissionId)?.label;
    lines.push(
      `New permission: ${String(label ?? permissionId)}. Roles with every permission receive it; no other role does. Nothing uses it until a correction task is added.`,
    );
  }
  const availabilityReads = (d: DiffDefinition) =>
    d.queries.filter(
      (q) =>
        q.lifecycle !== 'retired' &&
        ((q.readModel as Json | undefined)?.capability as Json | undefined)
          ?.targetId === BOOKING_AVAILABILITY_CAPABILITY,
    );
  for (const q of availabilityReads(to)) {
    const permissionId = (q.permission as Json | undefined)?.targetId;
    if (
      availabilityReads(from).some(
        (old) =>
          (old.permission as Json | undefined)?.targetId === permissionId,
      )
    )
      continue;
    lines.push(
      `New permission: See ${entityLabel(to, String((q.sourceEntity as Json).targetId))} availability. Roles with every permission receive it; no other role does.`,
    );
  }
  const sameVersion = (a: BillingPlan, b: BillingPlan) =>
    a.id === b.id && a.version === b.version;
  for (const plan of to.billingPlans ?? []) {
    if (from.billingPlans?.some((p) => sameVersion(p, plan))) continue;
    lines.push(
      `Adds rate plan “${plan.id}” version ${plan.version}, in ${plan.currency} per ${plan.serviceUnit}. Reviews arrears ${billingScheduleText(plan.schedule)}.`,
    );
    for (const c of plan.components) {
      let terms: string;
      if (c.kind === 'time') {
        const offers = Object.entries(c.rates)
          .map(
            ([period, slot]) =>
              `${period === 'hourBlock' ? `block of ${String(c.blockHours)} hours` : period} at “${slot}”`,
          )
          .join(', ');
        const added = combinationWords(c, plan.pricingWindow);
        terms =
          (hasBillingPriceReached(plan)
            ? `${PRICE_REACHED_WORDS} ${PERCENTAGES_REMADE_WORDS} `
            : '') +
          [...calendarMonthWords(plan, c), ...monthCountWords(plan, c)]
            .map((sentence) => `${sentence} `)
            .join('') +
          `${added.lead} across ${offers} in ${plan.pricingWindow === 'serviceTerm' ? 'one continuous' : `each ${plan.pricingWindow === 'fourWeek' ? '4-week' : plan.pricingWindow === 'calendarMonth' ? 'calendar month' : plan.pricingWindow}`} window. ${added.tail}` +
          (plan.pricingWindow === 'serviceTerm' ||
          (Object.keys(c.rates).length > 1 &&
            (plan.pricingWindow === 'month' ||
              plan.pricingWindow === 'fourWeek'))
            ? ` ${PRICING_WINDOW_WORDS[plan.pricingWindow]}`
            : '') +
          (c.blockHours === undefined ? '' : ` ${HOUR_BLOCK_WORDS}`) +
          (c.cap ? ` Cap at “${c.cap}”.` : '') +
          (c.minimumMoney
            ? ` Minimum “${c.minimumMoney}” ${c.minimumScope}${plan.pricingWindow === 'calendarMonth' && c.minimumScope === 'perPricingWindow' ? ', for each calendar month, also one that is only touched' : ''}.`
            : '') +
          (c.minimumDuration
            ? ` Minimum duration ${c.minimumDuration.count} ${c.minimumDuration.period} ${c.minimumScope}.`
            : '');
      } else if (c.kind === 'fixed') {
        const fee = c.occurrence;
        terms =
          fee.kind === 'oneOff'
            ? `One charge from “${c.amount}” at ${fee.at}.${billedWithTime(plan) ? ` ${FIRST_TIME_BILL_WORDS}` : ''}`
            : `Charge “${c.amount}” ${billingScheduleText(fee.cadence)}. Proration ${fee.feeProration}, pause policy ${fee.fixedFeeDuringPause}.` +
              (c.minimumTerm
                ? ` Minimum term ${c.minimumTerm.count} ${c.minimumTerm.period} from the agreed start.`
                : '');
      } else if (c.kind === 'percentage') {
        terms = `Charge “${c.rate}” percent of component “${c.base.componentId}” at its ${c.base.stage} amount, before tax.${hasBillingPriceReached(plan) ? ` It is billed on the same invoice as that charge: worked out on all of it since the start, rounded to the cent, less what is billed already.${sameIncome(plan, c) ? ' It counts as the same income as that charge.' : ''}` : ''}`;
      } else {
        const basis = c.allowanceBasis;
        const allowance =
          basis.kind === 'perBilledPeriod'
            ? Object.entries(basis.quantities)
                .map(([period, slot]) => `${period} uses “${slot}”`)
                .join(', ') + ` for ${basis.timeComponent}`
            : basis.quantity;
        terms = `Stream “${c.streamId}” in ${c.unit} with allowance “${allowance}” ${basis.kind} and overage rate “${c.overageRate}”. Allowance proration ${c.allowanceProration}.`;
      }
      if (c.kind !== 'percentage' && c.discount)
        terms +=
          c.discount.kind === 'percent'
            ? ` Discount “${c.discount.rate}” percent (reason ${c.discount.reason}) after the minimum and cap.`
            : ` Discount “${c.discount.amount}” once per occurrence (reason ${c.discount.reason}), never below zero.`;
      // BILLING-SUPPLY-SEAM: a drafted line's role and tax code beside the
      // classification, which is a label: the code is the only tax input.
      const drafted = plan.bindings?.drafts?.lines?.find(
        (entry) => entry.componentId === c.id,
      );
      const code = drafted?.taxCode;
      const classes = [
        ...(drafted?.roleId ? [`posting role “${drafted.roleId}”`] : []),
        ...(code && 'code' in code
          ? [`tax code “${code.code}” for every company`]
          : code && 'kind' in code
            ? [
                `the kind of line “${code.kind}”, which each company's tax rules answer`,
              ]
            : code
              ? [
                  `the tax code stored in “${String(to.fields.find((f) => f.fieldId === code.fieldId)?.label ?? code.fieldId)}” on the billed record`,
                ]
              : []),
      ];
      lines.push(
        `Component “${c.id}”. ${terms} Tax classification “${c.taxClassification}”.` +
          (classes.length
            ? ` Drafted lines carry ${classes.join(' and ')}${code ? `; issue taxes ${'kind' in code ? 'what the rules answer' : 'the code'}, never the classification` : ''}.`
            : ''),
      );
    }
    for (const slot of plan.slots)
      lines.push(
        `Publish “${slot.id}” in ${slot.kind === 'money' ? slot.currency : slot.kind === 'quantity' ? slot.unit : 'percent'} with up to ${slot.scale} decimal places.`,
      );
  }
  // BILLING-BINDINGS 1a: a plan version that becomes bound (bindRatePlan).
  for (const plan of to.billingPlans ?? []) {
    const before = from.billingPlans?.find((p) => sameVersion(p, plan));
    if (!plan.bindings || before?.bindings) continue;
    lines.push(billingBindingSentence(from, to, plan));
  }
  // REPEAT-BILL-1: drafts the daily run prepares (declarePreparedBills).
  for (const sentence of preparedBillsSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // PARTS-FROM-STOCK slice 1: lines that take stock (declareLineStock).
  for (const sentence of lineStockSentences(from, to)) lines.push(sentence);
  // STOCK-BOOKS-CARRY-2: stock actions whose accounts must be confirmed again.
  for (const sentence of stockActionStopSentences(from, to))
    lines.push(sentence);
  // COST-HOME-1: who can no longer press, or see a cost, by a new arrival at cost.
  for (const sentence of costSourceSentences(from, to)) lines.push(sentence);
  for (const sentence of unitStockSentences(from, to)) lines.push(sentence);
  for (const sentence of slotExchangeSentences(from, to)) lines.push(sentence);
  for (const sentence of slotDatesSentences(from, to)) lines.push(sentence);
  for (const sentence of slotLateSentences(from, to)) lines.push(sentence);
  for (const sentence of slotCorrectionsSentences(from, to))
    lines.push(sentence);
  for (const sentence of slotLossesSentences(from, to)) lines.push(sentence);
  for (const sentence of askingActionSentences(from, to)) lines.push(sentence);
  for (const sentence of [
    ...slotPauseChangeSentences(from, to),
    ...slotKindChangeSentences(from, to),
    ...slotStopChangeSentences(from, to),
    ...slotMomentsChangeSentences(from, to),
    ...slotMakingChangeSentences(from, to),
  ])
    lines.push(sentence);
  // BOM-3a: lines that can contain another list (declareStructure).
  for (const sentence of structureSentences(from, to)) lines.push(sentence);
  // BOM-5: lines that count toward stock planning (declareItemFlow).
  for (const sentence of itemFlowSentences(from, to)) lines.push(sentence);
  // BUY-FROM-LIST-1: draft orders made from the Buying worklist.
  for (const sentence of buyingOrdersSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // MOVE-IN-1: open bills brought in when the books start.
  for (const sentence of openingBillsSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // CUSTOMER-TERMS-1: when an invoice or bill is due.
  lines.push(
    ...dueTermsSentences(from as unknown as Json, to as unknown as Json),
  );
  // SMALL-GAPS-271: what is ordered for a record beside its posted cost.
  for (const sentence of orderedCostSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // RECORD-FOLLOWS-1: which record follows which, and what a press then does.
  lines.push(
    ...followerChangeSentences(from as unknown as Json, to as unknown as Json),
  );
  // MADE-PLAN-1: what open orders still need, planned beside them.
  for (const sentence of madePlanSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  lines.push(
    ...expectedNeedSentences(from as unknown as Json, to as unknown as Json),
    ...costPlanSentences(from as unknown as Json, to as unknown as Json),
    ...linkLaterSentences(from as unknown as Json, to as unknown as Json),
  );
  // FREIGHT-COST-1: a bill whose costs a person may add to stock.
  for (const sentence of stockCostChangeSentences(from, to))
    lines.push(sentence);
  // TIME-CLOCK slice 1: a time block (addTimeEntries) and the business's
  // time rules (setTimeClockRules), each on its own line.
  for (const sentence of timeClockChangeSentences(from, to))
    lines.push(sentence);
  // CLOCK-FIX-1: who may put recorded time right, and what follows.
  lines.push(...timeCorrectionSentences(from, to));
  // CLOCK-FIX-1: at which stages a clock may start.
  for (const sentence of clockStageChangeSentences(from, to))
    lines.push(sentence);
  // CLOCKS-1: what goes with a clock that starts.
  lines.push(...clockStartChangeSentences(from, to));
  // TIME-RULES-1: what a clock asks, its breaks and approved hours.
  lines.push(...clockAsksChangeSentences(from, to));
  // WORK-LOG slice 1: a work log (addWorkLog), one block per record type.
  for (const sentence of workLogChangeSentences(from, to)) lines.push(sentence);
  // BOOKING-SLOT-UI slice 3: when each booking role may be booked.
  for (const sentence of bookingStatesChangeSentences(from, to))
    lines.push(sentence);
  // SEND-MAIL-1: which documents may leave the company by email.
  for (const sentence of documentEmailChangeSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // NUMBER-OWN-1: which records number themselves, and what old ones get.
  lines.push(
    ...numberingChangeSentences(from as unknown as Json, to as unknown as Json),
  );
  // LOOKUP-KEEP-1: what a field starts as, and that it then stays.
  for (const sentence of startingValueChangeSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // SERVICE-DUE-1: meter readings and what is due again.
  for (const sentence of dueAgainChangeSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // BUDGET-CHARTS-1: the type a company calls its budget, named or taken off.
  for (const sentence of budgetSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // FIRST-PAGE-1: what a role meets first, and when a stage is late.
  lines.push(...firstPageSentences(from, to));
  // OUTSIDE-1: what people outside the company may be shown.
  lines.push(...outsideViewSentences(from, to));
  lines.push(...outsideFormSentences(from, to));
  lines.push(...outsidePageSentences(from, to));
  // ARRANGE-MENU-1: where the links of the menu stand.
  lines.push(...menuSentences(from, to));
  // MENU-COUNT-1: which entries of the menu say how many there are.
  lines.push(...menuCountSentences(from, to));
  lines.push(...erasingSentences(from, to));
  lines.push(...companyLookSentences(from, to));
  // HISTORY-1: which pages list the changes of their record.
  for (const sentence of changeHistorySentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // GOING-OUT-1: how far ahead a date may lie without a word.
  lines.push(
    ...farDatesSentences(from as unknown as Json, to as unknown as Json),
    ...matchingSentences(from as unknown as Json, to as unknown as Json),
    // BANK-RULES-1: what is made of a row.
    ...rowRuleSentences(from, to),
  );
  // TOTALS-RULE-1: what other records may take from a record.
  lines.push(
    ...takenLimitSentences(from as unknown as Json, to as unknown as Json),
  );
  // NEW-BESIDE-1: what can be added from a form that links to it.
  lines.push(
    ...newBesideSentences(from as unknown as Json, to as unknown as Json),
  );
  // ROUTES-3: how work at a place is gone to, and what fits.
  lines.push(...placePlanSentences(from, to));
  // IMPORT-FILE-1: which lists take a file of records.
  lines.push(
    ...fileImportSentences(from as unknown as Json, to as unknown as Json),
  );
  // SCAN-1: which types have codes.
  lines.push(
    ...recordCodesSentences(from as unknown as Json, to as unknown as Json),
    // COPY-RECORD-1: what a copy takes along.
    ...recordCopySentences(from as unknown as Json, to as unknown as Json),
    ...partnerCodesSentences(from as unknown as Json, to as unknown as Json),
    ...otherNamesSentences(from as unknown as Json, to as unknown as Json),
    ...pastReadyTextsSentences(from, to),
    ...recordTreeSentences(from as unknown as Json, to as unknown as Json),
  );
  // EXPLAIN-1: what is worth a look.
  lines.push(
    ...oddRuleSentences(from as unknown as Json, to as unknown as Json),
  );
  // CLOSE-LIST-1: which steps wait until a list is empty.
  lines.push(
    ...readyBeforeSentences(from as unknown as Json, to as unknown as Json),
  );
  // BOOKS-MONTH-1: a part of the monthly books that comes or goes.
  for (const sentence of monthlyBooksSentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // ACCRUE-1: what is expected and not here.
  lines.push(
    ...noBillYetSentences(from as unknown as Json, to as unknown as Json),
  );
  // BOOKS-PARTS-1: a part of an engine that comes to a page, or goes.
  lines.push(
    ...enginePartSentences(from as unknown as Json, to as unknown as Json),
    ...readySetSentences(from as unknown as Json, to as unknown as Json),
  );
  // INTERCO-BILL-1: an invoice that becomes a bill in another of our companies.
  lines.push(
    ...ownCompanyBillsSentences(from as unknown as Json, to as unknown as Json),
  );
  // TICK-ACT-1: a button over ticked rows that comes, changes or goes.
  lines.push(
    ...tickedButtonSentences(from as unknown as Json, to as unknown as Json),
  );
  // MONEY-ASKS-1: which held money is a part of the price.
  for (const sentence of heldMoneySentences(
    from as unknown as Json,
    to as unknown as Json,
  ))
    lines.push(sentence);
  // BOM-1: a fill of a record's lines from a linked record (declareLineFill).
  for (const sentence of lineFillChangeSentences(from, to))
    lines.push(sentence);
  for (const plan of from.billingPlans ?? [])
    if (!to.billingPlans?.some((p) => sameVersion(p, plan)))
      lines.push(
        `Removes rate plan “${plan.id}” version ${plan.version} from this release.`,
      );
  const fieldLabel = (definition: DiffDefinition, fieldId: string) =>
    String(
      definition.fields.find((field) => field.fieldId === fieldId)?.label ??
        // PAPERS-LINKED-1: a paper and its link may show a figure.
        [
          definition.rollups,
          definition.derivedTotals,
          definition.calculatedDisplayFields as readonly Json[] | undefined,
        ]
          .flatMap((all) => all ?? [])
          .find((figure) => figure.fieldId === fieldId)?.label ??
        fieldId,
    );
  // BATCH-254: two printed fields with one name are told apart by the record
  // type they are on, so "exactly these fields" says which.
  // Two on one record type are told apart by the end of the field's own ID.
  // PAPERS-LINKED-1: the stage a paper prints beside a linked record is a field
  // nobody named, so a link says of which records it is.
  const stageLabel = (definition: DiffDefinition, fieldId: string) => {
    const machine = definition.stateMachines?.find(
      (one) => (one.stateField as Json | undefined)?.fieldId === fieldId,
    );
    return machine
      ? `Stage of ${entityLabel(definition, String((machine.entity as Json).targetId))}`
      : undefined;
  };
  const printedLabels = (
    definition: DiffDefinition,
    ids: readonly string[],
    /** PAPER-NAMES-1: a paper says whose name it prints. */
    paper?: Parameters<typeof linkedLabelOf>[0],
  ) => {
    const apart = (names: readonly string[], more: (id: string) => string) =>
      names.map((name, at) =>
        names.filter((other) => other === name).length > 1
          ? `${name} (${more(ids[at]!)})`
          : name,
      );
    const typed = apart(
      ids.map(
        (id) =>
          (paper && linkedLabelOf(paper, id)) ??
          stageLabel(definition, id) ??
          fieldLabel(definition, id),
      ),
      (id) => {
        const owner = definition.fields.find((field) => field.fieldId === id)
          ?.entity as Json | undefined;
        return owner ? entityLabel(definition, String(owner.targetId)) : id;
      },
    );
    return apart(typed, (id) => id.split('.').at(-1)!);
  };
  // INVENTORY-FOR-CUSTOM-APPS-1: an entered unit and its stock conversion.
  type Entered = {
    entityId: string;
    fieldId: string;
    enteredFieldId: string;
    enteredCodeId: string;
    baseCodeId: string;
    unit: { entityId: string };
    conversion: { entityId: string };
    price?: { enteredFieldId: string; fieldId: string };
  };
  const enteredOf = (definition: DiffDefinition) =>
    ((definition as { quantityEntries?: readonly Entered[] }).quantityEntries ??
      []) as readonly Entered[];
  for (const e of enteredOf(to)) {
    if (
      enteredOf(from).some((old) => JSON.stringify(old) === JSON.stringify(e))
    )
      continue;
    const label = (id: string) => '“' + fieldLabel(to, id) + '”';
    lines.push(
      `Each ${entityLabel(to, e.entityId)} line is entered as ${label(e.enteredFieldId)} in ${label(e.enteredCodeId)}${e.price ? ` at ${label(e.price.enteredFieldId)} per that unit` : ''}. On save the matching ${entityLabel(to, e.conversion.entityId)} writes ${label(e.fieldId)} in ${label(e.baseCodeId)}, the item's own stock unit${e.price ? `, and ${label(e.price.fieldId)} per stock unit` : ''}. A quantity that does not convert exactly${e.price ? ` or a cost that would change the line value is refused; kept at fewer places (two, say), ${label(e.price.fieldId)} refuses any price that does not divide evenly by the conversion` : ' is refused'}. Units are kept in the ${entityLabel(to, e.unit.entityId)} list and conversions in the ${entityLabel(to, e.conversion.entityId)} list${e.price ? '; changing the unit needs a new price per that unit, and changing the item needs a new price' : ''}.`,
    );
  }
  const relationLabel = (definition: DiffDefinition, relationId: string) =>
    String(
      definition.relations?.find((r) => r.relationId === relationId)?.label ??
        relationId,
    );
  // Describe the compiled quantities and dependencies, never the draft.
  // An owner label can itself contain “ plus ” or “ minus ”. Double the
  // delimiters so one name cannot read as several contributing records.
  const progressLinks = to.progressLinks ?? [];
  const progressLabel = progressLinks.length ? relationLabels(to) : String;
  const transitionLabel = (id: unknown) =>
    String(
      to.stateMachines
        ?.flatMap((machine) => (machine.transitions ?? []) as Json[])
        .find((t) => t.transitionId === id)?.label ?? id,
    );
  for (const link of progressLinks) {
    if (from.progressLinks?.some((l) => l.id === link.id)) continue;
    const measure = to.progressMeasures?.find((m) => m.id === link.measureId);
    if (!measure) continue;
    const source = to.relations?.find(
      (r) => r.relationId === measure.sourceParentRelation,
    );
    const sourceName = entityLabel(
      to,
      String((source?.targetEntity as Json).targetId),
    );
    const cap = measure.cap as Json;
    const contributor = (ids: unknown[]) =>
      ids
        .map((id) =>
          entityLabel(
            to,
            String(progressLinks.find((l) => l.id === id)?.targetHeaderType),
          ),
        )
        .map(quoteProgress)
        .join(' plus ');
    const amount =
      cap.kind === 'storedField'
        ? 'the source field ' +
          quoteProgress(fieldLabel(to, String(cap.fieldId)))
        : 'the net quantity from ' +
          contributor(cap.linkIds as unknown[]) +
          (cap.reduceLinkIds
            ? ' minus ' + contributor(cap.reduceLinkIds as unknown[])
            : '');
    const rule =
      link.kind === 'reduce'
        ? 'reduces the quantity counted by ' +
          contributor(
            progressLinks
              .filter((l) => l.measureId === link.measureId && !l.kind)
              .map((l) => l.id),
          )
        : 'counts against ' + amount;
    const via = progressLabel(String(link.sourceRelation));
    const sourceLines = entityLabel(to, String(measure.sourceLineType));
    const countedLines = entityLabel(to, String(link.targetLineType));
    const sourceUnit = fieldLabel(to, String(measure.unitField));
    lines.push(
      `On ${quoteProgress(entityLabel(to, String(link.targetHeaderType)))}, ${quoteProgress(transitionLabel(link.applyTransition))} ${rule}. Each ${quoteProgress(countedLines)} line uses ${quoteProgress(via)} to choose a ${quoteProgress(sourceName)} line in ${quoteProgress(sourceLines)}. It counts ${quoteProgress(fieldLabel(to, String(link.quantityField)))} when ${quoteProgress(fieldLabel(to, String(link.unitField)))} matches the source ${quoteProgress(sourceUnit)}. ${quoteProgress(transitionLabel(link.undoTransition))} reverses that change. Only the initial state allows edits, archiving or restoring.`,
    );
  }
  for (const op of to.operations ?? []) {
    const b = op.documentPosting as Json | undefined;
    const link = b?.costObject as Json | undefined;
    if (!link) continue;
    const prior = from.operations?.find((o) => o.operationId === op.operationId)
      ?.documentPosting as Json | undefined;
    if (JSON.stringify(prior?.costObject) === JSON.stringify(link)) continue;
    const relation = to.relations?.find(
      (r) => r.relationId === link.relationId,
    );
    const target = (relation?.targetEntity as Json | undefined)?.targetId;
    lines.push(
      `Attribute ${entityLabel(to, String((b!.header as Json).entity))} expenses and income to ${entityLabel(to, String(target))}, selected ${link.scope === 'line' ? 'on each line' : 'on the journal header'}.`,
    );
  }
  // COST-MANY-1: a type that collects costs without a journal naming it.
  const named = new Set(
    (to.operations ?? []).flatMap((op) => {
      const link = (op.documentPosting as Json | undefined)?.costObject as
        Json | undefined;
      const relation = to.relations?.find(
        (r) => r.relationId === link?.relationId,
      );
      return link
        ? [String((relation?.targetEntity as Json | undefined)?.targetId)]
        : [];
    }),
  );
  for (const { entityId } of to.costObjects ?? [])
    if (
      !named.has(String(entityId)) &&
      !from.costObjects?.some((old) => old.entityId === entityId)
    )
      lines.push(
        `Each ${entityLabel(to, String(entityId))} record can collect costs and shows its own profit and loss. No cost already posted to another record moves.`,
      );
  lines.push(...resultMarkSentences(from, to));
  for (const { id, openItemEntityId, counterRole } of to.openItemPostings ?? [])
    if (
      counterRole.lineAccountFieldId &&
      !from.openItemPostings?.find((old) => old.id === id)?.counterRole
        .lineAccountFieldId
    )
      lines.push(
        `Each line of ${entityLabel(to, openItemEntityId)} can say in "${fieldLabel(to, counterRole.lineAccountFieldId)}" which account it goes to, by the account's number: one that is in use, of the kind the line posts to (${counterRole.allowedRoleIds.map(postingRoleLabel).join(', ')}), in the document's own company. A line that says none goes where it went until now; where the company has several such accounts and none chosen for the kind, the document is not issued before the line says one. Who may issue it reads the numbers and names of these accounts. Documents issued already keep their entries.`,
      );
  for (const rule of to.openItemPostings ?? []) {
    if (from.openItemPostings?.some((old) => old.id === rule.id)) continue;
    const roles = rule.counterRole;
    if (
      roles.stockLines &&
      roles.defaultRoleId === 'northstar.ledger:role.expense' &&
      !roles.lineRoleFieldId
    ) {
      const label = relationLabels(to);
      const stock = roles.stockLines;
      if (rule.receiptComparison) {
        const comparison = rule.receiptComparison;
        lines.push(
          'arrivalAccountRelationId' in comparison
            ? `${entityLabel(to, rule.openItemEntityId)} is compared with its arrival alone, by the arrival's supplier link "${label(comparison.arrivalAccountRelationId)}": supplier, product, unit and currency have to be the arrival's, and the price the goods came in at stands in for an ordered one. There is no order to compare with.`
            : 'Compare the original request using supplier link "' +
                label(comparison.orderAccountRelationId) +
                '" and unit price "' +
                fieldLabel(to, comparison.orderUnitPriceFieldId) +
                '". This comparison does not approve a match.',
        );
      }
      lines.push(
        `${entityLabel(to, rule.openItemEntityId)} uses "${label(stock.itemFieldId)}" for the product, "${label(stock.receiptLink)}" for the receipt and "${fieldLabel(to, stock.quantityFieldId)}" for the quantity.`,
        'The default account is Expense. Companies using stock accounting cannot post stock lines to Expense.',
      );
      continue;
    }
    const goods = to.openItems?.find(
      (i) => i.entityId === rule.openItemEntityId,
    )?.returned;
    if (goods) {
      lines.push(
        `${entityLabel(to, rule.openItemEntityId)} credits goods that went back after the supplier billed them. Each credit names one return through "${relationLabel(to, goods.returnRelationId)}", each line one of its lines and a "${fieldLabel(to, goods.quantityFieldId)}", never more than went back. Issuing it debits payables with the amount credited and clears what the goods were booked at; what is between them goes to Price difference. No other document can use that account.`,
      );
      continue;
    }
    // CREDIT-LINE-ACCOUNT-1: said where its lines may go to several accounts,
    // or take back a supplier's bill; any other text stays as it was approved.
    const taken = to.openItems?.find(
      (i) => i.entityId === rule.openItemEntityId,
    );
    const billed =
      taken?.credits &&
      (
        to.relations?.find(
          (r) => r.relationId === taken.credits!.invoiceRelationId,
        )?.targetEntity as { readonly targetId: string } | undefined
      )?.targetId;
    if (
      billed &&
      (taken.direction === 'payable' ||
        to.openItemPostings?.some(
          (one) =>
            one.openItemEntityId === billed && one.counterRole.lineRoleFieldId,
        ))
    ) {
      lines.push(
        `Each line of ${entityLabel(to, rule.openItemEntityId)} lowers the account that the ${entityLabel(to, billed)} line it takes back was billed to, as the books hold it, never more than was billed.`,
      );
      continue;
    }
    const other = roles.allowedRoleIds
      .filter((r) => r !== roles.defaultRoleId)
      .map(postingRoleLabel);
    lines.push(
      `${entityLabel(to, rule.openItemEntityId)} posts to ${postingRoleLabel(roles.defaultRoleId)}.${roles.lineRoleFieldId ? ' Each line chooses its role and may instead use ' + other.join(', ') + '.' : ' Every amount uses this role.'}`,
    );
    // BILL-CONTROL-1: money paid before the bill; whose decision the account is.
    if (paidAheadTypes(to as never).has(rule.openItemEntityId))
      lines.push(
        `${entityLabel(to, rule.openItemEntityId)} keeps money paid to a supplier before the bill on the company's ${postingRoleLabel(roles.defaultRoleId)} account until it is used on a bill or comes back. ${PAID_AHEAD_ACCOUNT}`,
      );
    const recognition = roles.recognition;
    if (recognition?.holdingRoleId)
      lines.push(
        `A line with "${fieldLabel(to, recognition.startFieldId!)}" and "${fieldLabel(to, recognition.periodsFieldId!)}" set is a cost paid ahead. Issuing the bill puts it on the company's ${postingRoleLabel(recognition.holdingRoleId)} account, not on the cost account. From the last day of each month one equal share moves to the cost account. Where the amount does not divide evenly, some shares are one cent more than others; together they are the exact amount.`,
        `Nobody books a share by itself: a person who may "Recognize revenue" presses ${buttonNamed('recognizeOverTime')}, reads the prepared entry and says yes. ${whereButton('recognizeOverTime')} The same person can end a cost early, which books all that is left at once. The books do not close while a share is due, and a bill with booked shares is not voided until they are taken back.`,
      );
    else if (recognition?.startFieldId)
      lines.push(
        `A line with "${fieldLabel(to, recognition.startFieldId)}" set posts to Deferred revenue and moves to its role day by day, booked month by month ${recognition.endFieldId ? 'through "' + fieldLabel(to, recognition.endFieldId) + '"' : 'over "' + fieldLabel(to, recognition.periodsFieldId!) + '" months'}, when a person with "Recognize revenue" confirms each run of ${buttonNamed('recognizeOverTime')}. ${whereButton('recognizeOverTime')} Close refuses while recognition is due.`,
      );
    else if (recognition?.creditsRelationId)
      lines.push(
        `A credit note whose "${relationLabel(to, recognition.creditsRelationId)}" names a deferred invoice reduces that invoice's revenue still to be recognized, spread over its remaining months, at the next recognition run.`,
      );
  }
  // POSTING-RULES-1: the approver reads every leg (side, role, amount) and
  // both steps before a money rule goes live; a cash role has its own line.
  for (const rule of to.postingRules ?? []) {
    const prior = from.postingRules?.find((old) => old.ruleId === rule.ruleId);
    if (prior && JSON.stringify(prior) === JSON.stringify(rule)) continue;
    const type = entityLabel(to, rule.sourceTypeId);
    if (rule.retired) {
      lines.push(
        `Ends the posting rule of ${type}: “${transitionLabel(rule.postStepId)}” no longer posts.${rule.reverseStepId ? ` “${transitionLabel(rule.reverseStepId)}” still reverses what it posted.` : ''}`,
      );
      continue;
    }
    const legs = postingRuleLegRows(rule.legs, (id) => fieldLabel(to, id));
    // POSTING-RULES-3: the same sentence the Customize form previews.
    lines.push(
      postingRuleSentence(
        {
          postStep: transitionLabel(rule.postStepId),
          reverseStep:
            rule.reverseStepId === undefined
              ? undefined
              : transitionLabel(rule.reverseStepId),
          legs: rule.legs,
        },
        (id) =>
          to.relations?.some((r) => r.relationId === id)
            ? relationLabel(to, id)
            : fieldLabel(to, id),
      ),
    );
    lines.push(
      ...(rule.switchedOn === 'later' && prior?.switchedOn !== 'later'
        ? [POSTING_RULE_SWITCHES_ON_SENTENCE]
        : []),
      postingRuleAccountsSentence(),
      `${prior ? 'Replaces the posting rule of' : 'Posts'} ${type} to the books on “${transitionLabel(rule.postStepId)}”, dated by “${fieldLabel(to, rule.dateFieldId)}”:`,
      ...legs.rows.map((row) => `  ${row.side} ${row.role}: ${row.amount}`),
      rule.reverseStepId
        ? `“${transitionLabel(rule.reverseStepId)}” posts the exact mirror of what it posted, dated as the original (refused while that period is closed).`
        : 'No step reverses it.',
      // Orchestrator ruling 2: the approver hears that a posted record is locked.
      rule.reverseStepId
        ? `While posted, a ${type} cannot be changed where the rule reads it, archived, or moved by any step but “${transitionLabel(rule.reverseStepId)}”.`
        : `Once posted, a ${type} cannot be changed where the rule reads it, archived, or moved by any step.`,
      // Orchestrator ruling (third round): the lock starts at the post step
      // even when nothing was posted.
      `A ${type} that has taken “${transitionLabel(rule.postStepId)}” is held this way even when it posted nothing.`,
      ...(legs.cashNotice ? [legs.cashNotice] : []),
    );
  }
  for (const rule of from.openItemPostings ?? [])
    if (!to.openItemPostings?.some((next) => next.id === rule.id))
      lines.push(
        `Retires the posting to ${postingRoleLabel(rule.counterRole.defaultRoleId)} for ${entityLabel(from, rule.openItemEntityId)}.`,
      );
  const bookingRules = (definition: DiffDefinition) => {
    const rules = new Map<
      string,
      { terms: string; added: string; removed: string }
    >();
    for (const op of definition.operations ?? []) {
      if (op.lifecycle === 'retired') continue;
      const b = op.booking as BookingOperationBinding | undefined;
      if (!b) continue;
      const resource = entityLabel(definition, b.resourceEntity);
      // UNIT-DOWN-1: a unit's own block, or a class member's (G4); the field
      // may be a lifecycle state (G1), whose values are the machine's states.
      const carried = [
        ...(b.resourceBlocks
          ? [[b.resourceEntity, b.resourceBlocks] as const]
          : []),
        ...(b.bindingVersion === 'booking.class/v1' && b.memberBlocks
          ? [[b.memberEntity, b.memberBlocks] as const]
          : []),
      ];
      for (const [entity, declared] of carried) {
        const blocks: BookingResourceBlocksTerms = declared;
        const { fieldId, values } = blocks;
        const field = definition.fields.find((f) => f.fieldId === fieldId);
        const machine = (
          definition as { stateMachines?: readonly Json[] }
        ).stateMachines?.find(
          (m) => lifecycleStateField(String(m.machineId)) === fieldId,
        );
        const options = machine
          ? (machine.states as { stateId: string; label: string }[]).map(
              (state) => ({ optionId: state.stateId, label: state.label }),
            )
          : (
              field?.fieldType as
                { options?: { optionId: string; label: string }[] } | undefined
            )?.options;
        const labels = values
          .map(
            (v) =>
              '“' + (options?.find((o) => o.optionId === v)?.label ?? v) + '”',
          )
          .join(' or ');
        const name = entityLabel(definition, entity);
        const later = blocks.later
          ?.map(
            (v) =>
              '“' + (options?.find((o) => o.optionId === v)?.label ?? v) + '”',
          )
          .join(' or ');
        const laterWords = later
          ? ` While it is ${later}, it can still be booked for hours that begin later: whoever books is told that it is ${later} now, and it is not handed over or exchanged for until that ends.`
          : '';
        rules.set('block/' + entity, {
          terms: canonicalize(blocks),
          added: machine
            ? `Blocks new bookings of “${name}” while it is ${labels}. Each move is confirmed by a person; moving it on makes it bookable again.${laterWords}`
            : `Blocks new bookings of “${name}” while “${fieldLabel(definition, fieldId)}” is ${labels}.${laterWords}`,
          removed: `Removes the status block on “${name}”. Existing bookings keep their commands.`,
        });
      }
      if (b.resourceEligibility) {
        const c = b.resourceEligibility;
        const holder = definition.fields.find((f) => f.fieldId === c.fieldId)
          ?.entity as Json | undefined;
        const candidate = holder
          ? 'a “' +
            entityLabel(definition, String(holder.targetId)) +
            '” record'
          : 'the candidate';
        const relation =
          c.source === 'related'
            ? definition.relations?.find((r) => r.relationId === c.relationId)
            : undefined;
        const path = relation
          ? ' through “' + String(relation.label ?? relation.relationId) + '”'
          : '';
        const work = c.workFields
          .map((f) => '“' + fieldLabel(definition, f) + '”')
          .join(' or ');
        const scope = `“${entityLabel(definition, b.ownerEntity)}” booking “${resource}” (${b.slotId})`;
        rules.set(
          'eligibility/' +
            b.ownerEntity +
            '/' +
            b.resourceEntity +
            '/' +
            b.slotId,
          {
            terms: canonicalize(c),
            added: `${c.required ? 'Requires' : 'Suggests'} a match for ${scope} when “${fieldLabel(definition, c.fieldId)}” on ${candidate}${path} equals ${work} on the work record. ${c.required ? 'When all selected work values are blank, no candidate is eligible.' : 'Named bookings remain available without a match.'}`,
            removed: `Removes the eligibility condition for ${scope}. Existing bookings keep their commands.`,
          },
        );
      }
    }
    return rules;
  };
  const oldRules = bookingRules(from),
    newRules = bookingRules(to);
  for (const [key, rule] of newRules)
    if (oldRules.get(key)?.terms !== rule.terms) lines.push(rule.added);
  for (const [key, rule] of oldRules)
    if (!newRules.has(key)) lines.push(rule.removed);
  // RESOURCE-ALLOCATION-1 (review fix): working hours, days off, capacity
  // and overbooking of a named resource, added, changed or retired.
  lines.push(...resourcePlanChangeSentences(from, to));
  for (const tax of to.documentTaxes ?? []) {
    const name = (fieldId: string) => `“${fieldLabel(to, fieldId)}”`;
    const before = from.documentTaxes?.find((t) => t.entityId === tax.entityId);
    if (before) {
      if (before.printedTaxLimitMinor !== tax.printedTaxLimitMinor)
        lines.push(
          `Changes how far a printed tax on “${entityLabel(to, tax.entityId)}” may differ from the platform's figure: ${before.printedTaxLimitMinor === undefined ? 'until now it could not be typed' : `until now ${String(before.printedTaxLimitMinor)} cents`}, now at most ${String(tax.printedTaxLimitMinor)} cents. The figure typed in ${name(tax.printedTaxFieldId!)} is then owed and claimed.`,
        );
      continue;
    }
    // SALES-TAX-T3A: a credit of invoice lines gives back what they bore.
    if (
      tax.lineTaxCodeFieldId === undefined &&
      to.openItems?.some((i) => i.entityId === tax.entityId && i.returned)
    ) {
      lines.push(
        `Adds tax to “${entityLabel(to, tax.entityId)}”: a credit for goods sent back gives back the tax the bill of those goods was issued with, at the rates stored with that bill, and all credits together never more than the bill's tax. The platform writes ${name(tax.taxTotalFieldId)} at issue; nobody enters it. A bill issued before this change has no tax, so its credit gives none back.`,
      );
      continue;
    }
    if (tax.lineTaxCodeFieldId === undefined) {
      lines.push(
        `Adds tax to “${entityLabel(to, tax.entityId)}”: a credit gives back the tax the invoice it names was issued with, at the rates stored with that invoice, and all credits together never more than the invoice's tax. The platform writes ${name(tax.taxTotalFieldId)} at issue; nobody enters it. An invoice issued before this change has no tax, so its credit gives none back.`,
      );
      continue;
    }
    lines.push(
      `Adds tax to “${entityLabel(to, tax.entityId)}”: each line names its tax code in ${name(tax.lineTaxCodeFieldId)}; at issue the platform assesses tax from the tax catalog and writes ${name(tax.taxTotalFieldId)}, which nobody enters. A line without a tax code stops the issue, by name. What is issued already stays as it is; open drafts ask for a code.${tax.taxPointFieldId ? ` The tax point is ${name(tax.taxPointFieldId)}, else the document date.` : ' The tax point is the document date.'}${tax.lineExemptionReasonFieldId && tax.lineExemptComponentsFieldId ? ` A line may be exempt, with ${name(tax.lineExemptionReasonFieldId)} and ${name(tax.lineExemptComponentsFieldId)}.` : ''}${tax.printedTaxFieldId === undefined ? '' : ` In ${name(tax.printedTaxFieldId)} a person may type each tax as the supplier's paper prints it; that figure is then owed and claimed, when it differs from the platform's by at most ${String(tax.printedTaxLimitMinor)} cents, and a larger difference is refused.`}`,
    );
  }
  // SALES-TAX-T4A: a document whose lines the company's own rules answer for.
  for (const tax of to.documentTaxes ?? []) {
    if (
      !tax.rules ||
      from.documentTaxes?.some((t) => t.entityId === tax.entityId && t.rules)
    )
      continue;
    lines.push(
      taxRulesSentence(
        {
          field: (id) => fieldLabel(to, id),
          entity: (id) => entityLabel(to, id),
        },
        tax.entityId,
        tax.rules,
      ),
    );
  }
  // SALES-TAX-T3A: the tax code of a charge or button that was there before.
  const codesBefore = new Map(
    taxLineCodes(from, to).map(({ maker, code }) => [maker, code]),
  );
  for (const { maker, label, code, kind, type } of taxLineCodes(to, to))
    if (codesBefore.has(maker) && code && codesBefore.get(maker) !== code)
      lines.push(
        kind !== undefined
          ? `${label} drafts its lines on “${entityLabel(to, type)}” as “${kind}”, and the company's tax rules name the code${codesBefore.get(maker) === undefined ? '' : `, instead of always ${codesBefore.get(maker)!}`}. What it drafted before follows when it is pressed again; an issued line keeps what it has.`
          : `${label} drafts its lines on “${entityLabel(to, type)}” with tax code ${code}. What it drafted before takes the code when it is pressed again; an issued line keeps what it has.`,
      );
  for (const match of to.documentMatches ?? []) {
    if (from.documentMatches?.some((m) => m.entityId === match.entityId))
      continue;
    lines.push(
      `Checks each line of “${entityLabel(to, match.entityId)}” against its order line${match.delivery ? ' and its delivery' : ''} to the cent, expecting ${match.priceBasis === 'order' ? "the order's net price" : "the delivery's unit cost, else the order's net price"}; a difference beyond the owner's tolerance holds the document until someone allowed approves it.`,
    );
  }
  // X5-DOCGEN: a button that raises one record from another.
  for (const generation of to.documentGenerations ?? []) {
    const before = from.documentGenerations?.find(
      (g) => g.operationId === generation.operationId,
    );
    if (before) {
      lines.push(
        ...changedWordsSentences(to, before, generation),
        ...changedDraftName(from, to, before, generation),
        ...changedReadySentences(to, before, generation),
        ...changedBillDay(before, generation),
        ...changedConditionSentences(to, before, generation),
        ...changedAnswerSentences(from.fields, to.fields, before, generation),
        ...changedFilesSentences(to, before, generation),
        ...(JSON.stringify(before.rules ?? null) ===
        JSON.stringify(generation.rules ?? null)
          ? []
          : billRulesSentences(to, generation)),
      );
      // RECORD-FOLLOWS-2: a live button that writes a choice from now on.
      const now = buttonMarkWords(to, generation);
      if (now && now !== buttonMarkWords(from, before))
        lines.push(
          `“${generation.label}”: ${now} Records it made before keep what they have. Where a record follows by this button, only what the button made follows from now on, not one typed by hand.`,
        );
      continue;
    }
    lines.push(
      documentGenerationSentence(to, generation),
      ...changedFilesSentences(to, undefined, generation),
    );
  }
  lines.push(...laterAmountSentences(from, to));
  // BUILDER-EXISTING-1: the same for records of a type already in use.
  lines.push(...existingRecordSentences(from, to));
  // BILL-LINES-STAGE-1: in which stages it is billed, when no one chose them.
  lines.push(...billStageChanges(from, to));
  const activeTemplates = (definition: DiffDefinition) =>
    new Map(
      (definition.documentTemplatePointers ?? []).flatMap(
        ({ templateId, activeRevisionId }) => {
          const revision = definition.documentTemplateRevisions?.find(
            ({ revisionId }) => revisionId === activeRevisionId,
          );
          return revision ? [[templateId, revision] as const] : [];
        },
      ),
    );
  for (const form of to.surfaces) {
    const binding = form.recordTemplateBinding as
      RecordTemplateBinding | undefined;
    const old = from.surfaces.find((s) => s.surfaceId === form.surfaceId)
      ?.recordTemplateBinding as typeof binding;
    if (!binding || binding.revisionId === old?.revisionId) continue;
    const { body } = binding;
    const label = (id: string) =>
      String(
        [...to.fields, ...(to.relations ?? [])].find(
          (f) => f.fieldId === id || f.relationId === id,
        )?.label ?? id,
      );
    const selector =
      body.context.kind === 'choice'
        ? label(body.context.fieldId)
        : body.context.kind === 'link'
          ? label(body.context.relationId)
          : 'entire record type';
    lines.push(
      binding.status === 'retired'
        ? 'Retires the record template binding on ' +
            entityLabel(to, body.entityId) +
            '.'
        : 'Enables ' +
            (body.required ? 'required' : 'optional') +
            ' templates on ' +
            entityLabel(to, body.entityId) +
            ' by ' +
            selector +
            '. Uses ' +
            body.columns
              .map(
                (c) =>
                  label(c.fieldId) +
                  (c.audienceValues
                    ? ' (defaults limited to ' +
                      c.audienceValues.join(', ') +
                      ')'
                    : c.copyEligible
                      ? ' (copy permitted)'
                      : ' (answer only)'),
              )
              .join(', ') +
            '.',
    );
  }
  for (const link of to.customerLinks ?? []) {
    if (
      from.customerLinks?.some(
        (prior) => canonicalize(prior) === canonicalize(link),
      )
    )
      continue;
    if (link.purpose.kind === 'submitFiles') {
      lines.push(
        'Adds “' +
          link.label +
          '” to ' +
          entityLabel(to, link.entityId) +
          '. A person with the right can ask the verified contact on ' +
          link.contactRelationId +
          ' to upload ' +
          link.purpose.categoryIds.join(', ') +
          ' to ' +
          link.purpose.fieldId +
          ' for up to ' +
          link.maximumLifetimeHours +
          ' hours.',
        'Each upload is scanned before it is published on the Record with its submitter.',
        customerLinkAccess(link.label, []),
      );
      continue;
    }
    const purpose = link.purpose;
    const publication = to.documentTemplateRevisions?.find(
      (r) => r.revisionId === purpose.revisionId,
    );
    lines.push(
      'Adds “' +
        link.label +
        '” to ' +
        entityLabel(to, link.entityId) +
        '. A person with the right can issue the published ' +
        (publication?.label ?? purpose.revisionId) +
        ' to the verified contact on ' +
        link.contactRelationId +
        ' for up to ' +
        (link.readableDays !== undefined
          ? counted(link.readableDays, 'day') + '.'
          : staysOpenForDays(link)
            ? String(link.maximumLifetimeHours / 24) + ' days.'
            : link.maximumLifetimeHours + ' hours.'),
      ...(link.readableDays !== undefined
        ? [linkReadWords({ ...link, readableDays: link.readableDays })]
        : staysOpenForDays(link)
          ? [LINK_DAYS_WORDS]
          : []),
      'The PDF shows the company name and ' +
        printedLabels(to, purpose.disclosedFieldIds, publication).join(', ') +
        '. The Record records each authorized read.',
      customerLinkAccess(
        link.label,
        printedLabels(to, purpose.disclosedFieldIds, publication),
      ),
    );
    // FAB-GAPS-2: a record with no line table is locked after a decision
    // the way a line-table record is: changed only while it is in its first
    // state. Say so before the owner accepts.
    if (purpose.kind === 'decide') {
      const hasLines = (to.relations ?? []).some(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          (r.targetEntity as Json | undefined)?.targetId === link.entityId,
      );
      const machine = (to.stateMachines ?? []).find(
        (m) => (m.entity as Json | undefined)?.targetId === link.entityId,
      );
      if (!hasLines && machine) {
        const initial = String((machine.initialState as Json).targetId);
        const first = (machine.states as Json[]).find(
          (state) => state.stateId === initial,
        );
        lines.push(
          entityLabel(to, link.entityId) +
            ' can then be changed only while ' +
            String(first?.label ?? initial) +
            '.',
        );
      }
    }
  }
  for (const link of from.customerLinks ?? [])
    if (!to.customerLinks?.some((c) => c.definitionId === link.definitionId))
      lines.push(
        'Retires “' +
          link.label +
          '” and stops access through outstanding invitations.',
      );
  const beforeTemplates = activeTemplates(from);
  const afterTemplates = activeTemplates(to);
  for (const [templateId, revision] of afterTemplates) {
    if (beforeTemplates.get(templateId)?.revisionId === revision.revisionId)
      continue;
    const { format } = revision;
    lines.push(
      `Selects revision ${revision.revisionId} of “${revision.label}” (${revision.documentKind}) on ${entityLabel(to, revision.entityId)}.`,
      `Prints on ${isLabelSize(format.pageSize) ? `labels of ${labelSizeWords(format.pageSize)}` : format.pageSize} using ${format.locale}, ${format.timeZone}, ${format.dateStyle} dates, ${format.currency} and ${format.numberGrouping ? 'grouped' : 'ungrouped'} numbers. ${revision.pageNumbers ? 'Shows page numbers.' : 'Omits page numbers.'}`,
      (revision.identityFieldId === null
        ? `Prints no document number. Reads through ${revision.headerQueryId}.`
        : `Prints “${fieldLabel(to, revision.identityFieldId)}” at the top as the document’s number. Reads issued identity ${revision.identityFieldId} through ${revision.headerQueryId}.`) +
        (revision.currencyFieldId
          ? ` Checks currency using ${revision.currencyFieldId}.`
          : ''),
    );
    if (isLabel(revision))
      lines.push(
        'A label is made each time somebody prints it, by whoever may make or preview papers and may open the record. It is not kept with the record, sent or signed.',
      );
    if (isRowPaper(revision))
      lines.push(
        'Papers by this layout are made by a report that names it, one for each of its rows, with the rights of the person who presses. They keep what stood there, are found on that report, and are not files of the record. They cannot be sent, signed or shown to a customer by a link.',
      );
    if (printsLinkedRecords(revision))
      lines.push(
        'Reads linked records with the rights of the person who makes the paper. What that person may not see is named to them first and left out only when they agree. A paper already made does not change when those records do. A customer can no longer sign or answer it once something printed or added up on it has changed. After the signature the linked records can still be changed, unless “What was agreed stays” is set for them. A paper with parts left out is for use inside the company: it cannot be sent or signed.',
      );
    if (printsLinkedNames(revision))
      lines.push(
        'Reads fields of linked records with the rights of the person who makes the paper. What that person may not see is named to them first and stays empty when they agree; that paper is for use inside the company. A paper already made, sent or signed keeps what stood there and never reads those records again. An issued invoice or bill prints them as they were when it was issued; every other paper as they are when it is made.',
      );
    /** PAPER-NAMES-1: whose field it is, link by link. */
    const printed = (place: {
      readonly label: string;
      readonly fieldId: string;
      readonly via?: PaperVia | undefined;
    }) => {
      const type = (relationId: string) =>
        entityLabel(
          to,
          String(
            (
              to.relations?.find((one) => one.relationId === relationId)
                ?.targetEntity as Json | undefined
            )?.targetId ?? relationId,
          ),
        );
      const links = (place.via ?? []).map(
        ({ relationId, queryId }) =>
          `${type(relationId)}, linked by ${relationId} and read through ${queryId}`,
      );
      return `“${place.label}” (${place.fieldId}${links.length ? ` of ${links.join('; then ')}` : ''})`;
    };
    /** PAPERS-GAPS-1: what an empty field does, where the company said. */
    const whenEmpty = ({
      label,
      empty,
    }: {
      readonly label: string;
      readonly empty?: 'leaveOut' | 'stop' | undefined;
    }) =>
      empty === 'leaveOut'
        ? ` The line “${label}” is left out when it is empty.`
        : empty === 'stop'
          ? ` No paper is made while “${label}” is empty.`
          : '';
    for (const block of revision.layout) {
      if (block.kind === 'table') {
        lines.push(
          `Shows table “${block.label}” from ${block.queryId} through ${block.parentRelationId}, using ${block.columns.map(printed).join(', ')}.` +
            (block.currencyFieldId
              ? ` Checks currency using ${block.currencyFieldId}.`
              : '') +
            (block.order
              ? ` Sorts its lines by ${printed(block.order)}, ${block.order.direction === 'ascending' ? 'lowest or earliest first' : 'highest or latest first'}.`
              : '') +
            block.columns.map(whenEmpty).join(''),
        );
      } else if (block.kind === 'field') {
        lines.push(
          (isLinkedPlace(block)
            ? `Shows ${printed(block)}, for ${revision.headerQueryId}.`
            : `Shows “${block.label}” from ${block.fieldId} through ${revision.headerQueryId}.`) +
            whenEmpty(block) +
            (block.words
              ? ` The amount is written in words, in ${AMOUNT_WORDS[block.words].label}.`
              : ''),
        );
      } else if (block.kind === 'row') {
        lines.push(
          `Shows the figures of the row by the names its report gives them, and what the report divides them by as a table “${block.label}”.`,
        );
      } else if (block.kind === 'company') {
        lines.push(
          `Shows “${block.label}”, the field “${fieldLabel(to, block.fieldId)}” (${block.fieldId}) of your company.`,
        );
      } else if (block.kind === 'worked') {
        lines.push(
          `Shows “${block.label}”, the figure “${fieldLabel(to, block.fieldId)}” (${block.fieldId}) that ${entityLabel(to, revision.entityId)} works out when it is read.`,
        );
      } else if (block.kind === 'linkedTable') {
        const typeOf = (queryId: string) =>
          entityLabel(
            to,
            String(
              (
                to.queries?.find((query) => query.queryId === queryId)
                  ?.sourceEntity as Json | undefined
              )?.targetId ?? queryId,
            ),
          );
        const stagesOfList = (queryId: string) =>
          paperStages(
            to,
            String(
              (
                to.queries?.find((query) => query.queryId === queryId)
                  ?.sourceEntity as Json | undefined
              )?.targetId ?? '',
            ),
          );
        const shown = ({
          queryId,
          columns,
          order,
          leaveOut,
        }: Pick<
          typeof block,
          'queryId' | 'columns' | 'order' | 'leaveOut'
        >) => {
          const stages = stagesOfList(queryId);
          const names = (leaveOut ?? []).map(
            (id) =>
              `“${stages?.states.find(({ stateId }) => stateId === id)?.label ?? id}”`,
          );
          return `${columns.map(printed).join(', ')}${order ? `, in order of “${fieldLabel(to, order.fieldId)}”${order.direction === 'descending' ? ', highest or latest first' : ''}` : ''}${
            names.length
              ? `, without those in stage ${names.join(' or ')}`
              : stages
                ? `, in every stage${stages.cancels ? ', cancelled ones too' : ''}, each with its stage beside it`
                : ''
          }`;
        };
        lines.push(
          `Shows table “${block.label}”: every record of ${typeOf(block.queryId)} that links here through ${block.relationId}, with ${shown(block)}.${block.sum ? ` Its last row adds up “${fieldLabel(to, block.sum.fieldId)}” as “${block.sum.label}”.` : ''}`,
          ...(block.lines
            ? [
                `Under each of them it shows ${typeOf(block.lines.queryId)} through ${block.lines.relationId}, with ${shown(block.lines)}.`,
              ]
            : []),
        );
      } else if (block.kind === 'code') {
        lines.push(
          `Shows the code of the record as ${block.draw === 'bars' ? 'bars' : 'a QR code'}: the newest one made here, else the newest one it came with. A record without a code gets no such paper.${block.draw === 'link' ? ' A phone that reads it opens your address with this code: a signed-in person sees the record, or the button you let such a scan start; anybody else sees the sign-in page and nothing of the record. Opening it changes nothing.' : ''}`,
        );
      } else {
        lines.push(`Shows ${block.kind} “${block.text}”.`);
      }
    }
  }
  lines.push(...partlySeenFigures(from, to));
  for (const [templateId, revision] of beforeTemplates) {
    if (!afterTemplates.has(templateId))
      lines.push(
        `Retires “${revision.label}” from PDF generation. Issued PDFs stay in retention.`,
      );
  }
  for (const workflow of to.workflows ?? []) {
    const previous = from.workflows?.find(
      ({ workflowId }) => workflowId === workflow.workflowId,
    );
    const rests = restsBecause(to, workflow, input.resting?.to);
    const rested = previous
      ? restsBecause(from, previous, input.resting?.from)
      : null;
    if (rests && rests !== rested)
      lines.push(workflowRestsLine(workflow.workflowId, rests));
    if (rested && !rests)
      lines.push(
        `The workflow “${workflow.workflowId}” no longer rests: it starts again.`,
      );
    if (
      previous?.bodyDigest === workflow.bodyDigest &&
      JSON.stringify(previous.grants) === JSON.stringify(workflow.grants) &&
      JSON.stringify(previous.trigger) === JSON.stringify(workflow.trigger) &&
      JSON.stringify(previous.wishes) === JSON.stringify(workflow.wishes)
    )
      continue;
    const operations = workflow.grants.operations.map((operationId) =>
      String(
        to.operations?.find(
          (operation) => operation.operationId === operationId,
        )?.label ?? operationId,
      ),
    );
    const summary = [
      `${previous ? 'Updates' : 'Adds'} workflow “${workflow.workflowId}”. ${workflowStartWords(workflow.trigger, to)}`,
      ...(operations.length
        ? [`Operations it may request: ${operations.join(', ')}.`]
        : []),
      ...(workflow.grants.queries.length
        ? [`Reads: ${workflow.grants.queries.join(', ')}.`]
        : []),
      ...(workflow.grants.reads?.length
        ? [
            `Reads what the system works out: ${(({ sources, figures }) =>
              workflow.grants.reads
                .map((id) =>
                  readName(
                    to,
                    id,
                    (sources.get(id) ?? figures.get(id))?.label ?? id,
                  ),
                )
                .join('; '))(engineCatalogue(to))}.`,
          ]
        : []),
      ...(workflow.grants.proposes?.length
        ? [
            `It may propose: ${workflow.grants.proposes
              .map((act) => actWords(act, to))
              .join(
                '; ',
              )}. It does none of these itself: each waits until a person who may do it reads it and says yes, unless an owner signed beforehand that it may.`,
          ]
        : []),
      ...(workflow.grants.states
        ? [
            statesWords(workflow.grants.states, (id) =>
              String(
                [
                  ...to.fields.map((one) => [one.fieldId, one.label]),
                  ...(to.operations ?? []).map((one) => [
                    one.operationId,
                    one.label,
                  ]),
                ].find(([key]) => key === id)?.[1] ?? id,
              ),
            ),
          ]
        : []),
      ...unshownFlowTypes(to, workflow).map((typeId) => {
        const label = String(
          to.entities.find(({ entityId }) => entityId === typeId)?.label ??
            typeId,
        );
        return `Nobody can answer yet what it asks about a “${label}”: add the part “Proposed by a workflow” and the buttons “Say yes” and “Say no” to its page in Customize.`;
      }),
    ];
    lines.push(summary.join(' '));
    // Each on a line of its own: nothing that its author wrote stands beside ours.
    for (const wish of workflow.wishes ?? [])
      lines.push(
        `The author of workflow “${workflow.workflowId}” would like it to do this by itself: ${actWords(wish.act, to)}. ${standingWishWords(
          wish,
          (id) => {
            const label = to.fields.find(
              ({ fieldId }) => fieldId === id,
            )?.label;
            if (label !== undefined) return String(label);
            const link = to.relations?.find(
              ({ relationId }) => relationId === id,
            );
            return (
              link &&
              `the link to ${entityLabel(to, String((link.targetEntity as { readonly targetId: string }).targetId))}`
            );
          },
        )}`,
        WISH_ALLOWS_NOTHING,
      );
  }
  for (const workflow of from.workflows ?? []) {
    if (
      !to.workflows?.some(
        ({ workflowId }) => workflowId === workflow.workflowId,
      )
    )
      lines.push(
        typeof workflow.trigger === 'string'
          ? `Removes workflow “${workflow.workflowId}” from future receipt events.`
          : `Removes workflow “${workflow.workflowId}”. Nothing starts it from now on.`,
      );
  }
  const queryLabels = companyQueryLabels(to, relationLabels(to));
  lines.push(
    ...logicBlockReviewLines(
      from.logicBlocks,
      to.logicBlocks,
      (id) => {
        const label: unknown =
          to.fields.find(({ fieldId }) => fieldId === id)?.label ??
          to.entities.find(({ entityId }) => entityId === id)?.label ??
          // CODE-READ-1: a query also names lists, links, choices and stages.
          queryLabels(id);
        return typeof label === 'string' ? label : undefined;
      },
      to,
    ),
    ...companyRuleReviewLines(from, to),
  );
  const sources = engineSourceIndex(to);
  for (const s of to.surfaces) {
    const measure = s.measure as MeasureRevision | undefined;
    if (
      measure &&
      (
        from.surfaces.find((old) => old.surfaceId === s.surfaceId)?.measure as
          MeasureRevision | undefined
      )?.revisionId !== measure.revisionId
    )
      lines.push(
        `${s.lifecycle === 'retired' ? 'Retires' : measure.status === 'approved' ? 'Approves' : 'Trials'} measure “${String(s.label)}” (${measure.measureId}, contract ${measure.contractDigest.slice(0, 12)}). ${describeV2(to, measure.body)} A trial confers nothing: reports bind only an approved measure, by ID and contract.`,
      );
    const report = s.report as ReportRevision | undefined;
    if (
      report &&
      (
        from.surfaces.find((old) => old.surfaceId === s.surfaceId)?.report as
          ReportRevision | undefined
      )?.revisionId !== report.revisionId
    ) {
      const { body } = report;
      if (body.version === SOURCE_REPORT_VERSION) {
        lines.push(
          `${s.lifecycle === 'retired' ? 'Retires' : 'Publishes'} report “${String(s.label)}”, beside the list “${String(to.surfaces.find((list) => list.surfaceId === body.source.listSurfaceId)?.label)}”. ${sourceReportWords(
            sources.of(body.engine.sourceId),
            body.engine,
            body.engine.beside && sources.of(body.engine.beside.sourceId),
          ).join(' ')}`,
        );
        continue;
      }
      if (body.version !== 'grouped-report/v1') {
        lines.push(
          `${s.lifecycle === 'retired' ? 'Retires' : 'Publishes'} report “${String(s.label)}”. ${describeV2(to, body)}`,
        );
        continue;
      }
      lines.push(
        `${s.lifecycle === 'retired' ? 'Retires' : 'Publishes'} report “${String(s.label)}”.${papersSentence(to, body)} One row per ${entityLabel(to, body.source.entityId)}. Groups: ${body.dimensions.map((d) => d.fieldId).join(', ')}. Measures: ${body.measures.map((m) => m.label + ' (' + m.operator.kind + ')').join(', ')}. Filters: ${body.filters.map((f) => f.fieldId).join(', ') || 'none'}. Outputs: ${outputWords(body)}. Requires the source read and read access to each selected operand. CSV requires export authority. Access path: tenant, environment, ${body.source.scope === 'company' ? 'company, ' : ''}${body.filters
          .filter((f) => f.kind === 'dateRange')
          .map((f) => f.fieldId + ', ')
          .join('')}record ID.`,
      );
    }
    const calendar = s.calendar as SurfaceCalendar | undefined;
    if (
      calendar &&
      (
        from.surfaces.find((old) => old.surfaceId === s.surfaceId)
          ?.calendar as typeof calendar
      )?.revisionId !== calendar.revisionId
    ) {
      const {
        axis,
        sources: [source],
        facts,
        entityId,
      } = calendar.body;
      const label = (id: string) => fieldLabel(to, id);
      const time =
        source.kind === 'pair'
          ? label(source.start.fieldId) +
            ' through ' +
            label(source.end.fieldId) +
            ' (' +
            (source.endConvention === 'exclusive'
              ? 'exclusive end'
              : 'inclusive final date') +
            ')'
          : label(source.fieldId);
      lines.push(
        `${s.lifecycle === 'retired' ? 'Retires' : 'Publishes'} read-only Calendar “${String(s.label)}” for ${entityLabel(to, entityId)}. Entries show ${time} on the ${axis.kind === 'iana' ? axis.zone : 'working company business calendar'} axis. Key facts: ${facts.map((f) => label(f.fieldId)).join(', ') || 'none'}.`,
      );
    }
    // X17-S4a §1.7: a resource-row calendar, in plain words.
    const rows = s.calendarResourceRows as
      { body: TimelineBody; revisionId: string } | undefined;
    const before = from.surfaces.find((old) => old.surfaceId === s.surfaceId)
      ?.calendarResourceRows as typeof rows;
    const related =
      rows?.body.sources[0]?.kind === 'relatedInterval'
        ? rows.body.sources[0]
        : undefined;
    // TIMELINE-VIEW-S1 §3.1: a timeline grouped by a link, in plain words.
    if (rows && related && before?.revisionId !== rows.revisionId) {
      const owner = entityLabel(to, rows.body.entityId);
      const name = String(s.label);
      const field = (id: string) =>
        String(to.fields?.find((f) => f.fieldId === id)?.label ?? id);
      const rowType = entityLabel(to, related.resourceEntityId);
      const linkName = timelineLinkLabel(
        to as never,
        rows.body.listSurfaceId,
        related.relationId,
        rowType,
      );
      const extra = timelineExtraWords(related, field, (relationId) =>
        timelineLinkLabel(
          to as never,
          rows.body.listSurfaceId,
          relationId,
          owner,
        ),
      );
      lines.push(
        s.lifecycle === 'retired'
          ? `Removes the timeline “${name}”. The ${owner} records stay.`
          : `${before ? 'Changes' : 'Adds'} the timeline “${name}” to ${owner}: one row per ${rowType}, by the link “${linkName}”, each ${owner} a bar from ${field(related.interval.start.fieldId)} to ${field(related.interval.end.fieldId)}${related.interval.endConvention === 'inclusiveCivil' ? ' (inclusive)' : ''}. Key facts: ${rows.body.facts.map((f) => field(f.fieldId)).join(', ') || 'none'}. ${extra ? extra + ' ' : ''}${timelineNotShown(linkName)} It adds no permissions; a person sees only the records they may already read.`,
      );
    } else if (
      rows?.body.sources[0]?.kind === 'plannedWork' &&
      before?.revisionId !== rows.revisionId
    ) {
      // SHOP-PLAN-1: every choice of a work plan, for the approver.
      const owner = entityLabel(to, rows.body.entityId);
      const name = String(s.label);
      if (s.lifecycle === 'retired')
        lines.push(
          `Removes the work plan “${name}”. The ${owner} records stay as they are.`,
        );
      else
        lines.push(
          `${before ? 'Changes' : 'Adds'} the work plan “${name}” of ${owner}.`,
          ...workPlanSentences(to as never, rows.body),
        );
    } else if (rows && before?.revisionId !== rows.revisionId) {
      const owner = entityLabel(to, rows.body.entityId);
      const name = String(s.label);
      if (s.lifecycle === 'retired')
        lines.push(
          `Removes the calendar “${name}”. Bookings, their history and the booking buttons stay.`,
        );
      else if (before) {
        for (const source of rows.body.sources)
          if (
            source.kind === 'bookingSlot' &&
            !before.body.sources.some(
              (o) => o.kind === 'bookingSlot' && o.slotId === source.slotId,
            )
          )
            lines.push(`Adds the row ${source.roleLabel} to “${name}”.`);
      } else {
        const resources = [
          ...new Set(
            rows.body.sources.map((r) => entityLabel(to, r.resourceEntityId)),
          ),
        ];
        const roles = rows.body.sources.flatMap((r) =>
          r.kind === 'bookingSlot' ? [r.roleLabel] : [],
        );
        lines.push(
          `Adds the calendar “${name}” to ${owner}: one row per ${resources.join(', ')} from the roles ${roles.join(', ')}, on the company's business calendar. Each bar shows the agreed hours.`,
        );
      }
      const has = (d: DiffDefinition, queryId: string) =>
        d.queries.some((q) => q.queryId === queryId);
      const detail = bookingDetailIds(rows.body.entityId).queryId;
      if (s.lifecycle !== 'retired' && !has(from, detail) && has(to, detail))
        lines.push(
          `Booking details use the existing permission See ${owner} bookings, which shows only the ${owner}'s name; without it a viewer sees only Busy time.`,
        );
      for (const r of rows.body.sources) {
        const w = bookingWindowIds(rows.body.entityId, r.resourceEntityId);
        if (
          s.lifecycle === 'retired' ||
          has(from, w.queryId) ||
          !has(to, w.queryId)
        )
          continue;
        if (
          lines.some((l) =>
            l.startsWith(
              'Adds a day list for ' +
                entityLabel(to, r.resourceEntityId) +
                ' on ' +
                owner,
            ),
          )
        )
          continue;
        const resource = entityLabel(to, r.resourceEntityId);
        lines.push(
          `Adds a day list for ${resource} on ${owner}, read under See ${resource} availability.`,
        );
      }
    }
    const board = s.board as SurfaceBoard | undefined;
    if (
      !board ||
      (
        from.surfaces.find((old) => old.surfaceId === s.surfaceId)
          ?.board as typeof board
      )?.revisionId === board.revisionId
    )
      continue;
    // Labels come from the release the approver is approving.
    const shown = boardPresentation(to as unknown as BoardSource, board.body);
    lines.push(
      `${s.lifecycle === 'retired' ? 'Retires' : 'Publishes'} Board “${String(s.label)}” for ${entityLabel(to, board.body.entityId)}. Stages are ${shown.stages.map((v) => v.label).join(', ')}. Available moves are ${shown.moves.map((v) => v.label).join(', ') || 'none'}. Card facts are ${shown.facts.map((f) => f.label).join(', ') || 'none'}.`,
    );
  }
  // SIGN-SLOT-CUSTOMIZE S1 (section 5.4): the approver approves words, so a
  // new or changed consent is shown in full, and a retire names its links.
  const quoted = (text: string) => `“${text}”`;
  for (const field of to.documentFields ?? []) {
    const prior = from.documentFields?.find(
      ({ fieldId }) => fieldId === field.fieldId,
    );
    if (prior?.type === 'signature' && field.type === 'signature') {
      if (field.lifecycle === 'retired' && prior.lifecycle !== 'retired') {
        const links = (from.customerLinks ?? []).filter(
          (link) =>
            link.purpose.kind === 'sign' &&
            link.purpose.fieldId === field.fieldId &&
            !to.customerLinks?.some(
              (c) => c.definitionId === link.definitionId,
            ),
        );
        lines.push(
          `Retires the signature slot “${field.label}” on ${entityLabel(to, field.entityId)}${links.length ? ` and the contact link${links.length > 1 ? 's' : ''} ${links.map((link) => `“${link.label}”`).join(', ')}` : ''}. Signatures already given stay on each record.`,
        );
      }
      if (prior.consent.revision !== field.consent.revision) {
        lines.push(
          `Changes the consent of the signature slot “${field.label}” on ${entityLabel(to, field.entityId)} from revision ${String(prior.consent.revision)} to revision ${String(field.consent.revision)}. Signatures already given keep revision ${String(prior.consent.revision)}.`,
          `Revision ${String(prior.consent.revision)} reads: ${quoted(prior.consent.text)}`,
          `Revision ${String(field.consent.revision)} reads: ${quoted(field.consent.text)}`,
        );
        // The signer sees the title and it is written into the receipt, and
        // L1 counts title and locale as wording (fix round 1 F3).
        if (prior.consent.title !== field.consent.title)
          lines.push(
            `Revision ${String(prior.consent.revision)} is titled ${quoted(prior.consent.title)}; revision ${String(field.consent.revision)} is titled ${quoted(field.consent.title)}.`,
          );
        if (prior.consent.locale !== field.consent.locale)
          lines.push(
            `Revision ${String(prior.consent.revision)} is in ${prior.consent.locale}; revision ${String(field.consent.revision)} is in ${field.consent.locale}.`,
          );
      }
      continue;
    }
    if (prior) continue;
    if (field.type === 'signature') {
      lines.push(
        `Adds the signature slot “${field.label}” to ${entityLabel(to, field.entityId)} with consent “${field.consent.title}” revision ${String(field.consent.revision)}.`,
        // Fix round 1 F1: the approver reads which link names the signer,
        // since two links can point at the same kind of contact.
        ...(field.signers ?? []).flatMap((signer) =>
          signer.party.relationId
            ? [
                `The contact in the link “${relationLinkLabel(to as never, signer.party.relationId)}” signs, shown as “${signer.label}”, and signs as “${signer.capacityLabel}”.`,
              ]
            : [],
        ),
        `The signer accepts: ${quoted(field.consent.text)}`,
        `After signing, the customer can download a signed receipt. ${RECEIPT_NAMES}`,
      );
      continue;
    }
    const names = field.allowedCategoryIds.map(
      (id) =>
        to.documentCategories?.find(({ categoryId }) => categoryId === id)
          ?.label ?? id,
    );
    lines.push(
      `Adds the files field “${field.label}” to ${entityLabel(to, field.entityId)}. Maximum ${field.maxCount}. ${field.required ? 'Required to complete a document task.' : 'Optional.'} ${names.length ? `Categories ${names.join(', ')}.` : 'Accepts uncategorized files.'}`,
    );
  }
  for (const field of from.documentFields ?? []) {
    if (!to.documentFields?.some(({ fieldId }) => fieldId === field.fieldId))
      lines.push(
        `Removes the ${field.type === 'signature' ? 'signature slot' : 'files field'} “${field.label}” from ${entityLabel(from, field.entityId)}. Its files stay in retention.`,
      );
  }
  const operandLabel = (
    operand: CalculatedDisplayField['expression']['left'],
  ) =>
    operand.kind === 'decimalLiteral'
      ? operand.value
      : String(
          to.fields.find(({ fieldId }) => fieldId === operand.fieldId)?.label ??
            operand.fieldId,
        );
  for (const field of to.calculatedDisplayFields ?? []) {
    if (
      from.calculatedDisplayFields?.some(
        ({ fieldId }) => fieldId === field.fieldId,
      )
    )
      continue;
    const { left, right, operator } = field.expression;
    const type = field.resultType;
    const sign = { add: '+', subtract: '−', multiply: '×' }[operator];
    const destinations = field.displaySinks.map(({ surfaceId }) =>
      String(
        to.surfaces.find((surface) => surface.surfaceId === surfaceId)?.label ??
          surfaceId,
      ),
    );
    lines.push(
      `Shows “${field.label}” on ${destinations.join(' and ')} as ${operandLabel(left)} ${sign} ${operandLabel(right)}. The exact value has up to ${type.precision} digits and ${type.scale} decimal places${type.currency ? ` in ${type.currency}` : ''}.`,
    );
  }
  for (const field of from.calculatedDisplayFields ?? []) {
    if (
      !to.calculatedDisplayFields?.some(
        ({ fieldId }) => fieldId === field.fieldId,
      )
    )
      lines.push(
        `Removes the calculated display field “${field.label}” from ${entityLabel(from, field.entityId)}.`,
      );
  }
  // X12: computed values, each named with the formula it is computed by.
  const valueLabel = (fieldId: string) =>
    String(
      to.fields.find((field) => field.fieldId === fieldId)?.label ??
        [...(to.rollups ?? []), ...(to.derivedTotals ?? [])].find(
          (entry) => entry.fieldId === fieldId,
        )?.label ??
        fieldId,
    );
  // UNIVERSAL-CALCULATIONS-2 (a): a read through a reference link names the
  // link and when it is read; a read through a line's parent is the header.
  const linkLabelOf = relationLabels(to);
  const linkedRead = (term: Json): string => {
    const relationId = String((term.relationIds as unknown[])[0]);
    const relation = (to.relations as readonly Json[] | undefined)?.find(
      (candidate) => candidate.relationId === relationId,
    );
    return relation?.ownership === 'reference'
      ? `the “${valueLabel(String(term.fieldId))}” of the linked ${linkLabelOf(relationId)} (read when this record is saved)`
      : `the header's “${valueLabel(String(term.fieldId))}”`;
  };
  // X7: a duration names its unit, ends and rounding; a shift its amount.
  const rounded = (term: Json): string =>
    `${
      {
        ceiling: 'rounded up',
        floor: 'rounded down',
        halfAwayFromZero: 'rounded half away from zero',
        halfEven: 'rounded half to even',
        awayFromZero: 'rounded up by size',
        towardZero: 'cut off',
      }[String(term.rounding) as 'ceiling']
    } to ${String(term.scale)} decimal places`;
  // UNIVERSAL-CALCULATIONS-1: an if/else names its condition in words.
  const comparisonWords = {
    equal: 'is',
    notEqual: 'is not',
    lessThan: 'is less than',
    lessThanOrEqual: 'is at most',
    greaterThan: 'is more than',
    greaterThanOrEqual: 'is at least',
  } as const;
  // FORMULAS-1: an option stands under its own name.
  const optionNames = new Map(
    to.fields.flatMap((field) =>
      (
        ((field.fieldType as Json | undefined)?.options ??
          []) as readonly Json[]
      ).map(
        (option) => [String(option.optionId), String(option.label)] as const,
      ),
    ),
  );
  const functionWords: Readonly<Record<string, string>> = {
    total: 'SUM',
    smallest: 'MIN',
    largest: 'MAX',
    mean: 'the average, the first divided by the second:',
    only: 'the one value of',
  };
  /** Whether a division is kept exact: always; not; right under a rounding;
   * or where it keeps all its places. */
  type Kept = boolean | 'under' | 'whole';
  /** A function, cases, a condition as a value, or something written. */
  const saidTerm = (term: Json, exact: Kept = false): string | null => {
    switch (term.kind) {
      case 'textLiteral':
        return `“${optionNames.get(String(term.value)) ?? String(term.value)}”`;
      case 'yesNoLiteral':
        return term.value === true ? 'yes' : 'no';
      case 'dateLiteral':
        return String(term.value);
      case 'test':
        return `(whether ${when(term.when as Json, 'whole')})`;
      case 'call':
        return `${functionWords[String(term.name)] ?? String(term.name).toUpperCase()}(${(term.args as Json[]).map((arg) => formula(arg, 'whole')).join(', ')})${
          // An average is exact; so is a root or a power that ends.
          term.scale === undefined ||
          term.name === 'average' ||
          term.name === 'mean'
            ? ''
            : `, to ${String(term.scale)} decimal places where it does not end`
        }`;
      case 'choose':
        return `(${(term.cases as Json[])
          .map(
            (one) =>
              `if ${when(one.when as Json, asks(term, exact))} then ${formula(one.then as Json, exact)}`,
          )
          .join(
            '; ',
          )}; otherwise ${term.else ? formula(term.else as Json, exact) : 'empty'}${term.emptyIs === 'no' ? '; an empty value answers no' : ''})`;
      default:
        return null;
    }
  };
  /** How what a condition compares is kept: exact in one typed from now on. */
  const asks = (term: Json, exact: Kept): Kept =>
    exact === 'whole' || term.emptyIs === 'no' ? 'whole' : false;
  const when = (condition: Json, exact: Kept = false): string =>
    condition.kind === 'not'
      ? `not (${when(condition.term as Json, exact)})`
      : condition.kind === 'yes'
        ? `${formula(condition.of as Json, exact)} is yes`
        : condition.kind === 'compare'
          ? `${formula(condition.left as Json, exact)} ${comparisonWords[String(condition.operator) as 'equal']} ${formula(condition.right as Json, exact)}`
          : `(${((condition.terms ?? []) as Json[])
              .map((one) => when(one, exact))
              .join(condition.kind === 'all' ? ' and ' : ' or ')})`;
  // Fix lane: a priced gross keeps its quotient exact (rounded once, with
  // the line), so the priced preview says so instead of a quotient rounding.
  // FORMULAS-1: under a rounding a deeper one is kept exact too (`deeper`).
  const deeper = (exact: Kept): Kept => (exact === 'under' ? 'whole' : exact);
  const formula = (term: Json, exact: Kept = false): string =>
    saidTerm(term, exact) ??
    (term.kind === 'least' || term.kind === 'greatest'
      ? `(the ${term.kind === 'least' ? 'smaller' : 'larger'} of ${formula(term.left as Json, exact)} and ${formula(term.right as Json, exact)})`
      : term.kind === 'round'
        ? `(${formula(roundedRoot(term.operand as Json), exact === true || 'under')}, ${rounded(term)})`
        : term.kind === 'conditional'
          ? `(if ${when(term.when as Json, asks(term, exact))} then ${formula(term.then as Json, exact)} otherwise ${formula(term.else as Json, exact)}; ${term.emptyIs === 'no' ? 'an empty value answers no' : 'empty while a compared value is empty'})`
          : term.kind === 'dayCount'
            ? `(the ${term.days === 'weekdays' ? 'weekdays (Monday to Friday)' : 'weekend days (Saturday and Sunday)'} from ${formula(term.from as Json)} up to ${formula(term.to as Json)})`
            : term.kind === 'calendarCount'
              ? `(${
                  {
                    months: 'the whole calendar months',
                    weeks: 'the whole weeks left after its whole months',
                    days: 'the days left after its whole months and weeks',
                  }[String(term.count) as 'months']
                } from ${formula(term.from as Json)} to ${formula(term.to as Json)}, a started day counting as a day (the same date twice is 0 days); empty when the second is before the first)`
              : formulaBase(term, exact));
  /** A root right under a rounding is worked out straight to its places. */
  const roundedRoot = (term: Json): Json =>
    term.kind === 'call' ? { ...term, scale: undefined } : term;
  const formulaBase = (term: Json, exact: Kept = false): string =>
    term.kind === 'field'
      ? `“${valueLabel(String(term.fieldId))}”`
      : // G16-LINKED-READS-S2: a number of the line's own header.
        term.kind === 'path'
        ? linkedRead(term)
        : term.kind === 'decimalLiteral'
          ? String(term.value)
          : term.kind === 'duration'
            ? `(the ${String(term.unit)} from ${formula(term.from as Json)} to ${formula(term.to as Json)}, ${rounded(term)}${term.unit === 'days' ? ', counted on the calendar' : ''})`
            : term.kind === 'shift'
              ? `(${formula(term.from as Json)} + ${formula(term.amount as Json)} ${term.unit === 'days' ? 'calendar days' : String(term.unit)})`
              : term.operator === 'divide'
                ? // FAB-GAPS-2: a quotient names its rounding and what an
                  // empty divisor does.
                  `(${formula(term.left as Json, deeper(exact))} ÷ ${formula(term.right as Json, deeper(exact))}, ${exact === true || (exact === 'whole' && term.scale === MAXIMUM_QUOTIENT_SCALE) ? 'kept exact' : rounded(term)}; empty when ${formula(term.right as Json, deeper(exact))} is zero)`
                : `(${formula(term.left as Json, deeper(exact))} ${
                    { add: '+', subtract: '−', multiply: '×' }[
                      String(term.operator) as 'add'
                    ]
                  } ${formula(term.right as Json, deeper(exact))})`;
  // G13: an aggregate names what it computes, over which records, and
  // exactly which of them it counts (the filter and the window).
  const relationOf = (relationId: string) =>
    ((to as { relations?: readonly Json[] }).relations ?? []).find(
      (relation) => relation.relationId === relationId,
    );
  const condition = (term: Json): string => {
    const operand = (value: Json): string =>
      value.kind === 'field'
        ? `“${valueLabel(String(value.fieldId))}”${value.select === 'textLength' ? ' length' : ''}`
        : value.kind === 'literal'
          ? `“${String((value.scalar as Json).value)}”`
          : 'a related value';
    switch (term.kind) {
      case 'required':
        return `${operand(term.operand as Json)} is filled in`;
      case 'not':
        return `not (${condition(term.term as Json)})`;
      case 'all':
      case 'any':
        return `(${((term.terms ?? []) as Json[])
          .map(condition)
          .join(term.kind === 'all' ? ' and ' : ' or ')})`;
      default:
        return `${operand(term.left as Json)} ${
          {
            equal: 'is',
            notEqual: 'is not',
            lessThan: 'is below',
            lessThanOrEqual: 'is at most',
            greaterThan: 'is above',
            greaterThanOrEqual: 'is at least',
          }[String(term.operator) as 'equal']
        } ${operand(term.right as Json)}`;
    }
  };
  const windowEnd = (end: Json) => {
    const shift = end.shift as Json | undefined;
    const amount = Number(shift?.amount ?? 0);
    return `“${valueLabel(String(end.fieldId))}”${
      shift
        ? ` ${amount < 0 ? '−' : '+'} ${String(Math.abs(amount))} ${String(shift.unit)}`
        : ''
    } (${end.inclusive ? 'included' : 'not included'})`;
  };
  // TIME-TOTALS-1: a total over the time clocked on the record, and a
  // total that adds such totals (their seconds, rounded once).
  const clockedTotal = (fieldId: unknown) =>
    ((to as { rollups?: readonly Json[] }).rollups ?? []).find(
      (total) =>
        total.fieldId === fieldId &&
        (total.source as Json | undefined)?.kind === 'timeEntries',
    );
  const aggregateLine = (entry: Json): string => {
    const made = entry.source as Json | undefined;
    if (made?.kind === 'made') {
      const type = madeTotalOffers(to)
        .find((offer) => offer.entityId === entry.entityId)
        ?.makes.find((m) => m.entityId === made.entityId);
      return `the ${entry.operator === 'count' ? 'number' : 'sum'} of ${entry.aggregandFieldId === undefined ? '' : `“${valueLabel(String(entry.aggregandFieldId))}” of `}${type ? madeTotalWords(type) : 'what its own buttons made'}; a person who may not read them is told so instead of a figure`;
    }
    if (made?.kind === 'booking')
      return bookedTimeWords(
        made.count as BookedTimeCount,
        bookedRoleWords(to, String(made.slotId)),
      );
    if ((entry.source as Json | undefined)?.kind === 'timeEntries')
      return entry.operator === 'count'
        ? 'the count of the time entries clocked on it that have ended; “Hidden” to anyone who cannot see its time'
        : `the hours clocked on it, their seconds added and rounded once, half away from zero, to ${String(entry.scale)} decimal places; a clock that still runs counts up to now, and what is billed, paid or booked counts it once it has stopped; “Hidden” to anyone who cannot see its time`;
    const clocked = clockedTotal(entry.aggregandFieldId);
    if (clocked) {
      const relation = relationOf(String(entry.relationId));
      const counted = relation
        ? entityLabel(to, String((relation.sourceEntity as Json).targetId))
        : 'linked';
      const over =
        relation?.ownership === 'parentScopedChild'
          ? `its own live ${counted} lines`
          : `the live ${counted} records that link to it`;
      return `the sum of “${String(clocked.label)}” over ${over}, adding their clocked seconds and rounding once; a clock that still runs counts up to now, and what is billed, paid or booked counts it once it has stopped; “Hidden” when any of ${relation?.ownership === 'parentScopedChild' ? "those lines'" : "those records'"} time is hidden from the reader or belongs to another company`;
    }
    const relation = relationOf(String(entry.relationId));
    const over =
      relation?.ownership === 'reference'
        ? `the live ${entityLabel(to, String((relation.sourceEntity as Json).targetId))} records that link to it`
        : 'its live lines';
    const what =
      entry.operator === 'count'
        ? 'the count of'
        : `the ${
            { min: 'smallest', max: 'largest' }[
              String(entry.operator) as 'min'
            ] ?? 'sum of'
          } “${valueLabel(String(entry.aggregandFieldId))}” over`;
    const window = entry.window as Json | undefined;
    return `${what} ${over}${
      entry.filter
        ? `, counting only those where ${condition(entry.filter as Json)}`
        : ''
    }${
      window
        ? `, counting only those whose “${valueLabel(String(window.fieldId))}” is${
            window.from ? ` from ${windowEnd(window.from as Json)}` : ''
          }${window.to ? ` to ${windowEnd(window.to as Json)}` : ''}`
        : ''
    }`;
  };
  // TOTALS-FREE-1: linked records have no most, so what a total of them
  // cannot hold is said before anybody gets there.
  const wholeDigits = (entry: Json): number | null => {
    const inner = ((to as { rollups?: readonly Json[] }).rollups ?? []).find(
      (total) => total.fieldId === entry.aggregandFieldId,
    );
    const type = to.fields.find((f) => f.fieldId === entry.aggregandFieldId)
      ?.fieldType as Json | undefined;
    const each =
      entry.operator === 'count'
        ? null
        : inner
          ? wholeDigits(inner)
          : type
            ? Number(type.precision) - Number(type.scale)
            : null;
    return each !== null && entry.operator === 'sum'
      ? each + String(entry.maximumLines).length
      : each;
  };
  const roomOfLinked = (entry: Json): string => {
    if (
      entry.operator !== 'sum' ||
      relationOf(String(entry.relationId))?.ownership !== 'reference'
    )
      return '';
    if (clockedTotal(entry.aggregandFieldId))
      return ` It adds the time of up to ${MAXIMUM_TIMED_RECORDS.toLocaleString('en-US')} records; past that it says “${UNREAD_TOTALS.tooLarge}”, and saving a record is never refused for it.`;
    const digits = wholeDigits(entry);
    return digits === null
      ? ''
      : ` However many records there are, it has room for ${String(digits)} digits before the point; a longer figure says “${UNREAD_TOTALS.tooLarge}”, and a rule that goes by it then refuses.`;
  };
  // X12 fix round: every absence default is shown, so the approver reads
  // the formula the server actually runs.
  const defaults = (entry: Json): string =>
    ((entry.absentAs ?? []) as readonly Json[])
      .map(
        (fallback) =>
          ` A missing “${valueLabel(String(fallback.fieldId))}” counts as ${String(fallback.value)}.`,
      )
      .join('');
  // BILLING-RULES-REDO-1: a priced line names every rule, in the order the
  // server applies them, and the rounding, so the approver reads the money
  // the document will post.
  const pricingLine = (entry: Json): string => {
    const pricing = entry.pricing as Json;
    const rules = [
      pricing.noChargeFieldId !== undefined
        ? `0 when “${valueLabel(String(pricing.noChargeFieldId))}” is ticked`
        : null,
      pricing.percentOffFieldId !== undefined
        ? `less the percent in “${valueLabel(String(pricing.percentOffFieldId))}” (0 to 100)`
        : null,
      pricing.amountOffFieldId !== undefined
        ? `less the amount in “${valueLabel(String(pricing.amountOffFieldId))}”`
        : null,
    ].filter((rule): rule is string => rule !== null);
    return `Prices “${valueLabel(String(entry.fieldId))}” on ${entityLabel(to, String(entry.entityId))} on every save: ${formula(entry.expression as Json, true)}, ${rules.join(', then ')}, rounded once half to even to the currency's minor unit; nobody types it in. A blank rule field applies no discount; a credit line (a negative amount) keeps its sign. A percent outside 0 to 100, a negative amount off or a discount larger than the line is refused when the line is saved. Rules apply to lines saved after they go live: they cannot be added or changed while lines of this type exist, so every document already saved, issued or posted keeps its amounts.${defaults(entry)}`;
  };
  // FORMULAS-1: a text, a yes/no or a choice is not rounded.
  const givesNumber = (fieldId: unknown): boolean =>
    !['textFieldType', 'booleanFieldType', 'enumFieldType'].includes(
      String(
        (
          to.fields.find((field) => field.fieldId === fieldId)?.fieldType as
            Json | undefined
        )?.kind,
      ),
    );
  // PRICE-LIST-ANY-1: what was typed there until now, said beforehand. The
  // engine works a value out again only when something it is made of changes.
  const savedAmounts = (entry: Json): string => {
    const field = from.fields.find(({ fieldId }) => fieldId === entry.fieldId);
    const before = (from.derivedDecimals ?? []).some(
      (old) => old.fieldId === entry.fieldId,
    );
    if (!field || before) return '';
    const label = `“${valueLabel(String(entry.fieldId))}”`;
    return `${
      entry.keepsSaved === true
        ? ` Saved records keep the ${label} they have until something it is made of is changed on them; then it is worked out, and what was typed is gone.`
        : ''
    }${
      field.presence === 'required'
        ? ` ${label} had to be filled in until now; it is empty while something it is made of is empty.`
        : ''
    }`;
  };
  const computedLines: [keyof DiffDefinition, (entry: Json) => string][] = [
    [
      'derivedDecimals',
      (entry) =>
        entry.pricing
          ? pricingLine(entry)
          : `Computes “${valueLabel(String(entry.fieldId))}” on ${entityLabel(to, String(entry.entityId))} as ${formula(entry.expression as Json)} on every save, ${
              // X7: a moved date or date-time is not rounded.
              (entry.expression as Json).kind === 'shift'
                ? 'a missing date or time leaves it blank'
                : givesNumber(entry.fieldId)
                  ? 'rounded half away from zero to its decimal places'
                  : 'and leaves it blank where the answer is empty'
            }; nobody types it in.${savedAmounts(entry)}${defaults(entry)}`,
    ],
    [
      'rollups',
      (entry) =>
        `Shows “${String(entry.label)}” on ${entityLabel(to, String(entry.entityId))} as ${aggregateLine(entry)}, computed when it is read.${roomOfLinked(entry)}`,
    ],
    [
      'derivedTotals',
      (entry) =>
        `Shows “${String(entry.label)}” on ${entityLabel(to, String(entry.entityId))} as ${formula(entry.expression as Json)}, ${entry.gives === undefined ? `computed when it is read and rounded to ${String(entry.scale)} decimal places` : 'worked out when somebody looks'}.${defaults(entry)}`,
    ],
    [
      'createOnlyFields',
      (entry) =>
        `Fixes “${valueLabel(String(entry.fieldId))}” on ${entityLabel(to, String(entry.entityId))} when a record is created; it cannot be changed later.${entry.keepsSaved === true ? ' Saved records keep the one they have, and it can no longer be changed on them either.' : ''}`,
    ],
  ];
  for (const [key, describe] of computedLines) {
    const before = (from[key] ?? []) as readonly Json[];
    const after = (to[key] ?? []) as readonly Json[];
    for (const entry of after) {
      const prior = before.find((old) => old.fieldId === entry.fieldId);
      if (!prior || JSON.stringify(prior) !== JSON.stringify(entry))
        lines.push(describe(entry));
    }
    for (const entry of before)
      if (!after.some((next) => next.fieldId === entry.fieldId))
        lines.push(
          `Stops computing “${String(entry.label ?? valueLabel(String(entry.fieldId)))}” on ${entityLabel(from, String(entry.entityId))}.`,
        );
  }
  // TOTALS-SHOWN-1: where each total stands, whenever that changes. A total
  // that stands nowhere says so: worked out is not the same as seen.
  // One that loses a place while it keeps another says which one it lost.
  const pagesOf = (definition: DiffDefinition, fieldId: string) =>
    definition.surfaces.flatMap((surface) => {
      const composition = surface.composition as Json | undefined;
      const column = ((composition?.fields ?? []) as Json[]).find(
        (entry) => entry.field === fieldId,
      );
      const rows = ((composition?.children ?? []) as Json[]).find((child) =>
        ((child.totals ?? []) as unknown[]).includes(column?.columnId),
      );
      return column
        ? [
            `on the “${String(surface.label).replace(/ detail$/iu, '')}” page, ${rows ? `under “${String(rows.label)}”` : 'among its details'}`,
          ]
        : [];
    });
  const listsOf = (definition: DiffDefinition, fieldId: string) =>
    definition.surfaces.flatMap((surface) => {
      const shown = surface.list as Json | undefined;
      return ((shown?.columns ?? []) as Json[]).some(
        (entry) => entry.field === fieldId && entry.total,
      )
        ? [
            `in the “${String(surface.label)}” list, which then shows at most ${String(shown!.pageSize)} rows a page and cannot be sorted by it`,
          ]
        : [];
    });
  for (const total of [...(to.rollups ?? []), ...(to.derivedTotals ?? [])]) {
    const fieldId = String(total.fieldId);
    const [pages, lists] = [pagesOf(to, fieldId), listsOf(to, fieldId)];
    const places = [...pages, ...lists];
    const [oldPages, oldLists] = [
      pagesOf(from, fieldId),
      listsOf(from, fieldId),
    ];
    const known = [...(from.rollups ?? []), ...(from.derivedTotals ?? [])].some(
      (entry) => entry.fieldId === fieldId,
    );
    if (known && [...oldPages, ...oldLists].join() === places.join()) continue;
    const lost = [
      ...(oldPages.length && !pages.length ? ['on the page'] : []),
      ...(oldLists.length && !lists.length ? ['in the list'] : []),
    ];
    lines.push(
      places.length
        ? `“${String(total.label)}” stands ${places.join(', and ')}.${lost.map((place) => ` It is no longer ${place}.`).join('')} A person who may not read what it adds up does not see the figure.`
        : `“${String(total.label)}” is shown on no page and in no list${known ? ' any more' : ' yet'}; Customize can place it.`,
    );
  }
  for (const rule of to.formulaRules ?? []) {
    if (
      rule.taken ||
      from.formulaRules?.some(({ ruleId }) => ruleId === rule.ruleId)
    )
      continue;
    // CROSS-RECORD-RULES S1: a guard guardMove wrote reads as its preview.
    const guard = guardMoveRuleSentence(
      to as unknown as Parameters<typeof guardMoveRuleSentence>[0],
      rule as unknown as Parameters<typeof guardMoveRuleSentence>[1],
    );
    const yesNo = readsYesNo((rule as unknown as Json).predicate, to.fields)
      ? ` ${UNANSWERED_COUNTS_AS_NO}`
      : '';
    const facts =
      guard === null
        ? whenThenSentence(
            to as never,
            rule.targetId,
            (rule as unknown as Json).predicate,
          )
        : null;
    lines.push(
      (guard ??
        actionRuleSentence(to as unknown as Json, rule as unknown as Json) ??
        `Checks ${entityLabel(to, rule.targetId)} on save${facts ? `, in the form, an import and the assistant alike: ${facts}` : '.'} The form shows “${rule.message}” when the check fails. Existing records keep their values.${
          // BUILTIN-LINKS-2 (review low 4): a check through a link reads
          // nothing when the link is empty, and that record passes.
          facts === null && JSON.stringify(rule).includes('"relationIds":[')
            ? ' A record with no linked record passes this check.'
            : ''
        }`) +
        yesNo +
        oneOfWords((rule as unknown as Json).predicate as Json, to.fields),
    );
  }
  for (const rule of from.formulaRules ?? []) {
    if (
      !rule.taken &&
      !to.formulaRules?.some(({ ruleId }) => ruleId === rule.ruleId)
    )
      lines.push(
        // SIGNED-MOVE-1: the approver reads that the action is open again.
        signedGuardRemovedSentence(
          from as unknown as Parameters<typeof signedGuardRemovedSentence>[0],
          rule as unknown as Parameters<typeof signedGuardRemovedSentence>[1],
        ) ??
          `Removes the save check “${rule.message}” from ${entityLabel(from, rule.targetId)}.`,
      );
  }
  // OUTSIDE-1-A1: a rule on an action that is asked of other records now.
  lines.push(...guardAskedLines(from, to));
  // SIGNED-MOVE-1 (review B1): where records stop or start being editable.
  lines.push(...editLimitChanges(from as never, to as never));
  // Correct time says for itself that the owner's seat does not give it.
  const correcting = new Set(
    [from, to].flatMap(correctingOperations).map((one) => one.operationId),
  );
  for (const entry of to.operationRoleNarrowings ?? []) {
    if (correcting.has(entry.operationId) && entry.roleKey === 'staff-owner')
      continue;
    if (
      from.operationRoleNarrowings?.some(
        (before) =>
          before.operationId === entry.operationId &&
          before.roleKey === entry.roleKey &&
          before.own === entry.own,
      )
    )
      continue;
    const action = to.operations?.find(
      (operation) => operation.operationId === entry.operationId,
    );
    const label =
      action?.label ??
      entry.operationId.split(':operation.').at(-1)!.replaceAll('_', ' ');
    lines.push(
      entry.own
        ? ownLinesSentence(
            entry.roleKey,
            entityLabel(to, linesEditedBy(to, entry.operationId) ?? ''),
          )
        : `Role "${entry.roleKey}" can no longer grant access to "${String(label)}".`,
    );
  }
  for (const entry of from.operationRoleNarrowings ?? []) {
    if (
      to.operationRoleNarrowings?.some(
        (after) =>
          after.operationId === entry.operationId &&
          after.roleKey === entry.roleKey &&
          after.own === entry.own,
      )
    )
      continue;
    const action = from.operations?.find(
      (operation) => operation.operationId === entry.operationId,
    );
    const label =
      action?.label ??
      entry.operationId.split(':operation.').at(-1)!.replaceAll('_', ' ');
    lines.push(
      entry.own
        ? `Role "${entry.roleKey}" changes and removes the ${entityLabel(from, linesEditedBy(from, entry.operationId) ?? '')} of everybody again, as far as its rights go.`
        : `Restores the usual policy for "${String(label)}" under role "${entry.roleKey}".`,
    );
  }

  lines.push(...staffRoleLines(from, to));

  const newEntities = new Set(
    added('entityDefinition').map((c) => c.subjectId),
  );
  const parentByChild = new Map(
    (to.relations ?? [])
      .filter((relation) => relation.ownership === 'parentScopedChild')
      .map((relation) => [
        String((relation.sourceEntity as Json).targetId),
        String((relation.targetEntity as Json).targetId),
      ]),
  );
  for (const entityId of [...newEntities].sort()) {
    const label = entityLabel(to, entityId);
    const ownership = to.entities.find(
      (entity) => entity.entityId === entityId,
    )?.companyOwnership;
    const fields = to.fields
      .filter((field) => (field.entity as Json).targetId === entityId)
      .sort((left, right) => Number(left.orderKey) - Number(right.orderKey));
    const parent = parentByChild.get(entityId);
    lines.push(
      parent
        ? `New line table "${label}" on ${entityLabel(to, parent)}:`
        : `New record type "${label}" with ${String(fields.length)} field${fields.length === 1 ? '' : 's'}:`,
    );
    for (const field of fields) lines.push(`  - ${describeField(field, to)}`);
    // LIST-LOOK-1: the form is called as one of them is.
    const form = (to.surfaces as Json[]).find(
      ({ surfaceId }) =>
        surfaceId === `${entityId.replace(':entity.', ':surface.')}_form`,
    );
    const one = form && String(form.label).replace(/ form$/u, '');
    if (!parent && one && one !== label)
      lines.push(`  One of them is called "${one}".`);
    if (ownership === 'entityOwned')
      lines.push('  Each record belongs to one company.');
    if (ownership === 'tenantShared')
      lines.push('  Records are shared by all companies in this tenant.');
    if (
      parent &&
      to.resolvedValues?.some(
        (r) => r.entityId === entityId && r.selectionPolicy,
      )
    ) {
      lines.push(
        '  Customer, currency and pricing date stay fixed after saving. Customer price lists and item prices determine the unit price for each quantity. This change grants no permission to override a price.',
      );
    }
    const stockDraft = lineStockDraftOf(to, entityId);
    if (!parent && stockDraft)
      lines.push(
        `  It has no menu entry: it opens from its record. Only "${String(stockDraft.label)}" makes one, and nobody can change it by hand.`,
      );
    else if (!parent)
      lines.push(
        `  It gets its own menu entry "${label}" with a list, a record page and a form.`,
        `  People who can use the rest of the application can create, change, archive and restore ${label} records.`,
      );
  }

  const fieldsByRelation = new Map(
    to.surfaces.flatMap((surface) =>
      (((surface.composition as Json | undefined)?.fields ?? []) as Json[])
        .filter((column) => column.reference)
        .map((column) => [column.field, String(column.label)] as const),
    ),
  );
  // Line references live on the child dataset. Name each owning record
  // for links between lines, or the target record itself for a direct link.
  const lineReferences = new Map<unknown, string>();
  lines.push(...unseenOnArrangedPages(from, to));
  for (const surface of to.surfaces) {
    const composition = surface.composition as Json | undefined;
    for (const child of (composition?.children ?? []) as Json[]) {
      for (const column of (child.columns ?? []) as Json[]) {
        if (column.reference && column.label)
          lineReferences.set(column.field, String(column.label));
      }
    }
  }
  const originalRelations = new Set(
    (from.relations ?? []).map((relation) => relation.relationId),
  );
  for (const relation of to.relations ?? []) {
    if (originalRelations.has(relation.relationId)) continue;
    const sourceId = String((relation.sourceEntity as Json).targetId);
    const sourceParent = parentByChild.get(sourceId);
    const targetId = String((relation.targetEntity as Json).targetId);
    const targetParent = parentByChild.get(targetId);
    const lineLabel = lineReferences.get(relation.relationId);
    if (sourceParent && lineLabel && relation.ownership === 'reference') {
      const requirement = mustBeGiven(relation) ? 'required' : 'optional';
      const destination = targetParent
        ? `${entityLabel(to, targetParent)} lines`
        : entityLabel(to, targetId);
      lines.push(
        `New ${requirement} link "${lineLabel}" from ${entityLabel(to, sourceParent)} lines to ${destination}.`,
      );
      continue;
    }
    const label = fieldsByRelation.get(relation.relationId);
    if (!label) continue;
    const source = entityLabel(to, sourceId);
    const target = entityLabel(to, targetId);
    // A link added to a record type that already existed: its earlier
    // records keep the link empty and cannot be given it yet.
    const earlier = from.entities.some((entity) => entity.entityId === sourceId)
      ? `${
          // CHANGE-MUST says what holds for them, where it was said.
          (relation as Json).olderMayLack === undefined
            ? ` ${source} records created before this change keep it empty and cannot be given it yet.`
            : ''
        }${
          builtInExtension(sourceId)
            ? ` Going live checks the whole ${source} table of every company, however many records it has; saving there waits meanwhile.`
            : ''
        }`
      : '';
    lines.push(
      `New ${mustBeGiven(relation) ? 'required' : 'optional'} link "${label}" from ${source} to ${target}. Choose it when creating a record.${earlier}`,
    );
  }
  const originalMachines = new Map(
    (from.stateMachines ?? []).map((machine) => [machine.machineId, machine]),
  );
  for (const machine of to.stateMachines ?? []) {
    const states = new Map(
      (machine.states as Json[]).map((state) => [
        state.stateId,
        String(state.label),
      ]),
    );
    const original = originalMachines.get(machine.machineId);
    if (original) {
      // LINKED-STEP-MOVE-2: a lifecycle keeps its ID when it gains actions.
      const known = new Set(
        (original.transitions as Json[]).map((t) => t.transitionId),
      );
      for (const transition of machine.transitions as Json[])
        if (!known.has(transition.transitionId))
          lines.push(
            `New action on ${entityLabel(to, String((machine.entity as Json).targetId))}: "${String(transition.label)}" changes "${states.get((transition.fromState as Json).targetId)}" to "${states.get((transition.toState as Json).targetId)}" after confirmation.`,
          );
      continue;
    }
    const initial = states.get((machine.initialState as Json).targetId);
    lines.push(
      `New lifecycle for ${entityLabel(to, String((machine.entity as Json).targetId))}. Records start at "${initial}".`,
    );
    for (const transition of machine.transitions as Json[]) {
      const fromState = states.get((transition.fromState as Json).targetId);
      const toState = states.get((transition.toState as Json).targetId);
      lines.push(
        `  - ${String(transition.label)} changes "${fromState}" to "${toState}" after confirmation.`,
      );
    }
  }

  lines.push(...approvalSentences(from, to));
  lines.push(...linkedStepSentences(from, to));
  lines.push(...stepListSentences(from, to));
  lines.push(...lostPickSentences(from, to));
  // GREEN-TAG-1: a step that also opens a record, or no longer does.
  lines.push(...openedRecordLines(from, to));
  lines.push(...editStageSentences(from, to));
  lines.push(...moveMeaningSentences(from, to));
  // HOLD-EDIT-1: a changed stock setting, move by move.
  lines.push(...lineStockChangeSentences(from, to));

  for (const change of added('fieldDefinition')) {
    const field = to.fields.find((entry) => entry.fieldId === change.subjectId);
    if (!field) continue;
    const entityId = String((field.entity as Json).targetId);
    if (newEntities.has(entityId)) continue;
    lines.push(
      `New field on ${entityLabel(to, entityId)}: ${describeField(field, to)}.${builtInFieldNote(field, entityId, entityLabel(to, entityId), to)}`,
    );
  }

  lines.push(...askedOtherwiseSentences(from, to));
  for (const change of changed('fieldDefinition')) {
    const before = from.fields.find(
      (entry) => entry.fieldId === change.subjectId,
    );
    const after = to.fields.find((entry) => entry.fieldId === change.subjectId);
    if (!before || !after) continue;
    const owner = entityLabel(to, String((after.entity as Json).targetId));
    const newOptions = optionLabels(after).filter(
      (option) => !optionLabels(before).includes(option),
    );
    if (newOptions.length > 0) {
      lines.push(
        `${owner} "${String(after.label)}" gains the choice${newOptions.length === 1 ? '' : 's'} ${newOptions.map((option) => `"${option}"`).join(', ')}. Existing records keep their value.`,
      );
    } else {
      lines.push(`${owner} "${String(after.label)}" changes.`);
    }
  }

  let catalogue: EngineCatalogue | undefined;
  const engines = () => (catalogue ??= engineCatalogue(to));
  for (const change of added('surfaceDefinition')) {
    const made = to.surfaces.find((s) => s.surfaceId === change.subjectId);
    if (!made || !hasSource(made.list)) continue;
    lines.push(
      ...sourceListLines(undefined, made, engines),
      ...((made.list as unknown as Json).views as Json[]).flatMap((view) =>
        savedViewLines(view, undefined, made, to, engines),
      ),
    );
  }
  for (const change of changed('surfaceDefinition')) {
    const before = from.surfaces.find((s) => s.surfaceId === change.subjectId);
    const after = to.surfaces.find((s) => s.surfaceId === change.subjectId);
    if (!before || !after) continue;
    const beforeMetrics = ((before.launcher as Json | undefined)?.metrics ??
      []) as Json[];
    type PresentedTarget = {
      kind: string;
      fieldId?: string;
      tableId?: string;
      sectionId?: string;
      buttonId?: string;
    };
    type Presented = {
      revisionId: string;
      status: string;
      toneRules: {
        ruleId: string;
        tone: string;
        reason: { text: string };
        target: PresentedTarget;
        when: ValidationPredicate;
      }[];
      buttons?: ButtonLook[];
      menus?: ButtonMenu[];
      nextSteps?: NextStepChoice[];
      states?: {
        ruleId: string;
        effect: string;
        reason: { text: string };
        target: PresentedTarget;
        when: ValidationPredicate;
      }[];
      sizing: {
        kind: string;
        fieldId?: string;
        width?: string;
        bar?: string;
        span?: string;
        tableId?: string;
        order?: string[];
        hidden?: string[];
      }[];
      density: string | null;
      labels?: string;
      viewDensity?: { viewId: string; density: string }[];
    };
    const presented = after.presentation as Presented | undefined;
    const prior = before.presentation as Presented | undefined;
    if (presented && prior?.revisionId !== presented.revisionId) {
      const on = `On ${String(after.label)}`;
      const label = (fieldId: string) =>
        String(
          to.fields.find((entry) => entry.fieldId === fieldId)?.label ??
            fieldId,
        );
      const choice = (value: unknown) =>
        to.fields
          .flatMap(
            (entry) =>
              ((entry.fieldType as Json | undefined)?.options ?? []) as {
                optionId: string;
                label: string;
              }[],
          )
          .find((one) => one.optionId === value)?.label;
      const parts = pageParts(to as never, after as never);
      const named = (
        among: readonly { readonly id: string; readonly label: string }[],
        id: string | undefined,
      ) => among.find((one) => one.id === id)?.label ?? String(id);
      const part = (target: PresentedTarget) => {
        const table = named(parts.tables, target.tableId);
        switch (target.kind) {
          case 'listRow':
            return 'whole row';
          case 'lineRow':
            return `whole line of ${table}`;
          case 'lineCell':
            return `${label(String(target.fieldId))} cell of ${table}`;
          case 'lineTable':
            return `lines ${table}`;
          case 'field':
            return `field ${named(parts.fields, target.fieldId)}`;
          case 'formSection':
            return `section ${named(parts.sections, target.sectionId)}`;
          case 'button':
            return `button ${named(parts.buttons, target.buttonId)}`;
          default:
            return `${label(String(target.fieldId))} cell`;
        }
      };
      if (presented.status === 'retired')
        lines.push(`${on}, retire the colour rules and sizing.`);
      else {
        const was = prior?.status === 'active' ? prior : undefined;
        const kept = new Set(presented.toneRules.map((r) => r.reason.text));
        for (const rule of was?.toneRules ?? [])
          if (!kept.has(rule.reason.text))
            lines.push(`${on}, remove the colour rule "${rule.reason.text}".`);
        // Rules are judged in order and the first that holds wins, so the
        // diff shows each rule's place and its condition.
        const count = presented.toneRules.length;
        for (const [index, rule] of presented.toneRules.entries())
          lines.push(
            `${on}, rule ${String(index + 1)} of ${String(count)}: show "${rule.reason.text}" as ${rule.tone} on the ${part(rule.target)} when ${describeCondition(rule.when, label, choice)}. An earlier rule that holds wins.`,
          );
        const sized = new Set(
          presented.sizing.flatMap((entry) =>
            entry.kind === 'listColumn' ? [String(entry.fieldId)] : [],
          ),
        );
        for (const entry of was?.sizing ?? [])
          if (entry.kind === 'listColumn' && !sized.has(String(entry.fieldId)))
            lines.push(
              `${on}, stop sizing column ${label(String(entry.fieldId))} (${String(entry.fieldId)}).`,
            );
        for (const entry of presented.sizing)
          if (entry.kind === 'listColumn')
            lines.push(
              `${on}, make column ${label(String(entry.fieldId))} ${String(entry.width)}${entry.bar ? ' and draw it as a percent bar' : ''}.`,
            );
        lines.push(
          ...pageLookLines(on, parts, was, presented),
          ...(was?.states ?? [])
            .filter(
              (rule) =>
                !presented.states?.some((one) => one.ruleId === rule.ruleId),
            )
            .map((rule) => `${on}, remove the rule "${rule.reason.text}".`),
          ...(presented.states ?? []).map(
            (rule) =>
              `${on}, ${rule.effect === 'hide' ? 'hide' : 'grey out'} the ${part(rule.target)}, saying "${rule.reason.text}", when ${describeCondition(rule.when, label, choice)}. This changes what people see, not what they may do.`,
          ),
        );
        const views = new Set(
          (presented.viewDensity ?? []).map((view) => view.viewId),
        );
        for (const view of was?.viewDensity ?? [])
          if (!views.has(view.viewId))
            lines.push(
              `${on}, stop setting the density of view ${view.viewId}.`,
            );
        if (presented.labels !== was?.labels)
          lines.push(
            presented.labels
              ? `${on}, put each field's name ${presented.labels} the field.`
              : `${on}, put each field's name where the application puts it.`,
          );
        if (presented.density)
          lines.push(`${on}, use ${presented.density} density.`);
      }
    }
    for (const revision of (after.popupActions ?? []) as PopupRevision[]) {
      const prior = ((before.popupActions ?? []) as PopupRevision[]).find(
        (r) => r.actionId === revision.actionId,
      );
      if (
        prior?.revisionId === revision.revisionId ||
        // Told in words of its own (`tickedButtonSentences`).
        revision.target.kind === 'tickedRows'
      )
        continue;
      lines.push(
        `On ${String(after.label)}, ${revision.status === 'retired' ? 'retire' : prior ? 'change' : 'add'} the button "${revision.label.text}".${revision.target.kind === 'engineAction' ? '' : ` It opens ${revision.target.operationId}.`}`,
      );
      if (revision.status === 'active')
        lines.push(...scanStartSentences(to as never, revision));
      if (revision.target.kind === 'engineAction') {
        if (revision.status === 'active')
          lines.push(...engineButtonSentences(to, revision));
        continue;
      }
      for (const input of revision.inputs)
        lines.push(
          `${input.binding}: ${input.source.kind === 'userEntry' ? 'entered by the person' : input.source.kind === 'constant' ? JSON.stringify(input.source.value) : input.source.fieldId}.`,
        );
    }
    const oldLayouts = (before.layouts ?? []) as SurfaceLayout[];
    const newLayouts = (after.layouts ?? []) as SurfaceLayout[];
    const describeBody = (body: LayoutBody, definition: DiffDefinition) =>
      body.order
        .map((id) => {
          const part = body.parts?.find((one) => one.id === id);
          if (part) return partInWords(part, definition);
          const section = body.sections.find((s) => s.id === id);
          if (!section)
            return (
              body.blocks.find((b) => b.id === id)?.label.text ??
              (PAGE_MEMBER.test(id) ? pageMemberLabel(id) : id)
            );
          const fields = arrangeableLayoutFields(body, section).map(
            (f) => f.label.text,
          );
          return fields.length
            ? section.label.text + ' (' + fields.join(', ') + ')'
            : section.label.text;
        })
        .concat(body.fillFromFile === false ? ['"Fill from file" hidden'] : [])
        .concat(body.sameName ? ['asks if the name is there already'] : [])
        .concat(
          (body.showWhen ?? []).flatMap((rule) => {
            const asked = showWhenAnswers(rule);
            if (!asked) return [];
            const label = (id: string) =>
              body.sections.flatMap((s) => s.fields).find((f) => f.id === id)!
                .label.text;
            const type = [...to.fields, ...from.fields].find(
              (f) => f.fieldId === asked.on,
            )?.fieldType as
              { options?: { optionId: string; label: string }[] } | undefined;
            const says = asked.values.map(
              (value) =>
                type?.options?.find((o) => o.optionId === value)?.label ??
                (value === 'true' ? 'Yes' : value === 'false' ? 'No' : value),
            );
            return `“${label(rule.field)}” shows only when “${label(asked.on)}” is ${says.join(' or ')}`;
          }),
        )
        .join(' → ');
    const modes = new Set(
      [...oldLayouts, ...newLayouts].map((l) => l.body.mode),
    );
    let layoutChanged = false;
    for (const mode of modes) {
      const previous = oldLayouts.find((l) => l.body.mode === mode);
      const next = newLayouts.find((l) => l.body.mode === mode);
      if (previous?.resultLayoutDigest === next?.resultLayoutDigest) continue;
      const oldBody = previous?.body ?? pageLayout(from, before, mode)?.body;
      const newBody = next?.body ?? pageLayout(to, after, mode)?.body;
      if (!oldBody || !newBody)
        throw new Error('Cannot describe the original and revised layout.');
      lines.push(
        String(after.label) + ' · ' + mode + ' layout',
        'Previously ' + describeBody(oldBody, from),
        'Now ' + describeBody(newBody, to),
      );
      // A button goes with its part; whoever approves is told so.
      for (const part of oldBody.parts ?? []) {
        if (newBody.parts?.some(({ id }) => id === part.id)) continue;
        for (const button of (after.popupActions ?? []) as PopupRevision[])
          if (button.status === 'active' && button.part === part.id)
            lines.push(
              `The button "${button.label.text}" stands in "${part.label.text}", which is taken off: nobody is shown it any more until it is given another place.`,
            );
      }
      layoutChanged = true;
    }
    if (layoutChanged) continue;
    const addedMetrics = (
      ((after.launcher as Json | undefined)?.metrics ?? []) as Json[]
    ).filter(
      (metric) =>
        !beforeMetrics.some((prior) => prior.metricId === metric.metricId),
    );
    if (addedMetrics.length) {
      for (const metric of addedMetrics) {
        const source = to.surfaces.find(
          (surface) => surface.surfaceId === metric.surface,
        );
        const view = (
          (source?.list as Json | undefined)?.views as Json[] | undefined
        )?.find((view) => view.viewId === metric.view);
        const field = to.fields.find(
          (field) => field.fieldId === metric.sumField,
        );
        lines.push(
          `Today gains the "${String(metric.label)}" card. It ${field ? `sums ${String(field.label)}` : 'counts records'} in ${String(source?.label)}${view ? ` → ${String(view.label)}` : ''}.`,
        );
      }
      continue;
    }
    const viewsOf = (surface: Json) =>
      (((surface.list as Json | undefined)?.views as Json[] | undefined) ??
        []) as Json[];
    const previousViews = new Map(
      viewsOf(before).map((view) => [view.viewId, view]),
    );
    const savedViews = viewsOf(after).filter(
      (view) =>
        view.layout &&
        JSON.stringify(previousViews.get(view.viewId)) !== JSON.stringify(view),
    );
    const takenOff = viewsOf(before).filter(
      (view) =>
        view.layout &&
        !viewsOf(after).some(({ viewId }) => viewId === view.viewId),
    );
    const ofSource = hasSource(after.list)
      ? sourceListLines(before, after, engines)
      : [];
    lines.push(...ofSource);
    if (after.lifecycle === 'retired' && ofSource.length) continue;
    if (savedViews.length || takenOff.length) {
      for (const view of savedViews)
        lines.push(
          ...savedViewLines(
            view,
            previousViews.get(view.viewId),
            after,
            to,
            engines,
          ),
        );
      for (const view of takenOff)
        lines.push(
          `The "${String(after.label)}" list loses the "${String(view.label)}" view. No record is changed.`,
        );
      continue;
    }
    if (ofSource.length) continue;
    const columns = (surface: Json) =>
      (
        ((surface.list as Json | undefined)?.columns as Json[] | undefined) ??
        []
      )
        .slice()
        .sort((l, r) => Number(l.orderKey) - Number(r.orderKey))
        .map((column) => String(column.label));
    const was = columns(before);
    const now = columns(after);
    if (was.join('\u0000') !== now.join('\u0000')) {
      lines.push(
        `The "${String(after.label)}" list shows the columns ${now.map((c) => `"${c}"`).join(', ')} (was ${was.map((c) => `"${c}"`).join(', ')}).`,
      );
    } else {
      const placements = (surface: Json) =>
        ((surface.documentEditor as Json | undefined)?.headerFields ??
          (surface.form as Json | undefined)?.fields ??
          []) as Json[];
      const previous = new Map(
        placements(before).map((field) => [field.fieldId, field]),
      );
      const moved = placements(after).filter(
        (field) =>
          !previous.has(field.fieldId) ||
          previous.get(field.fieldId)?.disclosure !== field.disclosure,
      );
      if (moved.length) {
        for (const field of moved)
          lines.push(
            `The "${String(after.label)}" editor shows "${String(field.label)}" ${field.disclosure === 'more' ? 'under More details' : 'up front'}.`,
          );
      } else {
        lines.push(`The "${String(after.label)}" screen changes.`);
      }
    }
  }

  for (const change of removed) {
    lines.push(
      `Removes ${humanKind(change.constructKind)} ${change.subjectId}.`,
    );
  }

  if (lines.length === 0) {
    lines.push('No change a person would see.');
  }

  const storage = input.storage.map((element) => element.kind);
  lines.push('');
  lines.push(
    storage.length === 0
      ? 'Stored data: nothing changes.'
      : `Stored data: ${storageSentence(storage)} Nothing already stored is changed or removed.`,
  );
  lines.push(
    'Rolling back hides this change again and keeps every record entered under it.',
  );

  const text = reverse
    ? [
        'Roll back this change:',
        ...lines.map((line) => (line === '' ? '' : `  ${line}`)),
        '',
        'After the roll back the change is hidden; its stored records stay and come back if it is activated again.',
      ].join('\n')
    : lines.join('\n');
  return Object.freeze({
    lines: Object.freeze(text.split('\n')),
    renderedDigest: renderedDiffDigest(text),
    text,
  });
}

export function renderedDiffDigest(text: string): string {
  return createHash('sha256')
    .update(`${RENDERED_DIFF_VERSION}\u0000`)
    .update(text, 'utf8')
    .digest('hex');
}

const builtInExtension = (entityId: string) =>
  isCustomizableRecordType(entityId) && !isTenantId(entityId);

/**
 * EXT-FIELDS-1 (review N3, N4): what an added field on a built-in record does
 * to its table when it goes live, and who will see an amount.
 */
function builtInFieldNote(
  field: Json,
  entityId: string,
  label: string,
  to: DiffDefinition,
): string {
  if (!builtInExtension(entityId)) return '';
  const logical = logicalBindingsOf(to).get(String(field.fieldId));
  const order = /:entity\.(?:purchase|sales)_order$/u.test(entityId);
  return [
    logical?.logicalType === 'money' && !order
      ? ' Only people who may read price lists see it, and what formulas and totals work out from it or a button copies onto a record of yours. Whoever may open an invoice or an order sees the prices on it, and a value that a calculation of your own writes is seen by whoever opens that record.'
      : ` Everybody who may open a ${label} sees it${order ? '' : ', in every company'}.`,
    ...(searchedKind(field, logical?.logicalType)
      ? [
          ` It is searched, so going live may rewrite the whole ${label} table of every company while nobody can use it. That is refused above 10,000 records, or when the table stays busy for 5 seconds.`,
        ]
      : []),
  ].join('');
}
/** Text and whole numbers are searched; amounts, dates and choices are not. */
const searchedKind = (field: Json, logicalType: string | undefined) =>
  logicalType === 'currencyCode' ||
  logicalType === 'longText' ||
  ['textFieldType', 'integerFieldType'].includes(
    String((field.fieldType as Json).kind),
  );

/** CHANGE-MUST: a box or a link of records in use that is asked for, or not any
 * more, from this change on: what it means for new records and for those that
 * are there, for whoever approves it. */
function askedOtherwiseSentences(
  from: DiffDefinition,
  to: DiffDefinition,
): string[] {
  const linkLabel = relationLabels(to);
  const said = (
    before: readonly Json[],
    after: readonly Json[],
    key: string,
    owner: string,
    label: (row: Json) => string,
  ) => {
    const was = new Map(before.map((row) => [row[key], row]));
    const types = new Set(from.entities.map(({ entityId }) => entityId));
    return after.flatMap((row) => {
      const type = String((row[owner] as Json).targetId);
      const old = was.get(row[key]);
      if (row.lifecycle === 'retired' || !types.has(type)) return [];
      const state = (one: Json | undefined) =>
        one?.olderMayLack ?? (mustBeGiven(one) ? 'every' : 'free');
      if (state(old) === state(row)) return [];
      const name = `“${label(row)}”`;
      const of = `“${String(to.entities.find(({ entityId }) => entityId === type)?.label ?? type)}”`;
      switch (state(row)) {
        case 'newOnly':
          return [
            `${name} has to be filled in on every new ${of}. Records that are there already may have nothing in it and stay as they are.`,
          ];
        case 'whenEdited':
          return [
            `${name} has to be filled in on every new ${of}. A record that is there already and has nothing in it is asked for it when somebody next edits it; an action or an archive does not wait for it.`,
          ];
        case 'every':
          return old
            ? [
                `${name} has to be filled in on every ${of}, and every one has to have it: this is counted when it goes live, and does not go live while one has nothing in it.`,
              ]
            : [];
        default:
          return old?.olderMayLack !== undefined
            ? [`${name} of ${of} may be left empty from now on.`]
            : [];
      }
    });
  };
  return [
    ...said(from.fields, to.fields, 'fieldId', 'entity', (row) =>
      String(row.label),
    ),
    ...said(
      (from.relations ?? []) as readonly Json[],
      (to.relations ?? []) as readonly Json[],
      'relationId',
      'sourceEntity',
      (row) => linkLabel(String(row.relationId)),
    ),
  ];
}

function describeField(field: Json, to?: DiffDefinition): string {
  const fieldType = field.fieldType as Json;
  const required = mustBeGiven(field) ? ', required' : '';
  const scope = (field.businessKey as Json | undefined)?.scope;
  const unique =
    scope === 'everywhere'
      ? ', unique across all companies'
      : scope === 'company'
        ? ', unique within each company'
        : scope === 'parent'
          ? ', unique within each parent record'
          : '';
  const logical = to ? logicalBindingsOf(to).get(String(field.fieldId)) : null;
  if (logical) {
    const label = String(field.label);
    const places = (scale: number | undefined) =>
      `${String(scale ?? 0)} decimal${scale === 1 ? '' : 's'}`;
    switch (logical.logicalType) {
      case 'decimal':
        return `${label} (decimal, ${places(logical.scale)}${required})`;
      case 'money': {
        const currency = logical.currency;
        // CUSTOMIZE-6 slice 2: a line amount may read its header's currency.
        const holder =
          currency?.kind === 'stored' && currency.via
            ? (
                to as unknown as {
                  entities?: { entityId: string; label?: unknown }[];
                }
              ).entities?.find(
                (e) =>
                  e.entityId ===
                  currencyHolderEntity(
                    to as unknown as Parameters<typeof currencyHolderEntity>[0],
                    String((field.entity as Json).targetId),
                    currency.via,
                  ),
              )
            : undefined;
        const where =
          currency?.kind === 'fixed'
            ? currency.currencyCode
            : `${holder ? `the ${String(holder.label)}` : 'the record'}'s ${String(
                to!.fields.find((f) => f.fieldId === currency?.fieldId)
                  ?.label ?? 'currency',
              )} (${(currency?.kind === 'stored' ? currency.codes : []).join(', ')})`;
        return `${label} (money in ${where}${required})`;
      }
      case 'quantity':
        return `${label} (quantity in ${String(logical.unit?.label)}, ${places(logical.scale)}${required})`;
      case 'longText':
        return `${label} (long text${required})`;
      case 'text':
        return `${label} (one of ${(logical.allowedValues ?? []).join(', ')}${required})`;
      case 'currencyCode':
        return `${label} (currency: one of ${(logical.allowedValues ?? []).join(', ')}${required})`;
    }
  }
  switch (fieldType.kind) {
    case 'textFieldType':
      return `${String(field.label)} (text${required}${unique})`;
    case 'integerFieldType':
      return `${String(field.label)} (whole number${required}${unique})`;
    case 'dateFieldType':
      return `${String(field.label)} (date${required})`;
    case 'booleanFieldType':
      return `${String(field.label)} (yes or no${required})`;
    case 'enumFieldType':
      return `${String(field.label)} (one of ${optionLabels(field)
        .map((option) => `"${option}"`)
        .join(', ')}${required})`;
    default:
      return `${String(field.label)} (${String(fieldType.kind)}${required})`;
  }
}

const logicalByDefinition = new WeakMap<
  object,
  ReadonlyMap<string, LogicalFieldBinding>
>();
/** The definition's logical field bindings, or none when it declares none. */
function logicalBindingsOf(
  to: DiffDefinition,
): ReadonlyMap<string, LogicalFieldBinding> {
  const known = logicalByDefinition.get(to);
  if (known) return known;
  const outcome = deriveLogicalFieldBindings(
    to as unknown as Parameters<typeof deriveLogicalFieldBindings>[0],
  );
  const map = new Map(
    outcome.status === 'bound'
      ? outcome.bindings.map((b) => [String(b.fieldId), b] as const)
      : [],
  );
  logicalByDefinition.set(to, map);
  return map;
}

function optionLabels(field: Json): string[] {
  const fieldType = field.fieldType as Json;
  return fieldType.kind === 'enumFieldType'
    ? (fieldType.options as Json[])
        .slice()
        .sort((l, r) => Number(l.orderKey) - Number(r.orderKey))
        .map((option) => String(option.label))
    : [];
}

function storageSentence(kinds: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const words: Record<string, [string, string]> = {
    addColumn: ['a new column', 'new columns'],
    createIndex: ['a new index', 'new indexes'],
    createTable: ['a new table', 'new tables'],
    widenEnumDomain: [
      'a wider list of allowed choices',
      'wider lists of allowed choices',
    ],
  };
  return `${[...counts.entries()]
    .map(([kind, count]) => {
      const [one, many] = words[kind] ?? [kind, `${kind} x${String(count)}`];
      return count === 1 ? one : `${String(count)} ${many}`;
    })
    .join(', ')}.`;
}

function humanKind(kind: string): string {
  return kind
    .replace(/Definition$/u, '')
    .replace(/[A-Z]/gu, (c) => ` ${c.toLowerCase()}`);
}

/** FEE-28-1: whether a percentage is posted to the income its base is. */
function sameIncome(
  plan: BillingPlan,
  { id, base }: { id: string; base: { componentId: string } },
): boolean {
  const drafts = plan.bindings?.drafts;
  const role = (componentId: string) =>
    drafts?.lines?.find((entry) => entry.componentId === componentId)?.roleId;
  return drafts !== undefined && role(id) === role(base.componentId);
}

/**
 * BILLING-BINDINGS 1a (design §3.2): what a binding bills, the actions it
 * adds, the invoice fields it makes optional, who can use the actions (the
 * staff roles holding all permissions) and that a person confirms each.
 */
function billingBindingSentence(
  from: DiffDefinition,
  to: DiffDefinition,
  plan: BillingPlan,
): string {
  const b = plan.bindings!;
  const label = (rows: readonly Json[] | undefined, key: string, id: string) =>
    String(rows?.find((row) => row[key] === id)?.label ?? id);
  const target = (value: unknown) => String((value as Json).targetId);
  const evidence = (to.queries as readonly Json[]).find(
    (q) => q.queryId === b.evidenceQueryId,
  );
  const billed = evidence ? target(evidence.sourceEntity) : b.evidenceQueryId;
  // BILLING-MANY-1: a named binding is named, and the plans that bill the
  // same record type beside it are said below.
  const name = bindingNameOf(billed, b.quoteQueryId);
  const beside = (to.billingPlans ?? []).filter(
    (p) =>
      p.id !== plan.id && p.bindings?.evidenceQueryId === b.evidenceQueryId,
  );
  const interval = b.agreedInterval;
  // BILLING-BINDINGS 1b: possession bills the hand-over to its return on
  // the tracked slot, within the agreed dates' cycles. One booking with use
  // per record (1B2 fix round 1: a second is refused, by name).
  const arrears = b.arrearsSource;
  const possession = arrears?.kind === 'evidenceQuery' ? arrears : undefined;
  const slotBooking = possession
    ? (to.operations ?? [])
        .map((op) => op.booking as Json | undefined)
        .find((booking) => booking?.slotId === possession.subjectId)
    : undefined;
  const parts = [
    `Bills “${label(to.entities, 'entityId', billed)}”${name ? ` as “${bindingWords(name)}”` : ''} under rate plan “${plan.id}” version ${plan.version}` +
      (possession
        ? `, from the hand-over of the booked “${label(to.entities, 'entityId', String(slotBooking?.resourceEntity ?? possession.subjectId))}” to its return (one booking per “${label(to.entities, 'entityId', billed)}”)`
        : '') +
      (interval
        ? `${possession ? ', in cycles' : ''}, from the agreed “${label(to.fields, 'fieldId', interval.startFieldId)}” to “${label(to.fields, 'fieldId', interval.endFieldId)}” (${interval.zone}).`
        : '.'),
  ];
  // CUSTOMIZE-FORMS-2 (P2): the preview names every field a role reads, so
  // the owner sees which customer, currency and quantity are billed.
  if (interval) {
    const linkLabel = relationLabels(to);
    const read = (id: string) =>
      (to.fields as readonly Json[] | undefined)?.some((f) => f.fieldId === id)
        ? label(to.fields, 'fieldId', id)
        : linkLabel(id);
    const reads = [
      `the customer from “${read(interval.customerFieldId)}”`,
      `the currency from “${read(interval.currencyFieldId)}”`,
      ...(interval.quantityFieldId !== undefined
        ? [`the quantity from “${read(interval.quantityFieldId)}”`]
        : []),
    ];
    parts.push(`Reads ${reads.slice(0, -1).join(', ')} and ${reads.at(-1)!}.`);
  }
  if (possession) {
    const rule = possession.earlyReturn;
    const term = rule?.minimumTerm
      ? ` and for at least ${String(rule.minimumTerm.count)} ${rule.minimumTerm.period}(s)`
      : '';
    parts.push(
      !rule
        ? 'An early return bills only the time held.'
        : rule.bill === 'agreedEnd'
          ? `An early return still bills to the agreed end${term}.`
          : `An early return bills to the return${term}.`,
    );
    if (possession.earlyHandOver)
      parts.push(EARLY_START_EFFECTS[possession.earlyHandOver]);
  }
  const by = b.pricedBy;
  if (by) {
    const linkLabel = relationLabels(to);
    const item = by.item && label(to.entities, 'entityId', by.item.entityId);
    parts.push(
      ...pricedBySentences(
        [
          ...(item ? [`each ${item}`] : []),
          ...(by.group
            ? [
                `each ${linkLabel(by.group.relationId)}${item ? ` of ${item}` : ''}`,
              ]
            : []),
        ].join(', and '),
        {
          booked: by.item?.source.kind === 'booked',
          gaps: by.gaps !== undefined,
        },
      ),
    );
  }
  if (b.serviceEnds)
    parts.push(
      ...serviceEndSentences(
        b.serviceEnds.kind,
        label(to.entities, 'entityId', billed),
        b.serviceEnds.kind === 'onDay'
          ? label(to.fields, 'fieldId', b.serviceEnds.fieldId)
          : undefined,
      ),
    );
  if (b.rhythm)
    parts.push(
      ...rhythmSentences(
        b.rhythm,
        label(to.entities, 'entityId', billed),
        possession !== undefined,
        plan.schedule,
      ),
    );
  // The labels the actions carry, so the approver reads the real buttons.
  const action = (id: string, usual: string) =>
    String(
      (to.operations as readonly Json[] | undefined)?.find(
        (op) => op.operationId === id,
      )?.label ?? usual,
    );
  const actions = [
    action(b.publishOperationId, 'Publish prices'),
    action(b.overrideOperationId, 'Override price'),
    action(b.assignmentOperationId, 'Assign price'),
  ];
  const drafts = b.drafts;
  const generate =
    drafts && action(drafts.generateOperationId, 'Generate charges');
  // One Generate per record type: a binding beside one that drafts joins it.
  // SEVERAL-UNITS-1: so do the rules of a record and those of its lines.
  const together = (to.billingPlans ?? []).filter(
    (p) =>
      drafts &&
      p.id !== plan.id &&
      p.bindings?.drafts?.generateOperationId === drafts.generateOperationId,
  );
  // The binding that made Generate is the one its action reads back.
  const generates = (to.operations as readonly Json[] | undefined)?.find(
    (op) => op.operationId === drafts?.generateOperationId,
  );
  const joins =
    together.length > 0 &&
    generates !== undefined &&
    (drafts?.within
      ? (from.operations as readonly Json[] | undefined)?.some(
          (op) => op.operationId === drafts.generateOperationId,
        ) === true
      : target(generates.readBack) !== b.quoteQueryId);
  if (generate && !joins) actions.push(generate);
  const listed = (names: readonly string[]) =>
    names.length < 2
      ? names.join('')
      : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
  let adds = `Adds actions ${listed(actions.map((a) => `“${a}”`))}`;
  if (drafts) {
    const document = label(to.entities, 'entityId', drafts.documentEntityId);
    const lines = (drafts.lines ?? []).map((entry) => {
      const code = entry.taxCode;
      const classes = [
        ...(entry.roleId
          ? [`posting role ${postingRoleLabel(entry.roleId)}`]
          : []),
        ...(code && 'code' in code
          ? [`tax ${code.code}`]
          : code && 'kind' in code
            ? [`tax by the rules for “${code.kind}”`]
            : code
              ? [`tax from “${label(to.fields, 'fieldId', code.fieldId)}”`]
              : []),
      ];
      return `${entry.componentId}${classes.length ? ' → ' + classes.join(', ') : ''}`;
    });
    if (drafts.wordsFieldId)
      lines.push(
        `the rates used and why in “${label(to.fields, 'fieldId', drafts.wordsFieldId)}” on each line`,
      );
    if (joins) adds += `; “${generate!}” drafts these charges too`;
    adds += ` (drafts “${document}”${lines.length ? ': ' + lines.join('; ') : ''})`;
    // The two fields Generate cannot fill become optional (design §1.1): the
    // invoice's name (its first field) and its lines' line number. Each is
    // named unless the parent release already had it optional.
    const lineEntity = to.relations?.find(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        target(r.targetEntity) === drafts.documentEntityId,
    );
    const lineEntityId = lineEntity ? target(lineEntity.sourceEntity) : '';
    const nameField = to.fields
      .filter(
        (f) =>
          target(f.entity) === drafts.documentEntityId &&
          String(f.fieldId).includes(':field.'),
      )
      .sort((x, y) => Number(x.orderKey) - Number(y.orderKey))[0];
    const relaxed = to.fields.filter(
      (field) =>
        (field === nameField ||
          field.fieldId ===
            lineEntityId.replace(':entity.', ':field.') + '_line_number') &&
        field.presence === 'optional' &&
        from.fields.find((f) => f.fieldId === field.fieldId)?.presence !==
          'optional',
    );
    adds += '.';
    parts.push(adds);
    if (relaxed.length)
      parts.push(
        `Makes ${listed(
          relaxed.map((field) =>
            target(field.entity) === drafts.documentEntityId
              ? `“${String(field.label)}” on ${document}`
              : `“${String(field.label)}” on its lines`,
          ),
        )} optional so charges can be drafted.`,
      );
  } else parts.push(adds + '.');
  const billedLabel = label(to.entities, 'entityId', billed);
  // BILLING-FOLLOWUPS-1: what Generate does with dates an earlier rule billed
  // (`refuseChargedBefore`). A rule that was rolled back leaves no trace in the
  // release, so this is said of every rule that drafts.
  const forDays = [plan, ...together].some((p) =>
    p.components.some(
      (c) =>
        c.kind === 'time' ||
        (c.kind === 'fixed' && c.occurrence.kind === 'recurring'),
    ),
  );
  const billedBefore = forDays
    ? ` An existing “${billedLabel}” already billed for those dates under a rate plan that is no longer bound is refused, with all its charges, until that invoice is voided or that rate plan is bound again.`
    : '';
  if (generate && !together.length)
    parts.push(
      `Once this is live and priced, “${generate}” on an existing “${billedLabel}” drafts these charges for its earlier dates too.${billedBefore}`,
    );
  // REPEAT-BILL-1: a rule that joins one whose drafts are prepared.
  if (together.some((p) => p.bindings!.drafts?.prepared))
    parts.push(
      `The drafts of “${billedLabel}” are prepared on the day they are due already, and from then on with these charges too.`,
    );
  // BOOKED-STAGES-1: where Generate is limited to stages, its approver reads it.
  // SEVERAL-UNITS-1: a line is drafted by the Generate of its record.
  const within = drafts?.within;
  const record = within
    ? target(
        to.relations?.find((r) => r.relationId === within.relationId)
          ?.targetEntity,
      )
    : billed;
  const recordLabel = label(to.entities, 'entityId', record);
  if (within)
    parts.push(
      `“${generate!}” is on the “${recordLabel}”: one press drafts the “${recordLabel}” and all its “${billedLabel}” onto one “${label(to.entities, 'entityId', drafts!.documentEntityId)}”, and each line of it says which of the “${billedLabel}” it is for. One that was not handed over yet, or whose hand-over was taken back, is left out and named. An approval that depends on the amount sees the sum of all of them.`,
    );
  const stages =
    generate &&
    chargeStagesSentence(
      to,
      record,
      recordLabel,
      generate,
      generates?.precondition,
    );
  if (stages) parts.push(stages);
  const lineStages = lineStagesSentence(
    to,
    billed,
    billedLabel,
    within?.stages?.states,
  );
  if (lineStages) parts.push(lineStages);
  if (beside.length) {
    const plans = (list: typeof beside) => listed(list.map((p) => `“${p.id}”`));
    parts.push(
      `“${billedLabel}” is also billed by rate plan ${plans(beside)}.`,
    );
    if (drafts && together.length)
      parts.push(
        `“${generate!}” drafts every one of them onto the same “${label(to.entities, 'entityId', drafts.documentEntityId)}”: if one cannot be drafted, nothing is. Once this is live and priced, the next “${generate!}” on an existing “${billedLabel}” also drafts these charges for its earlier dates, even when its other charges are already invoiced.${billedBefore}`,
      );
    const quoted = [plan, ...beside].filter((p) => !p.bindings!.drafts);
    if (quoted.length && quoted.length <= beside.length)
      parts.push(
        `Rate plan ${plans(quoted)} only quotes: its charges are never drafted.`,
      );
    if (
      together.length &&
      [plan, ...together].some((p) =>
        p.components.some((c) => 'timing' in c && c.timing?.when === 'advance'),
      )
    )
      parts.push(
        'An invoice posts only once every charge on it is earned, so a charge billed in advance holds back the others on that invoice.',
      );
  }
  // When each charge bills: one clause per component (bindRatePlan writes
  // timing with the binding). Absent timing is arrears.
  for (const c of plan.components) {
    const timing = 'timing' in c ? c.timing : undefined;
    parts.push(
      timing?.when === 'advance'
        ? `“${c.id}” bills in advance; an early end ${timing.earlyEnd === 'prorateAndRefund' ? 'gives back what was not used: the time then costs what these prices say for it, and a credit note for the rest is drafted for a person to issue' : timing.earlyEnd === 'keepPaidPeriod' ? 'keeps the paid period' : 'keeps the paid period; of a cancelled record it keeps only what was billed before'}.`
        : `“${c.id}” bills in arrears.`,
    );
  }
  const all = (to.staffRoles ?? []).filter(
    (role) => role.applicationPermissions === 'all',
  );
  parts.push(
    to.staffRoles === undefined
      ? 'Who can use them: roles with all permissions. Other roles cannot be given them yet.'
      : all.length
        ? `Who can use them: ${listed(all.map((role) => `“${role.label}”`))} (all permissions). Other roles cannot be given them yet.`
        : 'Who can use them: nobody yet, because no role holds all permissions.',
  );
  parts.push(
    'A person confirms each of these actions, also when the assistant proposes it.',
  );
  return parts.join(' ');
}

function billingScheduleText(schedule: BillingSchedule): string {
  if (schedule.kind !== 'onServiceEnd' && schedule.orWhen)
    return `${billingScheduleText({ ...schedule, orWhen: undefined })}, and as soon as the price of that period is reached`;
  switch (schedule.kind) {
    case 'onServiceEnd':
      return schedule.orWith
        ? 'at service end, or sooner with the first bill of the time it belongs to'
        : 'at service end';
    case 'anniversary':
      return `every ${schedule.months} month(s) from the original anniversary`;
    case 'fixedDays':
      return `every ${schedule.days} local day(s)`;
    case 'calendarMonth':
      if (schedule.closingDay !== undefined)
        return closingDayWords(schedule.closingDay);
      return `at ${String(Math.floor(schedule.boundaryMinutes / 60)).padStart(2, '0')}:${String(schedule.boundaryMinutes % 60).padStart(2, '0')} on the first local day of the month`;
  }
}

const COMPARISON_WORDS: Record<string, string> = {
  equal: 'is',
  notEqual: 'is not',
  lessThan: 'is below',
  lessThanOrEqual: 'is at most',
  greaterThan: 'is above',
  greaterThanOrEqual: 'is at least',
};

/** FORMULAS-1: a formula of a rule as a person would type it. */
function workedWords(
  expression: DerivedTerm,
  label: (fieldId: string) => string,
  choice: (value: unknown) => string | undefined,
): string {
  const options = (term: DerivedTerm): { id: string; label: string }[] => [
    ...(term.kind === 'textLiteral' && choice(term.value) !== undefined
      ? [{ id: term.value, label: choice(term.value)! }]
      : []),
    ...childrenOf(term).flatMap(options),
  ];
  return formulaText(expression as unknown as DerivedValueTerm, [
    ...[...termHeaderReads(expression)].map(({ relationId, fieldId }) => ({
      fieldId,
      label: label(fieldId),
      relationId,
      link: label(relationId),
    })),
    ...[...derivedOperandIds(expression)].map((fieldId) => ({
      fieldId,
      label: label(fieldId),
      options: options(expression),
    })),
  ]);
}

/** A tone rule's condition in words, for the approval diff (any kernel shape). */
function describeCondition(
  when: RulePredicate,
  label: (fieldId: string) => string,
  /** The words of a choice, for a value that is one. */
  choice: (value: unknown) => string | undefined,
): string {
  const operand = (o: RuleOperand): string =>
    o.kind === 'literal'
      ? JSON.stringify(choice(o.scalar.value) ?? o.scalar.value)
      : o.kind === 'field'
        ? `${label(o.fieldId)}${o.select === 'textLength' ? ' length' : ''}`
        : o.kind === 'link'
          ? label(o.relationId)
          : o.kind === 'worked'
            ? workedWords(o.expression, label, choice)
            : `${o.relationIds.join(' > ')} > ${label(o.fieldId)}`;
  switch (when.kind) {
    case 'comparison':
      return `${operand(when.left)} ${COMPARISON_WORDS[when.operator] ?? when.operator} ${operand(when.right)}`;
    case 'required':
      return `${operand(when.operand)} has a value`;
    case 'not':
      return when.term.kind === 'required'
        ? `${operand(when.term.operand)} is empty`
        : `not (${describeCondition(when.term, label, choice)})`;
    case 'all':
    case 'any':
      return when.terms
        .map((term) => `(${describeCondition(term, label, choice)})`)
        .join(when.kind === 'all' ? ' and ' : ' or ');
  }
}

/** The publish diff of a v2 body: grain, groups, measures, joins, filters,
 * outputs and the grants and access path it needs. */
function describeV2(
  definition: { entities: readonly Record<string, unknown>[] },
  body: LinkedReportBody,
) {
  const label = (id: string) =>
    String(definition.entities.find((e) => e.entityId === id)?.label ?? id);
  const at = (f: { fieldId: string; via?: readonly string[] | undefined }) =>
    (f.via ? f.via.join(' › ') + ' › ' : '') + f.fieldId;
  const dims = body.dimensions.map((d) =>
    d.kind === 'calendar'
      ? `${at(d)} by ${d.unit}`
      : d.kind === 'age'
        ? `${at(d)} age in ${d.bands.map((b) => b.label).join(', ')} (absent: ${d.absentLabel})`
        : at(d),
  );
  const measures = body.measures.map((m) =>
    m.kind === 'approved'
      ? `approved measure ${m.measureId} at contract ${m.contractDigest.slice(0, 12)}`
      : `${m.label} (${m.operator.kind}${'fieldId' in m.operator ? ' of ' + at(m.operator) : 'via' in m.operator ? ' of ' + m.operator.via.join(' › ') : ''})`,
  );
  return `One row per ${body.source.grain === 'line' ? 'line of ' : ''}${label(body.source.entityId)}.${papersSentence(definition, body)} Groups: ${dims.join(', ') || 'none'}.${pivotSentence(body, at)} Measures: ${measures.join(', ')}. Joins: ${body.links.map((l) => `${l.via.join(' › ')} to ${label(l.entityId)}${l.required ? ' (required parent)' : ''}`).join(', ') || 'none'}. Filters: ${body.filters.map(at).join(', ') || 'none'}. Outputs: ${outputWords(body)}. Requires the source read, each joined record type's read and read access to each selected operand; a hidden linked record is grouped as Restricted. Ages and periods use the company business date captured once per run. CSV requires export authority. Access path: tenant, environment, ${body.source.scope === 'company' ? 'company, ' : ''}${body.filters
    .filter((f) => f.kind === 'dateRange')
    .map((f) => f.fieldId + ', ')
    .join('')}record ID.`;
}

const CHART_WORDS = {
  bars: 'bars, the largest by name and the others as one',
  line: 'a line over time',
  stacked: 'one bar for each first group, divided by the second,',
  heat: 'a shaded grid of the first group by the second',
} as const;
/** REPORT-OPENS-1: what a report of money does with void papers. */
function papersSentence(
  definition: object,
  body: ReportRevision['body'],
): string {
  const { source } = body;
  const paper =
    'parentRelationId' in source && source.parentRelationId
      ? (
          (definition as { relations?: readonly Json[] }).relations?.find(
            (r) => r.relationId === source.parentRelationId,
          )?.targetEntity as { targetId?: string } | undefined
        )?.targetId
      : source.entityId;
  if ('voidPapers' in body && body.voidPapers)
    return ' Void papers are left out of every figure, unless the reader asks for them on the page; the page says which.';
  return paper &&
    voidPapersOf(definition, paper) &&
    body.operands.some((o) => o.currency)
    ? ' Void papers are counted in its figures, and the page says so.'
    : '';
}

/** What a report comes as. A chart says what it draws and that it adds no
 * right: it is made of the rows the same person reads in the table. */
function outputWords(body: ReportRevision['body']): string {
  const chart = reportChartOf(body);
  const measure = body.measures.find((m) => m.measureId === chart?.measureId);
  return (
    body.outputs.map((o) => o.kind).join(', ') +
    (chart
      ? ` (${CHART_WORDS[chart.shape]} of ${measure?.kind === 'inline' ? measure.label : 'the approved measure'}, drawn from the rows this person reads in the table)`
      : '')
  );
}

/** RB-1: a v4 body's column axis and subtotals, in words; empty before v4. */
function pivotSentence(
  body: LinkedReportBody,
  at: (f: { fieldId: string; via?: readonly string[] | undefined }) => string,
) {
  if (body.version !== 'grouped-report/v4') return '';
  const c = body.columns;
  return (
    (c
      ? ` Columns: ${at(c)}${c.kind === 'calendar' ? ' by month inside the date range (at most 24)' : c.kind === 'age' ? ` age in ${c.bands.map((b) => b.label).join(', ')} (absent: ${c.absentLabel})` : ''}, with a total for each row and each column.`
      : '') +
    (body.subtotals ? ` Subtotals for each ${at(body.dimensions[0]!)}.` : '')
  );
}

/** How a viewer operand reads in a change summary; never an identifier. */
/** SMALL-GAPS-271: which fields "at least one of these" is about. */
function oneOfWords(
  predicate: Json | undefined,
  fields: readonly Json[],
): string {
  const terms = (predicate?.kind === 'any' ? predicate.terms : []) as Json[];
  const names = terms.flatMap((term) => {
    const operand = term.operand as Json | undefined;
    return term.kind === 'required' && operand?.kind === 'field'
      ? [fields.find(({ fieldId }) => fieldId === operand.fieldId)?.label]
      : [];
  });
  return names.length > 1 && names.length === terms.length
    ? ` At least one of these must be filled in: ${names.map((name) => `“${String(name)}”`).join(', ')}.`
    : '';
}

function viewerOperandLabel(value: string): string | undefined {
  return value === CONTEXT_OPERAND_IDS.currentUser
    ? 'the signed-in person'
    : value === CONTEXT_OPERAND_IDS.currentRecord
      ? "the person looking (the signed-in person's linked record)"
      : undefined;
}

/**
 * MOVE-KIND-1: what the approver reads about what moves mean. Each action
 * the change marks as cancelling the record (new, or an existing one), each
 * one it unmarks, the hold release that follows, and a suggestion for each
 * new or touched action whose label reads like a cancellation but is not
 * marked (the suggestion never marks it).
 */
function moveMeaningSentences(
  from: DiffDefinition,
  to: DiffDefinition,
): string[] {
  const entityLabel = (entityId: string) =>
    String(
      to.entities.find((entity) => entity.entityId === entityId)?.label ??
        entityId,
    );
  const transitionsOf = (definition: DiffDefinition) => {
    const found = new Map<string, { machine: Json; transition: Json }>();
    for (const machine of (definition.stateMachines ?? []) as Json[])
      for (const transition of (machine.transitions ?? []) as Json[])
        found.set(String(transition.transitionId), { machine, transition });
    return found;
  };
  const before = transitionsOf(from);
  const lines: string[] = moveConditionLines(
    from as unknown as Parameters<typeof moveConditionLines>[0],
    to as unknown as Parameters<typeof moveConditionLines>[1],
  );
  // JOB-RIGHT-1: what outlasts a change of another record.
  lines.push(...keptRecordLines(from, to));
  // JOB-RIGHT-1: an app may hold an action past a posting from before that was
  // refused; whoever approves the next change of that record type reads it.
  const about = (definition: DiffDefinition, entityId: string) =>
    JSON.stringify([
      (definition.stateMachines ?? []).filter(
        (m) => ((m as Json).entity as Json).targetId === entityId,
      ),
      definition.entities.filter((e) => e.entityId === entityId),
      ((definition as unknown as { fields?: Json[] }).fields ?? []).filter(
        (f) => (f.entity as Json).targetId === entityId,
      ),
      (
        (definition as unknown as { postingRules?: Json[] }).postingRules ?? []
      ).filter((p) => p.sourceTypeId === entityId),
    ]);
  for (const { entityId, stands } of unpostedEntrances(to))
    if (about(from, entityId) !== about(to, entityId)) lines.push(stands);
  for (const [id, { machine, transition }] of transitionsOf(to)) {
    const was = before.get(id)?.transition;
    const cancels = transition.meaning === 'cancels';
    const wasCancels = was?.meaning === 'cancels';
    const label = String(transition.label);
    const record = entityLabel(String((machine.entity as Json).targetId));
    if (cancels && !wasCancels)
      lines.push(
        `${label} ${was ? 'now cancels' : 'cancels'} the ${record}. ${MOVE_KIND_SENTENCES.cancels} ${MOVE_KIND_SENTENCES.keepsRelease}`,
      );
    else if (!cancels && wasCancels)
      lines.push(
        `${label} no longer cancels the ${record}. Where it releases held stock today, it still does.`,
      );
    else if (!cancels && was === undefined && looksLikeCancellation(label))
      lines.push(MOVE_KIND_SENTENCES.suggest(label));
  }
  lines.push(...reopenedEndSentences(from, to, entityLabel));
  // The holds the change re-declares: a release move it adds.
  const releasesOf = (definition: DiffDefinition) => {
    const found = new Map<string, readonly string[]>();
    for (const op of (definition.operations ?? []) as Json[]) {
      const hold = (
        (op.lineStock as Json | undefined)?.host as Json | undefined
      )?.hold as Json | undefined;
      if (hold)
        found.set(
          String(op.operationId),
          (hold.releaseMoves as string[] | undefined) ?? [],
        );
    }
    return found;
  };
  const was = releasesOf(from);
  const opLabel = (operationId: string) =>
    String(
      ((to.operations ?? []) as Json[]).find(
        (op) => op.operationId === operationId,
      )?.label ?? operationId,
    );
  for (const [take, releases] of releasesOf(to)) {
    const prior = was.get(take);
    if (prior === undefined) continue;
    const added = releases.filter((m) => !prior.includes(m));
    if (added.length)
      lines.push(
        `Held stock: ${added.map(opLabel).join(', ')} now also ${added.length === 1 ? 'releases' : 'release'} the stock the record holds. A record that holds stock now keeps it until its next move, and a record already in the step ${added.length === 1 ? 'this move leads' : 'these moves lead'} to keeps what it holds until it moves again (nothing is released when this change is published); declining a request for ${added.length === 1 ? 'this move' : 'these moves'} never releases.`,
      );
  }
  return lines;
}

/**
 * HAS-NOW-1: a record waits with its last action until what it has is given
 * back. An action that now leads on from such a last stage takes that away, so
 * the approver reads it, for a type whose records can have something: a booked
 * record, a person's clock, a record a linked step takes. An engine leads on
 * as well: a posting of the record, and money applied to it or taken back.
 */
function reopenedEndSentences(
  from: DiffDefinition,
  to: DiffDefinition,
  entityLabel: (entityId: string) => string,
): string[] {
  const design = mergedSteps(to);
  const machines = (of: DiffDefinition) => (of.stateMachines ?? []) as Json[];
  const moves = (machine: Json) => (machine.transitions ?? []) as Json[];
  const stage = (ref: unknown) => String((ref as Json).targetId);
  const entityOf = (machine: Json) => stage(machine.entity);
  const canHave = (machine: Json) =>
    moves(machine).some((move) => stepsOfMove(design, move).length > 0) ||
    ((to.operations ?? []) as Json[]).some(
      (op) =>
        op.lifecycle !== 'retired' &&
        ((op.booking as Json | undefined)?.ownerEntity === entityOf(machine) ||
          (op.timeClock as Json | undefined)?.entityId === entityOf(machine)),
    );
  return machines(to).flatMap((machine) => {
    const old = machines(from).find((m) => m.machineId === machine.machineId);
    if (!old || !canHave(machine)) return [];
    return ((old.states ?? []) as Json[]).flatMap((state) => {
      const leaving = (of: Json, all: DiffDefinition) => [
        ...new Set([
          ...moves(of)
            .filter((move) => stage(move.fromState) === state.stateId)
            .map((move) => String(move.label)),
          ...engineActionsFrom(all, of, String(state.stateId)),
        ]),
      ];
      const on = leaving(machine, to);
      if (leaving(old, from).length || !on.length) return [];
      const label = String(state.label);
      return [
        `${on.join(' and ')} ${on.length === 1 ? 'leads' : 'lead'} on from ${label}, so ${label} is no longer the end of a ${entityLabel(entityOf(machine))}. An action that leads to ${label} then no longer waits until bookings are returned, people have clocked out and other records are given back. An action marked as cancelling still waits for bookings and clocks.`,
      ];
    });
  });
}

/** The actions by which an engine moves a record out of this stage. */
function engineActionsFrom(
  of: DiffDefinition,
  machine: Json,
  stateId: string,
): string[] {
  const posts = ((of.operations ?? []) as Json[])
    .filter((operation) => operation.documentPosting)
    // An authored operation names its lifecycle only once it is retired.
    .map((operation): Json => ({ lifecycle: 'active', ...operation }));
  const posting = new Set(
    engineTransitionMoves({ operations: posts })
      .filter(
        (move) =>
          move.recordTypeId === String((machine.entity as Json).targetId) &&
          move.from === stateId,
      )
      .map((move) => move.operationId),
  );
  const money = (of.openItems ?? []).some(
    ({ states: on }) =>
      on?.machineId === machine.machineId &&
      [on?.open, on?.partiallySettled, on?.settled].includes(stateId),
  );
  return [
    ...posts
      .filter((operation) => posting.has(String(operation.operationId)))
      .map((operation) => String(operation.label)),
    ...(money ? ['Applying money or taking it back'] : []),
  ];
}

/** What naming a staff role as the approver means; the booked record's form
 * (BOOKED-STAGES-1) tells its author the same words the approver reads. */
export const NAMED_APPROVER_WAITS =
  "Only people given that role in the record's company can approve; while nobody holds it, requests wait, unless the owner is the only person who may approve. Anyone given that role before it could approve, or before this approval was last taken off, must be given it again: until then they cannot approve, and the owner cannot approve alone in their place.";

/** One person, one step (0300): the form and the reviewer read the same words. */
export const ONE_PERSON_ONE_STEP_WORDS =
  'One person gives one step. The owner may give a second one only when no other active person could give that step, or the one the owner already gave, at that moment; the history then says that one person gave both.';

/** APPROVE-BY-AMOUNT-1: what the author and the reviewer read about amounts. */
export const APPROVAL_BY_AMOUNT_WORDS = `The amount is what the record adds up to when the action is pressed; an amount below zero counts by its size, and a record whose amount cannot be worked out waits. A change of the record after a yes asks again; a change made after the action itself does not, so say separately where the record may still be edited. Whoever may not see the amount cannot approve it. The person who asks does not approve, except that an only owner may give the owner’s own approval. ${ONE_PERSON_ONE_STEP_WORDS}`;

/** APPROVAL-STEPS-1: what the author and the reviewer read about steps. */
export const APPROVAL_IN_ORDER_WORDS =
  'A step is left out only when its condition plainly does not hold. Where it cannot be told, because a value is empty, in another currency or cannot be read, the step is asked and says why. The next one is asked when the one before said yes. A yes covers the whole record with its lines and files, so any change asks again, except for a step that says its yes stays. When the record changes its stage, every yes that was not used ends. After the action a save that changes what an approved step went by is refused, and so is one that would make a step necessary that was left out. An amount below zero is less than any limit: give a credit a condition of its own. Whoever may not see what a step goes by cannot approve it. The person who asks does not approve, except that an only owner may give the owner’s own approval.';
/** What may change under a yes that stays. */
export const yesStaysWords = (reads: readonly string[]): string =>
  `It covers only: ${reads.join(', ')}. Everything else, also who is paid, addresses, prices and files, can change without asking this step again`;
/** What a change of the steps does to records that wait. */
export const APPROVAL_ASKED_AGAIN_WORDS =
  'Records that wait for this approval when it goes live, or have a yes that was not used, have to be asked for again. None goes through by itself.';

/** BILL-CONTROL-1: what the author and the approver read of a limit of lines. */
export const LINE_LIMITS_DO_NOT_SEE =
  'The amount of a line is typed apart from its price and its quantity, so a limit on those does not see it: put a limit on that amount too, or on the amount of the whole record. A price or a quantity in another unit is not compared and asks; where the design names no unit and none is chosen here, units are not looked at.';
export const APPROVAL_BY_LINES_WORDS =
  'Over either limit is over; exactly at it is not. While no line is over, nobody is asked for this. A line that cannot be compared, because a figure is missing or the currency or the unit is another, counts as over; one that names no such record does not, unless this says so. The yes is for these lines at these figures: if one of them changes, it is asked for again. Whoever may not read what the lines are compared with cannot approve. The amount of a line is typed apart from its price and quantity, so a limit on those does not see it. What is posted does not change.';

/**
 * OWNER-APPROVER-1 (D2): who may approve is named authority, so every approval
 * put on, taken off, or given another approver, decider right, set of states
 * or requester rule is a sentence the design's reviewer reads.
 */
export function approvalSentences(
  from: DiffDefinition,
  to: DiffDefinition,
): string[] {
  interface Found {
    readonly name: string;
    readonly approval: Json;
    readonly states: string;
    /** The values the approved move asks for, by label. */
    readonly asks: string;
  }
  // LINKED-STEP-MOVE-2: an approval taken off and put on again in one change
  // keeps its move and approver, but may now ask for values.
  const asksOf = (definition: DiffDefinition, transition: Json) =>
    (
      ((transition.approval as Json).argumentFields ??
        transition.argumentFields ??
        []) as Json[]
    )
      .map(
        ({ targetId }) =>
          `"${String(definition.fields.find((field) => field.fieldId === targetId)?.label ?? targetId)}"`,
      )
      .join(', ');
  const found = (definition: DiffDefinition) => {
    const label = (entityId: unknown) =>
      String(
        definition.entities.find((entity) => entity.entityId === entityId)
          ?.label ?? entityId,
      );
    const all = new Map<string, Found>();
    const stateLabels = new Map<unknown, string>();
    for (const machine of definition.stateMachines ?? []) {
      if (machine.lifecycle === 'retired') continue;
      for (const state of machine.states as Json[])
        stateLabels.set(state.stateId, String(state.label));
      for (const transition of machine.transitions as Json[])
        if (transition.approval)
          all.set(String(transition.transitionId), {
            name: `${label((machine.entity as Json).targetId)} "${String(transition.label)}"`,
            approval: transition.approval as Json,
            states: '',
            asks: asksOf(definition, transition),
          });
    }
    for (const operation of definition.operations ?? [])
      if (operation.changeApproval && operation.lifecycle !== 'retired') {
        const approval = operation.changeApproval as Json;
        all.set(String(operation.operationId), {
          name: `${label(((operation.effect as Json).entity as Json).targetId)} edits`,
          approval,
          states: ((approval.whileIn ?? []) as Json[])
            .map(
              (state) =>
                `"${stateLabels.get(state.targetId) ?? String(state.targetId)}"`,
            )
            .join(', '),
          asks: '',
        });
      }
    return all;
  };
  const role = (definition: DiffDefinition, approval: Json) => {
    const key = (approval.approver as Json | undefined)?.roleKey;
    return key === undefined
      ? undefined
      : `the staff role "${
          definition.staffRoles?.find((one) => one.roleKey === key)?.label ??
          String(key)
        }"`;
  };
  /** The amount as the design compiles it, with its one currency. */
  const amountOf = (definition: DiffDefinition, approval: Json) => {
    const type = definition.permissions?.find(
      (one) => one.permissionId === (approval.decider as Json).targetId,
    ) as Json | undefined;
    if (!approval.amount || !type) return undefined;
    const compiled = compiledApprovalAmount(
      definition as never,
      String((type.resource as Json).targetId),
      approval.amount as Json,
    );
    return 'rule' in compiled ? undefined : compiled;
  };
  // APPROVE-BY-AMOUNT-1: every limit, in order, with the amount it goes by.
  const byAmount = (definition: DiffDefinition, approval: Json) => {
    const steps = approval.steps as
      | readonly {
          above: string;
          approver: { kind: string; roleKey?: string };
        }[]
      | undefined;
    if (!steps) return undefined;
    const { fieldId } = approval.amount as { fieldId?: string };
    const currencyCode = amountOf(definition, approval)?.currencyCode;
    const from = definition as unknown as Record<string, Json[] | undefined>;
    const label =
      fieldId === undefined
        ? 'the total with taxes and charges'
        : `"${String([from.fields, from.rollups, from.derivedTotals].flatMap((all) => all ?? []).find((one) => one.fieldId === fieldId)?.label ?? fieldId)}"`;
    const money = (limit: string) =>
      `${limit.replace(/\B(?=(?:\d{3})+\.)/gu, ',')}${currencyCode ? ` ${currencyCode}` : ''}`;
    return `amount (${label}): up to ${money(steps[0]!.above)} nobody approves${steps
      .map(
        ({ above, approver }, at) =>
          `; above ${money(above)} ${
            approver.kind === 'owner'
              ? 'the owner'
              : role(definition, { approver } as Json)!
          }${at ? ', after the one before' : ''}`,
      )
      .join('')}`;
  };
  // BILL-CONTROL-1: what each line is compared with, how far it may be above,
  // and who lets it through.
  const byLines = (definition: DiffDefinition, approval: Json) => {
    const lines = approval.lines as
      | {
          relationId: string;
          checks: readonly LineLimit[];
          approver: { kind: string; roleKey?: string };
        }
      | undefined;
    const type = definition.permissions?.find(
      (one) => one.permissionId === (approval.decider as Json).targetId,
    ) as Json | undefined;
    if (!lines || !type) return undefined;
    const offer = lineLimitOffers(
      definition,
      String((type.resource as Json).targetId),
    ).find((one) => one.relationId === lines.relationId);
    const said = lines.checks.map((check) => {
      const figure = offer?.figures.find(
        ({ fieldId }) => fieldId === check.fieldId,
      )?.label;
      const against = offer?.against.find(
        (one) =>
          one.fieldId === check.againstFieldId &&
          one.through.join() === check.through.join(),
      )?.label;
      return `"${figure ?? check.fieldId}"${check.together ? ' of all lines that name the same record together' : ''} may be at most ${limitWords(check)} above "${against ?? check.againstFieldId}"${check.whenNone ? '; a line that names no such record needs it too' : ''}; ${unitWords(definition, check)}`;
    });
    return `its lines (${offer?.label ?? lines.relationId}): ${said.join('; ')}; a line above that needs ${
      lines.approver.kind === 'owner'
        ? 'the owner'
        : role(definition, { approver: lines.approver } as Json)!
    }, who says why`;
  };
  // APPROVAL-STEPS-1: every step in order: when it is asked, who answers it,
  // and what a yes to it covers.
  const inOrder = (definition: DiffDefinition, approval: Json) => {
    const type = definition.permissions?.find(
      (one) => one.permissionId === (approval.decider as Json).targetId,
    ) as Json | undefined;
    if (!approval.inOrder || !type) return undefined;
    const made = compiledStepsInOrder(
      definition,
      String((type.resource as Json).targetId),
      approval.inOrder as ApprovalInOrder,
    );
    if ('rule' in made) return undefined;
    const { steps, inOrder: rest } = made;
    const label = (key: string) =>
      rest.known.find((one) => one.key === key)!.label;
    const said = steps.map(({ approver, order }, at) => {
      const { round, words, only, reads = [] } = order!;
      const beside = at > 0 && steps[at - 1]!.order!.round === round;
      const by =
        approver.kind === 'owner'
          ? 'the owner'
          : role(definition, { approver } as Json)!;
      return `${String(at + 1)}. ${beside ? 'at the same time, ' : at ? 'then ' : ''}${by}, ${words === undefined ? 'always' : `when ${words}`}${only ? ` (this yes stays when something else changes. ${yesStaysWords(reads.map(label))})` : ''}`;
    });
    return `steps: ${said.join('; ')}${rest.severalByOne ? '; one person may give several of them, never of what they asked for' : ''}${
      steps.some(({ order }) => order!.only) &&
      steps.every(({ order }) => order!.when)
        ? '. After the last yes these things can change and nobody is asked, because no step that is always asked covers the whole record'
        : ''
    }`;
  };
  const right = (definition: DiffDefinition, approval: Json) => {
    const id = (approval.decider as Json).targetId;
    return `anyone who may "${String(
      definition.permissions?.find((one) => one.permissionId === id)?.label ??
        id,
    )}"`;
  };
  const who = (definition: DiffDefinition, approval: Json) =>
    inOrder(definition, approval) ??
    ([byLines(definition, approval), byAmount(definition, approval)]
      .filter((one) => one !== undefined)
      .join('; and by ') ||
      role(definition, approval) ||
      right(definition, approval));
  const waits = (approval: Json) =>
    approval.inOrder
      ? ` ${APPROVAL_IN_ORDER_WORDS}${(approval.inOrder as ApprovalInOrder).severalByOne ? '' : ` ${ONE_PERSON_ONE_STEP_WORDS}`} ${NAMED_APPROVER_WAITS}`
      : approval.lines && !approval.steps
        ? ` ${APPROVAL_BY_LINES_WORDS} ${ONE_PERSON_ONE_STEP_WORDS} ${NAMED_APPROVER_WAITS}`
        : (approval.lines ? ` ${APPROVAL_BY_LINES_WORDS}` : '') +
          amountWaits(approval);
  const amountWaits = (approval: Json) =>
    approval.steps
      ? ` ${APPROVAL_BY_AMOUNT_WORDS}${amountOf(to, approval)?.currencyFieldId ? ' A record in another currency is not compared with the limits: it needs every one of these approvals.' : ''} ${NAMED_APPROVER_WAITS}`
      : approval.approver
        ? ` ${NAMED_APPROVER_WAITS}`
        : '';
  // APPROVAL-FORM-2 (S1): going live takes a retired right out of every
  // holder's role (0217); only the owner seat keeps it, and putting the
  // approval back returns it to nobody.
  const lost = (approval: Json) =>
    to.permissions?.some(
      (one) =>
        one.permissionId === (approval.decider as Json).targetId &&
        (one as Json).lifecycle !== 'retired',
    )
      ? ''
      : ` When this goes live, everyone but the owner loses the right to approve it. If the approval is put back later, the people who approve must be given ${role(from, approval) ?? 'their staff role'} again.`;
  // A named approver narrows the asker too.
  const ifHeld = (approval: Json) =>
    approval.approver ? ', if they hold that role' : '';
  const before = found(from);
  const after = found(to);
  const lines: string[] = [];
  for (const [id, { name, approval, states, asks }] of after) {
    const was = before.get(id);
    const asked = `${name}: the person who asks for the approval enters ${asks}, and the approval covers those values.`;
    const may = approval.requesterMayDecide === true;
    const place = states ? ` while in ${states}` : '';
    if (!was) {
      lines.push(
        `${name}: now needs an approval${place}, decided by ${who(to, approval)}.${may ? ` The person who asked may also decide it${ifHeld(approval)}.` : ''}${waits(approval)}`,
      );
      if (asks) lines.push(asked);
      const old = oldBillsNotAsked(to, (item) => item.transitionId === id);
      if (old) lines.push(old);
      continue;
    }
    if (was.asks !== asks)
      lines.push(
        asks ? asked : `${name}: the approval no longer covers ${was.asks}.`,
      );
    if (who(from, was.approval) !== who(to, approval))
      lines.push(
        approval.approver ||
          approval.steps ||
          approval.lines ||
          approval.inOrder ||
          !was.approval.approver
          ? `${name}: decided by ${who(to, approval)} (was ${who(from, was.approval)}).${waits(approval)}${approval.inOrder || was.approval.inOrder ? ` ${APPROVAL_ASKED_AGAIN_WORDS}` : ''}`
          : `${name}: no longer decided by ${who(from, was.approval)} only; ${who(to, approval)} decides.`,
      );
    if (was.states !== states)
      lines.push(
        `${name}: need an approval${place} (was while in ${was.states}).`,
      );
    if ((was.approval.requesterMayDecide === true) !== may)
      lines.push(
        may
          ? `${name}: the person who asked may now decide their own request${ifHeld(approval)}.`
          : `${name}: the person who asked may no longer decide their own request.`,
      );
  }
  for (const [id, { name, approval }] of before)
    if (!after.has(id))
      lines.push(
        `${name}: no longer needs an approval (was decided by ${who(from, approval)}).${lost(approval)}${approval.inOrder ? ' A record that waited for it goes on when somebody presses the action.' : ''}`,
      );
  // BATCH-254: an approval covers the record's documents as they are, and the
  // signed PDF is one of them, so a move that waits for both has an order.
  const waitsForBoth = (definition: DiffDefinition) => {
    const signed = new Set(
      signedMoveGuards(definition).flatMap((guard) => guard.boundOperationIds),
    );
    return new Set(
      (definition.operations ?? []).flatMap((operation) => {
        const move = (
          (operation.effect as Json | undefined)?.transition as Json | undefined
        )?.targetId;
        return signed.has(String(operation.operationId)) && move !== undefined
          ? [String(move)]
          : [];
      }),
    );
  };
  const both = waitsForBoth(to);
  const bothBefore = waitsForBoth(from);
  for (const [id, { name }] of after)
    if (both.has(id) && !(before.has(id) && bothBefore.has(id)))
      lines.push(
        `${name}: it waits for a signature and for an approval. Get the signature first, then ask for the approval: a document made after the approval ends it, and it must be asked for again.`,
      );
  // ONE-DOOR-1: an approval that now covers a linked step says so.
  lines.push(...approvedStepSentences(from, to));
  return lines;
}

/** BOOKING-EDGES-1: what the approver reads about who has the linked record
 * after a step; nothing for one that has to do with no booking. */
function holdWords(
  of: DiffDefinition,
  step: { operationId: string; keeps?: true },
  cancels: boolean,
  a: string,
  target: string,
): { readonly unless: string; readonly stays: string; readonly after: string } {
  const edge = stepEdge(of, step.operationId);
  const does = edge
    ? stepDoes({ ...edge, keeps: step.keeps }, cancels, edge.stopped)
    : 'other';
  if (does === 'other') return { unless: '', stays: '', after: '' };
  const when =
    does === 'lets'
      ? `the ${target} was moved elsewhere or another record still has it`
      : `the ${a} has the ${target} already and somebody moved it since`;
  const then = `the ${a} moves, the ${target} stays, and the page says so`;
  return {
    unless: `, unless ${when}: then ${then}`,
    // The same where the step may stay undone, as a sentence of its own.
    stays: ` Also when ${when}, ${then}.`,
    after: betweenStopped(of, step.operationId)
      ? ` ${keepsSentence(a, target, does === 'keeps')}`
      : '',
  };
}

/** The draft operation that alone writes a minted slip or return type. */
/**
 * LINKED-STEP S1 (note §2): the sentence the approver reads for each step put
 * on or taken off an action, plus the standing line that a person confirms.
 */
function linkedStepSentences(from: DiffDefinition, to: DiffDefinition) {
  const entityLabel = (definition: DiffDefinition, entityId: string) =>
    String(
      definition.entities.find((entity) => entity.entityId === entityId)
        ?.label ?? entityId,
    );
  type Step = {
    stepId: string;
    relationId: string;
    operationId: string;
    operationKind?: 'move' | 'action';
    keeps?: true;
    whenRefused?: 'goOn';
    setField?: StepFieldValue;
    madeBy?: string;
    rule?: RuleOfStep;
  };
  const stepsOf = (stored: DiffDefinition) => {
    const definition = mergedSteps(stored);
    const found = new Map<
      string,
      { step: Step; machine: Json; transition: Json; list: readonly Step[] }
    >();
    for (const machine of (definition.stateMachines ?? []) as Json[])
      for (const transition of (machine.transitions ?? []) as Json[]) {
        const list = stepsOfMove(
          definition,
          transition,
        ) as unknown as readonly Step[];
        for (const step of list)
          found.set(step.stepId, { step, machine, transition, list });
      }
    return found;
  };
  const before = stepsOf(from);
  const after = stepsOf(to);
  const lines: string[] = [];
  // LINKED-STEP-MOVE-2 (review B1): a step's ID names only the record type and
  // the action, so another operation or link on that action keeps the ID.
  // Its answer about who has the record (BOOKING-EDGES-1) is read below.
  const same = (a: Step, b: Step) => {
    const bare = (one: Step) => {
      const rest = { ...one };
      delete rest.keeps;
      return canonicalize(rest);
    };
    return bare(a) === bare(b);
  };
  const actionOf = (
    definition: DiffDefinition,
    { machine, transition }: { machine: Json; transition: Json },
  ) =>
    `${entityLabel(definition, String((machine.entity as Json).targetId))} "${String(transition.label)}"`;
  /** `“Send out” on the Visit its “Visit” link names`. */
  const does = (definition: DiffDefinition, step: Step, own: unknown) => {
    // STEPS-2: on what another step of the same list makes.
    const list = stepsOf(definition).get(step.stepId)?.list;
    if (step.madeBy)
      return storedStepPlace(
        definition,
        String((own as Json).targetId),
        step as never,
        list as never,
      );
    const operation = definition.operations?.find(
      (op) => op.operationId === step.operationId,
    );
    const relation = definition.relations?.find(
      (r) => r.relationId === step.relationId,
    );
    const name = step.setField
      ? setFieldWords(
          settableFields(
            definition,
            String(((relation?.targetEntity ?? own) as Json).targetId),
          ),
          step.setField,
        )
      : String(operation?.label ?? step.operationId);
    if (step.operationKind === 'action' && !relation)
      return `“${name}” on the record itself`;
    const target = relation
      ? entityLabel(
          definition,
          String((relation.targetEntity as Json).targetId),
        )
      : 'linked record';
    return `“${name}” on the ${target} its “${relationLabels(definition)(step.relationId)}” link names`;
  };
  /** The approval the move a step does needs, if any. */
  const stepApproval = (definition: DiffDefinition, step: Step) => {
    if (step.operationKind !== 'move') return undefined;
    const operation = definition.operations?.find(
      (op) => op.operationId === step.operationId,
    );
    const id = (
      (operation?.effect as Json | undefined)?.transition as Json | undefined
    )?.targetId;
    return (definition.stateMachines ?? [])
      .flatMap((machine) => (machine.transitions ?? []) as Json[])
      .find((transition) => transition.transitionId === id)?.approval;
  };
  // BOOKING-EDGES-1 (round 6): the stages that stop bookings decide what a
  // step means for who has the record. When they change, or an answer does,
  // the approver reads every step in use that this touches, with its answer.
  const liveBefore = new Map(liveMoveSteps(from).map((s) => [s.stepId, s]));
  const liveAfter = new Map(liveMoveSteps(to).map((s) => [s.stepId, s]));
  const holdChange = (stepId: string): string[] => {
    const [was, now] = [liveBefore.get(stepId), liveAfter.get(stepId)];
    if (!was || !now) return [];
    const means = (step: typeof was) =>
      stepDoes(step.edge, step.cancels, step.edge.stopped) === 'other'
        ? 'other'
        : asksWhoHas(step)
          ? `asked ${String(step.keeps)}`
          : stepDoes(step.edge, step.cancels, step.edge.stopped);
    const list = (step: typeof was) => [...step.edge.stopped].sort().join();
    const [old, next] = [means(was), means(now)];
    if (old === next && !(asksWhoHas(now) && list(was) !== list(now)))
      return [];
    const record = now.record.toLowerCase();
    const target = now.target.toLowerCase();
    return [
      `${askedStep(now)}: ${
        next === 'keeps'
          ? `it now takes the ${target}, which cannot be booked until the ${record} lets it go.`
          : next === 'lets'
            ? `after this the ${record} no longer has the ${target}.`
            : next === 'other'
              ? `it no longer says who has the ${target}.`
              : keepsSentence(record, target, now.keeps)
      } This counts from the next time somebody does it.`,
    ];
  };
  const operationOfStep = (definition: DiffDefinition, step: Step) =>
    definition.operations?.find((op) => op.operationId === step.operationId);
  const bookingOfStep = (definition: DiffDefinition, step: Step) =>
    operationOfStep(definition, step)?.booking as Json | undefined;
  const labelOfStep = (definition: DiffDefinition, step: Step) =>
    String(operationOfStep(definition, step)?.label ?? 'this step');
  for (const [stepId, { step, machine, transition }] of after) {
    // COMPANY-RULES-1: said with its rule, never as what the action does.
    if (step.rule) continue;
    const was = before.get(stepId);
    if (was && same(was.step, step)) {
      // Review N1: the step stands, but the move it does now waits (or no
      // longer waits) for an approval, and so does this action.
      const waited = stepApproval(from, was.step) !== undefined;
      const waits = stepApproval(to, step) !== undefined;
      if (waited !== waits)
        lines.push(
          waits
            ? `${actionOf(to, { machine, transition })} also does ${does(to, step, machine.entity)}, so it now waits too: unless that record has already moved, neither record moves without an approval that covers it as it is.`
            : `${actionOf(to, { machine, transition })} also does ${does(to, step, machine.entity)}, and no longer waits for an approval of it.`,
        );
      lines.push(...holdChange(stepId));
      // DELIVER-UNIT-1: the step stands; what it hands over is stock now, or
      // no longer.
      const [stocked, stocks] = [
        bookingOfStep(from, was.step),
        bookingOfStep(to, step),
      ].map((one) => one?.stock !== undefined);
      if (stocked !== stocks)
        lines.push(
          `${actionOf(to, { machine, transition })} also does ${does(to, step, machine.entity)}. ${stocks ? stepStockSentence(labelOfStep(to, step)) : 'It no longer moves stock.'}`,
        );
      continue;
    }
    if (was)
      lines.push(
        `${actionOf(to, { machine, transition })} does another linked step from now on: ${does(to, step, machine.entity)}. It no longer does ${does(from, was.step, was.machine.entity)}.`,
      );
    // STEPS-1 (c): an engine action's step, in its own file's words.
    const acts = storedActionSentence(to, machine, transition, step);
    if (acts) {
      lines.push(
        acts,
        'A person confirms; no workflow or assistant can do this step on its own.',
      );
      continue;
    }
    const entity = String((machine.entity as Json).targetId);
    const a = entityLabel(to, entity);
    const toState = String(
      ((machine.states ?? []) as Json[]).find(
        (state) =>
          state.stateId === (transition.toState as Json | undefined)?.targetId,
      )?.label ?? transition.label,
    );
    const relation = ((to.relations ?? []) as Json[]).find(
      (r) => r.relationId === step.relationId,
    );
    const target = relation
      ? entityLabel(to, String((relation.targetEntity as Json).targetId))
      : 'linked record';
    const operation = ((to.operations ?? []) as Json[]).find(
      (op) => op.operationId === step.operationId,
    );
    if (step.operationKind === 'move') {
      // LINKED-STEP-MOVE (note §2 preview sentence).
      const targetMachine = ((to.stateMachines ?? []) as Json[]).find((m) =>
        ((m.transitions ?? []) as Json[]).some(
          (t) =>
            t.transitionId ===
            (
              (operation?.effect as Json | undefined)?.transition as
                Json | undefined
            )?.targetId,
        ),
      );
      const targetTransition = (
        (targetMachine?.transitions ?? []) as Json[]
      ).find(
        (t) =>
          t.transitionId ===
          (
            (operation?.effect as Json | undefined)?.transition as
              Json | undefined
          )?.targetId,
      );
      const stateLabel = (ref: unknown) =>
        String(
          ((targetMachine?.states ?? []) as Json[]).find(
            (state) => state.stateId === (ref as Json | undefined)?.targetId,
          )?.label ?? '?',
        );
      const moveLabel = String(targetTransition?.label ?? 'the move');
      const approved = targetTransition?.approval !== undefined;
      const from = stateLabel(targetTransition?.fromState);
      const toB = stateLabel(targetTransition?.toState);
      const lower = (text: string) => text.toLowerCase();
      const hold = holdWords(
        to,
        step,
        transition.meaning === 'cancels',
        lower(a),
        lower(target),
      );
      lines.push(
        `When a person moves a ${a} to ${toState}, that same confirmation also moves the ${target} it links to from ${from} to ${toB} (${moveLabel}), with the same checks as pressing ${moveLabel}. If the ${lower(target)} was already ${toB} when the person reviewed, the ${lower(a)} moves and both records say so. ${step.whenRefused ? `${goesOnSentence(a, target, moveLabel)}${hold.stays}` : `If the ${lower(target)} cannot be moved — it is not ${from}, its own checks refuse, or the person may not ${lower(moveLabel)} it — the ${lower(a)} does not move${hold.unless}.`} Rules on this move see the ${lower(target)} before it is moved.${approved && !step.whenRefused ? ` ${moveLabel} needs its own approval: without one that covers the ${lower(target)} as it is, neither record moves.` : ''}${hold.after}`,
        'A person confirms; no workflow or assistant can do this step on its own.',
      );
      continue;
    }
    const booking = operation?.booking as Json | undefined;
    const resource = booking
      ? entityLabel(to, String(booking.resourceEntity))
      : 'unit';
    const lower = (text: string) => text.toLowerCase();
    const stock = booking?.stock
      ? ` ${stepStockSentence(labelOfStep(to, step))}`
      : '';
    // LINKED-STEP S2: Return, the second linkable operation.
    if (booking?.operation === 'return') {
      lines.push(
        `When a person moves a ${a} to ${toState}, that same confirmation also returns the ${resource} on the ${target} it links to (Return), all of it that is out, recorded when they confirm. If the person's review showed it already returned on that ${lower(target)}'s booking, and nothing changed before they confirm, the ${lower(a)} completes and both records say who returned it and when. If it cannot be returned — it is not out, or there is no booking — the ${lower(a)} does not move.${stock}`,
        'A person confirms; no workflow or assistant can do this step on its own.',
      );
      continue;
    }
    lines.push(
      `When a person moves a ${a} to ${toState}, that same confirmation also marks the ${resource} on the ${target} it links to as Out (Hand over), recorded when they confirm. If the person's review showed the unit already handed over on that ${lower(target)}'s booking, and nothing changed before they confirm, the ${lower(a)} completes and both records say who handed it over and when. If the unit cannot be handed over — the booking is not confirmed, there is no open booking, or its hours have not started or have already ended — the ${lower(a)} does not move. A ${lower(a)} completed before the booked hours start cannot be completed until they do.${stock}`,
      'A person confirms; no workflow or assistant can do this step on its own.',
    );
  }
  for (const [stepId, { step, machine, transition }] of before) {
    if (after.has(stepId) || step.rule) continue;
    if (step.operationKind === 'move') {
      lines.push(
        `${entityLabel(from, String((machine.entity as Json).targetId))} "${String(transition.label)}" no longer also moves the linked record.`,
      );
      continue;
    }
    const operation = ((from.operations ?? []) as Json[]).find(
      (op) => op.operationId === step.operationId,
    );
    const returns =
      (operation?.booking as Json | undefined)?.operation === 'return';
    lines.push(
      `${entityLabel(from, String((machine.entity as Json).targetId))} "${String(transition.label)}" no longer also ${returns ? 'returns' : 'hands over'} on the linked record.`,
    );
  }
  return lines;
}

/** MAKE-STOCK-1: what the approver reads of goods that go in at a record's cost. */
function finishChangeSentence(to: DiffDefinition, operation: Json): string {
  const block = operation.documentPosting as Json;
  const gathers = block.gathers as Json;
  const label = (key: 'fields' | 'entities', id: string, of: unknown) =>
    String(
      ((to as unknown as Record<string, Json[] | undefined>)[key] ?? []).find(
        (row) => row[id] === of,
      )?.label ?? of,
    );
  const link = (id: unknown) =>
    (to.relations ?? []).find((r) => r.relationId === id) as Json | undefined;
  const record = label(
    'entities',
    'entityId',
    (link((block.roles as Json).costObject)?.targetEntity as Json | undefined)
      ?.targetId,
  );
  const document = label('entities', 'entityId', (block.header as Json).entity);
  const bill = (to.operations ?? []).find(
    (o) => o.operationId === gathers.addCost,
  ) as Json | undefined;
  const costs = label(
    'entities',
    'entityId',
    (bill?.stockCost as Json | undefined)?.entityId,
  );
  const lines = ((gathers.lines as Json[] | undefined) ?? []).map(
    (one) => `"${String(one.label)}"`,
  );
  return `On "${document}", a person confirms "${String(operation.label)}" to put what one "${record}" made into stock at what it cost: parts taken from stock for it, less what was put back, and supplier bill lines that name it. ${lines.length ? `Where the company chose so, ${lines.join(', ')} too, each from the account it names.` : 'Nothing else counts, and hours of own staff are not in it.'} The page shows the amount first; the yes holds for that amount only. When some are finished and others are not, they take a share by "${label('fields', 'fieldId', gathers.quantity)}", and the last take the rest. Confirmation debits inventory and credits the cost of sales and expense accounts the cost stands on; no new account, no bill. It asks for two rights: this one, and "Add ${costs} costs to stock". With stock accounting, an administrator must enable it once; without it, and in closed books, it is refused.`;
}

function lineStockDraftOf(
  definition: DiffDefinition,
  entityId: string,
): Json | undefined {
  const get = entityId.replace(':entity.', ':query.') + '_get';
  return (definition.operations ?? []).find(
    (operation) =>
      ((operation.effect as Json | undefined)?.capability as Json | undefined)
        ?.targetId === LINE_STOCK_DRAFT_CAPABILITY &&
      (operation.readBack as Json | undefined)?.targetId === get,
  );
}

/** One paragraph per newly declared "Lines take stock" (design §4.2). */
/** One sentence per flow the release adds to the stock Lists (BOM-5). */
function itemFlowSentences(from: DiffDefinition, to: DiffDefinition): string[] {
  // A flow declared again, or joined by a new state, keeps its figure id:
  // said as what it now counts.
  const before = new Map(
    itemFlowsOf(from).map((flow) => [flow.figureId, JSON.stringify(flow)]),
  );
  const label = (entityId: string) =>
    String(
      to.entities.find((entity) => entity.entityId === entityId)?.label ??
        entityId,
    );
  return itemFlowsOf(to)
    .filter((flow) => before.get(flow.figureId) !== JSON.stringify(flow))
    .map((flow) => {
      const parent = (to.relations ?? []).find(
        (r) => r.relationId === flow.parentRelationId,
      );
      const record = label(String((parent?.targetEntity as Json).targetId));
      const lines = label(String((parent?.sourceEntity as Json).targetId));
      const states = (to.stateMachines ?? [])
        .flatMap((machine) => (machine.states ?? []) as Json[])
        .filter((state) => flow.states.includes(String(state.stateId)))
        .map((state) => `“${String(state.label)}”`)
        .join(', ');
      const now = before.has(flow.figureId) ? 'now count' : 'count';
      const deduction = flow.settledStockOperationId
        ? flow.direction === 'supply'
          ? ', less confirmed receipts on each line. Marking a receipt ready keeps the full outstanding quantity on order'
          : ', less confirmed issues on each line until they are returned'
        : flow.settledFieldId
          ? ', less what each line records as done'
          : '';
      return `${lines} of "${record}" ${now} toward stock planning as ${flow.direction === 'demand' ? 'demand (Committed)' : 'supply (On order)'} on Stock by item and the Buying worklist while the ${record.toLowerCase()} is ${states}${deduction}.`;
    });
}

const quoteProgress = (label: string) =>
  '“' + label.replace(/[“”]/gu, '$&$&') + '”';

/** UNIT-STOCK-2: a booking role that starts, stops or changes moving stock. */
function unitStockSentences(from: DiffDefinition, to: DiffDefinition) {
  const links = (def: DiffDefinition) =>
    new Map(
      (def.operations ?? []).flatMap((o) => {
        const block = o.documentPosting as Json | undefined;
        return o.lifecycle !== 'retired' && block?.effect === 'transfer'
          ? [[String(o.operationId), block] as const]
          : [];
      }),
    );
  const [before, after] = [links(from), links(to)];
  const said = (def: DiffDefinition, block: Json) => {
    const label = relationLabels(def);
    const roles = block.roles as Record<string, string>;
    const role = String(
      def.operations?.find((o) => o.operationId === (block.custody as Json).out)
        ?.label,
    );
    const unit = String(
      def.entities.find((e) => e.entityId === (block.header as Json).entity)
        ?.label,
    );
    const empty = emptyStockLinks(
      unit,
      Object.entries(roles)
        .filter(([key]) => key !== 'trackingNumber')
        .map(([, id]) => id)
        .filter(
          (id) =>
            def.relations?.find((r) => r.relationId === id)?.required !== true,
        )
        .map(label),
      placeChange(def, roles.location!) ? label(roles.location!) : undefined,
    );
    return {
      role,
      unit,
      empty,
      link: (key: string) => `“${label(roles[key]!)}”`,
      // LOT-SERIAL-2: which of its fields is its own number.
      number:
        roles.trackingNumber === undefined
          ? ''
          : ` An item followed by lot or serial number moves under its “${String(
              def.fields.find((f) => f.fieldId === roles.trackingNumber)?.label,
            )}”.`,
    };
  };
  const out: string[] = [];
  // MOVE-IN-BOOKS-1: said once for each link, whatever roles read it.
  const places = (def: DiffDefinition, blocks: typeof after) =>
    new Map(
      [...blocks.values()].flatMap((block) => {
        const { location } = block.roles as Record<string, string>;
        return placeChange(def, location!) ? [[location!, block] as const] : [];
      }),
    );
  const [fixed, open] = [places(from, before), places(to, after)];
  for (const [link, block] of open)
    if (!fixed.has(link)) {
      const s = said(to, block);
      out.push(
        `Whoever may edit a ${s.unit} may change its ${s.link('location')} after it was saved, each time with a yes and a line in its history. It is refused while the ${s.unit} is booked or out, while its stock still stands at the old place, and while none stands free at the new one. It moves no stock by itself.`,
      );
    }
  for (const [link, block] of fixed)
    if (!open.has(link)) {
      const s = said(from, block);
      out.push(
        `The ${s.link('location')} of a saved ${s.unit} can no longer be changed.`,
      );
    }
  for (const [id, block] of after) {
    const old = before.get(id);
    if (old && JSON.stringify(old.roles) === JSON.stringify(block.roles))
      continue;
    const s = said(to, block);
    out.push(
      `${old ? 'Changes what' : 'From now on,'} “${s.role}” ${old ? 'moves in stock: it' : 'also'} moves one of the ${s.unit}'s ${s.link('item')} from ${s.link('location')} to ${s.link('outLocation')}, and its return moves it back to where it left from. A person confirms the item and both places, and needs the permission to move this stock too. The value of stock does not change.${s.number}${s.empty} ${old ? `This cannot go live while such a ${s.unit} is handed over under the old setting.` : `A ${s.unit} already handed over when this goes live is not moved: stock keeps counting it where it was, and its return moves no stock.`}`,
    );
  }
  for (const [id, block] of before)
    if (!after.has(id)) {
      const s = said(from, block);
      out.push(
        `“${s.role}” and its return no longer move stock. This cannot go live while a ${s.unit} is handed over: return it first.`,
      );
    }
  return out;
}

/** GOING-OUT-1: a role that can now go out after its booked end, or no more. */
function slotLateSentences(from: DiffDefinition, to: DiffDefinition) {
  const allowed = (def: DiffDefinition) =>
    new Map(
      slotLateTargets(def)
        .filter((t) => t.allowed)
        .map((t) => [t.slotId, t]),
    );
  const [before, after] = [allowed(from), allowed(to)];
  return [
    ...[...after].flatMap(([slotId, t]) =>
      before.has(slotId) ? [] : [slotLateSentence(t)],
    ),
    ...[...before].flatMap(([slotId, t]) =>
      after.has(slotId)
        ? []
        : [
            `A ${t.resourceLabel} booked as “${t.role}” on a ${t.ownerLabel} can no longer be handed over once its booked end has passed. It has to be booked again first.`,
          ],
    ),
  ];
}

/** HIRE-CORRECT-1: what was recorded of a role's hand-overs and returns can now
 * be put right, or no longer; the approver reads the form's own sentence. */
function slotCorrectionsSentences(from: DiffDefinition, to: DiffDefinition) {
  const allowed = (def: DiffDefinition) =>
    new Map(
      slotCorrectionsTargets(def)
        .filter((t) => t.allowed)
        .map((t) => [t.slotId, t]),
    );
  const [before, after] = [allowed(from), allowed(to)];
  return [
    ...[...after].flatMap(([slotId, t]) =>
      before.has(slotId) ? [] : [slotCorrectionsSentence(t)],
    ),
    ...[...before].flatMap(([slotId, t]) =>
      after.has(slotId)
        ? []
        : [
            `What was recorded of the hand-overs and returns of “${t.role}” on a ${t.ownerLabel} can no longer be put right on its page. What was corrected stays.`,
          ],
    ),
  ];
}

/** CHANGE-ACT: a button for ticked rows was agreed to with what its action asked
 * for then, so it rests until somebody saves it again. */
function restingButtons(
  from: DiffDefinition,
  to: DiffDefinition,
  transitionId: string,
): string {
  const operationId = (to.operations ?? []).find(
    (op) =>
      op.lifecycle !== 'retired' &&
      ((op.effect as Json | undefined)?.transition as Json | undefined)
        ?.targetId === transitionId,
  )?.operationId;
  const buttons = (def: DiffDefinition, resting: boolean) =>
    tickedButtonOffers(def).flatMap(({ page, existing }) =>
      existing.flatMap(({ revision: { label, target }, idle }) =>
        target.kind === 'tickedRows' &&
        target.operationId === operationId &&
        (idle !== null) === resting
          ? [`“${label.text}” on “${page}”`]
          : [],
      ),
    );
  if (
    !tickActionsOf(from).some((one) => one.target.operationId === operationId)
  )
    return '';
  const worked = new Set(buttons(from, false));
  const now = buttons(to, true).filter((one) => worked.has(one));
  return now.length
    ? ` The button for ticked rows ${now.join(' and ')} rests from then on: open it in Customize and save it again, and it asks for this too.`
    : '';
}

/** LOST-UNIT-1B: an added action that asks for fields, or that shares a right
 * instead of getting its own: who may press it is named authority. An action
 * with neither reads as it always did. */
function askingActionSentences(from: DiffDefinition, to: DiffDefinition) {
  const known = new Map(
    (from.stateMachines ?? []).flatMap((machine) =>
      (machine.transitions as Json[]).map(
        (t) => [String(t.transitionId), t] as const,
      ),
    ),
  );
  const links = relationLabels(to);
  const nameOf = (id: string) =>
    String(
      [...to.fields, ...from.fields].find((field) => field.fieldId === id)
        ?.label ?? links(id),
    );
  return (to.stateMachines ?? []).flatMap((machine) => {
    if (machine.lifecycle === 'retired') return [];
    const entity = String((machine.entity as Json).targetId);
    const stateLabel = (ref: unknown) =>
      String(
        (machine.states as Json[]).find(
          (state) => state.stateId === (ref as Json | undefined)?.targetId,
        )?.label,
      );
    return (machine.transitions as Json[]).flatMap((t) => {
      const id = String(t.transitionId);
      const was = known.get(id);
      const right = String((t.permission as Json | undefined)?.targetId);
      const shares = (to.operations ?? []).some(
        (op) =>
          op.lifecycle !== 'retired' &&
          (op.effect as Json | undefined)?.kind === 'updateRecordEffect' &&
          ((op.effect as Json).entity as Json | undefined)?.targetId ===
            entity &&
          (op.permission as Json | undefined)?.targetId === right,
      );
      // CHANGE-ACT: an action that is there asks for something else.
      if (was) {
        const said = actionAskingSentence(
          String(
            to.entities.find((one) => one.entityId === entity)?.label ?? entity,
          ),
          String(t.label),
          nameOf,
          askingOf(was),
          askingOf(t),
          Boolean(was.approval && t.approval),
          shares,
        );
        const rest = said ? restingButtons(from, to, id) : '';
        // An approval that comes, goes or asks for values says it itself.
        return said && Boolean(was.approval) === Boolean(t.approval)
          ? [said + rest]
          : [];
      }
      if (t.approval) return [];
      const asking = askingOf(t);
      if (!asking.asks.length && !shares) return [];
      return [
        lifecycleActionSentence(
          {
            label: String(
              to.entities.find((one) => one.entityId === entity)?.label ??
                entity,
            ),
            fields: asking.asks.map((id) => ({ id, label: nameOf(id) })),
          },
          {
            label: String(t.label),
            from: stateLabel(t.fromState),
            to: stateLabel(t.toState),
            ...asking,
            ...(shares ? { right } : {}),
          },
        ),
      ];
    });
  });
}

/** LOST-UNIT-1B: what a role books can now be reported lost, or no longer; the
 * approver reads the form's own sentence. */
function slotLossesSentences(from: DiffDefinition, to: DiffDefinition) {
  const allowed = (def: DiffDefinition) =>
    new Map(
      slotLossesTargets(def)
        .filter((t) => t.allowed)
        .map((t) => [t.slotId, t]),
    );
  const [before, after] = [allowed(from), allowed(to)];
  return [
    ...[...after].flatMap(([slotId, t]) =>
      before.has(slotId) ? [] : [slotLossesSentence(t)],
    ),
    ...[...before].flatMap(([slotId, t]) =>
      after.has(slotId) ? [] : [slotLossesStopped(t)],
    ),
  ];
}

/** UNIT-EXCHANGE-1: a booking role whose booked record can now be exchanged, or
 * no longer; the approver reads the form's own sentence. */
function slotExchangeSentences(from: DiffDefinition, to: DiffDefinition) {
  const allowed = (def: DiffDefinition) =>
    new Map(
      slotExchangeTargets(def)
        .filter((t) => t.allowed)
        .map((t) => [t.slotId, t]),
    );
  const [before, after] = [allowed(from), allowed(to)];
  return [
    ...[...after]
      .filter(([slotId]) => !before.has(slotId))
      .map(([, t]) => slotExchangeSentence(t)),
    // EXCHANGE-ASKS-1: one that is there asks something else from now on.
    ...[...after].flatMap(([slotId, t]) => {
      const was = before.get(slotId);
      return was && JSON.stringify(was.asked) !== JSON.stringify(t.asked)
        ? [slotExchangeAsksSentence(t)]
        : [];
    }),
    ...[...before]
      .filter(([slotId]) => !after.has(slotId))
      .map(
        ([, t]) =>
          `The ${t.resourceLabel} booked for “${t.role}” on a ${t.ownerLabel} can no longer be exchanged. One that is out stays out, and its return works as before.`,
      ),
  ];
}

/** HIRE-CORRECT-1: the dates of a booking role can now be changed on its page,
 * or no longer; the approver reads the form's own sentence. */
function slotDatesSentences(from: DiffDefinition, to: DiffDefinition) {
  const allowed = (def: DiffDefinition) =>
    new Map(
      slotDatesTargets(def).flatMap((t) =>
        t.allowed ? [[t.slotId, slotDatesWords(t, t.allowed.record)]] : [],
      ),
    );
  const [before, after] = [allowed(from), allowed(to)];
  return [
    ...[...after].flatMap(([slotId, words]) =>
      before.get(slotId) === words ? [] : [words],
    ),
    ...slotDatesTargets(from)
      .filter((t) => t.allowed && !after.has(t.slotId))
      .map(
        (t) =>
          `The dates of “${t.role}” on a ${t.ownerLabel} can no longer be changed on its page. Bookings stay as they are.`,
      ),
  ];
}

/** RETURN-PART-2: the return this take uses states its own lines. */
function partReturns(
  definition: DiffDefinition,
  take: Json | undefined,
): boolean {
  const back = (take?.lineStock as Json | undefined)?.return as
    Json | undefined;
  const posting = definition.operations?.find(
    (o) => o.operationId === back?.returnOperation,
  )?.documentPosting as Json | undefined;
  return back !== undefined && posting?.lines !== undefined;
}

/** PART-FOR-JOB-1: what ordering for this take's lines means, or nothing. */
function orderedOnDiff(
  definition: DiffDefinition,
  take: Json | undefined,
): string | undefined {
  const host = (take?.lineStock as Json | undefined)?.host as Json | undefined;
  const on = host?.orderedOn as Json | undefined;
  const relation = (id: unknown) =>
    definition.relations?.find((r) => r.relationId === id);
  const line = (relation(on?.relation)?.sourceEntity as Json | undefined)
    ?.targetId;
  const order = (
    definition.relations?.find(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        (r.sourceEntity as Json).targetId === line,
    )?.targetEntity as Json | undefined
  )?.targetId;
  return on && order !== undefined
    ? orderedOnSentence(
        definition,
        String(host!.entity),
        String(order),
        on as never,
        host!.hold !== undefined,
      )
    : undefined;
}

/** DROP-SHIP-1: what a delivery straight to the customer means, or nothing. */
function directDiff(
  definition: DiffDefinition,
  take: Json | undefined,
): string | undefined {
  const host = (take?.lineStock as Json | undefined)?.host as Json | undefined;
  const on = host?.orderedOn as Json | undefined;
  const direct = on?.direct as Json | undefined;
  const names =
    direct &&
    directNames(
      definition,
      String(host!.entity),
      on as { relation: string },
      String((direct.address as Json).from),
    );
  return names ? directSentence(names) : undefined;
}

function lineStockSentences(
  from: DiffDefinition,
  to: DiffDefinition,
): string[] {
  const out: string[] = [];
  for (const operation of to.operations ?? []) {
    const block = operation.documentPosting as Json | undefined;
    if (
      (block?.bindingVersion === 'documentStock/v4' ||
        block?.bindingVersion === 'documentStock/v5') &&
      block.effect === 'receive' &&
      !(from.operations ?? []).some(
        (o) => o.operationId === operation.operationId,
      )
    ) {
      const header = (block.header as Json).entity;
      const label =
        to.entities.find((e) => e.entityId === header)?.label ?? header;
      const roleLabel = (role: 'unitCost' | 'currency') => {
        const id = (block.roles as Json)[role];
        return String(
          to.fields.find((field) => field.fieldId === id)?.label ?? id,
        );
      };
      out.push(
        block.bindingVersion === 'documentStock/v5'
          ? `On "${String(label)}", marking the draft ready locks its lines. A person confirms "${String(operation.label)}" to add each quantity at its stock location. Each line uses its ${quoteProgress(roleLabel('unitCost'))} and the document ${quoteProgress(roleLabel('currency'))} for stock valuation. By default, confirmation records stock without creating a supplier bill or journal entry. With stock accounting, an administrator must enable this action once; it stays on until a design changes how the action works. Confirmation debits inventory and credits the accrued liability for unbilled goods in one supported currency. Lines with zero booked value have no journal entries. Closed books or inactive accounts hold the journal. No supplier bill is created.`
          : `On "${String(label)}", marking the draft ready locks its lines. A person confirms "${String(operation.label)}" to add each quantity at its stock location without a cost or journal entry.`,
      );
      continue;
    }
    // MAKE-STOCK-1: finished goods go in at what a record cost.
    if (
      block?.bindingVersion === 'documentStock/v9' &&
      !(from.operations ?? []).some(
        (o) => o.operationId === operation.operationId,
      )
    ) {
      out.push(finishChangeSentence(to, operation));
      continue;
    }
    if (
      block?.bindingVersion === 'documentStock/v8' &&
      !(from.operations ?? []).some(
        (o) => o.operationId === operation.operationId,
      )
    ) {
      const named = (entityId: unknown) =>
        String(
          to.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
        );
      const byName =
        ' The right to confirm it is given by name only: the owner holds it, and a role with every permission gets it only when it is given to that role by name.';
      const blockOf = (id: unknown) =>
        (to.operations ?? []).find((o) => o.operationId === id)
          ?.documentPosting as Json | undefined;
      const document = named((block.header as Json).entity);
      if (block.effect === 'takeBack') {
        const sent = blockOf(block.sendBackOperation);
        out.push(
          `A person confirms "${String(operation.label)}" on "${document}" to take goods of one "${named((sent?.header as Json | undefined)?.entity)}" in again, never more than still waits for the supplier's credit, at the cents they went back at. Confirmation debits inventory and credits the liability for goods received but not yet billed. Closed books refuse it.${byName}`,
        );
        continue;
      }
      const arrival = blockOf(block.receiveOperation);
      if (arrival?.bindingVersion === 'documentStock/v9') {
        out.push(
          `A person confirms "${String(operation.label)}" on "${document}" to take all goods of one "${named((arrival.header as Json | undefined)?.entity)}" out of stock again: the exact mirror of its entry, on the same accounts and the same record. Refused once stock of that item left, while such goods are somewhere else, and in closed books. It asks for the same two rights as putting them in.${byName}`,
        );
        continue;
      }
      out.push(
        `A person confirms "${String(operation.label)}" on "${document}" to send goods of one "${named((arrival?.header as Json | undefined)?.entity)}" back to the supplier: the lines chosen, never more than is left of each, at the cost they were received at. With stock accounting, an administrator must enable this action once. Confirmation credits inventory and debits the liability for goods received but not yet billed. Goods the supplier has already billed then wait for the supplier's credit, and that bill can no longer be voided. It creates no credit and changes no bill. Closed books refuse it.${byName}`,
      );
      continue;
    }
    if (
      block?.bindingVersion !== 'documentStock/v3' ||
      block.effect !== 'issue'
    )
      continue;
    const before = (from.operations ?? []).find(
      (o) => o.operationId === operation.operationId,
    );
    const slip = String((block.header as Json).entity);
    const take = lineStockDraftOf(to, slip);
    if (!take) continue;
    const costObject = (to.relations ?? []).find(
      (r) => r.relationId === (block.roles as Json).costObject,
    );
    const hostId = String((costObject?.targetEntity as Json).targetId);
    const host = String(
      to.entities.find((entity) => entity.entityId === hostId)?.label ?? hostId,
    );
    if (before) {
      // COST-OBJECT-SOURCES-2 (review L5): existing lines gain the link.
      if (
        block.costObjectLink !== undefined &&
        (before.documentPosting as Json | undefined)?.costObjectLink ===
          undefined
      )
        out.push(
          `From now on, when stock accounting is on, each confirmed "${String(take.label)}" slip records its cost of sales on its "${host}", so the parts count in that ${host}'s profit; putting such a slip back reverses the cost on the same ${host}. Slips confirmed before this change keep the posting they had, and so do their put backs.`,
        );
      // RETURN-PART-2: only by this change, never by another one.
      if (
        partReturns(to, take) &&
        !partReturns(from, lineStockDraftOf(from, slip))
      )
        out.push(
          `From now on part of a slip of a "${host}" can come back. ${PART_RETURNS_SENTENCE} What is back already stays back.`,
        );
      const ordered = orderedOnDiff(to, take);
      if (
        ordered &&
        ordered !== orderedOnDiff(from, lineStockDraftOf(from, slip))
      )
        out.push(ordered);
      const direct = directDiff(to, take);
      if (direct && direct !== directDiff(from, lineStockDraftOf(from, slip)))
        out.push(direct);
      continue;
    }
    const takeLabel = String(take.label);
    const limit = ((take.lineStock as Json).host as Json).limitPerSlip;
    if (limit) {
      const label = String(
        to.fields?.find((f) => f.fieldId === limit)?.label ?? limit,
      );
      out.push(
        `Each slip takes up to "${label}" from each line of "${host}", never more than the quantity remaining. Enter a positive limit.${partReturns(to, take) ? '' : ' Returning a slip puts back its full quantity.'}`,
      );
    }
    const guarded = (to.stateMachines ?? []).some(
      (machine) => (machine.entity as Json).targetId === hostId,
    );
    out.push(
      `Lines of "${host}" take stock: "${takeLabel}" offers what is still to take of every line with a stocked item, the person chooses how much per line, and a person confirms the slip before anything leaves stock. ${block.costing === 'movingAverage' ? 'Use moving average cost and keep the cost recorded for each issue.' : 'Quantity only, without cost.'}`,
      `While a slip waits, the lines of that ${host} cannot be changed${guarded ? ' and it cannot be moved back to where it started' : ''}. Nobody can make or change a slip by hand.`,
    );
    if (partReturns(to, take)) out.push(PART_RETURNS_SENTENCE);
    const ordered = orderedOnDiff(to, take);
    if (ordered) out.push(ordered);
    const direct = directDiff(to, take);
    if (direct) out.push(direct);
    // COST-OBJECT-SOURCES-1
    if (block.costObjectLink !== undefined)
      out.push(
        `When stock accounting is on, each confirmed slip records its cost of sales on its "${host}", so the parts count in that ${host}'s profit; putting a slip back reverses the cost on the same ${host}. Without stock accounting nothing is posted and the ${host}'s profit says part costs are not included.`,
      );
  }
  return out;
}
/** BOM-3a: one paragraph per newly declared "Lines can contain another list". */
function structureSentences(from: DiffDefinition, to: DiffDefinition) {
  const out: string[] = [];
  const label = (rows: readonly Json[] | undefined, key: string, id: unknown) =>
    String(rows?.find((row) => row[key] === id)?.label ?? id);
  for (const operation of to.operations ?? []) {
    const binding = operation.structure as Json | undefined;
    if (!binding) continue;
    const before = (from.operations ?? []).find(
      (o) => o.operationId === operation.operationId,
    );
    const record = label(to.entities, 'entityId', binding.entity);
    const quantity = label(to.fields, 'fieldId', binding.quantity);
    const stored = `Lines of "${record}" already entered are checked when this is activated: if some of them already make a ${record} contain itself, activation is refused, naming them.`;
    if (before?.structure) {
      if (JSON.stringify(before.structure) !== JSON.stringify(binding))
        out.push(
          `What a line of "${record}" can contain changes; "${quantity}" says how many.`,
          stored,
        );
      continue;
    }
    out.push(
      `A line of "${record}" may name another ${record}; "${quantity}" says how many. A ${record} can never contain itself, directly or through others: such a line is refused, naming the path.`,
      `Opening a ${record} lists every level below it (at most ${String(8)} levels) with quantities multiplied through each level${binding.batch ? ` and divided by "${label(to.fields, 'fieldId', binding.batch)}"` : ''}.`,
      stored,
    );
  }
  return out;
}

/**
 * PRICED-SUPPLY-1: how a Bill button prices a line of a document with pricing
 * rules, and what happens to a discount on a taxed document. Empty for a
 * button that does neither, so earlier previews keep their words.
 */
function pricedBillWords(
  to: DiffDefinition,
  lines: DocumentGenerationRelationLines | DocumentGenerationTakenLines,
  document: string,
  named: (id: string) => string,
  taxed: boolean,
): string {
  const def = to as unknown as VersionedNormalizedApplicationPackage;
  // BILL-TAKEN-1: what was taken never goes onto a document that prices it.
  const priced =
    lines.kind === 'taken' ? null : chosenDiscounts(def, lines.copy);
  const amountFieldId =
    lines.kind === 'taken' ? lines.priceFieldId : lines.amountFieldId;
  const others =
    lines.kind === 'taken'
      ? ''
      : billedAmountWords(
          named(amountFieldId),
          otherAmounts(def, amountFieldId).map(named),
        );
  const discounted =
    pricingBehind(
      (
        to as unknown as {
          derivedDecimals?: readonly DerivedDecimalDeclaration[];
        }
      ).derivedDecimals ?? [],
      amountFieldId,
    ).length > 0;
  return (
    (priced
      ? `${document} works out each line's amount with its own pricing from the copied values, once, rounded half to even. ` +
        `That must equal the line's own ${named(amountFieldId)} to the cent; a line where it does not is not billed, and the press names both figures. ` +
        priced
          .map(({ into, from }) =>
            from === undefined
              ? `Nothing is copied into ${named(into)}, so it stays blank: a discount on the source line is not carried over. `
              : `The discount ${named(into)} is filled from ${named(from)}. `,
          )
          .join('')
      : '') +
    (taxed && (priced || discounted)
      ? `${document} is taxed, and how tax applies to a discount is not decided yet, so a line with a discount is refused. `
      : '') +
    (others && `${others} `)
  );
}

/** EVERY-LINKED-1: a button that bills its lines in shares, for the approver. */
const shareWords = (
  share: NonNullable<DocumentGenerationRelationLines['share']>,
  document: string,
  amountFieldId: string,
  named: (id: string) => string,
): string =>
  `A line is billed in shares: at each press a person types up to which percent of its ${named(amountFieldId)} is billed, and the ${document} takes that much, less what the bills of the line charge already, to the cent, half a cent up. So the same press twice bills nothing more, and at 100 % the bills are exactly the ${named(amountFieldId)}. More than 100 % over all buttons and kinds of bill is refused. Each ${document} line keeps the percent and the amounts it was made from, and says them in ${named(share.describeFieldId)}. To bill a share again, void its ${document}; a credit note gives no share back. Records that belong to the same record above them (one that waits for them, keeps them as agreed, or makes something for each of them) are billed onto one draft ${document} for each customer and currency, until it is issued; any other record gets a draft of its own. A draft that others can join keeps no amount in its name. Issuing it, also by a step of an action, issues every share that stands on it, and the press says what they come to.` +
  (share.depositFieldId
    ? ` The same part of the line's ${named(share.depositFieldId)} is kept with each bill as the deposit to take off it. It does not lower the ${document}, its tax or what it posts, and nothing is taken off by itself: a person applies that much of the customer's payment to the ${document} after it is issued, as a second step.`
    : '');

/** INVOICE-WORDS-1: what each drafted line says, for the approver. */
function lineSays(
  words: DocumentGenerationLineWords | undefined,
  named: (id: string) => string,
): string {
  if (!words) return '';
  const from = [
    ...(words.ownFieldId ? [`its own ${named(words.ownFieldId)}`] : []),
    ...(words.link
      ? [
          `${words.ownFieldId ? 'when that is blank, ' : ''}the ${named(words.link.nameFieldId)}${words.link.codeFieldId ? ` and ${named(words.link.codeFieldId)}` : ''} of its ${named(words.link.relationId)}`,
        ]
      : []),
  ].join(', or, ');
  return `, saying in ${named(words.toFieldId)} what is billed: ${from}`;
}
const WORDS_RULE =
  'Those words are a copy of that moment: the customer reads them on the invoice, its PDF and its link, a person may correct them before the invoice is issued, and they never change after. A name the person pressing may not read is left out. ';
const wordsRule = (words: DocumentGenerationLineWords | undefined) =>
  words ? WORDS_RULE : '';

/**
 * BILL-TAKEN-1 (review round 3): an amount added to lines that a published
 * button already bills by what was taken. That button names its line total,
 * so the new amount is not compared; the approver of the field reads it.
 */
function laterAmountSentences(from: DiffDefinition, to: DiffDefinition) {
  return (to.documentGenerations ?? []).flatMap((button) => {
    const { target } = button;
    if (target.kind !== 'bill' || target.lines.kind !== 'taken') return [];
    const { priceFieldId, totalFieldId } = target.lines;
    const table = to.fields.find((f) => f.fieldId === priceFieldId)?.entity;
    const amounts = (definition: DiffDefinition) =>
      takenLineTotals(
        definition,
        String((table as Json | undefined)?.targetId),
        priceFieldId,
      );
    const before = new Set(amounts(from).map((t) => t.id));
    const added = amounts(to).filter((t) => !before.has(t.id));
    const total = amounts(to).find((t) => t.id === totalFieldId);
    return total &&
      added.length &&
      from.documentGenerations?.some(
        (g) => g.operationId === button.operationId,
      )
      ? [
          `“${button.label}” compares what it bills with “${total.label}” only. ${added.map((t) => `“${t.label}”`).join(' and ')} on the same line ${added.length > 1 ? 'are' : 'is'} not compared and not billed: a total agreed there is not found by that button.`,
        ]
      : [];
  });
}

/**
 * BUILDER-EXISTING-1 (review N1-N4): a type in use gains billing of lines it
 * already has, or the cost of its takes. The approver reads what the author
 * was told; a type made in the same change has no older records.
 */
function existingRecordSentences(from: DiffDefinition, to: DiffDefinition) {
  const out = new Set<string>();
  for (const button of to.documentGenerations ?? []) {
    const { target } = button;
    if (
      target.kind !== 'bill' ||
      target.lines.kind === 'time' ||
      from.documentGenerations?.some(
        (g) => g.operationId === button.operationId,
      ) ||
      !from.relations?.some(
        (r) =>
          target.lines.kind !== 'time' &&
          r.relationId === target.lines.relationId,
      )
    )
      continue;
    out.add(
      olderRecordsBillingSentence(
        to,
        button.sourceEntityId,
        button.label,
        target.lines.kind === 'taken',
      ),
    );
    // A button with its own states waits for them; this one does not.
    if (!button.gateStateIds?.length)
      for (const caution of billingCautions(to, button.sourceEntityId))
        out.add(caution);
  }
  return out;
}

/** SMALL-GAPS-275: what the list "Ready to bill" holds of a live button now. */
function changedReadySentences(
  to: DiffDefinition,
  before: DocumentGenerationDeclaration,
  after: DocumentGenerationDeclaration,
): string[] {
  const now = after.readyStateIds ?? [];
  if (JSON.stringify(before.readyStateIds ?? []) === JSON.stringify(now))
    return [];
  const labels = new Map(
    (to.stateMachines ?? [])
      .flatMap((machine) => (machine.states as Json[] | undefined) ?? [])
      .map((state) => [state.stateId, String(state.label)] as const),
  );
  return [
    readySentence(
      String(
        to.entities.find((e) => e.entityId === after.sourceEntityId)?.label,
      ),
      after.label,
      now.map((id) => `“${labels.get(id) ?? id}”`),
    ),
  ];
}

/** PICK-1: who types the day of a bill from now on. */
function changedBillDay(
  before: DocumentGenerationDeclaration,
  after: DocumentGenerationDeclaration,
): string[] {
  const day = ({ target }: DocumentGenerationDeclaration) =>
    target.kind === 'bill' ? target.dated : undefined;
  return day(before) === day(after)
    ? []
    : [billDaySentence(after.label, day(after) !== undefined)];
}

/** FACTS-OF-DATES-1: when a live button is there from now on. */
function changedConditionSentences(
  to: DiffDefinition,
  before: DocumentGenerationDeclaration,
  after: DocumentGenerationDeclaration,
): string[] {
  const now = after.gateWhen?.facts ?? [];
  return JSON.stringify(before.gateWhen?.facts ?? []) === JSON.stringify(now)
    ? []
    : [
        buttonConditionSentence(
          String(
            to.entities.find((e) => e.entityId === after.sourceEntityId)?.label,
          ),
          after.label,
          factOffers(to as never, after.sourceEntityId),
          now,
        ),
      ];
}

/** INVOICE-WORDS-1: what a new draft of this button is called. */
function draftNameWords(
  def: DiffDefinition,
  generation: DocumentGenerationDeclaration,
): string {
  const { target } = generation;
  return target.kind === 'bill' && declaresLineWords(generation)
    ? draftNameSentence(
        draftNameField(
          def as unknown as VersionedNormalizedApplicationPackage,
          target.documentEntityId,
        ),
        String(
          def.entities.find((e) => e.entityId === target.documentEntityId)
            ?.label ?? '',
        ),
      )
    : '';
}
/** A change of another button or field can move or end that name. */
function changedDraftName(
  from: DiffDefinition,
  to: DiffDefinition,
  before: DocumentGenerationDeclaration,
  after: DocumentGenerationDeclaration,
): string[] {
  const now = draftNameWords(to, after);
  return now === '' || now === draftNameWords(from, before)
    ? []
    : [`“${after.label}”: ${now}`];
}

/** INVOICE-WORDS-1: what the lines of a live button say from now on. */
function changedWordsSentences(
  to: DiffDefinition,
  before: DocumentGenerationDeclaration,
  after: DocumentGenerationDeclaration,
): string[] {
  const said = (g: DocumentGenerationDeclaration) =>
    g.target.kind === 'collect'
      ? g.target.sources.map((src) => [src.entityId, src.words] as const)
      : g.target.kind === 'bill' && g.target.lines.kind === 'relation'
        ? [[g.target.lines.relationId, g.target.lines.words] as const]
        : [];
  const was = new Map(said(before));
  const linkLabel = relationLabels(to);
  const label = (id: string) =>
    String(to.entities.find((e) => e.entityId === id)?.label ?? id);
  const named = (id: string) => {
    const field = to.fields.find((f) => f.fieldId === id);
    return `“${field ? String(field.label) : linkLabel(id)}”`;
  };
  return said(after).flatMap(([billed, words]) => {
    if (
      canonicalize((words ?? null) as never) ===
      canonicalize((was.get(billed) ?? null) as never)
    )
      return [];
    const where = `“${after.label}” on “${label(after.sourceEntityId)}”${after.target.kind === 'collect' ? ` for each “${label(billed)}”` : ''}`;
    return [
      words
        ? `${where}: each line it drafts now carries words${lineSays(words, named)}. Amounts, accounts and who may use it do not change. A line already on a draft invoice gets the new words the next time the button is used; words a person typed on it are then replaced, and the press quotes them. An issued invoice never changes. ${WORDS_RULE}`.trim()
        : `${where}: the lines it drafts no longer say what is billed, only the amounts. A line already on a draft invoice loses its words the next time the button is used; the press quotes those a person typed. An issued invoice never changes.`,
    ];
  });
}

/** RECORD-FOLLOWS-2: the choice a button writes into what it makes. */
function buttonMarkWords(
  def: DiffDefinition,
  { target }: DocumentGenerationDeclaration,
): string {
  const mark = target.kind === 'create' ? target.mark : undefined;
  if (!mark) return '';
  const field = def.fields.find((f) => f.fieldId === mark.fieldId);
  const option = (
    ((field?.fieldType as Json | undefined)?.options ?? []) as Json[]
  ).find((o) => o.optionId === mark.optionId);
  return `Each one it makes gets “${String(option?.label ?? mark.optionId)}” in “${String(field?.label ?? mark.fieldId)}”.`;
}

/** X5-DOCGEN §7: the preview of a Raise button, in plain words. */
function documentGenerationSentence(
  to: DiffDefinition,
  generation: DocumentGenerationDeclaration,
): string {
  const label = (rows: readonly Json[] | undefined, key: string, id: string) =>
    String(rows?.find((row) => row[key] === id)?.label ?? id);
  const entity = (id: string) => `“${label(to.entities, 'entityId', id)}”`;
  const linkLabel = relationLabels(to);
  const figure = (id: string) =>
    [...(to.rollups ?? []), ...(to.derivedTotals ?? [])].find(
      (one) => one.fieldId === id,
    );
  const named = (id: string) => {
    const field = to.fields.find((f) => f.fieldId === id);
    if (field) return `“${String(field.label)}”`;
    const total = figure(id);
    if (total) return `“${String(total.label)}”`;
    const relation = to.relations?.find((r) => r.relationId === id);
    // A copied link is named by its own label, not its record type's.
    return relation ? `“${linkLabel(id)}”` : `“${id}”`;
  };
  const and = (names: readonly string[]) =>
    names.length < 2
      ? (names[0] ?? '')
      : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
  const lineTable = (relationId: string) => {
    const relation = to.relations?.find((r) => r.relationId === relationId);
    const id = String((relation?.sourceEntity as Json | undefined)?.targetId);
    return entity(id);
  };
  const stateNames = (ids: readonly string[]) =>
    and(
      ids.map((stateId) => {
        const state = (to.stateMachines ?? [])
          .flatMap((m) => (m.states as Json[] | undefined) ?? [])
          .find((s) => s.stateId === stateId);
        return `“${String(state?.label ?? stateId)}”`;
      }),
    );
  const facts = generation.gateWhen?.facts;
  const gate = [
    generation.gateStateIds?.length
      ? ` (when it is ${stateNames(generation.gateStateIds)})`
      : '',
    // FACTS-OF-DATES-1: what must hold of the record beside its stage.
    facts
      ? ` (only while ${and(facts.map((fact) => factWords(factOffers(to as never, generation.sourceEntityId), fact)))}; the page leaves it out otherwise, and a press is refused)`
      : '',
  ].join('');
  const target = generation.target;
  // RETURN-CREDIT-1: the author and the approver read the same words.
  if (target.kind === 'credit')
    return (
      `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate} makes a draft ${entity(target.documentEntityId)}. ${RETURN_CREDIT_SENTENCE} ` +
      `Each line stores how many came back in ${named(target.quantityFieldId)}. With several invoices for one line it takes the newest first. An open draft is named, never doubled. ` +
      'Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the invoice and its lines. A person confirms each press, also when the assistant proposes it.'
    );
  // START-UNDO-1: what it takes back, by which actions and whose right.
  if (target.kind === 'takeBack')
    return takeBackSentence(to, { ...generation, target });
  // LINES-MOVE-1: which lines, what goes with them, where to and whose right.
  if (target.kind === 'moveLines')
    return lineMoveSentence(to, { ...generation, target }, relationLabels(to));
  // CREDIT-AHEAD-1: the same, for time billed ahead.
  if (givesTimeBack(target))
    return (
      `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate} makes a draft ${entity(target.documentEntityId)}. ${target.kind === 'correctedTime' ? CORRECTED_TIME_SENTENCE : UNUSED_TIME_SENTENCE} ` +
      'Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the invoice and its lines. A person confirms each press, also when the assistant proposes it.'
    );
  // BILLABLE-SOURCES-1: the collect button, one sentence per record type.
  if (target.kind === 'collect') {
    const document = entity(generation.sourceEntityId);
    // RATED-SOURCES-1: a calculated price in words: its formula, then each
    // lookup it reads.
    const calculatedWords = (
      calc: Extract<
        (typeof target.sources)[number]['price'],
        { kind: 'calculated' }
      >,
      hours: boolean,
    ) => {
      const lookups = calc.lookups ?? [];
      const valueLabel = (fieldId: string) => {
        const lookup = lookups.find((l) => l.valueFieldId === fieldId);
        const field = to.fields.find((f) => f.fieldId === fieldId);
        const own = String(field?.label ?? fieldId);
        return lookup
          ? `${own} of ${label(to.entities, 'entityId', lookup.tableEntityId)}`
          : own;
      };
      // RATED-SOURCES-2: a number read through a link, at the press.
      const hops = termHeaderReads(calc.expression as DerivedTerm);
      const linkOf = relationLabels(to);
      const formula = formulaText(
        calc.expression as unknown as DerivedValueTerm,
        [
          ...hops.map((hop) => ({
            fieldId: hop.fieldId,
            label: valueLabel(hop.fieldId),
            relationId: hop.relationId,
            link: linkOf(hop.relationId),
          })),
          ...[...derivedOperandIds(calc.expression as DerivedTerm)].map(
            (fieldId) => ({ fieldId, label: valueLabel(fieldId) }),
          ),
        ],
      );
      const linked = hops.length
        ? `; ${and(hops.map((hop) => `[${linkOf(hop.relationId)}].[${valueLabel(hop.fieldId)}]`))} ${hops.length > 1 ? 'are' : 'is'} read from the linked record at each press (not when the billed record was last saved): a draft follows it until it is issued, and an issued invoice never reprices`
        : '';
      const each = lookups.map((lookup) => {
        const sheet = lookup.match?.length
          ? ` whose ${and(lookup.match.map((m) => `${named(m.tableKey)} is its ${named(m.recordKey)}`))}`
          : '';
        if (!lookup.band)
          return `[${valueLabel(lookup.valueFieldId)}] is the ${named(lookup.valueFieldId)} of the one ${entity(lookup.tableEntityId)} row${sheet}`;
        const by =
          lookup.band.measureFieldId !== undefined
            ? `its ${named(lookup.band.measureFieldId)}`
            : hours
              ? 'its hours'
              : 'its quantity';
        return `[${valueLabel(lookup.valueFieldId)}] is the ${named(lookup.valueFieldId)} of the ${entity(lookup.tableEntityId)} row${sheet} with the largest ${named(lookup.band.fromFieldId)} at or below ${by} (a value on a band's edge takes the band that starts there)`;
      });
      const tables = lookups.length
        ? `, where ${and(each)}; every live row of the table counts, whatever its state, and a plain-number rate is billed in the record's currency; a draft follows the table until it is issued, and an issued invoice never reprices`
        : '';
      return `the price ${formula}${tables}${linked}`;
    };
    const kinds = target.sources.map((src) => {
      const quantity =
        src.quantity.kind === 'field'
          ? named(src.quantity.fieldId)
          : `the hours from ${named(src.quantity.startFieldId)} to ${named(src.quantity.endFieldId)}`;
      const price =
        src.price.kind === 'field'
          ? named(src.price.fieldId)
          : src.price.kind === 'linked'
            ? `${named(src.price.fieldId)} of its ${named(src.price.relationId)}`
            : calculatedWords(src.price, src.quantity.kind === 'duration');
      const role = src.role
        ? `, posting to ${postingRoleLabel(src.role.roleId)}`
        : '';
      const tax = !src.taxCode
        ? takesTax(to, generation.sourceEntityId)
          ? NO_TAX_CODE
          : ''
        : 'code' in src.taxCode
          ? `, tax ${src.taxCode.code}`
          : `, tax code from ${named(src.taxCode.fieldId)}`;
      const copied = src.copy?.length
        ? `, copying ${and(src.copy.map((m) => `${named(m.from)} into ${named(m.to)}`))}`
        : '';
      const words = lineSays(src.words, named);
      return `each ${entity(src.entityId)} that is ${stateNames(src.billableStateIds)}, for the invoice's customer through ${named(src.counterpartyRelationId)}, in ${'code' in src.currency ? src.currency.code : `its ${named(src.currency.fieldId)}`}, earned on its ${named(src.earnedFieldId)} inside the period, becomes one line of ${quantity} × ${price}, rounded half to even to the cent${role}${tax}${copied}${words}`;
    });
    return (
      `“${generation.label}” on a draft ${document}${gate}: ${and(kinds)}. ` +
      `The period runs from the invoice's ${named(target.periodFromFieldId)} to its ${named(target.periodToFieldId)}, both days included. ` +
      'A record is billed once across every invoice; voiding its invoice frees it to be collected again. A record that changes after it was collected keeps the invoice from issuing until the next press replaces its line. A zero amount is skipped and named; a negative amount is refused. ' +
      'A plain-number price is billed in the record’s currency; amounts are rounded to the cent. ' +
      wordsRule(target.sources.find((src) => src.words)?.words) +
      'Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the invoice; the press reads the chosen record types, the records their prices link to and the rate tables they look up for that person, without checking that person’s own read on them, and names a record it cannot bill. A person confirms each press, also when the assistant proposes it.'
    );
  }
  const time =
    target.kind === 'bill' && target.lines.kind === 'time'
      ? target.lines
      : undefined;
  if (target.kind === 'bill' && time) {
    const { rate } = time;
    const said =
      rate.kind === 'field'
        ? `its ${named(rate.fieldId)}`
        : rate.kind === 'linked'
          ? `the ${named(rate.fieldId)} of its ${named(rate.relationId)}`
          : `the ${named(rate.valueFieldId)} of the one ${entity(rate.tableEntityId)} row${
              rate.personRelationId || rate.match?.length
                ? ` whose ${and([
                    ...(rate.personRelationId
                      ? [
                          `${named(rate.personRelationId)} is the person who clocked the time`,
                        ]
                      : []),
                    ...(rate.match ?? []).map(
                      (m) =>
                        `${named(m.tableKey)} is its ${named(m.recordKey)}`,
                    ),
                  ])}`
                : ''
            }`;
    const rateFieldId =
      rate.kind === 'lookup' ? rate.valueFieldId : rate.fieldId;
    const workedOutRate = (
      to as unknown as {
        derivedDecimals?: readonly { fieldId: string }[];
      }
    ).derivedDecimals?.some((d) => d.fieldId === rateFieldId);
    const detail = {
      entry:
        'one line per time entry, naming the person, the time, the rate and the day',
      person:
        'one line per person, naming them, their time, the rate and the days',
      total:
        'one line for all of it, with the time, the rate and the days, and no names',
    }[time.detail];
    const rounding =
      time.rounding === 'exact'
        ? 'Time is billed exactly as clocked'
        : 'Each time entry is billed up to the next quarter of an hour';
    const approved = time.approvedStateIds
      ? `Only approved time is billed: the record must be ${stateNames(time.approvedStateIds)}, and time that ended after it got there is left out and named. `
      : 'All finished time is billed; nobody has to approve it first. ';
    const holds = target.holdStateIds?.length
      ? ` or it leaves ${stateNames(target.holdStateIds)}`
      : '';
    return (
      `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate}: the time clocked on it becomes lines on a draft ${entity(target.documentEntityId)} for its ${named(target.counterpartyRelationId)}, in ${'code' in target.currency ? target.currency.code : `its ${named(target.currency.fieldId)}`}: ${detail}, written in ${named(time.describeFieldId)}${time.role ? `, posting to ${postingRoleLabel(time.role.roleId)}` : ''}${!time.taxCode ? '' : 'code' in time.taxCode ? `, tax ${time.taxCode.code}` : `, tax code from ${named(time.taxCode.fieldId)}`}. ` +
      `An hour is sold at ${said}, read at each press, in ${'code' in target.currency ? target.currency.code : 'the record’s currency'}, so time clocked before a new rate is billed at the new one; a draft follows it at the next press, and an issued invoice never changes. ${workedOutRate ? 'This rate is worked out when a record is saved: a record keeps the amount it shows until somebody saves it, and the press bills the amount it shows. ' : ''}The press reads the rate without checking that the person may open the record it is kept on; the invoice line shows it. This is a selling rate: pay rates are not read and not shown. ` +
      `${rounding}; each line’s amount is rounded once, to the cent. ${approved}` +
      `Each time entry is billed once; voiding the invoice frees it. Time that changes after it was invoiced is named at the next press, never billed again by itself. A drafted line stays on its invoice until the customer, currency or company changes${holds}; then press again. ` +
      'Time also typed as a charge on the record’s own lines is billed there too; use one of the two. ' +
      'Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission), may read the record and may see its time. A person confirms each press, also when the assistant proposes it.'
    );
  }
  if (target.kind === 'bill') {
    const lines = target.lines as
      DocumentGenerationRelationLines | DocumentGenerationTakenLines;
    const role = lines.role;
    const roleText = !role
      ? ''
      : 'roleId' in role
        ? `, posting to ${postingRoleLabel(role.roleId)}`
        : `, posting role by the line's ${named(role.fieldId)} (${role.map
            .map((m) => {
              const field = to.fields.find((f) => f.fieldId === role.fieldId);
              const option = (
                ((field?.fieldType as Json | undefined)?.options ??
                  []) as Json[]
              ).find((o) => o.optionId === m.optionId);
              return `${String(option?.label ?? m.optionId)} → ${postingRoleLabel(m.roleId)}`;
            })
            .join(', ')})`;
    const tax = !lines.taxCode
      ? takesTax(to, target.documentEntityId)
        ? NO_TAX_CODE
        : ''
      : 'code' in lines.taxCode
        ? `, tax ${lines.taxCode.code}`
        : 'kind' in lines.taxCode
          ? `, tax by the rules for “${lines.taxCode.kind}”`
          : `, tax code from ${named(lines.taxCode.fieldId)}`;
    const copied = lines.copy?.length
      ? `, copying ${and(lines.copy.map((m) => `${named(m.from)} into ${named(m.to)}`))}`
      : '';
    // Fix round 1: every fenced cell is named, the company and a header
    // earned day or tax code included (billFenceKeys's order).
    const onHeader = (id: string) =>
      String(
        (to.fields.find((f) => f.fieldId === id)?.entity as Json | undefined)
          ?.targetId,
      ) === generation.sourceEntityId;
    const perLine = customerOnLine(
      (to.relations ?? []).map((one) => ({
        relationId: String(one.relationId),
        sourceEntityId: String(
          (one.sourceEntity as Json | undefined)?.targetId,
        ),
      })),
      target,
    );
    const fence = [
      ...(perLine ? [] : [named(target.counterpartyRelationId)]),
      ...('fieldId' in target.currency ? [named(target.currency.fieldId)] : []),
      'company',
      ...(target.earned.kind === 'field' && onHeader(target.earned.fieldId)
        ? [named(target.earned.fieldId)]
        : []),
      ...(lines.taxCode &&
      'fieldId' in lines.taxCode &&
      onHeader(lines.taxCode.fieldId)
        ? [named(lines.taxCode.fieldId)]
        : []),
      ...(target.fenceFieldIds ?? []).map(named),
    ];
    const document = entity(target.documentEntityId);
    const article = /^“[AEIOUaeiou]/u.test(document) ? 'an' : 'a';
    const holds = target.holdStateIds?.length
      ? `, or it leaves ${stateNames(target.holdStateIds)}`
      : '';
    const earned =
      target.earned.kind === 'pressDay'
        ? 'Each line counts as earned on the day of the press, so the invoice day must be that day or later.'
        : target.earned.kind === 'taken'
          ? ''
          : target.earned.kind === 'worked'
            ? ''
            : `Each line counts as earned on its ${named(target.earned.fieldId)} date; a line dated after the invoice's day keeps the invoice from issuing.`;
    // BILL-TAKEN-1: what the lines took from stock, not what they ask for.
    if (lines.kind === 'taken') {
      const def = to as unknown as VersionedNormalizedApplicationPackage;
      const table = def.fields.find((f) => f.fieldId === lines.priceFieldId)
        ?.entity.targetId;
      const totals = takenLineTotals(def, String(table), lines.priceFieldId);
      const others = takenAmountWords(def, lines.priceFieldId, totals, named);
      return (
        `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate}: each quantity a ${lineTable(lines.relationId)} line took from stock on a confirmed slip, less what was put back, times the line's ${named(lines.priceFieldId)}, becomes a line on ${article} ${document} for its ${named(target.counterpartyRelationId)}, in ${'code' in target.currency ? target.currency.code : `its ${named(target.currency.fieldId)}`}${roleText}${tax}${copied}. ` +
        `Each line is rounded once, half to even, to the cent${lines.describeFieldId ? `, and its ${named(lines.describeFieldId)} says the quantity, unit and slip` : ''}. ` +
        (lines.totalFieldId
          ? `The press says when a line's ${named(lines.totalFieldId)} is not its ordered quantity times its ${named(lines.priceFieldId)}; it bills the ${named(lines.priceFieldId)}. `
          : totals.length
            ? 'No line total was named to compare with, so a line agreed at another amount is not found by this button; the page and each press say so. '
            : '') +
        (others ? `${others} ` : '') +
        'A line whose item is not kept in stock is not billed by this button; each press names it, with its amount. ' +
        'Each line counts as earned on the day it was taken, so the invoice day must be that day or later. ' +
        `Each slip line is billed once; stock put back before it is billed is never billed, and a draft bill of stock that came back cannot be issued until the button is pressed again. Stock put back after its bill was issued leaves that bill standing: credit the quantity that came back, where a credit note of these bills can name one, or void the bill, before billing more of the same line. A billed line stays on its invoice until the ${and(fence)} or the line itself changes${holds}; then press again. ` +
        'Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the record and its slips. A person confirms each press, also when the assistant proposes it.'
      );
    }
    const twins = (
      (to as { documentGenerations?: readonly DocumentGenerationDeclaration[] })
        .documentGenerations ?? []
    ).filter(
      (g) =>
        g.operationId !== generation.operationId &&
        g.target.kind === 'bill' &&
        g.target.lines.kind === 'relation' &&
        g.target.lines.relationId === lines.relationId,
    );
    return (
      `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate}: each ${lineTable(lines.relationId)} line's ${named(lines.amountFieldId)} becomes a line on ${article} ${document} for ${perLine ? 'the' : 'its'} ${named(target.counterpartyRelationId)}${perLine ? ' of that line: one draft for each customer, all of them or none' : ''}, in ${'code' in target.currency ? target.currency.code : `its ${named(target.currency.fieldId)}`}${roleText}${tax}${copied}${lineSays(lines.words, named)}. ` +
      wordsRule(lines.words) +
      (lines.words ? `${draftNameWords(to, generation)} ` : '') +
      (perLine
        ? `A line without a ${named(target.counterpartyRelationId)} is billed to nobody. A line that stands on a bill of one customer goes to no other until that bill is void or the line is off its draft; a line for two customers is entered as two lines. `
        : '') +
      `${earned} A billed line stays on its invoice until the ${and(fence)} or the line itself changes${holds}; then press again. ` +
      pricedBillWords(
        to,
        lines,
        document,
        named,
        takesTax(to, target.documentEntityId),
      ) +
      'A zero amount is skipped and named; a negative amount is refused. ' +
      (lines.share
        ? shareWords(lines.share, document, lines.amountFieldId, named)
        : 'A line is billed once; to bill it again, void the invoice.') +
      (lines.lock === 'notIssued'
        ? ` A ${lineTable(lines.relationId)} line on an issued invoice cannot be changed or archived.`
        : lines.lock === 'notOnInvoice'
          ? ` A ${lineTable(lines.relationId)} line on an invoice cannot be changed or archived.`
          : ` A ${lineTable(lines.relationId)} line on an issued invoice cannot be archived, or changed in what was billed, until that invoice is void.`) +
      twins
        .map(
          (g) =>
            ` ${lineTable(lines.relationId)} lines are also billed onto ${entity((g.target as { documentEntityId: string }).documentEntityId)} by “${g.label}”; ${lines.share && g.target.kind === 'bill' && g.target.lines.kind === 'relation' && g.target.lines.share ? 'both bill shares, and together never more than 100 % of a line' : 'a line stands on one of the two, never on both'}.`,
        )
        .join('') +
      ' Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the record. A person confirms each press, also when the assistant proposes it.'
    );
  }
  // OUTSIDE-1-A5: with several lists, partners or addresses it matters into
  // which field a thing goes. A button of before is read as it always was.
  const says = takesNewParts(target, (id) => {
    const type = to.fields.find((f) => f.fieldId === id)?.fieldType;
    return (type as Json | undefined)?.kind as string | undefined;
  })
    ? (pair: DocumentGenerationMapping) =>
        `${named(pair.from)} into ${named(pair.to)}`
    : (pair: DocumentGenerationMapping) => named(pair.from);
  const copies = target.header.map(says);
  const lists = createdLists(target);
  const answer = answerLabels(to.fields);
  const chosen = choiceWords(to.fields, [
    ...target.header,
    ...lists.flatMap(({ map }) => map),
  ]);
  const listWords = (list: (typeof lists)[number]) =>
    `${lineTable(list.fromRelationId)} lines${
      list.only
        ? ` whose ${named(list.only.fieldId)} is ${list.only.optionIds.map((one) => `“${answer(one)}”`).join(' or ')}${list.shortfall ? ' and' : ''}`
        : ''
    }${
      // DOCUMENT-FROM-SOURCE-1: only the lines short of what they need.
      list.shortfall
        ? ` whose ${named(list.shortfall.neededFieldId)} is more than their ${named(list.shortfall.haveFieldId)}`
        : ''
    } into ${lineTable(list.toRelationId)}${list.map.length ? ` (copying ${and(list.map.map(says))})` : ''}${
      list.shortfall
        ? `, with the difference copied into ${named(list.shortfall.toFieldId)}; ${
            // COPY-LEFT-1: what is left, and who may be told.
            figure(list.shortfall.haveFieldId)
              ? `${named(list.shortfall.haveFieldId)} is worked out at the moment of the press${shortfallHasCondition(to, list.shortfall.haveFieldId) ? '. It counts only records that meet its condition: until what the button made meets it, another press copies the same rest again' : ', and two presses at once never both take the rest'}; if nothing is left the button says so, and whoever may not see all that it counts is refused`
              : 'if no line is short the button refuses'
          }`
        : ''
    }`;
  // More than one link on the new record points back at the source type:
  // say which one the button fills.
  // X5-DOCGEN-3b: a built-in target may have no back link, then no note.
  const backLinkNote =
    target.backLinkRelationId !== undefined &&
    (to.relations ?? []).filter(
      (r) =>
        r.ownership === 'reference' &&
        (r.sourceEntity as Json | undefined)?.targetId === target.entityId &&
        (r.targetEntity as Json | undefined)?.targetId ===
          generation.sourceEntityId,
    ).length > 1
      ? ` through “${linkLabel(target.backLinkRelationId)}”`
      : '';
  // X5-DOCGEN-3a (design note §Stored shape, §Cap): one record per line.
  // MANY-MAKERS-1: one record per record that names this one.
  if (target.perLinked) {
    const { relationId, stateIds } = target.perLinked;
    const linkedId = String(
      (
        to.relations?.find((r) => r.relationId === relationId)?.sourceEntity as
          Json | undefined
      )?.targetId,
    );
    const linked = entity(linkedId);
    // SECTIONS-ONE-BILL-1: it copies what the linked record's own button copies.
    const own = (
      (to as { documentGenerations?: readonly DocumentGenerationDeclaration[] })
        .documentGenerations ?? []
    ).filter(
      (g) =>
        g.sourceEntityId === linkedId &&
        g.target.kind === 'create' &&
        g.target.entityId === target.entityId &&
        !g.target.perLine &&
        !g.target.perLinked &&
        g.target.lines,
    );
    const lines = own.length
      ? ` With each go the lines that ${own.map((g) => `“${g.label}”`).join(' and ')} on that ${linked} copies. It never goes further than that button: a ${linked} without such lines, in a stage where that button is not available, or for a person who may not press it gets none and is named with the reason.`
      : '';
    return (
      `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate}: creates one ${entity(target.entityId)} for each ${linked} that names it through “${linkLabel(relationId)}”, is ${stateIds.map((one) => stateNames([one])).join(' or ')} and has none yet, linked back to that ${linked}` +
      (copies.length ? `, copying ${and(copies)}` : '') +
      `. The person reads them by name first and confirms. All are made, or none when one is refused; more than ${String(DOCGEN_PER_LINKED_CAP)} is refused. Pressing again makes only the missing ones. One that was made another way counts, also by hand; one that was archived, or cancelled for good, does not.${lines}${chosen} A ${linked} the person may not see is counted, never named, and gets none.` +
      ' Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the first one.'
    );
  }
  if (target.perLine)
    return (
      `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate}: creates one ${entity(target.entityId)} for each line of ${lineTable(target.perLine.relationId)}, linked back to it` +
      (copies.length ? `, copying ${and(copies)}` : '') +
      `. A press raises up to ${String(DOCGEN_PER_LINE_CAP)} lines in line order, all or none; pressing again raises only lines not raised yet and says how many are left. A line is raised once while its ${entity(target.entityId)} is live and not cancelled for good.${chosen}` +
      ' Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the first one.'
    );
  return (
    `“${generation.label}” on ${entity(generation.sourceEntityId)}${gate}: creates one ${
      // DOCUMENT-FROM-SOURCE-1: a built-in target has no link back; the
      // press keeps what it raised from what, and the record is a draft.
      target.backLinkRelationId
        ? `${entity(target.entityId)} linked back to it${backLinkNote}`
        : `draft ${entity(target.entityId)}, which then goes through its own review and approval`
    }` +
    (copies.length ? `, copying ${and(copies)}` : '') +
    (target.ownLine
      ? `, with one line made from it (copying ${and(target.ownLine.map.map(says))}${target.ownLine.unit ? `, counted in the unit of its ${linkLabel(target.ownLine.unit.itemRelationId)}` : ''}), which can be changed before anything is confirmed`
      : '') +
    (lists.length
      ? `, and up to 100 ${lists.length > 1 ? 'lines in all: ' : ''}${lists.map(listWords).join('; ')}, each calculated and checked as if a person added it${lists.length > 1 ? ', and all of it made or nothing' : ''}`
      : '') +
    '. ' +
    (lists.some(({ only }) => only)
      ? 'A line whose answer is in none of the lists stays behind, and the press says how many. '
      : '') +
    (chosen ? `${chosen.trim()} ` : '') +
    (target.repeat === 'once'
      ? `Pressing it again names the ${entity(target.entityId)} it made; once that is archived, or cancelled for good, it makes another.`
      : `Each press creates another ${entity(target.entityId)}.`) +
    (target.mark
      ? ` ${buttonMarkWords(to, generation)} Another button may make the same type from the same record with another choice; each makes its own, once.`
      : '') +
    // Fix round 1 (n7): the button has its own permission; holding the new
    // record's create permission alone does not give it.
    ' Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the first one.'
  );
}

/** BOM-1: each newly declared fill, in plain words (design §3). */
function lineFillChangeSentences(
  from: DiffDefinition,
  to: DiffDefinition,
): string[] {
  const out: string[] = [];
  const label = (rows: readonly Json[] | undefined, key: string, id: string) =>
    String(rows?.find((row) => row[key] === id)?.label ?? id);
  const named = (id: string) => {
    if (to.fields.some((f) => f.fieldId === id))
      return label(to.fields, 'fieldId', id);
    const relation = to.relations?.find((r) => r.relationId === id);
    const linked = (relation?.targetEntity as Json | undefined)?.targetId;
    return typeof linked === 'string'
      ? label(to.entities, 'entityId', linked)
      : id;
  };
  for (const fill of to.lineFills ?? []) {
    if ((from.lineFills ?? []).some((f) => f.id === fill.id)) continue;
    const target = String(fill.targetEntity);
    const link = to.relations?.find((r) => r.relationId === fill.sourceLink);
    const source = String((link?.targetEntity as Json | undefined)?.targetId);
    const machine = to.stateMachines?.find(
      (m) => (m.entity as Json).targetId === target,
    );
    const scale = fill.scale as Json;
    const map = fill.map as readonly Json[];
    const amounts = (fill.amounts ?? []) as readonly Json[];
    const costs = costsOf(to);
    out.push(
      ...lineFillSentences({
        recordLabel: label(to.entities, 'entityId', target),
        sourceLabel: label(to.entities, 'entityId', source),
        quantityLabel: label(
          to.fields,
          'fieldId',
          String(scale.targetQuantityField),
        ),
        batchLabel:
          typeof scale.sourceBatchField === 'string'
            ? label(to.fields, 'fieldId', scale.sourceBatchField)
            : null,
        multiplied: map.filter((p) => p.scaled).map((p) => named(String(p.to))),
        copied: map.filter((p) => !p.scaled).map((p) => named(String(p.to))),
        amounts: amounts.map((p) => named(String(p.to))),
        costs: amounts
          .filter((p) => costs.has(String(p.from)))
          .map((p) => named(String(p.to))),
        stateLabels: (fill.allowedStates as readonly string[]).map((s) =>
          label(machine?.states as Json[] | undefined, 'stateId', s),
        ),
        append: fill.mode === 'append',
        roundUp: fill.round === 'up',
      }),
    );
  }
  return out;
}

/**
 * ROLE-PUBLISH-SIGNED-1: what a reviewer approves when a staff role changes:
 * each permission by its label and exact ID. Nobody holds a new role until an
 * owner assigns it. A changed role takes nothing added to anyone until an owner
 * assigns that version, but what it removes, its holders lose when it goes
 * live (orchestrator narrowing ruling; migration 0195).
 */
function staffRoleLines(from: DiffDefinition, to: DiffDefinition): string[] {
  const lines: string[] = [];
  const named = (definition: DiffDefinition, id: string) => {
    const permission = (definition.permissions ?? []).find(
      (entry) => entry.permissionId === id,
    );
    return permission?.label === undefined
      ? id
      : `“${String(permission.label)}” (${id})`;
  };
  const selection = (
    role: NonNullable<DiffDefinition['staffRoles']>[number],
  ): readonly string[] | 'all' => role.applicationPermissions;
  const before = new Map(
    (from.staffRoles ?? []).map((role) => [role.roleKey, role] as const),
  );
  const after = new Map(
    (to.staffRoles ?? []).map((role) => [role.roleKey, role] as const),
  );
  for (const [key, role] of after) {
    const old = before.get(key);
    const next = selection(role);
    const nextList = next === 'all' ? null : next;
    if (!old) {
      lines.push(
        `Adds the staff role “${role.label}” with ${
          nextList
            ? `exactly these permissions: ${nextList.map((id) => named(to, id)).join('; ')}`
            : 'all permissions'
        }${role.manageStaff ? ', and staff management' : ''}. Nobody holds it until an owner assigns it.${
          role.sharedNames && nextList
            ? ` Access change: ${sharedNamesOpens(to, nextList)}`
            : ''
        }${
          role.choices
            ? ` Access change: ${roleChoicesOpen(to, role.choices, nextList ?? [])}`
            : ''
        }`,
      );
      continue;
    }
    const prior = selection(old);
    const priorList = prior === 'all' ? null : prior;
    const same =
      old.label === role.label &&
      Boolean(old.manageStaff) === Boolean(role.manageStaff) &&
      Boolean(old.sharedNames) === Boolean(role.sharedNames) &&
      JSON.stringify(old.choices ?? []) ===
        JSON.stringify(role.choices ?? []) &&
      JSON.stringify(prior) === JSON.stringify(next);
    if (same) continue;
    const parts: string[] = [];
    if (old.label !== role.label) parts.push(`renames it from “${old.label}”`);
    if (nextList && priorList) {
      const added = nextList.filter((id) => !priorList.includes(id));
      const removed = priorList.filter((id) => !nextList.includes(id));
      if (added.length)
        parts.push(`adds ${added.map((id) => named(to, id)).join('; ')}`);
      if (removed.length)
        parts.push(
          `removes ${removed.map((id) => named(from, id)).join('; ')}`,
        );
    } else if (JSON.stringify(prior) !== JSON.stringify(next))
      parts.push(
        nextList
          ? `limits it to ${nextList.map((id) => named(to, id)).join('; ')}`
          : 'gives it all permissions',
      );
    if (Boolean(old.manageStaff) !== Boolean(role.manageStaff))
      parts.push(
        role.manageStaff ? 'adds staff management' : 'removes staff management',
      );
    if (Boolean(old.sharedNames) !== Boolean(role.sharedNames))
      parts.push(
        role.sharedNames
          ? 'adds the names every company shares'
          : 'removes the names every company shares',
      );
    for (const [verb, one, other] of [
      ['adds', role.choices, old.choices],
      ['removes', old.choices, role.choices],
    ] as const)
      for (const choice of one ?? [])
        if (!other?.includes(choice))
          parts.push(`${verb} “${ROLE_CHOICE_LABELS[choice]}”`);
    lines.push(
      `Changes the staff role “${role.label}”: ${parts.join('; ')}. People who hold it lose what it removes when this goes live; nobody gains what it adds until an owner assigns this version.${
        role.sharedNames && nextList
          ? ` Access change: ${sharedNamesOpens(to, nextList)}`
          : ''
      }${
        role.choices
          ? ` Access change: ${roleChoicesOpen(to, role.choices, nextList ?? [])}`
          : ''
      }`,
    );
  }
  for (const [key, role] of before)
    if (!after.has(key))
      lines.push(
        `Stops offering the staff role “${role.label}” for new assignments.`,
      );
  lines.push(...byNameLines(from, to), ...roleReadLines(from, to));
  return lines;
}

/**
 * LABOUR-COST-1 part 1 and review fixes (owner rulings 1 to 4): a mark (or
 * its removal) changes who holds permissions without any role changing, so
 * the card lists every permission it covers and every role it affects. At
 * go-live a holder of a role with all permissions loses what is marked
 * (0217); an unmark gives nobody anything at go-live: a person receives it
 * with the next assignment of such a role. A role that names a permission
 * keeps it; the owner seat keeps it.
 */
function byNameLines(from: DiffDefinition, to: DiffDefinition): string[] {
  const lines: string[] = [];
  const marks = (definition: DiffDefinition) => {
    const map = new Map<string, { label: string; byName: boolean }>();
    for (const entry of definition.permissions ?? [])
      if ((entry as { lifecycle?: unknown }).lifecycle !== 'retired')
        map.set(String(entry.permissionId), {
          label: String(entry.label ?? entry.permissionId),
          byName: (entry as { byNameOnly?: unknown }).byNameOnly === true,
        });
    return map;
  };
  const before = marks(from);
  const after = marks(to);
  const roles = (to.staffRoles ?? []) as readonly {
    readonly label: string;
    readonly applicationPermissions: 'all' | readonly string[];
  }[];
  const quoted = (list: readonly { label: string }[]) =>
    list.map((role) => `“${role.label}”`).join(', ');
  const named = (ids: readonly string[]) =>
    ids.map((id) => `“${after.get(id)!.label}” (${id})`).join(', ');
  const full = roles.filter((role) => role.applicationPermissions === 'all');
  const naming = (ids: readonly string[]) =>
    roles.flatMap((role) => {
      if (role.applicationPermissions === 'all') return [];
      const kept = ids.filter((id) => role.applicationPermissions.includes(id));
      return kept.length
        ? [
            `“${role.label}” keeps ${kept.map((id) => `“${after.get(id)!.label}”`).join(', ')}`,
          ]
        : [];
    });
  const marked: string[] = [];
  const added: string[] = [];
  const opened: string[] = [];
  const correcting = new Set(
    correctingOperations(to).map((one) => one.permissionId),
  );
  for (const [id, now] of after) {
    const was = before.get(id);
    if (!was) {
      if (now.byName && !correcting.has(id)) added.push(id);
    } else if (now.byName && !was.byName) marked.push(id);
    else if (!now.byName && was.byName) opened.push(id);
  }
  if (marked.length) {
    const keep = naming(marked);
    lines.push(
      `Access change: given by name only from now on: ${named(marked)}. ${BY_NAME_SENTENCE} ${
        full.length
          ? `Everyone who holds a role with all permissions (${quoted(full)}) loses these when this goes live, in their open sessions and in the approvals waiting for them; nobody given such a role later receives them.`
          : 'No published role has all permissions, so nobody loses them.'
      } ${keep.length ? `Roles that name them keep what they name: ${keep.join('; ')}.` : 'No role names them yet.'} The owner keeps them and can give them by name. ${BY_NAME_COPIES_SENTENCE}`,
    );
  }
  if (added.length)
    lines.push(
      `Adds ${named(added)} as given by name only. ${BY_NAME_SENTENCE} ${
        full.length
          ? `No role with all permissions receives them: ${quoted(full)}.`
          : 'No role with all permissions receives them.'
      } The owner holds them and can give them by name.`,
    );
  if (opened.length)
    lines.push(
      `Access change: no longer given by name only: ${named(opened)}. This opens them to every role with all permissions${
        full.length
          ? ` (${quoted(full)})`
          : ' (no published role has all permissions)'
      }. Nobody gains them when this goes live: people who already hold such a role do not get them; a person gets them with the next assignment of a role with all permissions.`,
    );
  return lines;
}

/**
 * RESOURCE-ALLOCATION-1 (review fix): a named resource's plan in plain
 * words, from labels (the approval preview and the "When is {resource}
 * available?" form say the same sentences).
 */
export interface ResourcePlanWords {
  readonly resource: string;
  /** The record type that keeps days off and its two dates. */
  readonly timeOff?: {
    readonly entity: string;
    readonly from: string;
    readonly to: string;
  };
  readonly capacity?: string;
}
export interface ResourcePlanTerms {
  readonly calendar?: {
    readonly days: readonly number[];
    readonly from: string;
    readonly to: string;
  };
  readonly timeOff?: unknown;
  readonly capacityFieldId?: string;
  readonly overbook?: true;
}
const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
function workingDays(days: readonly number[]): string {
  const names = days.map((d) => WEEKDAY_NAMES[d - 1] ?? String(d));
  if (days.length === 7) return 'every day';
  if (
    days.length >= 3 &&
    days.every((d, i) => i === 0 || d === days[i - 1]! + 1)
  )
    return `${names[0]!} to ${names.at(-1)!}`;
  return names.length === 1
    ? names[0]!
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
}
export function resourcePlanSentences(
  plan: ResourcePlanTerms,
  words: ResourcePlanWords,
): string[] {
  const lines: string[] = [];
  if (plan.calendar) {
    const c = plan.calendar;
    lines.push(
      `${words.resource} can be booked ${workingDays(c.days)}, ${c.from} to ${c.to === '24:00' ? 'midnight' : c.to} (business time zone); a booking that crosses closing time is refused.`,
    );
  }
  if (plan.timeOff && words.timeOff)
    lines.push(
      `Days off are kept in “${words.timeOff.entity}”: from “${words.timeOff.from}” to “${words.timeOff.to}”, whole days; a booking on a day off is refused.`,
    );
  if (plan.capacityFieldId)
    lines.push(
      `Up to the number in “${words.capacity ?? plan.capacityFieldId}” at once (blank means one).`,
    );
  return lines;
}
/** The Overbook action a plan adds for one booking role. */
export function overbookSentence(role: string): string {
  return `Adds the action Overbook ${role} under its own permission, Overbook ${role}. No role holds it, not even roles with every permission, until it is granted by name.`;
}
export const RESOURCE_PLAN_KEEPS_BOOKINGS =
  'Bookings already made keep their times; a booking changed or confirmed later is checked against the new plan.';

/** The plan of each resource type in a definition: its unit Holds' roles. */
function resourcePlans(definition: {
  readonly operations?: readonly Json[] | undefined;
}) {
  const plans = new Map<string, { plan: ResourcePlanTerms; roles: string[] }>();
  for (const op of definition.operations ?? []) {
    const b = op.booking as Json | undefined;
    if (
      op.lifecycle === 'retired' ||
      b?.bindingVersion !== 'booking.commitment/v1' ||
      b.operation !== 'hold' ||
      b.kind !== 'unit' ||
      b.overbook !== undefined ||
      !b.resourcePlan
    )
      continue;
    const entity = String(b.resourceEntity);
    const entry = plans.get(entity) ?? {
      plan: b.resourcePlan as ResourcePlanTerms,
      roles: [],
    };
    entry.roles.push(String(op.label ?? b.slotId).replace(/^Hold /u, ''));
    plans.set(entity, entry);
  }
  return plans;
}

/** The approval preview's sentences for plans added, changed and retired. */
export function resourcePlanChangeSentences(
  from: DiffDefinition,
  to: DiffDefinition,
): string[] {
  const label = (rows: readonly Json[] | undefined, key: string, id: string) =>
    String(rows?.find((row) => row[key] === id)?.label ?? id);
  const wordsOf = (
    d: DiffDefinition,
    entity: string,
    plan: ResourcePlanTerms,
  ): ResourcePlanWords => {
    const off = plan.timeOff as
      { entityId: string; fromFieldId: string; toFieldId: string } | undefined;
    return {
      resource: label(d.entities, 'entityId', entity),
      ...(off && {
        timeOff: {
          entity: label(d.entities, 'entityId', off.entityId),
          from: label(d.fields, 'fieldId', off.fromFieldId),
          to: label(d.fields, 'fieldId', off.toFieldId),
        },
      }),
      ...(plan.capacityFieldId && {
        capacity: label(d.fields, 'fieldId', plan.capacityFieldId),
      }),
    };
  };
  const retiredOverbook = (role: string) =>
    `Retires the action Overbook ${role}; its permission, Overbook ${role}, no longer allows anything.`;
  const before = resourcePlans(from),
    after = resourcePlans(to);
  const lines: string[] = [];
  for (const [entity, { plan, roles }] of after) {
    const was = before.get(entity);
    if (was && canonicalize(was.plan) === canonicalize(plan)) continue;
    const words = wordsOf(to, entity, plan);
    lines.push(
      `${was ? 'Changes' : 'Sets'} when ${words.resource} is available:`,
      ...resourcePlanSentences(plan, words),
    );
    if (was) {
      const gone = [
        was.plan.calendar && !plan.calendar ? 'working hours' : '',
        was.plan.timeOff && !plan.timeOff ? 'days off' : '',
      ].filter(Boolean);
      if (gone.length)
        lines.push(
          `The ${gone.join(' and ')} of ${words.resource} no longer apply.`,
        );
      if (was.plan.capacityFieldId && !plan.capacityFieldId)
        lines.push(`${words.resource} takes one booking at a time again.`);
    }
    for (const role of roles)
      if (plan.overbook && !(was?.plan.overbook && was.roles.includes(role)))
        lines.push(overbookSentence(role));
    if (was?.plan.overbook && !plan.overbook)
      lines.push(...was.roles.map(retiredOverbook));
    lines.push(RESOURCE_PLAN_KEEPS_BOOKINGS);
  }
  for (const [entity, { plan, roles }] of before) {
    if (after.has(entity)) continue;
    const resource = label(from.entities, 'entityId', entity);
    const parts = [
      plan.calendar ? 'working hours' : '',
      plan.timeOff ? 'days off' : '',
      plan.capacityFieldId ? 'capacity' : '',
    ].filter(Boolean);
    lines.push(
      `The ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)!}` : parts[0]!} of ${resource} no longer apply.${plan.capacityFieldId ? ` ${resource} takes one booking at a time again.` : ''}`,
      ...(plan.overbook ? roles.map(retiredOverbook) : []),
      'Bookings already made keep their times.',
    );
  }
  return lines;
}

/** SCREENS-UPGRADE-1: what a record page's look changes, in plain words. */
function pageLookLines(
  on: string,
  parts: PageParts,
  was: PageLookLike | undefined,
  now: PageLookLike,
): string[] {
  const named = (
    among: readonly { id: string; label: string }[],
    id?: string,
  ) => among.find((one) => one.id === id)?.label ?? String(id);
  const sizes = (look: PageLookLike | undefined) =>
    new Map(
      (look?.sizing ?? []).flatMap((entry): [string, string][] => {
        const table = named(parts.tables, entry.tableId);
        const columns = parts.tables.find(
          (one) => one.id === entry.tableId,
        )?.columns;
        const column = (id: string | undefined) => named(columns ?? [], id);
        switch (entry.kind) {
          case 'formField':
            return [
              [
                `the field ${named(parts.fields, entry.fieldId)}`,
                `takes ${entry.span === 'full' ? 'the whole row' : `a ${String(entry.span)} of the row`}`,
              ],
            ];
          case 'lineColumn':
            return [
              [
                `column ${column(entry.fieldId)} of ${table}`,
                `is ${String(entry.width)}`,
              ],
            ];
          case 'lineTable':
            return [
              [
                `the lines ${table}`,
                [
                  entry.order?.length
                    ? `stand in the order ${entry.order
                        .filter((id) => !entry.hidden?.includes(id))
                        .map(column)
                        .join(', ')}`
                    : '',
                  entry.hidden?.length
                    ? `do not show ${entry.hidden.map(column).join(', ')}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' and '),
              ],
            ];
          default:
            return [];
        }
      }),
    );
  const place = (
    at: ButtonLook['place'] | ButtonMenu['place'],
    menus: readonly ButtonMenu[] | undefined,
  ): string => {
    switch (at?.at) {
      case 'bar':
        return 'in the bar at the top';
      case 'menu':
        return at.menuId
          ? `in the drop-down "${menus?.find((one) => one.menuId === at.menuId)?.label.text ?? at.menuId}"`
          : 'in the "…" menu';
      case 'rows':
        return at.as === 'menu'
          ? 'in the "…" menu of every row'
          : 'on every row that lists these records';
      case 'section':
        return `in the section ${named(parts.sections, at.sectionId)}`;
      case 'field':
        return 'opens' in at && at.opens
          ? `behind the field ${named(parts.fields, at.fieldId)}, whose value opens it`
          : `beside the field ${named(parts.fields, at.fieldId)}`;
      default:
        return '';
    }
  };
  const buttons = (look: PageLookLike | undefined) =>
    new Map([
      ...(look?.menus ?? []).map((menu): [string, string] => [
        `the drop-down "${menu.label.text}"`,
        [
          `stands ${place(menu.place, look?.menus) || 'in the bar at the top'}`,
          menu.purpose ? `as ${menu.purpose}` : '',
          menu.icon ? `with the picture ${menu.icon}` : '',
        ]
          .filter(Boolean)
          .join(', '),
      ]),
      ...(look?.buttons ?? []).map((one): [string, string] => [
        `the button ${named(parts.buttons, one.buttonId)}`,
        [
          one.place ? `stands ${place(one.place, look?.menus)}` : '',
          one.purpose ? `looks ${one.purpose}` : '',
          one.icon ? `has the picture ${one.icon}` : '',
          one.onForm ? 'is also in the "…" menu of the form' : '',
          one.goesTo
            ? 'leads to the record it made, where it made exactly one'
            : '',
        ]
          .filter(Boolean)
          .join(', '),
      ]),
    ]);
  const steps = (look: PageLookLike | undefined) =>
    new Map(
      (look?.nextSteps ?? []).map((one): [string, string] => [
        `the next step at ${named(parts.stages, one.stateId)}`,
        one.buttons.length
          ? `is ${one.buttons
              .map((id) => named([...parts.buttons, ...parts.listButtons], id))
              .join(', else ')}, whichever a person may press first`
          : 'is none: the page offers nothing there',
      ]),
    );
  return [sizes, buttons, steps].flatMap((of) => {
    const before = of(was);
    const after = of(now);
    return [
      ...[...before.keys()]
        .filter((key) => !after.has(key))
        .map((key) => `${on}, ${key} is as standard again.`),
      ...[...after]
        .filter(([key, words]) => before.get(key) !== words)
        .map(([key, words]) => `${on}, ${key} ${words}.`),
    ];
  });
}
interface PageLookLike {
  readonly sizing: readonly {
    readonly kind: string;
    readonly fieldId?: string;
    readonly tableId?: string;
    readonly width?: string;
    readonly span?: string;
    readonly order?: readonly string[];
    readonly hidden?: readonly string[];
  }[];
  readonly buttons?: readonly ButtonLook[];
  readonly menus?: readonly ButtonMenu[];
  readonly nextSteps?: readonly NextStepChoice[];
}
/** What one saved view shows, in what order, and which rows it keeps. */
function savedViewLines(
  view: Json,
  was: Json | undefined,
  after: Json,
  to: DiffDefinition,
  catalogue: () => EngineCatalogue,
): string[] {
  const lines: string[] = [];
  const list = after.list as Json;
  const headings = new Map(
    (list.columns as Json[]).map((column) => [column.columnId, column.label]),
  );
  const layout = view.layout as {
    columns: string[];
    sort: { columnId: string; direction: string }[];
  };
  lines.push(
    `The "${String(after.label)}" list ${was ? (was.label === view.label ? `changes the "${String(view.label)}" view. It now is:` : `calls the "${String(was.label)}" view "${String(view.label)}" and changes it. It now is:`) : `gains the "${String(view.label)}" view.`}`,
    `  Columns in order: ${layout.columns.map((id) => String(headings.get(id))).join(', ')}.`,
  );
  if (layout.sort.length)
    lines.push(
      `  Sort: ${layout.sort.map(({ columnId, direction }) => `${String(headings.get(columnId))} ${direction}`).join(', ')}.`,
    );
  // RUNNING-CHARGE: say where the number comes from and who sees it.
  for (const column of list.columns as Json[])
    if (column.charge && layout.columns.includes(String(column.columnId)))
      lines.push(
        `  ${String(column.label)} is what each row shown has been charged so far: what is on an invoice already, drafts included, plus what Generate charges would still draft. The billing engine works it out for each person's own access. It is shown only, never posted; people who cannot see the prices and the invoices do not see the column. Pages show at most ${String(list.pageSize)} rows.`,
      );
  // SMART-LIST-1: say where a figure comes from and who sees it.
  for (const column of list.columns as Json[]) {
    if (!column.figure || !layout.columns.includes(String(column.columnId)))
      continue;
    const figure = catalogue().figures.get(String(column.field));
    if (!figure) continue;
    lines.push(
      `  ${String(column.label)} is ${figure.about ?? 'worked out for each row when somebody looks. Nothing is stored'}. An engine works it out for each person's own access: people who may not see what it rests on do not see the column.${figure.limits.page === undefined ? '' : ` Pages show at most ${String(list.pageSize)} rows.`}`,
    );
  }
  for (const { field, value } of view.filters as {
    field: string;
    value: string;
  }[]) {
    const declared = (
      list!.filters as {
        field: string;
        label: string;
        options: { value: string; label: string }[];
      }[]
    ).find((filter) => filter.field === field);
    // LIST-FILTERS: name the field and the value in the owner's words,
    // never an identifier (the list's own column heading, the choice or
    // status label), so "On rent" reads "Status is Out".
    const heading = (list!.columns as Json[]).find(
      (column) => column.field === field,
    )?.label;
    const stored = to.fields.find((candidate) => candidate.fieldId === field);
    const optionLabel =
      (
        (stored?.fieldType as Json | undefined)?.options as Json[] | undefined
      )?.find((option) => option.optionId === value)?.label ??
      ((to as unknown as Json).stateMachines as Json[] | undefined)
        ?.flatMap((machine) => machine.states as Json[])
        .find((state) => state.stateId === value)?.label;
    const fieldLabel = declared?.label ?? heading ?? stored?.label ?? field;
    lines.push(
      viewerOperandLabel(value) !== undefined
        ? `  Filter: ${String(fieldLabel)} is ${viewerOperandLabel(value)!}.`
        : `  Filter: ${String(fieldLabel)} is ${declared?.options.find((option) => option.value === value)?.label ?? String(optionLabel ?? value)}.`,
    );
  }
  // SMART-LIST-1: by the values it compares.
  if (view.conditions) {
    const listed = String(
      (
        (to as unknown as { queries: Json[] }).queries.find(
          (query) => query.queryId === (after.dataSource as Json).targetId,
        )?.sourceEntity as Json
      ).targetId,
    );
    const values = conditionValuesOf(
      to as never,
      listed,
      list as never,
      catalogue(),
    );
    lines.push(
      `  It keeps only records where ${conditionWords(
        (view.conditions as BoundCondition).where,
        values,
      )}. ${CONDITION_MEANING}`,
    );
  }
  // SMALL-GAPS-271: by the records its rows link to.
  for (const linked of (view.linked ?? []) as LinkedViewFilter[]) {
    const choice = linkedViewChoices(
      to as unknown as Json,
      String(
        (
          (to as unknown as { relations: Json[] }).relations.find(
            (relation) => relation.relationId === linked.relation,
          )?.sourceEntity as Json
        ).targetId,
      ),
      list!.columns as Json[],
    ).find(
      (one) => one.link === linked.relation && one.field === linked.field,
    )!;
    lines.push(
      `  It ${linkedFilterWords(
        choice.linkLabel,
        choice.label,
        linked.values.map(
          (value) =>
            choice.options.find((option) => option.value === value)!.label,
        ),
        linked.except === true,
      )}. ${linkedFilterMeaning(choice.linkLabel, linked.except === true)}`,
    );
  }
  const totals = ((view.totals ?? []) as string[]).map((id) =>
    String(headings.get(id) ?? id),
  );
  if (totals.length)
    lines.push(
      `  Adds up: ${totals.join(', ')}. Each currency on its own, under the rows.`,
    );
  if (view.tells)
    lines.push(
      `  It tells the person ${keepsToPerson(view as never) ? 'that link names' : 'it is about'}: “${String(view.tells)}”, about each of these records, for as long as the view keeps it and that person may open it. Nobody else is told. It stands on a list of what you are told, once there is one. Nothing is sent, and no record is changed.`,
    );
  // BILL-CONTROL-1: a view that is a file for another program.
  if (view.file) {
    const file = view.file as {
      dates: string;
      layout?: FileLayout;
      once?: true;
    };
    lines.push(
      `  It is a file for another program, such as the one of a bank: these columns in this order, days written ${file.dates}. ${file.once ? 'It is made by whoever may post or change these records' : 'Who may see the view downloads it'}; nothing is sent anywhere.`,
      ...fileLayoutLines(file, headings),
    );
  }
  return lines;
}

/** PAY-FILE-1: how that file is written, place by place, and what is kept. */
function fileLayoutLines(
  { layout, once }: { readonly layout?: FileLayout; readonly once?: true },
  headings: ReadonlyMap<unknown, unknown>,
): string[] {
  const columns = [...headings].map(([columnId, label]) => ({
    columnId: String(columnId),
    label: String(label),
  }));
  const row = (
    name: string,
    places: FileLayout['first'] | FileLayout['each'],
  ) =>
    places
      ? [`  ${name}: ${placesText(places, columns).split('\n').join('; ')}.`]
      : [];
  return [
    ...(layout
      ? [
          `  Its rows are written ${layout.separator ? `with a ${layout.separator} between the places` : 'in places of a fixed width'}, amounts as ${{ point: '1234.50', comma: '1234,50', smallest: '123450' }[layout.amounts]}. Nothing is cut off or left empty unless a place says so: the file is refused instead, and says which row. Count and sums are those of the rows it writes; two currencies are never added up.`,
          ...row('First row', layout.first),
          ...row('Before the records of a row', layout.sideBySide?.before),
          ...row('Each record', layout.each),
          ...row('Last row', layout.last),
          ...(layout.sideBySide
            ? [
                `  ${String(layout.sideBySide.records)} records stand in one row; the places of one that is not there are filled with ${layout.sideBySide.empty === 'zero' ? 'zeros' : 'blanks'}.`,
              ]
            : []),
          ...(layout.fillRows
            ? [
                `  Rows of “${layout.fillRows.character}” are added until their number is a multiple of ${String(layout.fillRows.multiple)}.`,
              ]
            : []),
        ]
      : []),
    ...(once
      ? [
          '  Each record stands in one such file at a time, whichever view of these records it is made from. A second file with it is refused until somebody who may post or change these records takes the first one back, with a reason. Which files were made, by whom, with what sum, and which were taken back stays on the list for good; what a file says is not kept.',
        ]
      : []),
  ];
}

/** SMART-LIST-1: a list whose rows an engine gives, new or changed. */
function sourceListLines(
  before: Json | undefined,
  after: Json,
  catalogue: () => EngineCatalogue,
): string[] {
  const list = after.list as Json;
  const source = catalogue().sources.get(
    String((list.source as Json).sourceId),
  );
  const name = String(after.label);
  if (after.lifecycle === 'retired')
    return before && before.lifecycle !== 'retired'
      ? [`The "${name}" list is taken off. No record is changed.`]
      : [];
  const lines: string[] = [];
  if (!before || before.lifecycle === 'retired')
    lines.push(
      `A new list, "${name}", in the menu. One row is: ${source?.row ?? 'nothing any more.'} Its rows are worked out when somebody opens it: nothing is stored, sent or moved. It shows a row only to who may already see all it is worked out from; it gives nobody a right.`,
    );
  else if (before.label !== after.label)
    lines.push(`The "${String(before.label)}" list is now called "${name}".`);
  const days = (of: Json | undefined) =>
    ((of?.list as Json | undefined)?.source as Json | undefined)?.days;
  if (days(after) !== undefined && days(after) !== days(before))
    lines.push(
      `The "${name}" list goes back ${String(days(after))} days, and says so on its page, in its file and on its cards.`,
    );
  return lines;
}
