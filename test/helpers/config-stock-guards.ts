/**
 * SAY-2-CURE: what can refuse an act of stock, read from the code
 * (`config-code-reach.ts`) and from the database as it stands (`reachFrom` of
 * `config-guards.ts`), each act by the functions it runs. Stock refuses
 * mostly in TypeScript, and then in triggers on what that writes; so what the code
 * runs in the database is read out of it, and followed there. `gapsIn` names
 * whatever of that no statement tells and no line below explains, and lines below
 * that say something which is not so any more.
 */
import { codeReach, type CodeReach } from './config-code-reach.js';
import {
  reachFrom,
  SIGNED_CODES,
  SIGNED_GUARDS,
  type Snapshot,
} from './config-guards.js';
import { LEDGER } from './config-ledger-guards.js';

const { guards: GUARDS, nobody: NOBODY } = LEDGER;

type Words = Readonly<Record<string, string>>;
const all = (why: string, names: string): Words =>
  Object.fromEntries(
    names
      .trim()
      .split(/\s+/u)
      .map((name) => [name, why]),
  );

/** Functions, of the code and of the database, that an act of a document never
 * runs, though the one function that posts all stock names them. */
export const NOT_RUN: Words = {
  ...all(
    'only of a thing that is handed over or comes back on a booking (`isUnitTransfer`)',
    `applyUnitBooking readCustodyImage bookedInstant unitFacts verifyUnitFacts
     unitBookingRefusal booking_apply
     PostgresInventoryPostingService.#unitPosting`,
  ),
  ...all(
    'only of the ready-made receipts and shipments (`isReceiptPosting`, `shipment`)',
    `lockReceipt assertReceiptBounds assertReceiptCompensation verifyGoodsReceiptPosting
     lockShipment assertShipmentBounds assertShipmentCompensation
     writeShipmentConsequences verifyShipmentPosting`,
  ),
  ...all(
    'only of a count of stock (`isStockCountPosting`)',
    `lockAndAssertStockCountEvidence assertStockCountCompensationAvailable
     assertNotOvertaken assertCountExpectedIsLedger transitionStockCountToPosted
     readBackStockCountEvidence writeCompanionLineIdentities
     assertCompanionIdentitiesPersisted alreadyPosted`,
  ),
  ...all(
    'only of a transaction that is written by hand first (`!companionOrigin`)',
    `lockInventoryTransactionHeader assertInventoryDraftHeader
     captureInventoryLineSetDigest assertInventoryLineSet
     transitionTransactionToPosted assertAuthoredTransactionPersisted`,
  ),
  ...all(
    'a declared act of stock spends its own yes, and returns before it asks',
    'enforceReasonAndApproval',
  ),
  ...all(
    'only of what is confirmed without a document of the company (`legacyApproval`, `companyMoveOf`, `ownEquipment`)',
    `stock_attest_legacy stock_finish_legacy stock_finish_difference
     stock_finish_company_move stock_check_company_move stock_company_move_booked
     stock_check_fresh own_equipment_apply own_equipment_stands`,
  ),
};
/** What stands on the rows that every write of the platform leaves behind: who it
 * was, and what waits for it. None asks anything of goods. */
export const EVERY_WRITE: Words = all(
  'of every write of the platform: who acted, for whom, and what waits for it',
  `agent_trail_tie freeze_legacy_approval_switch seal_line_fill standing_receipt_guard
   workflow_proposal_done ai_attribution_guard program_attribution_guard
   standing_attribution_guard standing_step_guard standing_write_recorded
   ai_change_attribution_guard outside_access_lapsed outside_suspend_archived
   program_change_attribution_guard standing_change_attribution_guard
   trust_change_document_writer_xid seal_record_creations workflow_index_event_source`,
);

