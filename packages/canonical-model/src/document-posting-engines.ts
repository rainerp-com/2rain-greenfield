import { declaresLinkedHas } from './linked-has.js';
import { LINKED_HAS_OPERATION_READER } from './linked-has-schema.js';
import {
  AMOUNT_MATCHING_OPERATION_READER,
  declaresAmountMatching,
} from './amount-matching.js';
import {
  CONDITION_WORDS_OPERATION_READER,
  declaresConditionWords,
} from './condition.js';
import { declaresRowRules, ROW_RULE_OPERATION_READER } from './row-rule.js';
import {
  declaresTickActions,
  TICK_ACTIONS_OPERATION_READER,
} from './tick-actions.js';
import {
  APPROVED_ISSUE_OPERATION_READER,
  declaresApprovedIssue,
} from './move-approval.js';
import { hasOwnLines } from './own-lines.js';
import { waitsThroughLines } from './record-fact.js';
import { ASKED_WHEN_OPERATION_READER } from './asked-when-schema.js';
import {
  declaresLinkedRecordFacts,
  LINKED_RECORD_OPERATION_READER,
} from './linked-record-facts.js';
import {
  declaresMonthlyBooks,
  MONTHLY_BOOKS_OPERATION_READER,
} from './monthly-books.js';
import {
  declaresOwnCompanyBills,
  OWN_COMPANY_BILLS_OPERATION_READER,
} from './own-company-bills.js';
import {
  declaresMarkedUpValues,
  declaresPricedStarts,
  declaresStartingValues,
  CHOICE_MEMORY_OPERATION_READER,
  declaresChoiceMemory,
  declaresFirstGuess,
  FIRST_GUESS_OPERATION_READER,
  declaresStartPlaces,
  START_PLACES_OPERATION_READER,
  MARKED_UP_OPERATION_READER,
  PRICED_START_OPERATION_READER,
  STARTING_VALUE_OPERATION_READER,
} from './starting-value-schema.js';
import {
  DOCUMENT_EMAIL_OPERATION_READER,
  declaresDocumentEmail,
} from './document-email.js';
import {
  declaresFarDates,
  declaresStockBack,
  FAR_DATES_OPERATION_READER,
  STOCK_BACK_OPERATION_READER,
} from './far-dates.js';
import {
  CHANGE_HISTORY_OPERATION_READER,
  declaresChangeHistory,
} from './change-history.js';
import {
  declaresFileImportDesign,
  declaresFileImportEntries,
  declaresFileImportLines,
  declaresFileImportMoving,
  FILE_IMPORT_DESIGN_OPERATION_READER,
  FILE_IMPORT_ENTRIES_OPERATION_READER,
  FILE_IMPORT_MOVING_OPERATION_READER,
  FILE_IMPORT_LINES_OPERATION_READER,
  FILE_IMPORT_OPERATION_READER,
  declaresFileImport,
} from './file-import.js';
import {
  OLDER_MAY_LACK_OPERATION_READER,
  declaresOlderMayLack,
} from './older-may-lack.js';
import {
  PARTNER_CODE_OPERATION_READER,
  declaresPartnerCodes,
} from './partner-codes.js';
import {
  declaresOtherNames,
  OTHER_NAMES_OPERATION_READER,
} from './other-names.js';
import {
  declaresRecordTrees,
  RECORD_TREE_OPERATION_READER,
} from './record-tree.js';
import {
  RECORD_CODE_OPERATION_READER,
  declaresRecordCodes,
} from './record-codes.js';
import {
  ASKED_SHORT_OPERATION_READER,
  declaresAskedShort,
} from './asked-short.js';
import {
  declaresRecordCopy,
  RECORD_COPY_OPERATION_READER,
} from './record-copy.js';
import {
  READY_BEFORE_OPERATION_READER,
  declaresReadyBefore,
} from './ready-before.js';
import {
  COMPANY_BUDGET_OPERATION_READER,
  companyBudgetOf,
} from './company-budget.js';
import { declaresOddRules, ODD_RULE_OPERATION_READER } from './odd-rules.js';
import { DUE_AGAIN_OPERATION_READER, declaresDueAgain } from './due-again.js';
import {
  declaresNoBillYet,
  NO_BILL_YET_OPERATION_READER,
} from './no-bill-yet.js';
import { DUE_TERMS_OPERATION_READER, declaresDueTerms } from './due-terms.js';
import {
  RECORD_FOLLOWER_OPERATION_READER,
  RECORDS_APART_OPERATION_READER,
  declaresRecordFollowers,
  declaresFollowedStop,
  declaresRecordsApart,
} from './record-follower.js';
import {
  declaresExchangeAsks,
  EXCHANGE_ASKS_OPERATION_READER,
} from './exchange-asks.js';
import {
  OWN_NUMBERING_OPERATION_READER,
  declaresMoveNumbering,
  declaresOwnNumbering,
  MOVE_NUMBERING_OPERATION_READER,
} from './field-numbering.js';
import { declaresChargeStages } from './charge-stages.js';
import {
  LOCKED_STAGE_OPERATION_READER,
  declaresLockedStages,
} from './locked-stages.js';
import {
  declaresReturnedGoods,
  RETURNED_GOODS_OPERATION_READER,
} from './open-item-returned-goods.js';
import {
  declaresMoveConditions,
  declaresOwnWorkConditions,
  ASKED_VALUE_OPERATION_READER,
  declaresAskedValue,
  declaresGivenText,
  declaresRecordFacts,
  MOVE_CONDITION_OPERATION_READER,
  OWN_WORK_CONDITION_OPERATION_READER,
  BANK_MATCHED_OPERATION_READER,
  declaresBankMatched,
  declaresHasLine,
  declaresAskedWhen,
  declaresManyConditions,
  declaresNoOther,
  declaresPlanHolds,
  declaresWordsAgreed,
  GIVEN_TEXT_OPERATION_READER,
  HAS_LINE_OPERATION_READER,
  NO_OTHER_OPERATION_READER,
  PLAN_HOLDS_OPERATION_READER,
  WORDS_AGREED_OPERATION_READER,
  BILLS_PAID_OPERATION_READER,
  RECORD_FACT_OPERATION_READER,
  CREDIT_LIMIT_OPERATION_READER,
  declaresNobodyHas,
  declaresPartsSettled,
  NOBODY_HAS_OPERATION_READER,
  PARTS_SETTLED_OPERATION_READER,
} from './move-condition.js';
import {
  declaresStays,
  STAYS_FINISHED_OPERATION_READER,
} from './record-stays.js';
import { declaresCreditLimit } from './credit-limit.js';
import { declaresBillsPaid } from './bills-paid.js';
import { declaresPaidAmount } from './paid-amount.js';
import { PAID_AMOUNT_OPERATION_READER } from './paid-amount-schema.js';
import {
  declaresFieldChanged,
  FIELD_CHANGED_OPERATION_READER,
} from './field-changed.js';
import {
  declaresKeptRecords,
  KEPT_RECORDS_OPERATION_READER,
} from './kept-records.js';
import {
  declaresTaxedLineCredit,
  declaresTaxRules,
  DOCUMENT_TAX_CREDIT_OPERATION_READER,
  DOCUMENT_TAX_RULES_OPERATION_READER,
  SUPPLIER_TAX_OPERATION_READER,
  declaresSupplierTax,
} from './document-tax.js';
import {
  FINISHED_PIECE_OPERATION_READER,
  OPENED_RECORD_OPERATION_READER,
  OPENING_CONFIRM_OPERATION_READER,
} from './opened-record-schema.js';
import {
  declaresFinishedPieces,
  declaresOpenedRecords,
  declaresOpeningConfirms,
} from './opened-record.js';
import {
  QUANTITY_ENTRY_OPERATION_READER,
  QUANTITY_PRICE_OPERATION_READER,
} from './quantity-entry-schema.js';
import {
  declaresLinkConditions,
  declaresTakenLimits,
  TAKEN_LIMIT_OPERATION_READER,
  LINK_CONDITION_OPERATION_READER,
  SIGNED_MOVE_OPERATION_READER,
  declaresSignedMove,
} from './formula-validation-bindings.js';
import {
  hasStockAccounting,
  STOCK_ACCOUNTING_OPERATION_READER,
} from './stock-accounting.js';
import {
  COST_OBJECT_BINDING_VERSION,
  LEDGER_DIMENSION_BINDING_VERSION,
  STOCK_ISSUE_BINDING_VERSION,
  STOCK_RETURN_BINDING_VERSION,
  STOCK_VALUED_BINDING_VERSION,
  STOCK_RECEIVE_BINDING_VERSION,
  STOCK_PRICED_RECEIVE_BINDING_VERSION,
  STOCK_TRANSFER_BINDING_VERSION,
  STOCK_PART_RETURN_BINDING_VERSION,
  STOCK_SEND_BACK_BINDING_VERSION,
  STOCK_FINISH_BINDING_VERSION,
} from './document-posting-schema.js';
import {
  CARRY_IN_OPERATION_READER,
  declaresCarryIn,
  declaresIssueApplyContract,
  declaresLineCostObject,
  LINE_COST_OBJECT_OPERATION_READER,
  CREDIT_LINES_OPERATION_READER,
  CREDIT_QUANTITY_OPERATION_READER,
  declaresCreditLines,
  declaresDocumentSending,
  declaresHeldPrice,
  declaresLineAccounts,
  declaresResultMarks,
  declaresCreditQuantity,
  declaresTargetIssue,
  DOCUMENT_SENDING_OPERATION_READER,
  HELD_PRICE_OPERATION_READER,
  LINE_ACCOUNT_OPERATION_READER,
  RESULT_MARK_OPERATION_READER,
  ISSUE_APPLY_OPERATION_READER,
  TARGET_ISSUE_OPERATION_READER,
  openItemPostingReaderFloors,
} from './open-item.js';
import {
  hasLineStock,
  hasLineStockHold,
  hasLineStockHoldHistory,
  hasLineStockDirect,
  hasCostPlan,
  hasLineCostFor,
  hasLineStockOrderedOn,
  hasLineStockWaits,
  hasLinesFollow,
  hasLineStockReturnChoices,
  hasLineStockTakeIn,
  hasLineStockLimit,
  LINE_STOCK_HOLD_OPERATION_READER,
  LINE_STOCK_TAKE_IN_OPERATION_READER,
  LINE_STOCK_HOLD_HISTORY_OPERATION_READER,
  LINE_STOCK_DIRECT_OPERATION_READER,
  COST_PLAN_OPERATION_READER,
  LINE_COST_OPERATION_READER,
  LINE_STOCK_ORDERED_ON_OPERATION_READER,
  LINE_STOCK_WAITS_OPERATION_READER,
  LINES_FOLLOW_OPERATION_READER,
  LINE_STOCK_SETS_OPERATION_READER,
  hasLineStockSets,
  LINE_STOCK_RETURN_CHOICE_OPERATION_READER,
  LINE_STOCK_LIMIT_OPERATION_READER,
  LINE_STOCK_OPERATION_READER,
} from './line-stock.js';
import {
  CANCELLING_MOVE_OPERATION_READER,
  declaresCancellingMoves,
} from './cancel-effects.js';
import {
  declaresOrderActions,
  declaresOrderStockLines,
  declaresOrderReceiptCost,
  declaresOrderReceiptOrigins,
  ORDER_RECEIPT_COST_OPERATION_READER,
  ORDER_RECEIPT_ORIGIN_OPERATION_READER,
  ORDER_STOCK_LINE_OPERATION_READER,
  ORDER_ACTION_OPERATION_READER,
} from './order-action.js';
import { declaresStructure, STRUCTURE_OPERATION_READER } from './structure.js';
import {
  COST_SPREAD_OPERATION_READER,
  declaresCostSpread,
  declaresRecognition,
  RECOGNITION_OPERATION_READER,
} from './recognition.js';
import {
  hasLabourRates,
  hasTimeClock,
  LABOUR_RATE_OPERATION_READER,
  TIME_CLOCK_OPERATION_READER,
} from './time-clock.js';
import {
  CLOCK_OPEN_WORK_OPERATION_READER,
  CLOCK_STAGE_OPERATION_READER,
  hasClockOpenWork,
  hasClockStages,
} from './clock-stages.js';
import {
  CLOCK_START_OPERATION_READER,
  hasClockStarts,
} from './clock-starts.js';
import { CLOCK_ASKS_OPERATION_READER, hasClockAsks } from './clock-asks.js';
import {
  hasRateAsks,
  hasWideRateAsks,
  RATE_ANY_FIELD_OPERATION_READER,
  RATE_ASKS_OPERATION_READER,
} from './rate-asks.js';
import {
  GATHERED_COST_OPERATION_READER,
  hasGatheredCost,
} from './gathered-cost.js';
import { hasWorkLog, WORK_LOG_OPERATION_READER } from './work-log.js';
import {
  BILL_PRICE_OPERATION_READER,
  hasBillPrice,
  hasStockCosts,
  STOCK_COST_OPERATION_READER,
} from './stock-cost.js';
import {
  declaresDivision,
  DIVISION_OPERATION_READER,
} from './derived-division.js';
import {
  CALCULATION_OPERATION_READER,
  CALENDAR_COUNT_OPERATION_READER,
  declaresCalculation,
  declaresCalendarCount,
  declaresFunctions,
} from './derived-calculation.js';
import { FORMULA_FUNCTION_OPERATION_READER } from './formula-functions.js';
import { declaresWorkedRules } from './worked-rule.js';
import {
  BOOKING_STATE_LIMIT_OPERATION_READER,
  BOOKING_CORRECTION_OPERATION_READER,
  BOOKING_EXCHANGE_OPERATION_READER,
  BOOKING_LATER_OPERATION_READER,
  BOOKING_LOSS_OPERATION_READER,
  BOOKING_LATE_END_OPERATION_READER,
  BOOKING_MAKES_OPERATION_READER,
  BOOKING_SET_TIMES_OPERATION_READER,
  hasBookingMakes,
  hasBookingSetTimes,
  hasLateEnd,
  BOOKING_MOMENTS_OPERATION_READER,
  BOOKING_PAUSE_OPERATION_READER,
  BOOKING_KIND_OPERATION_READER,
  BOOKING_PLAN_OPERATION_READER,
  BOOKING_RELEASE_OPERATION_READER,
  hasBookingPlan,
  hasStockedCorrection,
  hasBookingLosses,
  hasBookingMoments,
  hasBookingPauses,
  hasBookingKindChoice,
  hasLaterBookings,
  hasStockedExchange,
  hasBookingRelease,
  hasBookingStateLimit,
} from './booking.js';
import {
  declaresHeaderReads,
  declaresLinkReads,
  declaresStoredTotalReads,
  LINK_READ_OPERATION_READER,
  HEADER_READ_OPERATION_READER,
} from './header-reads.js';
import {
  declaresLinePricing,
  LINE_PRICING_OPERATION_READER,
} from './line-pricing.js';
import {
  COMPANY_RULE_OPERATION_READER,
  declaresCompanyRule,
} from './company-rule.js';
import { CODE_RING_OPERATION_READER, declaresCodeRing } from './code-ring.js';
import { mergedSteps } from './merged-steps.js';
import {
  declaresApprovedLinkedStep,
  declaresKeptLink,
  declaresLinkedMove,
  declaresFieldStep,
  declaresStockStep,
  declaresLinkedSteps,
  declaresStepList,
  LINKED_STEP_FIELD_OPERATION_READER,
  declaresBillStep,
  declaresGoodsStep,
  declaresPressStep,
  LINKED_STEP_BILL_OPERATION_READER,
  LINKED_STEP_GOODS_OPERATION_READER,
  LINKED_STEP_PRESS_OPERATION_READER,
  LINKED_STEP_STOCK_OPERATION_READER,
  LINKED_STEP_LIST_OPERATION_READER,
  LINKED_STEP_APPROVAL_OPERATION_READER,
  LINKED_STEP_KEEPS_OPERATION_READER,
  LINKED_STEP_MOVE_OPERATION_READER,
  LINKED_STEP_OPERATION_READER,
  LINKED_STEP_RETURN_OPERATION_READER,
  declaresLinkedReturn,
} from './linked-step.js';
import {
  declaresLineFillAmounts,
  declaresLineFillOptions,
  LINE_FILL_AMOUNT_OPERATION_READER,
  LINE_FILL_APPEND_OPERATION_READER,
} from './line-fill.js';
import {
  declaresProgressChain,
  declaresProgressReferenceMatch,
  PROGRESS_CHAIN_OPERATION_READER,
  PROGRESS_REFERENCE_MATCH_OPERATION_READER,
} from './progress.js';
import {
  declaresSetRelation,
  declaresStockPlaceSet,
  SET_RELATION_OPERATION_READER,
  SET_STOCK_PLACE_OPERATION_READER,
} from './link-set.js';
import {
  declaresLaterLink,
  LINK_LATER_OPERATION_READER,
} from './link-later.js';
import {
  INVENTORY_DOCUMENT_POSTING_ENGINE,
  STOCK_ISSUE_OPERATION_READER,
  STOCK_RETURN_OPERATION_READER,
  STOCK_VALUED_OPERATION_READER,
  STOCK_RECEIVE_OPERATION_READER,
  STOCK_PRICED_RECEIVE_OPERATION_READER,
  INVENTORY_DOCUMENT_V2_ENGINE,
  INVENTORY_STOCK_TRANSFER_ENGINE,
  STOCK_TRANSFER_OPERATION_READER,
  STOCK_PART_RETURN_OPERATION_READER,
  STOCK_NUMBER_OPERATION_READER,
  INVENTORY_SEND_BACK_ENGINE,
  STOCK_SEND_BACK_OPERATION_READER,
  STOCK_FINISH_OPERATION_READER,
} from './inventory-document-posting.js';
import {
  declaresStockCostObject,
  documentPostingCatalogTerms,
  STOCK_COST_OBJECT_OPERATION_READER,
  type DocumentPostingEngine,
} from './document-posting.js';
import {
  PERMISSION_BY_NAME_OPERATION_READER,
  declaresPermissionByName,
} from './permission-by-name.js';
import {
  SHARED_NAMES_OPERATION_READER,
  declaresSharedNames,
} from './shared-names.js';
import {
  PRESS_TICKS_OPERATION_READER,
  ROLE_GOODS_ODD_OPERATION_READER,
  ROLE_HOLDS_OPERATION_READER,
  ROLE_LOOKS_OPERATION_READER,
  ROLE_PARTIES_OPERATION_READER,
  declaresGoodsOddTicks,
  declaresHoldTicks,
  declaresPartiesAdd,
  declaresLookTicks,
  ROLE_CHOICES_OPERATION_READER,
  ROLE_PAPERS_OPERATION_READER,
  declaresPressTicks,
  ROLE_ERASING_OPERATION_READER,
  ROLE_SENDS_OPERATION_READER,
  ROLE_APPS_OPERATION_READER,
  declaresRoleApps,
  declaresRoleChoices,
  declaresRolePapers,
  declaresRoleHolds,
  declaresRoleSends,
} from './role-choices.js';
import {
  ownPassesDown,
  papersBesideRoleReads,
  sendsBesideOwnRecords,
} from './role-reads.js';
import {
  hasPartsAway,
  PARTS_AWAY_OPERATION_READER,
  hasPartStatement,
  PART_STATEMENT_OPERATION_READER,
} from './parts-away.js';
import { ROLE_TREE_OPERATION_READER } from './role-reads-schema.js';
import { COST_OBJECT_OPERATION_READER } from './ledger-cost-object.js';
import {
  declaresGoodsMarks,
  declaresOwnResults,
  GOODS_MARK_OPERATION_READER,
  OWN_RESULT_OPERATION_READER,
  LEDGER_DIMENSION_OPERATION_READER,
} from './ledger-dimension.js';
import { LEDGER_DOCUMENT_POSTING_ENGINE } from './ledger-document-posting.js';

/**
 * The registered document-posting engines. A block naming any other
 * capability is refused at compile and at release load. An engine joins with
 * one row here and its own declaration file.
 */
export const DOCUMENT_POSTING_ENGINES: readonly DocumentPostingEngine[] =
  Object.freeze([
    LEDGER_DOCUMENT_POSTING_ENGINE,
    {
      ...LEDGER_DOCUMENT_POSTING_ENGINE,
      bindingVersion: COST_OBJECT_BINDING_VERSION,
    },
    {
      ...LEDGER_DOCUMENT_POSTING_ENGINE,
      bindingVersion: LEDGER_DIMENSION_BINDING_VERSION,
    },
    INVENTORY_DOCUMENT_POSTING_ENGINE,
    INVENTORY_DOCUMENT_V2_ENGINE,
    {
      ...INVENTORY_DOCUMENT_V2_ENGINE,
      bindingVersion: STOCK_VALUED_BINDING_VERSION,
    },
    {
      ...INVENTORY_DOCUMENT_POSTING_ENGINE,
      bindingVersion: STOCK_RECEIVE_BINDING_VERSION,
    },
    {
      ...INVENTORY_DOCUMENT_POSTING_ENGINE,
      bindingVersion: STOCK_PRICED_RECEIVE_BINDING_VERSION,
      roles: {
        ...INVENTORY_DOCUMENT_POSTING_ENGINE.roles,
        unitCost: {
          scope: 'line',
          valueClass: 'exactNumber',
          maximumDecimal: { integerDigits: 20, scale: 18 },
          required: true,
        },
        currency: {
          scope: 'header',
          valueClass: 'currencyCode',
          required: true,
        },
      },
    },
    INVENTORY_STOCK_TRANSFER_ENGINE,
    {
      ...INVENTORY_DOCUMENT_V2_ENGINE,
      bindingVersion: STOCK_PART_RETURN_BINDING_VERSION,
    },
    INVENTORY_SEND_BACK_ENGINE,
    {
      ...INVENTORY_DOCUMENT_POSTING_ENGINE,
      bindingVersion: STOCK_FINISH_BINDING_VERSION,
    },
  ]);