export interface Reached {
  readonly codes: ReadonlyMap<string, string>;
  readonly guards: ReadonlyMap<string, string>;
  readonly says: CodeReach['says'];
  readonly books: boolean;
}
/** The database gives a code to a function that raises it for the others. */
const HANDED = /\b\w+_refuse\(\s*'([a-z][A-Za-z]+\.[a-z][A-Za-z]+)'/gu;
/** Codes in capitals, which `reachFrom` does not read. */
const LOUD = /RAISE\s+EXCEPTION\s+'([A-Z]+(?:_[A-Z]+)+)'/gu;
const DROPPED = (names: Words) => (name: string) => Object.hasOwn(names, name);

/** All that an act can meet: from the functions of the code it runs, and those of
 * the database that stand on the rows a posting writes in a company's own tables. */
export function reachedFrom(
  db: Snapshot,
  code: readonly string[],
  /** What the materializer puts on those tables, or a name put together. */
  beside: readonly string[] = [],
  notRun: Words = NOT_RUN,
): Reached {
  const read = codeReach(code, DROPPED(notRun));
  const PRESS = 'the press itself';
  const found = reachFrom(
    {
      routines: [...db.routines, { name: PRESS, definition: read.runs }],
      triggers: db.triggers.filter(({ definition }) => {
        const does = /EXECUTE FUNCTION \w+\.(\w+)\(/u.exec(definition)?.[1];
        return does === undefined || !Object.hasOwn(EVERY_WRITE, does);
      }),
    },
    [PRESS, ...beside],
    notRun,
  );
  const codes = new Map(found.codes);
  for (const { name, definition } of db.routines)
    if (found.runs.has(name))
      for (const how of [HANDED, LOUD])
        for (const [, one] of definition.matchAll(how)) codes.set(one!, name);
  for (const [one, by] of read.codes) codes.set(one, by[0]!);
  return {
    ...{ codes, guards: found.guards, books: found.books },
    says: read.says,
  };
}

/** What stands as a trigger on a table that these acts write, beside `GUARDS`. */
export const STOCK_GUARDS: Words = {
  ...SIGNED_GUARDS,
  standing_grant_of_an_ask:
    'only where the stock grant names a standing ask by a robot (0512, NEW.standing_ask IS NOT NULL)',
  ...all(
    'refuses a person: each of its codes is stated, not known, or explained below',
    `stock_cost_movement_guard stock_cost_outcome_guard stock_return_within_issue
     stock_return_one_bill stock_marks_fixed inventory_document_receipt`,
  ),
  ...all(
    'holds the engine to its own rows, whatever is pressed',
    `docgen_raised_forward inventory_document_immutable bill_price_with_its_bill
     stock_cost_taken_keep stock_moved_kept stock_posted_of_nothing
     stock_take_back_settled supplier_credit_complete stock_credit_within_due
     bill_claim_complete bill_claim_posted bill_void_complete stock_return_settled
     bill_goods_returned bill_settlement_origin`,
  ),
};

/** Refusals that nobody meets who presses one of these acts, whichever it is. */
const NEVER: Words = {
  ...SIGNED_CODES,
  'part.notLive':
    'part_press cannot lock a live pointer because the release has gone away. The page must be opened again.',
  INVENTORY_TRACKING_NUMBER_NOT_THE_SAME:
    'only legacy receipt and supplierReturn, shipment or count and correction ask this in assertSameNumberBack or assertShipmentBounds. These documents instead use their declared effect as postingRole.',
  ...all(
    'whoever presses it may open all that it names, which is asked in the rights of the act; and what it names is filled in, where that is stated',
    'INVENTORY_DOCUMENT_UNAVAILABLE',
  ),
  ...all(
    'what was read is not so any more, or two press at once: the page reads it again',
    `INVENTORY_DOCUMENT_REVIEW_CHANGED INVENTORY_POSTING_RELEASE_MISMATCH
     INVENTORY_POSTING_IDEMPOTENCY_CONFLICT INVENTORY_POSTING_LOCK_TIMEOUT
     INVENTORY_TRANSACTION_STATE_CONFLICT INVENTORY_RECORDED_AT_REGRESSION
     INVENTORY_DOCUMENT_APPROVAL_REQUIRED MODULE_WRITE_RELEASE_MOVED
     inventory.documentApprovalRequired inventory.returnExceedsIssue
     inventory.documentCostOrder stockAccounting.returnReview stockHold.busy
     stock.bookingChanging`,
  ),
  ...all(
    'how the engine reads and writes its own rows: nothing that is pressed sets it off',
    `SEMANTIC_AGGREGATE_GENERATION_SCOPE_MISMATCH INVENTORY_TRUSTED_SCOPE_MISMATCH
     INVENTORY_MOVEMENT_EFFECT_TARGET_INVALID CALCULATED_DISPLAY_INPUT_INVALID
     COSTING_DIVISION_BY_ZERO COSTING_EXHAUSTED_BUCKET_INEXACT
     COSTING_RELIEF_BUCKET_UNKNOWN COSTING_RELIEF_NEGATIVE
     COSTING_RELIEF_UNALLOCATABLE COSTING_NEGATIVE_FLOOR COST_RELIEF_UNALLOCATABLE
     FULFILLMENT_RESERVATION_STATE_CONFLICT INVENTORY_LEGAL_ENTITY_FAMILY_UNDECLARED
     INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED INVENTORY_DOCUMENT_FACT_INCOMPLETE
     INVENTORY_POSTING_CAPABILITY_MISMATCH INVENTORY_POSTING_CONFIGURATION_INVALID
     INVENTORY_POSTING_CONFIGURATION_UNDECLARED INVENTORY_POSTING_STORAGE_INVALID
     INVENTORY_STOCK_ACCOUNTING_INCOMPLETE LIST_FIELD_NOT_AUTHORIZED
     MODULE_CAPABILITY_MOVE_UNDECLARED MODULE_ENTITY_UNSUPPORTED
     MODULE_FIELD_VALUE_INVALID MODULE_RECORD_NOT_FOUND MODULE_INPUT_MALFORMED
     MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED MODULE_PROVIDER_FAILURE
     SEMANTIC_OPERATION_EXECUTION_FAILED MODULE_QUERY_CONTRACT_INVALID
     MODULE_QUERY_FILTER_PLAN_INVALID MODULE_QUERY_PARAMETER_MISSING
     MODULE_RECORD_MALFORMED MODULE_ROLE_ASSUMPTION_INVALID MODULE_ROLE_RESET_FAILED
     MODULE_ROLE_ASSUMPTION_SOURCE_INVALID MODULE_ROLE_MISSING
     MODULE_ROLLUP_VALUE_MALFORMED MODULE_STORAGE_IDENTIFIER_INVALID
     MODULE_STORAGE_TARGET_MALFORMED MODULE_VALUE_MALFORMED
     VALIDATION_OPERAND_MALFORMED calendar.readUnavailable
     booking.releaseNeedsReadCommitted docgen.raisedUnbound docgen.raisedImmutable
     linesMove.unbound inventory.documentIncomplete inventory.returnIsolation
     inventory.returnMismatch inventory.documentImmutable stockAccounting.incomplete
     stockHold.requiresReadCommitted stockCost.notBooked stockCost.receiptUnavailable
     stockCost.additionUnavailable billClaim.claimInvalid billClaim.reversalMismatch
     billClaim.entitlementUnavailable billClaim.freshReadRequired
     billClaim.entitlementInconsistent billClaim.postingRequired
     billClaim.clearingMismatch billClaim.differenceMismatch billClaim.reliefExceeded
     billClaim.voidIncomplete supplierCredit.exceedsDue supplierCredit.postingRequired
     ledger.invalidEntry ledger.unbalanced ledger.amountNotPositive
     ledger.unrepresentableAmount ledger.accountUnavailable ledger.reversalUnscheduled`,
  ),
  ...all(
    'a number that is too large for its box is refused where it is typed',
    'MODULE_DERIVED_VALUE_OVERFLOW MODULE_ROLLUP_VALUE_OVERFLOW',
  ),
  ...all(
    'of the ready-made receipts and shipments',
    'RECEIPT_FORWARD_DATE_REFUSED FULFILLMENT_SHIPMENT_INVALID RECEIPT_PROJECTION_DIVERGED',
  ),
  ...all(
    'a list that waits for this press is not told of it; the press goes (`settlePress`)',
    'SEMANTIC_QUERY_POLICY_DENIED SOURCE_LIST_TOO_MANY',
  ),
  ...all(
    'the page of the ware refuses to follow it otherwise, or to count it in another unit, once some of it has moved',
    'INVENTORY_TRACKING_HISTORY_MISMATCH INVENTORY_BASE_UNIT_IMMUTABLE',
  ),
  ...all(
    'nobody works in a company that is not active',
    'INVENTORY_LEGAL_ENTITY_INACTIVE',
  ),
  ...all(
    'a currency is chosen from those that the platform knows',
    'INVENTORY_DOCUMENT_COST_CURRENCY',
  ),
  ...all(
    'a merge by itself; one that a return sets off says it by INVENTORY_RETURN_NOT_CARRIED',
    'INVENTORY_MERGE_COST_UNKNOWN INVENTORY_MERGE_CURRENCY INVENTORY_MERGE_LINES_INVALID',
  ),
  ...all(
    'that the act is switched on, and keeps a cost, is asked before (`stock_action_not_enabled`)',
    'stockAccounting.valuedRefused stockAccounting.unavailable',
  ),
  ...all(
    'stock is put into the books only where they have begun, and on accounts of these very kinds (`ledger_apply_stock_setup`)',
    `ledger.booksNotStarted ledger.controlRoleRefused ledger.originClaimRequired
     ledger.costObjectRole ledger.dimensionKind ledger.dimensionRole`,
  ),
  ...all(
    'an entry of stock stands on no line of the bank, in no tax return, and buys nothing that is kept',
    `bank.paperLineBooked bank.receiptDeposited bank.entryMatched bank.entryFinished
     bank.entryFinishedReopen taxReturn.filedEntry stockCost.sourceInUse
     fixedAsset.sourceDisposed fixedAsset.sourceCapitalized billClaim.goodsReturned`,
  ),
  ...all(
    'of a move of the record as of any other: its conditions, its yes and what has to be back stand with the blocks that state them, and a slip can be given none',
    `MODULE_MOVE_APPROVAL_REQUIRED MODULE_OPERATION_PRECONDITION_REFUSED
     MODULE_MOVE_BOOKINGS_OPEN MODULE_RECORD_STILL_HAS DOCGEN_LINE_INVOICED
     recordHold.unavailable recordHold.outsideWrite recordHold.noExchange
     recordHold.notOpened`,
  ),
};
/** “Its bill has to be paid”, asked again where goods go out. */
const PAID = 'stateMachines.transitions.conditions:billsPaid.atOut';
const FINISH = all(
  'only of goods that are made on a record, which nobody states (`gapOf` of SAY-1: its options)',
  `stockFinish.noStockBooks stockFinish.costRight stockFinish.reviewChanged
   stockFinish.undoMoment stockFinish.unavailable stockFinish.itemWaits
   stockFinish.closed stockFinish.undoWholeLine stockFinish.undoWhole
   stockFinish.movedSince stockFinish.undone stockFinish.costAdded stockFinish.merged
   stockFinish.stockLeft stockFinish.undoEarlier stockFinish.undoLeavesLess
   stockFinish.itemMissing stockFinish.otherItem stockFinish.quantityMissing
   stockFinish.allDone stockFinish.tooMany stockFinish.usedFor stockFinish.partsWait
   stockFinish.partsUnnamed stockFinish.noCost stockFinish.currencies
   stockFinish.beforeCost stockFinish.beforePress stockFinish.hoursWithoutRate
   stockFinish.waitsMore stockFinish.noAccount stockFinish.belowZero
   stockFinish.noShare`,
);
const ELSE = (whose: string, codes: string) => all(`only of ${whose}`, codes);
const OF_BACK =
  'stockAccounting.returnHeld stockAccounting.returnBeforeBooks stockAccounting.takeBackUnbilled stockAccounting.takeBackExceeds stockAccounting.returnBilled stockAccounting.returnExceeds stockAccounting.returnValue stockAccounting.returnClosed stockAccounting.returnAccount stockAccounting.returnOrderLine supplierCredit.returnTwoBills';
const NOT_BACK = ELSE('goods that go back to whoever sold them', OF_BACK);
const NOT_OUT = {
  ...ELSE(
    'goods that leave',
    'stock.heldByBooking stock.heldByBookingAndOrders stock.askedByKind stock.numberHeldByBooking stockHold.held FULFILLMENT_RESERVATION_SHORTAGE INVENTORY_STOCK_BOOKED INVENTORY_STOCK_HELD INVENTORY_STOCK_NEGATIVE',
  ),
};
const NOT_SLIP = {
  ...ELSE(
    'a lot that a slip takes',
    'stockLot.refused stockLot.expired INVENTORY_LOT_EXPIRED',
  ),
  ...ELSE(
    'goods that are delivered with their arrival',
    'INVENTORY_DELIVERY_REFUSED stockAccounting.deliveredCost',
  ),
  ...ELSE(
    'what leaves for a record',
    'MODULE_TRANSITION_GUARD_REFUSED tax.assessmentInvalid tax.creditedDocumentUnavailable',
  ),
};
const NOT_PUT = ELSE(
  'what is put back on its slip',
  'stockAccounting.heldReversal stockAccounting.partialReversal INVENTORY_RETURN_NOT_CARRIED INVENTORY_DOCUMENT_RETURN_PLACE',
);
const NOT_IN = ELSE(
  'an arrival that is received with others in one press',
  'stockAccounting.heldInList',
);
const IT_WAITS = all(
  'closed books, and an account that is used no more, let the entry wait, and the goods move',
  'ledger.closedBooks ledger.accountInactive',
);
const AT_HOME = all(
  'the books take one currency for stock, and that is asked where it comes in',
  `ledger.accountCurrency ledger.currencyTax ledger.currencyKept
   ledger.currencyNotSetUp ledger.rateMissing ledger.rateStale ledger.homeAmountZero`,
);
/** By a sentence of the act that says it in words of its own. */
const TOLD: Words = {
  'calendar.undeclared': 'by the business calendar of the company',
  // companyAccountHorizon raises calendar.undeclared under this code
  // when business_calendar_read returns no single row for this company.
  SEMANTIC_OPERATION_INPUT_INVALID: 'by the business calendar of the company',
  INVENTORY_TENANT_CALENDAR_UNDECLARED:
    'by the business calendar of the company',
  'ledger.beforeBooksStart': 'may not be before their first',
  'stockAccounting.beforeBooks': 'may not be before their first',
  'stockAccounting.costOrder': 'because its cost stands since',
};
const LATER = {
  'stockAccounting.beforeFunding': 'that waited was released to them',
  'stockCost.beforeCost': 'a cost that was added to that ware counts',
  'billPrice.beforeBill': 'or the price of its bill',
  'billPrice.beforeVoid': 'or the price of its bill',
};
const WENT_OUT = {
  'stock.heldByBooking': 'may be booked, or be out with somebody',
  'stock.heldByBookingAndOrders': 'may be booked, or be out with somebody',
  'stock.askedByKind': 'may be booked, or be out with somebody',
  'stock.numberHeldByBooking': 'may be booked, or be out with somebody',
  'stockHold.held': 'may be held back',
};
const ENDED = 'has to keep a worth';

export interface StockLook {
  /** Codes that a sentence of the act tells under another code: words of it. */
  readonly told: Words;
  /** Codes it does not meet, and why. */
  readonly not: Words;
  /** Codes that are “not known”, by the key or the subject that says so. */
  readonly unknown: Words;
}
// The open question for stock is the mark on goods. A mark on an
// invoice line is checked separately by config-blocks-marks.
const DIMENSIONS = {
  'ledger.dimensionUnavailable': 'ledgerDimensions.goodsLinks',
};
const ABSENCES = {
  // absentColumns refuses only for a box or answer put away by a part.
  // The check leaves that release declaration open by its own name.
  MODULE_FIELD_VALUE_NOT_ALLOWED: 'partsAway',
};
const LISTS = {
  'readyBefore.noPress': 'readyBefore',
  'readyBefore.noSuchCheck': 'readyBefore',
  'readyBefore.notPassable': 'readyBefore',
  'readyBefore.unasked': 'readyBefore',
};
const OWN_COST = {
  'ledger.costObjectUnavailable': 'operations.documentPosting.costObjectLink',
  'stockFinish.costInStock': 'operations.documentPosting.costObjectLink',
};
/** The confirmation of a document of stock, by what it does. */
export const STOCK_LOOKS: Readonly<
  Record<'issue' | 'return' | 'receive' | 'sendBack' | 'takeBack', StockLook>
> = {
  issue: {
    told: {
      ...{ ...TOLD, ...LATER, ...WENT_OUT },
      'stockLot.refused': 'the company lets such a lot go',
      'stockLot.expired': 'may not be past its day',
      'stockAccounting.costHoldRefused':
        'nothing of that ware may wait for them',
    },
    not: {
      ...{ ...NEVER, ...FINISH, ...NOT_BACK, ...NOT_PUT, ...NOT_IN },
      ...{ ...IT_WAITS, ...AT_HOME },
      ...ELSE(
        'goods that go back or come in again',
        'INVENTORY_DOCUMENT_RETURN_QUANTITY stockCost.receiptHasCost stockCost.returnLeavesCost',
      ),
      ...all(
        'the button that wrote it put in all that it takes, and as it is counted; nobody changes it since',
        `INVENTORY_POSTING_INPUT_INVALID INVENTORY_ITEM_UNIT_MISMATCH
         INVENTORY_TRACKING_NUMBER_INVALID INVENTORY_TRACKING_NUMBER_NOT_TRACKED
         INVENTORY_TRACKING_NUMBER_REQUIRED INVENTORY_TRACKING_UNIT_QUANTITY
         INVENTORY_FORWARD_DATE_REFUSED`,
      ),
      ...all(
        'a ware and a place are not put away while a slip names them (pressed)',
        'INVENTORY_ITEM_INACTIVE INVENTORY_LOCATION_INACTIVE',
      ),
      ...all(
        'goods with a number came in where the company follows them, and that is never turned off again (`stock_tracking_switch_one_way`)',
        'INVENTORY_TRACKING_SWITCH_OFF',
      ),
      ...all(
        'what leaves is there no second time',
        'INVENTORY_TRACKING_UNIT_DUPLICATE',
      ),
      ...all(
        'a slip without a whole pool leaves at a cost that is not known, and is told so',
        'INVENTORY_DOCUMENT_COST_POOL_INVALID',
      ),
    },
    unknown: {
      ...{ ...DIMENSIONS, ...LISTS, ...OWN_COST, ...ABSENCES },
      ...{
        MODULE_TRANSITION_GUARD_REFUSED: PAID,
        'tax.assessmentInvalid': PAID,
        'tax.creditedDocumentUnavailable': PAID,
        INVENTORY_DELIVERY_REFUSED:
          'operations.lineStock.host.orderedOn.direct',
        'stockAccounting.deliveredCost':
          'operations.lineStock.host.orderedOn.direct',
      },
    },
  },
  return: {
    told: {
      ...{ ...TOLD, ...LATER },
      'stockAccounting.heldReversal':
        'the slip that the goods left with may not wait',
      'stockAccounting.partialReversal':
        'the goods have to have left since it is',
      'stockAccounting.costHoldRefused': 'may not have gone below nothing',
    },
    not: {
      ...{
        ...NEVER,
        ...FINISH,
        ...NOT_BACK,
        ...NOT_OUT,
        ...NOT_SLIP,
        ...NOT_IN,
      },
      ...{ ...IT_WAITS, ...AT_HOME },
      ...ELSE(
        'goods that leave',
        'stockCost.returnLeavesCost stockCost.receiptHasCost',
      ),
      ...all(
        'the button that wrote it put in what was out, no other one waits beside it, and nobody changes it since',
        `INVENTORY_POSTING_INPUT_INVALID INVENTORY_DOCUMENT_RETURN_QUANTITY
         INVENTORY_ITEM_UNIT_MISMATCH INVENTORY_TRACKING_NUMBER_INVALID
         INVENTORY_TRACKING_NUMBER_NOT_TRACKED INVENTORY_TRACKING_NUMBER_REQUIRED
         INVENTORY_TRACKING_UNIT_QUANTITY INVENTORY_FORWARD_DATE_REFUSED`,
      ),
      ...all(
        'goods come back to where they left also when their ware or that place is put away (`storedReturn`)',
        'INVENTORY_ITEM_INACTIVE INVENTORY_LOCATION_INACTIVE INVENTORY_ITEM_MERGED',
      ),
      ...all(
        'they left under a number where the company follows them, and that is never turned off again',
        'INVENTORY_TRACKING_SWITCH_OFF',
      ),
    },
    unknown: { ...DIMENSIONS, ...LISTS, ...OWN_COST, ...ABSENCES },
  },
  receive: {
    told: {
      ...TOLD,
      'stockAccounting.heldInList': 'received with others in one press',
      'stockAccounting.costHoldRefused': 'has to be in their currency',
      ...Object.fromEntries(
        Object.keys(AT_HOME).map((one) => [one, 'has to be in their currency']),
      ),
    },
    not: {
      ...{
        ...NEVER,
        ...FINISH,
        ...NOT_BACK,
        ...NOT_OUT,
        ...NOT_SLIP,
        ...NOT_PUT,
      },
      ...IT_WAITS,
      ...ELSE(
        'goods that go out, go back or come in again',
        `INVENTORY_DOCUMENT_RETURN_QUANTITY stockAccounting.beforeFunding
         stockCost.beforeCost billPrice.beforeBill billPrice.beforeVoid
         stockCost.receiptHasCost stockCost.returnLeavesCost
         INVENTORY_DOCUMENT_COST_POOL_INVALID`,
      ),
      ...all(
        'asked before, in the review of every arrival (`requireIncomingNumbers`)',
        `INVENTORY_TRACKING_NUMBER_REQUIRED INVENTORY_TRACKING_UNIT_QUANTITY
         INVENTORY_TRACKING_UNIT_DUPLICATE INVENTORY_TRACKING_NUMBER_INVALID`,
      ),
      ...all(
        'a ware and a place are not put away while a line of a live arrival names them (SAY-1)',
        'INVENTORY_ITEM_INACTIVE INVENTORY_LOCATION_INACTIVE INVENTORY_ITEM_MERGED',
      ),
    },
    unknown: { ...DIMENSIONS, ...LISTS, ...OWN_COST, ...ABSENCES },
  },
  sendBack: {
    told: {
      ...{ ...TOLD, ...LATER, ...WENT_OUT },
      'stockAccounting.returnHeld': 'its arrival may not wait for them',
      'stockAccounting.returnBeforeBooks':
        'its arrival has to have come in since',
      'stockAccounting.returnClosed': 'may not be one that they are closed for',
      'ledger.closedBooks': 'may not be one that they are closed for',
      'stockAccounting.returnAccount': 'have to be in use',
      'ledger.accountInactive': 'have to be in use',
      'stockAccounting.returnOrderLine': 'the one its goods arrived for',
      'stockAccounting.returnValue': ENDED,
      'stockAccounting.costHoldRefused': ENDED,
      'stockAccounting.returnExceeds': 'no more than is left of it',
      'stockCost.receiptHasCost': 'no cost may have been added to its arrival',
      'stockCost.returnLeavesCost':
        'no cost may have been added to its arrival',
      'supplierCredit.returnTwoBills': 'go back one bill at a time',
    },
    not: {
      ...{
        ...NEVER,
        ...FINISH,
        ...NOT_SLIP,
        ...NOT_PUT,
        ...NOT_IN,
        ...AT_HOME,
      },
      ...ELSE(
        'goods that come in again',
        'stockAccounting.takeBackUnbilled stockAccounting.takeBackExceeds INVENTORY_TRACKING_UNIT_DUPLICATE',
      ),
      ...ELSE(
        'the ready-made return, which reads no bill',
        'stockAccounting.returnBilled',
      ),
      ...all(
        'it takes ware, unit, number and place from its arrival, and `chooseReturnLines` asks the quantity before',
        `INVENTORY_POSTING_INPUT_INVALID INVENTORY_ITEM_UNIT_MISMATCH
         INVENTORY_TRACKING_NUMBER_INVALID INVENTORY_TRACKING_NUMBER_NOT_TRACKED
         INVENTORY_TRACKING_NUMBER_REQUIRED INVENTORY_TRACKING_UNIT_QUANTITY
         INVENTORY_ITEM_INACTIVE INVENTORY_LOCATION_INACTIVE`,
      ),
    },
    unknown: { ...DIMENSIONS, ...LISTS, ...OWN_COST, ...ABSENCES },
  },
  takeBack: {
    told: {
      ...{ ...TOLD, ...LATER },
      'stockAccounting.returnClosed': 'may not be one that they are closed for',
      'ledger.closedBooks': 'may not be one that they are closed for',
      'stockAccounting.returnAccount': 'have to be in use',
      'ledger.accountInactive': 'have to be in use',
      'stockAccounting.returnOrderLine': 'the one its goods arrived for',
      'stockAccounting.takeBackUnbilled':
        'has to have been billed before it went',
      'stockAccounting.takeBackExceeds':
        'still waits for the credit of the supplier',
      'stockAccounting.costHoldRefused': 'may not have gone below nothing',
    },
    not: {
      ...{
        ...NEVER,
        ...FINISH,
        ...NOT_OUT,
        ...NOT_SLIP,
        ...NOT_PUT,
        ...NOT_IN,
      },
      ...AT_HOME,
      ...all(
        'they left under a number where the company follows them, and that is never turned off again',
        'INVENTORY_TRACKING_SWITCH_OFF',
      ),
      ...ELSE(
        'goods that go back',
        `stockAccounting.returnBilled stockAccounting.returnExceeds
         stockAccounting.returnValue stockAccounting.returnBeforeBooks
         stockAccounting.returnHeld supplierCredit.returnTwoBills
         stockCost.returnLeavesCost stockCost.receiptHasCost`,
      ),
      ...all(
        'it takes ware, unit, number and place from what went back, and `chooseReturnLines` asks the quantity before',
        `INVENTORY_POSTING_INPUT_INVALID INVENTORY_ITEM_UNIT_MISMATCH
         INVENTORY_TRACKING_NUMBER_INVALID INVENTORY_TRACKING_NUMBER_NOT_TRACKED
         INVENTORY_TRACKING_NUMBER_REQUIRED INVENTORY_TRACKING_UNIT_QUANTITY
         INVENTORY_ITEM_INACTIVE INVENTORY_LOCATION_INACTIVE`,
      ),
    },
    unknown: { ...DIMENSIONS, ...LISTS, ...OWN_COST, ...ABSENCES },
  },
};
/** The confirmation of any document of stock is one road through the code. */
export const CONFIRMS = [
  ...['prepareIssueReview', 'prepareAuthorization', 'execute'].map(
    (one) => `document-stock-executor DocumentStockExecutor.${one}`,
  ),
  'inventory-posting-service PostgresInventoryPostingService.postDocumentIssue',
];
/** What stands on a company's own table of movements (`module-storage-materializer.ts`),
 * and the two that `readCostBook` names by a value. */
export const ON_MOVEMENTS = [
  ...['stock_movement_complete', 'reserve_inventory_movement_effect'],
  ...['inventory_book_history', 'inventory_press_history'],
];

/** All that refuses this act and is told by nobody, and lines of the list that
 * say something that is not so any more. */
export function gapsIn(
  { codes, guards }: Reached,
  { told, not, unknown }: StockLook,
  /** All that the act states, as one text. */
  stated: string,
  /** Whether the check says “not known” of it. */
  open: (subject: string) => boolean,
): string[] {
  const out: string[] = [];
  for (const [guard, does] of guards)
    if (!Object.hasOwn(GUARDS, does) && !Object.hasOwn(STOCK_GUARDS, does))
      out.push(`a new guard: ${guard} (${does})`);
  for (const [code, by] of codes) {
    if (Object.hasOwn(told, code)) {
      if (!stated.includes(told[code]!))
        out.push(`${code}: no sentence says “${told[code]!}”`);
    } else if (stated.includes(`"${code}"`)) continue;
    else if (Object.hasOwn(unknown, code)) {
      if (!open(unknown[code]!))
        out.push(
          `${code} is said to be “${unknown[code]!}”, which nobody says`,
        );
    } else if (!Object.hasOwn(not, code) && !Object.hasOwn(NOBODY, code))
      out.push(`${code} (${by}) is told by nobody`);
  }
  for (const words of [told, unknown])
    for (const code of Object.keys(words))
      if (!codes.has(code)) out.push(`${code} is not given any more`);
  return out;
}

/** The sentences of one act: engines that say all under one code. */
export interface SaysLook {
  readonly code: readonly string[];
  /** The files whose sentences are its own; what these run besides is read by
   * the lists of other engines. */
  readonly files: readonly string[];
  /** Words of a sentence of the engine, and words of the statement that tells it. */
  readonly told: Words;
  readonly unknown?: Words;
  /** Words of one that nobody meets, or that stands beside another; and why. */
  readonly not?: Words;
}
const all_ = (why: string, ...words: readonly string[]): Words =>
  Object.fromEntries(words.map((one) => [one, why]));
export const SAYS: Readonly<
  Record<'slips' | 'around' | 'credit' | 'list', SaysLook>
> = {
  /** The buttons that write a slip, and what comes back of one. */
  slips: {
    code: [
      ...['draftTake', 'draftPutBack', 'draftExecutor'].map(
        (one) => `line-stock-draft ${one}`,
      ),
    ],
    files: ['line-stock-draft', 'line-stock', 'line-stock-step-words'],
    told: {
      ...all_(
        'has to be above nothing, and no more than',
        ...['number above zero', 'enter a whole number'],
        ...['is left to take, not', 'nothing is left to take from stock'],
        ...[
          'is still out, not',
          'everything taken on this line is already back',
        ],
      ),
      ...all_(
        'whoever takes it says which, and that number has to lie there',
        ...['Choose which numbers to take', 'is not on hand where'],
        'on hand where this line takes from',
      ),
      ...all_(
        'may wait',
        ...['is waiting. Take or discard it first', 'A stock slip is waiting'],
      ),
      ...all_(
        'comes back under that number',
        ...['is one piece. Enter 1 to put it back', 'took …, not ….'],
      ),
      'is for batches. Give the number of the piece that comes back':
        'the answer for an unknown batch cannot identify a single piece',
      'Nothing on this record is left to take': 'has to be left to take',
      // draftTake gives a person who may see the lines the quantities,
      // and everyone else the same refusal without them.
      'was used already and was not on the list of stock':
        'was used already without being on the list of stock',
      'were used already and were not on the list of stock':
        'was used already without being on the list of stock',
      'needs a location to take': 'because the goods are taken from there',
      'is counted in …. Change the line': 'is counted in',
      'has already been put back': 'has to be out still',
      'only while the … is': 'has to stand where its',
    },
    unknown: {
      'its quantity per slip must be': 'operations.lineStock.host.limitPerSlip',
      'needs a positive quantity per slip':
        'operations.lineStock.host.limitPerSlip',
      'at most … per slip': 'operations.lineStock.host.limitPerSlip',
      'the supplier delivers this line':
        'operations.lineStock.host.orderedOn.direct',
      'What is still open is delivered by the supplier':
        'operations.lineStock.host.orderedOn.direct',
    },
    not: {
      ...all_(
        'the stages of the act: it is not offered in any other',
        ...[
          'is cancelled, so nothing more is taken',
          'at a step where they can',
        ],
        'only at a later step of this',
      ),
      ...all_(
        'the page sends a list of the lines that are there, each once, with its number where it has one',
        ...[
          'can be named only once',
          'is named twice',
          'names a line that is not',
        ],
        ...[
          'needs its line and nothing else',
          'needs the record and nothing else',
        ],
        ...['quantity for at least one line', 'Choose a listed place'],
        ...[
          'These goods go back where they came from',
          'so it is taken without one',
        ],
        ...['is one piece. Enter 1 to take it', 'at most … decimals'],
      ),
      ...all_(
        'how the engine reads the design: the compiler proves it',
        'This action is not set up',
      ),
      ...all_(
        'only of lines that were set up before numbers; it is stated of those (`takeOf`), and no change makes one now',
        'have no place for one',
      ),
      ...all_(
        'a part of another sentence',
        ...['Line …: …', 'This record', 'its item', 'no numbered stock'],
        'put back',
      ),
    },
  },
  /** What a hold, a slip that waits and what is out ask of the record and lines. */
  around: {
    code: [
      ...['line-stock-hold applyLineStockHold'],
      ...['line-stock-guard requireNothingWaiting'],
      ...['linePartsOut', 'linePartsOutRefusal'].map(
        (one) => `line-stock-out ${one}`,
      ),
    ],
    files: ['line-stock-hold', 'line-stock-guard', 'line-stock-out'],
    told: {
      'before changing the lines': 'may wait',
      'before reopening': 'may wait',
      'before this move': 'may wait',
      'is counted in …. Change the line': 'is counted in',
      'needs a location to hold': 'has to be filled in where its',
      'cannot hold numbered stock yet': 'for it holds no numbers yet',
      'is free at this location': 'be held for nobody else',
      'so this line cannot': 'than were taken for it and not put back',
      'before archiving it': 'may hold goods',
      'Release the hold before changing the lines':
        'no goods may be held for the line',
    },
    unknown: { '… Nothing was held.': 'operations.lineStock.host.sets' },
    not: {
      ...all_(
        'Customize refuses a place that may change later, so none can change while it holds (pressed by the read)',
        'before changing where they are taken from',
      ),
      ...all_(
        'how the engine reads its own rows and the design',
        ...['Holding stock needs stock reservations', 'Reservation history'],
      ),
      ...all_(
        'a part of another sentence',
        ...['This move holds the stock again', 'Let them go on its page'],
        ...['Release the hold', 'delivered to the customer', 'the slip'],
        ...[
          'send it back to the supplier',
          'taken from stock and not put back',
        ],
      ),
    },
  },
  credit: {
    code: [
      'docgen-credit executeCredit',
      'return-credit-plan returnedQuantity',
    ],
    files: ['docgen-credit', 'return-credit-plan'],
    told: {
      'There is nothing left to credit':
        'something of it has to be left that no',
      'would make more than … credit notes': 'than fit',
      'cannot be below zero, or zero':
        'has to be above nothing where it is said',
      'takes back … of a line, and only': 'may not say that more came back',
      'says that … of a line came back': 'may not say that more came back',
    },
    not: {
      ...all_('a part of another sentence', 'Nothing is drafted'),
      ...all_(
        'the stages of the act: it is not offered in any other',
        'is not available in this record',
      ),
    },
  },
  list: {
    code: ['buying-orders buyingOrders'],
    files: ['buying-orders'],
    told: {},
    not: {
      ...all_(
        'the list offers only what its design still has',
        'This kind of order cannot be made any more',
      ),
      ...all_(
        'what the form of the order asks is asked in the check too (`alsoMakes`), and it is said in its own words',
        'An order could not be made',
      ),
    },
  },
};
/** The same for sentences, by words of each. */
export function saysGaps(
  { code, files, told, unknown = {}, not = {} }: SaysLook,
  stated: string,
  open: (subject: string) => boolean,
): string[] {
  const { says } = codeReach(code);
  const out: string[] = [];
  const met = new Set<string>();
  const wordsIn = (sentence: string, lists: Words) => {
    // The one that says the most of it.
    const found = Object.keys(lists)
      // Words that end in a value are the end of it, and no beginning of another.
      .filter((one) =>
        one.endsWith('…') ? sentence.endsWith(one) : sentence.includes(one),
      )
      .sort((a, b) => b.length - a.length);
    for (const one of found) met.add(one);
    return found;
  };
  for (const [sentence, by] of says) {
    if (!/[a-z]/u.test(sentence)) continue;
    if (!by.some((one) => files.includes(one.split(' ')[0]!))) continue;
    const [tells] = wordsIn(sentence, told);
    const [opens] = wordsIn(sentence, unknown);
    if (tells !== undefined) {
      if (!stated.includes(told[tells]!))
        out.push(`“${tells}”: no sentence says “${told[tells]!}”`);
    } else if (opens !== undefined) {
      if (!open(unknown[opens]!))
        out.push(`“${opens}” is said to be “${unknown[opens]!}”`);
    } else if (!wordsIn(sentence, not).length)
      out.push(`“${sentence}” (${by.join(', ')}) is told by nobody`);
  }
  for (const one of [told, unknown, not].flatMap((lists) => Object.keys(lists)))
    if (!met.has(one)) out.push(`“${one}” is not said any more`);
  return out;
}