/** LOT-SERIAL-2: whether any stock document names a lot or serial number. */
export function declaresStockNumber(revision: unknown): boolean {
  return documentPostingCatalogTerms(revision).some(
    ([, block]) =>
      typeof block === 'object' &&
      block !== null &&
      'effect' in block &&
      'roles' in block &&
      Object.hasOwn(block.roles as object, 'trackingNumber'),
  );
}

/** Preserve historical open-item floors unless another declaration raises the catalog. */
export function postingOperationReaderFloors(
  revision: unknown,
  concurrentFloor = 0,
): readonly number[] {
  const design = mergedSteps(revision);
  const floors = openItemPostingReaderFloors(revision, concurrentFloor);
  const declared = documentPostingCatalogTerms(revision).flatMap(([, block]) =>
    typeof block === 'object' && block && 'bindingVersion' in block
      ? block.bindingVersion === COST_OBJECT_BINDING_VERSION
        ? [COST_OBJECT_OPERATION_READER]
        : block.bindingVersion === LEDGER_DIMENSION_BINDING_VERSION
          ? [LEDGER_DIMENSION_OPERATION_READER]
          : block.bindingVersion === STOCK_FINISH_BINDING_VERSION
            ? [STOCK_FINISH_OPERATION_READER]
            : block.bindingVersion === STOCK_SEND_BACK_BINDING_VERSION
              ? [STOCK_SEND_BACK_OPERATION_READER]
              : block.bindingVersion === STOCK_PART_RETURN_BINDING_VERSION
                ? [STOCK_PART_RETURN_OPERATION_READER]
                : block.bindingVersion === STOCK_TRANSFER_BINDING_VERSION
                  ? [STOCK_TRANSFER_OPERATION_READER]
                  : block.bindingVersion ===
                      STOCK_PRICED_RECEIVE_BINDING_VERSION
                    ? [STOCK_PRICED_RECEIVE_OPERATION_READER]
                    : block.bindingVersion === STOCK_RECEIVE_BINDING_VERSION
                      ? [STOCK_RECEIVE_OPERATION_READER]
                      : block.bindingVersion === STOCK_VALUED_BINDING_VERSION
                        ? [STOCK_VALUED_OPERATION_READER]
                        : block.bindingVersion === STOCK_RETURN_BINDING_VERSION
                          ? [STOCK_RETURN_OPERATION_READER]
                          : block.bindingVersion === STOCK_ISSUE_BINDING_VERSION
                            ? [STOCK_ISSUE_OPERATION_READER]
                            : []
      : [],
  );
  // LOT-SERIAL-2: a stock line that names its lot or serial number.
  if (declaresStockNumber(revision))
    declared.push(STOCK_NUMBER_OPERATION_READER);
  if (hasStockAccounting(revision))
    declared.push(STOCK_ACCOUNTING_OPERATION_READER);
  // PARTS-FROM-STOCK: a runtime below rung 92 would skip "nothing waiting".
  if (hasLineStock(revision)) declared.push(LINE_STOCK_OPERATION_READER);
  // INVENTORY-FOR-CUSTOM-APPS-1: a lower runtime would post a price per
  // entered unit as the cost of one stock unit.
  if (declaresQuantityPrice(revision))
    declared.push(QUANTITY_PRICE_OPERATION_READER);
  if (hasLineStockLimit(revision))
    declared.push(LINE_STOCK_LIMIT_OPERATION_READER);
  if (hasLineStockHold(revision))
    declared.push(LINE_STOCK_HOLD_OPERATION_READER);
  if (hasLineStockTakeIn(revision))
    declared.push(LINE_STOCK_TAKE_IN_OPERATION_READER);
  // BOOKING-EDGES-1: a lower runtime would let a refused move through.
  if (declaresMoveConditions(revision))
    declared.push(MOVE_CONDITION_OPERATION_READER);
  // GREEN-TAG-1: a lower runtime would release a record whose lines failed,
  // or make a step and leave out the record it opens.
  if (declaresOwnWorkConditions(revision))
    declared.push(OWN_WORK_CONDITION_OPERATION_READER);
  // FACTS-1: a lower runtime would close a record whose linked work is open.
  if (declaresRecordFacts(revision))
    declared.push(RECORD_FACT_OPERATION_READER);
  // EVERY-LINKED-1: a lower runtime would let an open one onto a finished one.
  if (declaresStays(revision)) declared.push(STAYS_FINISHED_OPERATION_READER);
  // SMALL-GAPS-275: a lower runtime would agree a record whose links differ.
  if (declaresLinkedRecordFacts(revision))
    declared.push(LINKED_RECORD_OPERATION_READER);
  // FORM-GAPS-1: a lower runtime would let the action go without its text.
  if (declaresGivenText(revision)) declared.push(GIVEN_TEXT_OPERATION_READER);
  // CHANGE-ACT: a lower runtime would refuse the catalogue as malformed.
  if (declaresAskedValue(revision)) declared.push(ASKED_VALUE_OPERATION_READER);
  // OUTSIDE-1-A1: a lower runtime would refuse the catalogue as malformed.
  if (declaresAskedWhen(revision) || declaresManyConditions(revision))
    declared.push(ASKED_WHEN_OPERATION_READER);
  if (declaresHasLine(revision)) declared.push(HAS_LINE_OPERATION_READER);
  // OUTSIDE-1-A3: a lower runtime would refuse the catalogue as malformed.
  if (declaresLinkedHas(revision)) declared.push(LINKED_HAS_OPERATION_READER);
  // BILL-FIRST-1: a runtime below rung 285 would let the same paper in twice.
  if (declaresNoOther(revision)) declared.push(NO_OTHER_OPERATION_READER);
  // PAY-FILE-1: a lower runtime would pay without naming what was changed.
  if (declaresFieldChanged(revision))
    declared.push(FIELD_CHANGED_OPERATION_READER);
  // ROUTES-3: a runtime below this rung would let a trip go that does not hold.
  if (declaresPlanHolds(revision)) declared.push(PLAN_HOLDS_OPERATION_READER);
  // OUTSIDE-1-A4: a lower runtime would refuse the catalogue as malformed.
  if (declaresWordsAgreed(revision))
    declared.push(WORDS_AGREED_OPERATION_READER);
  // GOING-OUT-1: a lower runtime would let a record go that is not paid.
  if (declaresBillsPaid(revision)) declared.push(BILLS_PAID_OPERATION_READER);
  // OUTSIDE-1-A7: a lower runtime would refuse the catalogue as malformed.
  if (declaresPaidAmount(revision)) declared.push(PAID_AMOUNT_OPERATION_READER);
  // LOOKUP-KEEP-1: a lower runtime would leave the field empty, or take the
  // evidence from the caller.
  if (declaresStartingValues(revision))
    declared.push(STARTING_VALUE_OPERATION_READER);
  // MARKUP-1: a lower runtime reads no source on the record itself, leaves a
  // percentage out, and compares no currencies.
  if (declaresMarkedUpValues(revision))
    declared.push(MARKED_UP_OPERATION_READER);
  // PRICE-LIST-ANY-1: a lower runtime would find no price and say nothing.
  if (declaresPricedStarts(revision))
    declared.push(PRICED_START_OPERATION_READER);
  // LINK-START-1: a lower runtime fills no link, asks one place only, and does
  // not ask whether the writer may read it.
  if (declaresStartPlaces(revision))
    declared.push(START_PLACES_OPERATION_READER);
  // CHOICE-MEMORY-1: a lower runtime would take the field for its own source.
  if (declaresChoiceMemory(revision))
    declared.push(CHOICE_MEMORY_OPERATION_READER);
  if (declaresFirstGuess(revision)) declared.push(FIRST_GUESS_OPERATION_READER);
  // JOB-RIGHT-1: a lower runtime would cancel a job with its parts still out,
  // or archive what was agreed.
  if (declaresPartsSettled(revision))
    declared.push(PARTS_SETTLED_OPERATION_READER);
  // SELL-HOME-1: a lower runtime would sell what somebody has.
  if (declaresNobodyHas(revision)) declared.push(NOBODY_HAS_OPERATION_READER);
  // CREDIT-LIMIT-2: a lower runtime would agree a record over the limit.
  if (declaresCreditLimit(revision))
    declared.push(CREDIT_LIMIT_OPERATION_READER);
  if (declaresKeptRecords(revision))
    declared.push(KEPT_RECORDS_OPERATION_READER);
  if (declaresOpenedRecords(revision))
    declared.push(OPENED_RECORD_OPERATION_READER);
  if (declaresFinishedPieces(revision))
    declared.push(FINISHED_PIECE_OPERATION_READER);
  if (declaresOpeningConfirms(revision))
    declared.push(OPENING_CONFIRM_OPERATION_READER);
  // CANCEL-EFFECTS-1: a runtime below rung 131 would let a cancelling move
  // leave the record's bookings open.
  if (declaresCancellingMoves(revision))
    declared.push(CANCELLING_MOVE_OPERATION_READER);
  // HOLD-EDIT-1: a lower runtime would refuse a hold that remembers in-flight steps.
  if (hasLineStockHoldHistory(revision))
    declared.push(LINE_STOCK_HOLD_HISTORY_OPERATION_READER);
  if (hasLineStockReturnChoices(revision))
    declared.push(LINE_STOCK_RETURN_CHOICE_OPERATION_READER);
  if (hasLineStockOrderedOn(revision))
    declared.push(LINE_STOCK_ORDERED_ON_OPERATION_READER);
  if (hasLineStockDirect(revision))
    declared.push(LINE_STOCK_DIRECT_OPERATION_READER);
  if (hasLineStockWaits(revision))
    declared.push(LINE_STOCK_WAITS_OPERATION_READER);
  if (hasLinesFollow(revision) || hasOwnLines(revision))
    declared.push(LINES_FOLLOW_OPERATION_READER);
  if (hasLineStockSets(revision))
    declared.push(LINE_STOCK_SETS_OPERATION_READER);
  if (hasCostPlan(revision)) declared.push(COST_PLAN_OPERATION_READER);
  if (hasLineCostFor(revision) || waitsThroughLines(revision))
    declared.push(LINE_COST_OPERATION_READER);
  // TIME-CLOCK: a runtime below rung 104 would run a clock without its rules.
  if (hasTimeClock(revision)) declared.push(TIME_CLOCK_OPERATION_READER);
  // CLOCK-FIX-1: a runtime below rung 209 does not know where a clock may start.
  if (hasClockStages(revision)) declared.push(CLOCK_STAGE_OPERATION_READER);
  if (hasClockOpenWork(revision))
    declared.push(CLOCK_OPEN_WORK_OPERATION_READER);
  // CLOCKS-1: a runtime below rung 265 would start the job's clock alone.
  if (hasClockStarts(revision)) declared.push(CLOCK_START_OPERATION_READER);
  // TIME-RULES-1: an older runtime would end a clock nobody answered for.
  if (hasClockAsks(revision)) declared.push(CLOCK_ASKS_OPERATION_READER);
  // LABOUR-COST-2: an Add a pay rate needs a reader of the setRate binding.
  if (hasLabourRates(revision)) declared.push(LABOUR_RATE_OPERATION_READER);
  // MADE-COST-1: an older runtime would drop what a rate is for.
  if (hasRateAsks(revision)) declared.push(RATE_ASKS_OPERATION_READER);
  // COST-RATE-1: and refuse a field it does not know a rate can name.
  if (hasWideRateAsks(revision)) declared.push(RATE_ANY_FIELD_OPERATION_READER);
  // WORK-LOG: a runtime below rung 105 would add an entry without its rules.
  if (hasWorkLog(revision)) declared.push(WORK_LOG_OPERATION_READER);
  // FREIGHT-COST-1: a runtime below rung 180 does not know a cost added to stock.
  if (hasStockCosts(revision)) declared.push(STOCK_COST_OPERATION_READER);
  // MADE-COST-1: an older runtime would leave hours out of a finish in silence.
  if (hasGatheredCost(revision)) declared.push(GATHERED_COST_OPERATION_READER);
  if (hasBillPrice(revision)) declared.push(BILL_PRICE_OPERATION_READER);
  // LINKED-STEP S1: a runtime below rung 103 would run the move alone.
  if (declaresLinkedSteps(design)) declared.push(LINKED_STEP_OPERATION_READER);
  // LINKED-STEP-MOVE: a runtime below rung 127 would read a move step as a
  // hand-over.
  if (declaresLinkedMove(design))
    declared.push(LINKED_STEP_MOVE_OPERATION_READER);
  // ONE-DOOR-1: a runtime below rung 173 knows no approval that covers a step.
  // BILL-CONTROL-1: a lower runtime would issue a bill without its approval.
  if (declaresApprovedIssue(design))
    declared.push(APPROVED_ISSUE_OPERATION_READER);
  if (declaresApprovedLinkedStep(design))
    declared.push(LINKED_STEP_APPROVAL_OPERATION_READER);
  // BOOKING-EDGES-1: a runtime below rung 187 would let go of a kept record.
  if (declaresKeptLink(design))
    declared.push(LINKED_STEP_KEEPS_OPERATION_READER);
  // STEPS-1: a runtime below rung 191 reads one step of a list.
  if (declaresStepList(design))
    declared.push(LINKED_STEP_LIST_OPERATION_READER);
  // STEPS-2: a runtime below rung 193 knows no step that sets a field.
  if (declaresFieldStep(design))
    declared.push(LINKED_STEP_FIELD_OPERATION_READER);
  // DELIVER-UNIT-1: a runtime below rung 197 would hand a unit over without
  // its stock.
  if (declaresStockStep(design))
    declared.push(LINKED_STEP_STOCK_OPERATION_READER);
  if (declaresPressStep(design))
    declared.push(LINKED_STEP_PRESS_OPERATION_READER);
  // STAGE-BILLS-1: a runtime below rung 267 would bill taken parts or time
  // without their keys.
  if (declaresBillStep(design))
    declared.push(LINKED_STEP_BILL_OPERATION_READER);
  // BILL-FIRST-1: a runtime below rung 284 knows no step that goes on with what
  // a step made, and none that moves goods.
  if (declaresGoodsStep(design))
    declared.push(LINKED_STEP_GOODS_OPERATION_READER);
  // COMPANY-RULES-1: a runtime below rung 208 would run a rule's steps without
  // asking the rule.
  if (declaresCompanyRule(design)) declared.push(COMPANY_RULE_OPERATION_READER);
  // RING-1: a runtime below that rung would run a program and not hold it to
  // what it states, nor mark the boxes it has to have.
  if (declaresCodeRing(design)) declared.push(CODE_RING_OPERATION_READER);
  // LINK-SET-LATER S1: a runtime below rung 106 cannot read a set operation.
  if (declaresSetRelation(revision))
    declared.push(SET_RELATION_OPERATION_READER);
  // MOVE-IN-BOOKS-1: a runtime below that rung would change where a unit sits
  // and not ask about its stock.
  if (declaresStockPlaceSet(revision))
    declared.push(SET_STOCK_PLACE_OPERATION_READER);
  // LINK-SET-LATER S3: a runtime below that rung would not ask what rests on it.
  if (declaresLaterLink(revision)) declared.push(LINK_LATER_OPERATION_READER);
  // FAB-GAPS-2: a runtime below rung 107 cannot read a quotient.
  if (declaresDivision(revision)) declared.push(DIVISION_OPERATION_READER);
  // G16-LINKED-READS-S2: a runtime below rung 114 would write a header
  // without re-deriving the lines that read it.
  if (declaresHeaderReads(revision))
    declared.push(HEADER_READ_OPERATION_READER);
  // BILLING-RULES-REDO-1: a runtime below rung 128 cannot read a priced
  // line's rules or its half-even rounding.
  if (declaresLinePricing(revision))
    declared.push(LINE_PRICING_OPERATION_READER);
  // UNIVERSAL-CALCULATIONS-1: a runtime below rung 134 cannot read a least,
  // greatest, round, if/else or day-count term.
  if (declaresCalculation(revision))
    declared.push(CALCULATION_OPERATION_READER);
  // FACTS-OF-DATES-1: a lower runtime would refuse every save as unreadable.
  if (declaresLinkConditions(revision))
    declared.push(LINK_CONDITION_OPERATION_READER);
  // TOTALS-RULE-1: a lower runtime would not ask the records that take.
  if (declaresTakenLimits(revision))
    declared.push(TAKEN_LIMIT_OPERATION_READER);
  // FACTS-OF-DATES-1: a lower runtime cannot count months, weeks and days.
  if (declaresCalendarCount(revision))
    declared.push(CALENDAR_COUNT_OPERATION_READER);
  // FORMULAS-1: nor functions, texts, yes/no and choices in a stored value.
  // And in a rule.
  if (
    declaresFunctions(revision, 'derivedDecimals') ||
    declaresWorkedRules(revision)
  )
    declared.push(FORMULA_FUNCTION_OPERATION_READER);
  // UNIVERSAL-CALCULATIONS-2 (a): a runtime below rung 135 refuses a formula
  // that reads a record its record links to.
  // Ruling 3: or a stored formula over a total of its record's lines.
  if (declaresLinkReads(revision) || declaresStoredTotalReads(revision))
    declared.push(LINK_READ_OPERATION_READER);
  // LINKED-STEP S2: a runtime below rung 108 would refuse a Return step.
  if (declaresLinkedReturn(design))
    declared.push(LINKED_STEP_RETURN_OPERATION_READER);
  // BOM-2: a runtime below rung 116 would ignore append and round up.
  if (declaresLineFillOptions(revision))
    declared.push(LINE_FILL_APPEND_OPERATION_READER);
  // JOB-GAPS-276: a runtime below rung 241 cannot compare two currencies.
  if (declaresLineFillAmounts(revision))
    declared.push(LINE_FILL_AMOUNT_OPERATION_READER);
  if (declaresOrderActions(revision))
    declared.push(ORDER_ACTION_OPERATION_READER);
  if (declaresOrderStockLines(revision))
    declared.push(ORDER_STOCK_LINE_OPERATION_READER);
  if (declaresOrderReceiptCost(revision))
    declared.push(ORDER_RECEIPT_COST_OPERATION_READER);
  if (declaresOrderReceiptOrigins(revision))
    declared.push(ORDER_RECEIPT_ORIGIN_OPERATION_READER);
  // BOM-3a: a runtime below rung 117 would skip the acyclic check.
  if (declaresStructure(revision)) declared.push(STRUCTURE_OPERATION_READER);
  // BOOKING-SLOT-UI slice 3: a runtime below rung 110 would ignore a
  // booking state limit (§2.1 reader floor 3).
  if (hasBookingStateLimit(revision))
    declared.push(BOOKING_STATE_LIMIT_OPERATION_READER);
  // RESOURCE-ALLOCATION-1: a runtime below this rung would let a record leave
  // its bookable states with a live booking.
  if (hasBookingRelease(revision))
    declared.push(BOOKING_RELEASE_OPERATION_READER);
  // RESOURCE-ALLOCATION-1 (review fix): a runtime below this rung would book
  // outside a resource's calendar or past its capacity.
  if (hasBookingPlan(revision)) declared.push(BOOKING_PLAN_OPERATION_READER);
  if (hasStockedExchange(revision))
    declared.push(BOOKING_EXCHANGE_OPERATION_READER);
  if (hasLaterBookings(revision)) declared.push(BOOKING_LATER_OPERATION_READER);
  if (hasStockedCorrection(revision))
    declared.push(BOOKING_CORRECTION_OPERATION_READER);
  if (hasBookingPauses(revision)) declared.push(BOOKING_PAUSE_OPERATION_READER);
  if (hasBookingLosses(revision)) declared.push(BOOKING_LOSS_OPERATION_READER);
  if (hasLateEnd(revision)) declared.push(BOOKING_LATE_END_OPERATION_READER);
  if (hasBookingMakes(revision)) declared.push(BOOKING_MAKES_OPERATION_READER);
  if (hasBookingSetTimes(revision))
    declared.push(BOOKING_SET_TIMES_OPERATION_READER);
  if (hasBookingKindChoice(revision))
    declared.push(BOOKING_KIND_OPERATION_READER);
  // RENT-STOPS-1: also a record that follows the stop of a charge.
  if (hasBookingMoments(revision) || declaresFollowedStop(revision))
    declared.push(BOOKING_MOMENTS_OPERATION_READER);
  // ACCT-DOC-CORE: a runtime below rung 113 would issue without the
  // application or post a declared stock line to expense.
  if (declaresIssueApplyContract(revision))
    declared.push(ISSUE_APPLY_OPERATION_READER);
  // JOB-PROFITABILITY-2: a runtime below this rung would post the lines
  // without the record they name.
  if (declaresLineCostObject(revision))
    declared.push(LINE_COST_OBJECT_OPERATION_READER);
  // CREDIT-PART-1: a runtime below this rung would credit past the invoice.
  if (declaresCreditLines(revision))
    declared.push(CREDIT_LINES_OPERATION_READER);
  // SALES-TAX-T3A: a runtime below this rung would ask the lines of a taxed
  // credit for a code of their own.
  if (declaresTaxedLineCredit(revision))
    declared.push(DOCUMENT_TAX_CREDIT_OPERATION_READER);
  // SALES-TAX-T4A: a runtime below this rung would not ask the tax rules.
  if (declaresTaxRules(revision))
    declared.push(DOCUMENT_TAX_RULES_OPERATION_READER);
  // SALES-TAX-T7A: see the rung.
  if (declaresSupplierTax(revision))
    declared.push(SUPPLIER_TAX_OPERATION_READER);
  // SUPPLIER-CREDIT-1: a runtime below this rung would credit goods sent back
  // without taking anything off what waits for them.
  if (declaresReturnedGoods(revision))
    declared.push(RETURNED_GOODS_OPERATION_READER);
  // BILL-TAKEN-1: nor would it know what a credited quantity frees.
  if (declaresCreditQuantity(revision))
    declared.push(CREDIT_QUANTITY_OPERATION_READER);
  // COST-OBJECT-SOURCES-1: a runtime below this rung would post a stock
  // issue's cost without the record it names.
  if (declaresStockCostObject(revision))
    declared.push(STOCK_COST_OBJECT_OPERATION_READER);
  // LABOUR-COST-1: a runtime below this rung would let "all" give a
  // permission declared given by name only.
  if (declaresPermissionByName(revision))
    declared.push(PERMISSION_BY_NAME_OPERATION_READER);
  // SIGNED-MOVE-1: a runtime below this rung cannot read a signature as a
  // move's evidence.
  if (declaresSignedMove(revision)) declared.push(SIGNED_MOVE_OPERATION_READER);
  // BOOKED-STAGES-1: a runtime below this rung does not know that a stage
  // stops edits, nor that charges are generated only in some stages.
  if (declaresLockedStages(revision))
    declared.push(LOCKED_STAGE_OPERATION_READER);
  if (declaresChargeStages(revision))
    declared.push(LOCKED_STAGE_OPERATION_READER);
  // SHARED-NAMES-1: a runtime below this rung would not show the reviewer, nor
  // decide, that a role sees the names every company shares.
  if (declaresSharedNames(revision))
    declared.push(SHARED_NAMES_OPERATION_READER);
  // ROLE-CHOICES-1: nor one below this rung what a role was given by a tick.
  if (declaresRoleChoices(revision))
    declared.push(ROLE_CHOICES_OPERATION_READER);
  // ROLE-PDF-1: nor that a role may make and open papers.
  // nor that a paper asks what a role does not see.
  if (declaresRolePapers(revision) || papersBesideRoleReads(revision))
    declared.push(ROLE_PAPERS_OPERATION_READER);
  // ROLE-SHARED-1: nor the ticks that open a press of its own.
  if (declaresPressTicks(revision)) declared.push(PRESS_TICKS_OPERATION_READER);
  if (declaresPartiesAdd(revision))
    declared.push(ROLE_PARTIES_OPERATION_READER);
  // LOT-TRACE-1: nor that a role may hold stock, or let it go.
  if (declaresHoldTicks(revision)) declared.push(ROLE_HOLDS_OPERATION_READER);
  // LOOK-ONLY-1: nor the one that reads the bank lists.
  if (declaresLookTicks(revision)) declared.push(ROLE_LOOKS_OPERATION_READER);
  if (declaresGoodsOddTicks(revision))
    declared.push(ROLE_GOODS_ODD_OPERATION_READER);
  // ROLE-SEND-1: nor that a role may send them, nor whose record one is of.
  if (declaresRoleSends(revision) || sendsBesideOwnRecords(revision))
    declared.push(ROLE_SENDS_OPERATION_READER);
  // DOOR-1: nor that a role is for an app and for no person.
  if (declaresRoleApps(revision)) declared.push(ROLE_APPS_OPERATION_READER);
  // OUTSIDE-1, E: nor that a role may press "Do not erase".
  if (declaresRoleHolds(revision)) declared.push(ROLE_ERASING_OPERATION_READER);
  // OPEN-ITEM-TARGET-CONTRACT-1: a runtime below rung 126 would issue the
  // target without applying its source.
  if (declaresTargetIssue(revision))
    declared.push(TARGET_ISSUE_OPERATION_READER);
  // MARK-SENT-1: a runtime below this rung cannot read the declared choice.
  if (declaresDocumentSending(revision))
    declared.push(DOCUMENT_SENDING_OPERATION_READER);
  // MONEY-ASKS-1: nor that held money is a part of the price.
  if (declaresHeldPrice(revision)) declared.push(HELD_PRICE_OPERATION_READER);
  // CUSTOMER-TERMS-1: a runtime below this rung would issue without the due
  // date the release declares.
  if (declaresDueTerms(revision)) declared.push(DUE_TERMS_OPERATION_READER);
  // SHOP-RESULT-1A: nor which shop an income or a cost belongs to.
  if (declaresResultMarks(revision))
    declared.push(RESULT_MARK_OPERATION_READER);
  // BILL-ACCOUNT-1: nor which account a line says it goes to.
  if (declaresLineAccounts(revision))
    declared.push(LINE_ACCOUNT_OPERATION_READER);
  // SHOP-RESULT-2: nor that goods name one.
  if (declaresGoodsMarks(revision)) declared.push(GOODS_MARK_OPERATION_READER);
  // ONE-SHOP-ROLE-1: nor whose shop it is, nor who may read only their own.
  if (declaresOwnResults(revision)) declared.push(OWN_RESULT_OPERATION_READER);
  // SERVICE-DUE-1: a runtime below this rung would store a lower meter
  // reading without a word.
  if (declaresDueAgain(revision)) declared.push(DUE_AGAIN_OPERATION_READER);
  // RECORD-FOLLOWS-1: a runtime below this rung would save the first record
  // and leave its follower as it was, without a word.
  if (declaresRecordFollowers(revision))
    declared.push(RECORD_FOLLOWER_OPERATION_READER);
  // RECORD-FOLLOWS-2: nor would it tell what two buttons make apart.
  if (declaresRecordsApart(revision))
    declared.push(RECORDS_APART_OPERATION_READER);
  // EXCHANGE-ASKS-1: nor ask what an exchange has to say, or write it down.
  if (declaresExchangeAsks(revision))
    declared.push(EXCHANGE_ASKS_OPERATION_READER);
  // HISTORY-1: a runtime below this rung shows no list of changes.
  if (declaresChangeHistory(revision))
    declared.push(CHANGE_HISTORY_OPERATION_READER);
  // GOING-OUT-1: a runtime below this rung would warn after a year only.
  if (declaresFarDates(revision)) declared.push(FAR_DATES_OPERATION_READER);
  // BANK-MATCH-1: a runtime below this rung would book no difference and say nothing.
  if (declaresAmountMatching(revision))
    declared.push(AMOUNT_MATCHING_OPERATION_READER);
  // BANK-RULES-1: a runtime below this rung would drop the rules and say nothing.
  if (declaresRowRules(revision)) declared.push(ROW_RULE_OPERATION_READER);
  // A list would open empty, or not at all, on a runtime without the two leaves.
  if (declaresConditionWords(revision))
    declared.push(CONDITION_WORDS_OPERATION_READER);
  if (declaresBankMatched(revision))
    declared.push(BANK_MATCHED_OPERATION_READER);
  if (declaresStockBack(revision)) declared.push(STOCK_BACK_OPERATION_READER);
  // IMPORT-FILE-1: a runtime below this rung has no page that takes a file.
  if (declaresFileImport(revision)) declared.push(FILE_IMPORT_OPERATION_READER);
  // SCAN-1: a runtime below this rung finds no record by a code.
  if (declaresRecordCodes(revision))
    declared.push(RECORD_CODE_OPERATION_READER);
  // EXPLAIN-1: a runtime below this rung has no reader for the rows.
  if (declaresOddRules(revision)) declared.push(ODD_RULE_OPERATION_READER);
  // COPY-RECORD-1: a runtime below this rung has no button that copies.
  if (declaresRecordCopy(revision)) declared.push(RECORD_COPY_OPERATION_READER);
  // PARTNER-CODES-1: one below this would let a code stand for two records.
  if (declaresPartnerCodes(revision))
    declared.push(PARTNER_CODE_OPERATION_READER);
  // OTHER-NAMES-1: one below this would find nothing by them.
  if (declaresOtherNames(revision)) declared.push(OTHER_NAMES_OPERATION_READER);
  // CHANGE-MUST: one below this would save a new record without a must.
  if (declaresOlderMayLack(revision))
    declared.push(OLDER_MAY_LACK_OPERATION_READER);
  // RECORD-TREE-1: one below this would let a record stand inside itself.
  if (declaresRecordTrees(revision))
    declared.push(RECORD_TREE_OPERATION_READER);
  // RECORD-TREE-6: nor whose a record is by what it stands in.
  if (ownPassesDown(revision)) declared.push(ROLE_TREE_OPERATION_READER);
  // PARTS-1: a lower runtime does not know that a write is told what is away.
  if (hasPartsAway(revision)) declared.push(PARTS_AWAY_OPERATION_READER);
  if (hasPartStatement(revision))
    declared.push(PART_STATEMENT_OPERATION_READER);
  // CLOSE-LIST-1: a runtime below this rung would let the press through.
  if (declaresReadyBefore(revision))
    declared.push(READY_BEFORE_OPERATION_READER);
  if (declaresFileImportDesign(revision))
    declared.push(FILE_IMPORT_DESIGN_OPERATION_READER);
  // EXCEL-IN-1: nor rows that are lines, or a name that becomes a record.
  if (declaresFileImportLines(revision))
    declared.push(FILE_IMPORT_LINES_OPERATION_READER);
  if (declaresFileImportEntries(revision))
    declared.push(FILE_IMPORT_ENTRIES_OPERATION_READER);
  if (declaresFileImportMoving(revision))
    declared.push(FILE_IMPORT_MOVING_OPERATION_READER);
  // BUDGET-CHARTS-1: a runtime below this rung shows no budget.
  if (companyBudgetOf(revision)) declared.push(COMPANY_BUDGET_OPERATION_READER);
  // BOOKS-MONTH-1: a runtime below this rung shows none of the pages.
  if (declaresMonthlyBooks(revision))
    declared.push(MONTHLY_BOOKS_OPERATION_READER);
  // ACCRUE-1: nor what is expected and not here.
  if (declaresNoBillYet(revision)) declared.push(NO_BILL_YET_OPERATION_READER);
  // ASKED-SHORT-1: a runtime below this rung would keep nothing and not say so.
  if (declaresAskedShort(revision)) declared.push(ASKED_SHORT_OPERATION_READER);
  // INTERCO-BILL-1: nor the bills between our own companies.
  if (declaresOwnCompanyBills(revision))
    declared.push(OWN_COMPANY_BILLS_OPERATION_READER);
  // TICK-ACT-1: a runtime below this rung shows no button for ticked rows.
  if (declaresTickActions(revision))
    declared.push(TICK_ACTIONS_OPERATION_READER);
  // NUMBER-OWN-1: a runtime below this rung would count all companies as one.
  // SMALL-GAPS-275: a lower runtime would give the number at the create.
  if (declaresMoveNumbering(revision))
    declared.push(MOVE_NUMBERING_OPERATION_READER);
  if (declaresOwnNumbering(revision))
    declared.push(OWN_NUMBERING_OPERATION_READER);
  // SEND-MAIL-1: a runtime below this rung does not know the catalog key.
  if (declaresDocumentEmail(revision))
    declared.push(DOCUMENT_EMAIL_OPERATION_READER);
  // DEFERRED-REVENUE-1: a runtime below rung 133 would credit a line to be
  // recognized over time straight to its income role.
  if (declaresRecognition(revision))
    declared.push(RECOGNITION_OPERATION_READER);
  // PREPAID-SPREAD-1: a runtime below this rung cannot read the holding role.
  if (declaresCostSpread(revision)) declared.push(COST_SPREAD_OPERATION_READER);
  // OO-2a: a runtime below rung 115 does not know the carry-in binding.
  if (declaresCarryIn(revision)) declared.push(CARRY_IN_OPERATION_READER);
  // P2P-2: a runtime below rung 112 cannot read a chained cap or reduce link.
  if (declaresProgressChain(revision))
    declared.push(PROGRESS_CHAIN_OPERATION_READER);
  if (declaresProgressReferenceMatch(revision))
    declared.push(PROGRESS_REFERENCE_MATCH_OPERATION_READER);
  return declared.length ? [Math.max(...declared, ...floors)] : floors;
}

/** All three admission points use the same rule. Older quantity-entry
 * catalogs permitted several concurrent floors. They predate order actions
 * and fresh receives, both of which require the exact reader. */
export function postingReaderMatches(
  revision: unknown,
  concurrentFloor: number,
  operationFloor: number,
): boolean | undefined {
  const floors = postingOperationReaderFloors(revision, concurrentFloor);
  if (!floors.length) return undefined;
  if (
    concurrentFloor === QUANTITY_ENTRY_OPERATION_READER &&
    !declaresOrderActions(revision) &&
    floors.every((floor) => floor < STOCK_RECEIVE_OPERATION_READER)
  )
    return operationFloor >= QUANTITY_ENTRY_OPERATION_READER;
  return floors.includes(operationFloor);
}

/** A quantity entry that converts a price per entered unit into stock cost. */
export function declaresQuantityPrice(revision: unknown): boolean {
  const entries =
    typeof revision === 'object' && revision !== null
      ? (revision as { quantityEntries?: unknown }).quantityEntries
      : undefined;
  return (
    Array.isArray(entries) &&
    entries.some(
      (entry) =>
        typeof entry === 'object' &&
        entry !== null &&
        Object.hasOwn(entry, 'price'),
    )
  );
}
