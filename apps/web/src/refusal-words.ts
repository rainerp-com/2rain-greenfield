/**
 * CLOSED-WORDS-1: the sentence of every refusal the database and the services
 * can answer that no other table words. The tables named in `elsewhere` speak
 * first: they know more of the record. This list is asked only where the page
 * would have drawn the ordinary diagnostic, so nothing that was said before is
 * said differently.
 *
 * `OWN` has a sentence for each code: what stopped it, and what to do. `KINDS`
 * holds the codes that say the same thing to a person whatever their name.
 * `test/architecture/refusal-words.test.ts` reads every code from the database
 * picture and from the services' source: a new one without a sentence turns it
 * red. No value of a refusal is ever shown, but the last closed day.
 */
import { FIRST_DAY_STAYS } from '../../../packages/postgres-provider/src/books-refused.js';
import { NO_CALENDAR } from '../../../packages/canonical-model/src/calendar-words.js';
import {
  CURRENCY_REFUSALS,
  currencySentence,
} from '../../../packages/canonical-model/src/currency-words.js';
import {
  buttonNamed,
  whereButton,
} from '../../../packages/canonical-model/src/button-words.js';
import { lineAccountSentence } from '../../../packages/canonical-model/src/said-account.js';
import { costSpreadSentence } from '../../../packages/canonical-model/src/recognition.js';
import {
  billPriceSentence,
  stockCostSentence,
} from '../../../packages/canonical-model/src/stock-cost.js';
import { stockFinishSentence } from '../../../packages/canonical-model/src/stock-finish.js';
import {
  companyMoveSentence,
  NO_NAMES,
} from '../../../packages/postgres-provider/src/company-move-words.js';
import { mailRefusalSentence } from '../../../packages/postgres-provider/src/mail-refusals.js';
import { ownEquipmentSentence } from '../../../packages/postgres-provider/src/own-equipment-words.js';
import { openingBillSentence } from '../../../packages/postgres-provider/src/opening-bill-words.js';
import { taxRefusalSentence } from '../../../packages/postgres-provider/src/tax-words.js';
import { readySetSentence } from '../../../packages/runtime/src/ready-set-words.js';
import { recordCodeSentence } from '../../../packages/runtime/src/record-codes.js';
import { personFacingRefusal } from '../../../packages/runtime/src/refusal-sentences.js';
import { carriedRefusal } from '../../../packages/runtime/src/operation-fault.js';
import { documentTaxRefusal } from './document-tax-refusals.js';
import { ledgerRefusalSentence } from './ledger-refusals.js';
import { timeClockSentence } from './time-clock.js';
import { workLogSentence } from './work-log.js';

const KEEPER = 'whoever looks after the application';
const BOOKKEEPER = 'Ask your bookkeeper';
const LOOK_AGAIN = 'Open it again to see how it stands, then try once more.';
const BANK_AGAIN = 'Open the bank account again to see how it stands.';
const CREDIT = 'Correct the credit note, then issue it again.';

type Kind =
  'changed' | 'right' | 'busy' | 'unknown' | 'input' | 'design' | 'check';

/** What each kind says. `certain`: the refusal alone proves that this step
 * wrote nothing; the others may also come from the read after it. */
const KIND_WORDS: Readonly<
  Record<Kind, { readonly certain: boolean; say(code: string): string }>
> = Object.freeze({
  changed: {
    certain: true,
    say: () =>
      `Something here changed after you opened it, perhaps because somebody else was faster. ${LOOK_AGAIN}`,
  },
  right: {
    certain: false,
    say: () =>
      `You may not do this here, or what it needs is not there any more. Ask who gives out roles, or ${KEEPER}.`,
  },
  busy: {
    certain: true,
    say: () =>
      'Somebody else is working on the same records right now. Try it again in a moment.',
  },
  // Never `certain`: the step may have been done.
  unknown: {
    certain: false,
    say: () =>
      'It is not known yet whether this was done. Open the page again and look before you press once more.',
  },
  input: {
    certain: true,
    say: () =>
      'Something that was filled in is missing or cannot be read. Open the page again, fill it in afresh, and try once more.',
  },
  design: {
    certain: false,
    say: (code) =>
      `The application is not set up for this step yet. Ask whoever may change it in Customize, and give them this reference: ${code}.`,
  },
  check: {
    certain: false,
    say: (code) =>
      `An internal check stopped this, and trying again will probably not help. Give this reference to ${KEEPER}: ${code}.`,
  },
});

/** `family: 'a b c'` is family.a, family.b and family.c; codes in capitals
 * stand whole, under the name of who answers them. */
const KINDS: Readonly<Record<Kind, Readonly<Record<string, string>>>> = {
  changed: {
    agent: 'sequence',
    analysis: 'imageMismatch',
    bank: 'linesChanged reconciliationChanged reviewChanged rowsChanged',
    outside: 'changed',
    billClaim:
      'debitAccountChanged debitChanged draftChanged issueBindingChanged issueIdentityChanged linesChanged originChanged reviewCountChanged reviewLineChanged',
    billing: 'coverageChanged',
    bulk: 'ending gone restTaken state undone',
    companyMove: 'changed',
    ownEquipment: 'changed',
    intercompany: 'billDiffers changed',
    booking:
      'endpointChanged requestKeyConflict setRevisionChanged sourceConflict stalePolicy staleRelease',
    communication: 'recordChanged staleRelease',
    connection: 'changed staleRevision',
    fixedAsset: 'previewChanged reviewChanged',
    import: 'reviewChanged',
    inbox: 'occurrenceConflict recipientsChanged',
    ledger:
      'documentChanged previewChanged repeatChanged requestKeyReused stalePolicy staleRelease staleRevision',
    lineFill: 'claimMismatch stalePreview',
    link: 'revisionConflict staleRevision',
    mail: 'mailboxChanged readerUnknown signInGone',
    openItem:
      'dueDateChanged lineSourceChanged linesChanged policyChanged recordChanged staleRelease supplyTargetChanged supplyWithdrawRefused totalChanged',
    openItemPost: 'previewChanged recordChanged sourceChanged',
    postingRule: 'recordChanged',
    recognition: 'amountChanged previewChanged',
    rowPapers: 'madeMeanwhile rightsMoved',
    schedule: 'conflict retryStale',
    standing: 'otherRequest otherStep scheduleChanged',
    stockCost: 'reviewChanged',
    stockDifference: 'changed',
    stockFinish: 'reviewChanged',
    stockHold: 'changed',
    stockLot: 'changed',
    supplierCredit: 'taxLinesDiffer',
    template:
      'assignmentChanged bindingChanged freshPreviewRequired predecessorChanged requestChanged sourceChanged staleRelease',
    codes:
      'ALREADY_STAGED CLAIM_STALE CLEARING_CHANGED CURRENCY_CHANGED DOCUMENT_TOLERANCE_STALE FRESH_READ_REQUIRED GIVE_NUMBERS_NOT_AS_GIVEN IDENTITY_CHANGED INVENTORY_POSTING_IDEMPOTENCY_CONFLICT INVENTORY_POSTING_RELEASE_MISMATCH INVENTORY_TRANSACTION_STATE_CONFLICT MATCH_COMPARISON_STALE MATCH_CREDIT_CHANGED MATCH_DRAFT_STALE MATCH_RELEASE_STALE MATCH_REVISION_INVALID MODULE_AGGREGATE_GENERATION_CHANGED MODULE_CHANGE_APPROVAL_NOT_DECIDABLE MODULE_LINK_SET_CHANGED MODULE_LINK_SET_MOVED MODULE_MOVE_APPROVAL_RELEASE_CHANGED MODULE_MUTATION_PRECONDITION_FAILED MODULE_READ_SCOPE_POLICY_CHANGED MODULE_REVISION_CONFLICT MODULE_WRITE_RELEASE_MOVED PAYABLE_CHANGED PLAN_STALE PROGRESS_SOURCE_CHANGED PROGRESS_STALE_RELEASE RECEIPT_ISSUE_CLAIM_DRAFT RECEIPT_ISSUE_CLAIM_RELEASE RECEIPT_ISSUE_CREDIT_CHANGED RECEIPT_ISSUE_LINES_CHANGED RECEIPT_ISSUE_REVIEW_STALE RECEIPT_ISSUE_SPLITS_CHANGED SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT STAGE_CHANGED STAFF_REVIEW_STALE STAFF_STEP_BACK_ASKED STAFF_STEP_BACK_STALE STAFF_UPGRADE_STALE WORKFLOW_PERSON_BUSY WORKFLOW_POLICY_CHANGED WORKFLOW_RUN_NOT_RUNNABLE WORKFLOW_STALE_FENCE',
  },
  right: {
    agent: 'notYours unavailable',
    ownEquipment: 'unavailable',
    address: 'configureDenied',
    analysis: 'denied',
    bank: 'depositUnavailable entryUnavailable importUnavailable receiptUnavailable reconciliationUnavailable rowUnavailable statementLineUnavailable',
    outside: 'denied',
    billClaim: 'entitlementUnavailable voidUnavailable',
    bulk: 'unavailable',
    calendar: 'readUnavailable',
    communication: 'unavailable',
    connection: 'denied notFound',
    costPlan: 'unavailable',
    custody: 'unavailable',
    fixedAsset: 'permissionDenied runUnavailable unavailable',
    import: 'grantAttemptMismatch jobRefused notFound targetUnavailable',
    inbox: 'channelUnavailable unavailable',
    ledger:
      'accountUnavailable approvalDelegation companyUnavailable readUnavailable unavailable',
    lineFill: 'sourceUnavailable stateRefused',
    link: 'recordOtherCompany recordUnknown',
    mail: 'companyUnknown denied ownerOnly',
    linkedStep: 'unavailable',
    openItem: 'recordMissing unavailable',
    openItemPost: 'sourceUnavailable',
    recordHold: 'unavailable',
    review: 'unavailable',
    rolePress: 'denied',
    rowPapers: 'notAllowed',
    schedule: 'unavailable',
    standing: 'notHeld otherCompany unavailable',
    stockAccounting: 'unavailable',
    stockHold: 'denied',
    stockLot: 'denied',
    tax: 'unavailable',
    taskJournal: 'refused',
    template:
      'applyDenied audienceDenied createDenied revisionUnavailable seedDenied sourceUnavailable unavailable',
    timeClock: 'endpointUnavailable readRefused',
    workLog: 'channelRefused endpointUnavailable readRefused',
    codes:
      'CHARGE_SOURCE_UNAVAILABLE DOCUMENT_TOLERANCE_DENIED ENTITLEMENT_UNAVAILABLE FULFILLMENT_SHIPMENT_INVALID INVENTORY_DOCUMENT_UNAVAILABLE LINE_STOCK_FIGURES_UNAVAILABLE LINKED_FIGURES_UNAVAILABLE MATCH_DELIVERY_UNAVAILABLE MATCH_RECORD_UNAVAILABLE MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED MODULE_RECORD_COMPANY_AUTHORIZATION_REQUIRED MODULE_RECORD_NOT_FOUND MODULE_RELATION_TARGET_NOT_FOUND MODULE_ROLE_PRESS_REFUSED PROGRESS_ENDPOINT_UNAVAILABLE PROGRESS_ORIGINAL_UNAVAILABLE RECEIPT_ISSUE_UNAVAILABLE RECORD_INVOICED_UNAVAILABLE RECORD_ORDERED_UNAVAILABLE RESERVATIONS_UNAVAILABLE STAFF_REVIEW_UNAVAILABLE STAFF_STEP_BACK_NOTHING STAFF_UPGRADE_UNAVAILABLE STOCK_TRACKING_COMPANY_UNKNOWN STOCK_TRACKING_DENIED STRUCTURE_UNAVAILABLE',
  },
  busy: {
    booking: 'lockSetLimit',
    communication: 'lockOrder',
    inbox: 'lockOrder',
    ledger: 'planBusy',
    stock: 'bookingChanging',
    taskJournal: 'running',
    codes:
      'INVENTORY_POSTING_LOCK_TIMEOUT LOGIC_BLOCK_BUSY MODULE_TAKEN_BUSY MODULE_WRITE_RETRYABLE',
  },
  unknown: { step: 'notKnown' },
  input: {
    outside: 'input',
    agent: 'invalid',
    booking:
      'incompleteSlotSet invalidAvailabilityWindow invalidGroup invalidGroupOwner invalidInterval invalidResourceBlock invalidResourceWindow invalidUsagePage invalidUsageWindow',
    billClaim: 'lineInvalid',
    daily: 'listInvalid',
    delivery: 'invalid',
    inbox: 'invalidAction',
    mail: 'input',
    ledger: 'instantWithoutOffset invalidOperation invalidPeriod pageSize',
    openItem: 'invalidOperation',
    schedule: 'invalid stepPastInvalid',
    standing: 'listInvalid',
    supplierCredit: 'returnMissing',
    template:
      'invalidAnswer invalidApplication invalidChoice invalidContent invalidContext invalidDefault invalidHelp invalidMember invalidMemberRows invalidNote invalidSelection memberKeyReused',
    codes:
      'DATE_TIME_MALFORMED INVENTORY_POSTING_INPUT_INVALID LIST_CURSOR_INVALID LIST_INPUT_MALFORMED LOGIC_BLOCK_INPUT_INVALID MATCH_INPUT_INVALID MODULE_CHANGE_APPROVAL_INPUT_INVALID MODULE_INPUT_MALFORMED MODULE_LIST_FIELD_INVALID MODULE_PATCH_EMPTY MODULE_VALUE_UNSUPPORTED',
  },
  design: {
    billClaim: 'bindingUnavailable',
    billing: 'generateUnbound oneBookingPerRecord',
    booking:
      'classMemberTypeMismatch classPlaceInvalid classPlaceOperationRequired classUnassigned eligibilityWorkRequired invalidAvailabilityBinding invalidCalendar invalidCapacity invalidLimit invalidUsageBinding operationReaderRequired ownershipCycle unsupportedBinding unsupportedForClass',
    calendar: 'defaultStartsUnbounded',
    costPlan: 'unbound',
    ledger:
      'bindingUnavailable companyRegistryUnavailable dateBasisRefused dimensionKind',
    lineFill: 'unwritableTarget',
    module: 'invalidRecordTree',
    openItem:
      'supplyRoleInvalid supplyRoleUnbound supplyTaxCodeUnbound targetIssueAuthorityUnavailable',
    openItemAdopt: 'kindUnknown',
    openItemCarryIn: 'undeclared',
    openItemPost: 'bindingUnavailable directStockCounter',
    postingRule: 'bindingUnavailable linkedStep',
    recognition: 'bindingUnreadable undeclared unsupported',
    recordHold: 'notOpened',
    template:
      'bindingUnavailable copyIneligible requiredColumn requiredDefault',
    timeClock: 'invalidEntriesBinding',
    workLog: 'invalidEntriesBinding',
    codes:
      'BILLING_SOURCE_FIELDS_REQUIRED INVENTORY_LEGAL_ENTITY_PROVISIONING_UNDECLARED LIST_EXPORT_UNSUPPORTED LOGIC_BLOCK_COMPILE_REFUSED LOGIC_BLOCK_NONDETERMINISTIC LOGIC_BLOCK_OUTPUT_INVALID LOGIC_BLOCK_OUTPUT_TOO_LARGE MATCH_DEFINITION_UNAVAILABLE MATCH_PAYABLE_BINDING_REQUIRED MATCH_RULE_INVALID MODULE_CHANGE_APPROVAL_WRITER_INVALID MODULE_CHANGE_APPROVAL_WRITER_UNAVAILABLE MODULE_ENTITY_UNSUPPORTED MODULE_FIELD_UNSUPPORTED MODULE_LOGIC_BLOCK_REFUSED MODULE_LOGIC_VALUE_INVALID MODULE_OPERATION_PRECONDITION_UNSUPPORTED MODULE_PERIOD_LOCK_DIRECTION_INVALID MODULE_RELATION_UNSUPPORTED MODULE_SEARCH_CAPABILITY_UNAVAILABLE MODULE_SEMANTIC_CONTRACT_UNSUPPORTED PROGRESS_OPERATION_UNBOUND UNIT_ENTRY_CONTRACT_MISMATCH UNSUPPORTED_RUNTIME_CAPABILITY',
  },
  check: {
    agent: 'clock isolation kept',
    noBillYet: 'immutable invalid',
    ai_employee: 'historyImmutable',
    bulk: 'kept',
    companyMove: 'half tried',
    ownEquipment: 'half tried',
    intercompany: 'immutable unbound',
    address: 'configureNeedsDecisionProof requiresReadCommitted',
    analysis:
      'badSettlement badSwitch hostConfiguration missingCounter requiresReadCommitted',
    assistant: 'settlementRefused spendingIsolation spendingKept',
    bank: 'appendOnly postedLinesBound',
    outside: 'contract failed requiresReadCommitted ticketOver',
    billClaim:
      'claimInvalid clearingMismatch differenceMismatch entitlementInconsistent freshIssueRequired freshReadRequired reversalMismatch voidIncomplete',
    billing: 'chargeImmutable issuedChargesUnmatched',
    booking:
      'evidenceMismatch historyImmutable invalidAvailabilityAnswer invalidImport releaseNeedsReadCommitted requiresReadCommitted scopeRequired unexpectedModuleWrite',
    boundary: 'appendOnly',
    calendar: 'appendOnly mirrorFrozen requiresReadCommitted scopeInvalid',
    communication: 'invalidScope requiresReadCommitted',
    confirmation: 'grantTooLarge sweepBatch',
    connection: 'transitionRefused',
    creditLimit: 'releaseNotLive startImmutable',
    custody:
      'immutable isolationUnsupported lineCapacity unverified unverifiedProjection',
    daily:
      'claimInvalid dueOutOfOrder dueWithoutCause finishInvalid itemDeadline itemFinal itemFixed otherRecord stepNotListed',
    docgen: 'raisedImmutable raisedUnbound releaseRefused',
    email: 'answer answerSeconds order receivedFixed',
    fixedAsset:
      'belowResidual calendarRefused immutable invalidAmounts invalidLife invalidMode periodOutOfLife totalMismatch',
    rowPapers: 'isolation sum',
    import: 'kept rehearsalCannotCommit reservationIsolation',
    inbox: 'requiresReadCommitted',
    inventory: 'documentImmutable documentIncomplete returnIsolation',
    item: 'claimLost notAttention settleRefused',
    ledger:
      'appendOnly closeProjectionMismatch closeUnaudited grantImmutable intercompanyImmutable invalidEntry invalidPlan invalidQualifier projectionMismatch receiptUnverified repeatImmutable requiresReadCommitted reversalOriginalRefused reversalUnscheduled',
    lineCost: 'unbound',
    linesMove: 'unbound',
    linkRests: 'unbound',
    listDiaries: 'unbound',
    lineFill: 'requiresReadCommitted',
    link: 'invocationRequired recordNotInTransaction',
    mapping: 'expressionRefused olderThanHead',
    module: 'invalidCeiling invalidTableName trustedScopeRequired unknownTable',
    openItem:
      'alreadyNumbered appliedDiverged creditedImmutable emailImmutable freedImmutable grantImmutable isolationUnsupported numberImmutable numberUnbound policyUnverifiable receiptUnverified sendImmutable suppliedImmutable supplyDuplicate supplyUnbound taxUnbound voidImmutable',
    openItemAdopt: 'accountDiffers entryMissing figuresDiffer notWhole',
    openItemCarryIn: 'figuresInvalid immutable modeInvalid sourceKeyInvalid',
    openItemPost:
      'applicationAlreadyExists applicationMissing legMissing missingDisposition targetApplicationMissing targetBalanceMismatch targetLegMissing targetSourceImmutable unbalanced unboundGrant unboundNumber',
    postingRule: 'unbalanced',
    pressUndo: 'unbound',
    recognition:
      'creditUnrecorded entryMismatch overReduced postingOutOfOrder reductionOutOfOrder',
    recordFollows: 'refused review',
    recordHold: 'outsideWrite',
    run: 'finished',
    paper: 'isolation kept unavailable',
    schedule:
      'advanceRefused beforeArmed claimInvalid deleteRefused finishInvalid handlerDeadline identityFixed kindUnknown occurrenceFinal occurrenceFixed recurrenceInvalid recurrenceThrew',
    secret: 'versionTaken',
    staffActivation:
      'giveUpImmutable giveUpNotStaffAttempt giveUpSwapped settingInvalid settingsImmutable untrustedContext waitImmutable waitNotStaffAttempt',
    standing: 'afterTheCount attribution onlyLists otherField otherRecord',
    standingYes:
      'belowZero noField noFigure notCounted notMeasured nothingDone onlyGrows otherCurrency otherFigure otherWords',
    stockAccounting: 'incomplete',
    readyBefore: 'boundaryUnnamed kept noPress noSuchCheck notPassable unasked',
    supplierCredit: 'postingRequired',
    stockHold: 'requiresReadCommitted',
    tax: 'allocationMismatch appendOnly assessmentInvalid requiresReadCommitted',
    template: 'parentNotCreated requiresReadCommitted seedNotCreated',
    timeClock: 'evidenceMismatch historyImmutable requiresReadCommitted',
    workLog: 'evidenceMismatch historyImmutable requiresReadCommitted',
    codes:
      'ACCEPTED_MUTATION_POLICY_NOT_ALLOWED BILLING_CHARGES_PAGE_INVALID BILLING_PAGE_FACTS_INVALID BILLING_PREPARED_INVALID BILLING_TERMS_PAGE_INVALID BILLING_THINGS_INVALID CLAIM_ABSENT CLAIM_MISMATCH COSTING_DECIMAL_INVALID COSTING_DIVISION_BY_ZERO COSTING_NEGATIVE_FLOOR COST_COMPANY_MISMATCH COST_DOCUMENT_EMPTY COST_LAYER_PART_CONSUMED COST_MIRROR_REPEATED COST_MIRROR_UNKNOWN COST_MOVEMENT_REPLAYED COST_POOL_INVALID COST_POOL_NOT_LOCKED COST_RELIEF_UNALLOCATABLE COST_REPLAY_INVALID DENIAL_POLICY_EVIDENCE_INVALID DISPOSITION_MISMATCH DOCUMENT_MATCH_EVALUATION_IMMUTABLE DOCUMENT_TOLERANCE_APPEND_ONLY DOCUMENT_TOLERANCE_REQUIRES_READ_COMMITTED DOCUMENT_TOLERANCE_UNREADABLE ENTITLEMENT_MISSING ENTRY_MISMATCH FULFILLMENT_PROJECTION_DIVERGED GIVE_NUMBERS_STOPPED GRANT_MISMATCH HISTORY_INVALID IDEMPOTENCY_EVIDENCE_BINDING_MISMATCH INVENTORY_COUNT_EVIDENCE_CONFLICT INVENTORY_DOCUMENT_COST_POOL_INVALID INVENTORY_DOCUMENT_FACT_INCOMPLETE INVENTORY_MERGE_LINES_INVALID INVENTORY_MOVEMENT_EFFECT_TARGET_INVALID INVENTORY_MOVEMENT_IMMUTABLE INVENTORY_MOVEMENT_RELATION_UNTRUSTED INVENTORY_PERIOD_LOCK_RELATION_UNTRUSTED INVENTORY_POSTING_CAPABILITY_MISMATCH INVENTORY_POSTING_CONFIGURATION_CONFLICT INVENTORY_POSTING_STORAGE_INVALID INVENTORY_POSTING_STORAGE_REJECTED INVENTORY_PROVISIONING_INPUT_INVALID INVENTORY_TENANT_CALENDAR_CONFLICT INVENTORY_TENANT_TIME_ZONE_UNKNOWN INVENTORY_TRACKING_HISTORY_MISMATCH INVENTORY_TRUSTED_SCOPE_MISMATCH ISSUE_MISSING ISSUE_REQUIRED JOURNAL_MISMATCH JOURNAL_UNBALANCED LIST_FIELD_NOT_AUTHORIZED LIST_RESULT_MALFORMED MATCH_DELIVERY_SET_INVALID MATCH_LOCK_REQUIRED MODULE_AGGREGATE_ANCHOR_INVALID MODULE_AGGREGATE_CONTRACT_INVALID MODULE_AGGREGATE_GENERATION_INVALID MODULE_AGGREGATE_IDENTITY_INVALID MODULE_AGGREGATE_NUMERIC_OVERFLOW MODULE_AGGREGATE_RESULT_INVALID MODULE_ARTIFACT_DIGEST_MISMATCH MODULE_ARTIFACT_NOT_CANONICAL MODULE_FOLDED_COLUMN_CONTRACT_INVALID MODULE_FOLDED_COLUMN_CONTRACT_MISSING MODULE_FOLDED_MATCH_COLUMNS_REQUIRED MODULE_LIST_PARENT_SCOPE_INVALID MODULE_LIST_PROJECTION_INVALID MODULE_LIST_RESULT_INVALID MODULE_MUTATION_READ_BACK_MISSING MODULE_PINNED_RELEASE_MISSING MODULE_PROVIDER_ERROR_MAPPING_INVALID MODULE_PROVIDER_FAILURE MODULE_QUERY_CONTRACT_INVALID MODULE_QUERY_FILTER_PLAN_INVALID MODULE_QUERY_PARAMETER_MISSING MODULE_QUERY_RESULT_INVALID MODULE_RECORD_MALFORMED MODULE_RELATION_TARGET_INVALID MODULE_REQUIRED_SYSTEM_INPUT_MISSING MODULE_RESOLVED_VALUE_ISOLATION MODULE_RESOLVED_VALUE_READ_FAILED MODULE_RESOLVE_MATCH_AUTHORITY_REQUIRED MODULE_RESOLVE_MATCH_KEY_UNSUPPORTED MODULE_ROLE_ASSUMPTION_INVALID MODULE_ROLE_ASSUMPTION_SOURCE_INVALID MODULE_ROLE_MISSING MODULE_ROLE_RESET_FAILED MODULE_ROLLUP_VALUE_MALFORMED MODULE_STORAGE_COLUMN_AUTHORITY_CONFLICT MODULE_STORAGE_IDENTIFIER_INVALID MODULE_STORAGE_PROJECTION_MALFORMED MODULE_STORAGE_PROJECTION_MISSING MODULE_STORAGE_TARGET_MALFORMED MODULE_TAKEN_ISOLATION MODULE_VALIDATION_OPERAND_MALFORMED MODULE_VALUE_MALFORMED PINNED_RELEASE_EVIDENCE_MISMATCH POSTING_MISSING POSTING_REQUIRED PROGRESS_HEADER_UNPROVEN PROGRESS_IMMUTABLE PROGRESS_ISOLATION_REQUIRED RECEIPT_ISSUE_CLAIM_APPROVAL RECEIPT_ISSUE_CLAIM_MISSING RECEIPT_ISSUE_CLAIM_REASON RECEIPT_ISSUE_CLAIM_STAGED RECEIPT_ISSUE_CLAIM_TRANSACTION RECEIPT_ISSUE_STAGE_COUNT RECEIPT_ISSUE_UNBALANCED RECEIPT_PROJECTION_DIVERGED SEMANTIC_AGGREGATE_GENERATION_SCOPE_MISMATCH SETTLEMENTS_INCOMPLETE SETTLEMENTS_MISSING SETTLEMENTS_MIXED SETTLEMENT_INVALID STAFF_EVIDENCE_ALREADY_STORED STAFF_PRECHECK_SUBJECT STAFF_REVIEW_ROWS_MISMATCH STANDALONE_SUCCESS_FORBIDDEN TRUSTED_ACTOR_CONTEXT_MISMATCH',
  },
};

const OWN: Readonly<Record<string, string>> = Object.freeze({
  BOOKINGS_OF_RECORDS_INVALID:
    'The bookings of these records could not be read together. Nothing was changed. Open the record again and try once more.',
  // ---- A change of the live design, and its older records -------------------
  'module.invalidMusts':
    'What this change asks of older records could not be read, so they were not counted. Open the change again. If it says the same, ask whoever looks after the application.',
  'olderFill.unavailable':
    'The answer for older records cannot go on. The change, the records or your rights are not what they were when it was confirmed. Open the change again and look at its review.',
  // ---- The books: opening, closing, one entry -------------------------------
  'ledger.closeFuture':
    'A month can be closed from the day after its last day.',
  'ledger.closeNotForward':
    'The books are closed through that day already. Choose a later last day.',
  'ledger.closeBeforeBooksStart':
    'That day is before the books of this company start. Choose a later last day.',
  'ledger.closeNotYearEnd':
    'That day is not the last day of a business year. Choose the last day of the year, or close it as an ordinary month.',
  'ledger.closeCheckTooLarge':
    'There are too many journal lines to check at once. Close an earlier month first, then go on month by month.',
  'ledger.closeCoverageUnknown':
    'It cannot be told whether everything of that time is in the books, so nothing was closed. Look at what still waits for the books, then close again.',
  'ledger.closeExceptionsChanged':
    'Some documents of that time are not in the books, and the list of them was not confirmed as it stands now. Read the list and confirm it, then close.',
  'ledger.closeExceptionsTooMany':
    'Too much is still open in that time to show it all. Settle some of it first, or close an earlier month.',
  'ledger.closeDepreciationUnfinished':
    'The depreciation of a month in that time was started and is not finished. Review that month again under fixed assets and confirm it, then close.',
  'ledger.closeRecognitionDue': `A cost or revenue that is booked month by month is still due in that time. Book the due months with ${buttonNamed('recognizeOverTime')} first, then close. ${whereButton('recognizeOverTime')}`,
  'ledger.reopenNotBack':
    'The books can only be reopened to a day before the one they are closed through. Choose an earlier day.',
  'ledger.closePriorChanged':
    'The day in “Books closed through now” is missing or is not the one the books are closed through. Look at what stands there now, write it, then do it again.',
  'ledger.priorChanged':
    'What was written as it stands now is missing, or is not how it stands. Look at it again and write what stands there, then do it again.',
  'ledger.reopenReasonRequired': 'Say why the books are reopened.',
  'ledger.booksNotStarted': `The books of this company have not started yet. Set that day with ${buttonNamed('setBooksStart')} first. ${whereButton('setBooksStart')}`,
  'ledger.beforeBooksStart':
    'That day is before the books of this company start. Choose a later one.',
  ...FIRST_DAY_STAYS,
  'ledger.chartBeforeBooksStart': `This company needs its accounts and its calendar before the books can start. Set them up with ${buttonNamed('setUpChart')} first. ${whereButton('setUpChart')}`,
  'ledger.openingRefused':
    'What the books hold does not agree with this list any more. Nothing was booked. Check the list again.',
  'ledger.historyUnpaired':
    'A month of old books is booked only together with its exact opposite on the day before the books start. Nothing was booked. Bring the list in again.',
  'ledger.openingDateRefused':
    'Opening amounts are booked on the day before the books start. Use that day.',
  'ledger.openingNotYet':
    'A journal of the kind Opening is not posted by this button. The balances of the day before the books start come in as a list: “Balances when the books start”, on the list of journals, once Customize has added it.',
  'ledger.calendarUnavailable': NO_CALENDAR,
  'ledger.accountInactive':
    'One of the accounts is switched off. Switch it on, or choose another one.',
  'ledger.accountKindFixed':
    'The kind of an account cannot change. Add a new account of the right kind, and switch this one off.',
  'ledger.unknownAccountKind': 'Choose the kind of this account from the list.',
  'ledger.chartCodeTaken':
    'The company already has an account with one of these codes. Add the others one by one, or give that account another code first.',
  'ledger.unknownStarter':
    'This list of accounts is not offered for the place of this company. Choose another one.',
  'ledger.controlRoleRefused':
    'What customers owe and what you owe suppliers is booked by documents only. Use an invoice, a bill or a payment, or choose another account.',
  'ledger.costObjectRole':
    'Only a line of income or cost can name a record that collects costs. Choose such an account, or clear the record.',
  'ledger.dimensionRole':
    'Only a line of income or cost can be marked this way. Choose such an account, or clear the mark.',
  'ledger.dimensionUnavailable':
    'A line is marked with something that is archived, that you may not read, or that this company does not have. Choose another one, or clear it.',
  'ledger.costObjectUnavailable':
    'A line names a record that is archived, that you may not read, or that no longer collects costs. Restore it, ask for access to it, or choose another one.',
  'ledger.amountNotPositive': 'Every amount has to be more than 0.',
  'ledger.amountTooLarge':
    'An amount is larger than the books can hold. Check it for a digit too many.',
  'ledger.unrepresentableAmount':
    'An amount has more decimals than its currency. Shorten it.',
  'ledger.unknownCurrency':
    'The books do not know this currency. Use its three capital letters, for example CAD.',
  'ledger.unbalanced':
    'Debit and credit are not the same. Correct a line, then post again.',
  'ledger.tooFewLines':
    'A journal needs at least two lines, one debit and one credit.',
  'ledger.lineCount':
    'A journal holds from 2 to 200 lines. Add one, or split it into several journals.',
  'ledger.notReady': 'Mark this journal ready first, then post it.',
  'ledger.documentPosted':
    'This is in the books already. Nothing was posted again.',
  'ledger.oneEntryPerTransaction':
    'This does two things that each make a journal entry, and the books take them only one at a time. Do them one after the other with their own buttons.',
  'ledger.nameCurrency':
    'That account does not take every currency this would be said for. Say it for the one currency it takes. Nothing was changed.',
  'ledger.nameSplits':
    'Another account of this kind still has papers that are not settled. Say that one is used, or settle its papers first. Nothing was changed.',
  'ledger.roleMisfit':
    'An account chosen for this posting is not of the kind it needs. Ask your bookkeeper to choose another account for it.',
  'ledger.unmappedRole':
    'This company has no active account for a part of this posting. Ask your bookkeeper to add it or to switch it on.',
  'ledger.ambiguousRole':
    'More than one active account fits a part of this posting. Ask your bookkeeper to say which one is used.',
  'ledger.carryInCounterRefused':
    'Amounts brought in from before the books started stand against the account for opening balances. Choose that account.',
  'ledger.cutoverSealed':
    'The start of the books is closed for opening amounts.',
  'ledger.approvalRequired':
    'This needs your confirmation. Open the review again and confirm it.',
  'ledger.approvalExpired':
    'The confirmation is too old. Open the review again and confirm it.',
  'ledger.approvalSpent':
    'This confirmation was used already. Look whether the entry is in the books before you confirm again.',
  'ledger.reversalBeforeOriginal':
    'The reversal cannot be dated before the entry it reverses. Choose that day or a later one.',
  'ledger.mirrorAccountInactive':
    'One of the accounts to post back to is switched off. Ask your bookkeeper to switch it on, then try again.',
  'ledger.mirrorDay':
    'The invoice and the goods are taken back on the same day, today. Set the date of the goods coming back to now, then try again.',
  'ledger.planMirrorMissing':
    'The invoice and the goods are taken back together, and one of the two was not posted. Nothing was undone. Open the invoice and see what it still waits for.',
  'ledger.planOneCompany':
    'The documents belong to different companies. Undo each one in its own company.',
  'ledger.rateInvalid':
    'The exchange rate cannot be read. Enter two different currencies, a day and a rate above 0.',
  'ledger.settlementsUnknown':
    'A payment here cannot be followed to the paper it settled, or a kind of paper was taken out of the design. Nothing is told, because a figure without it would be too small. Ask whoever changes the design.',
  'ledger.goodsNotSaid':
    'This report does not say when goods count: when paid for, or when sold or used. Say it in Customize, on this report.',
  'ledger.consolidationMixedCurrency':
    'These companies keep their books in different currencies, so they cannot be added up. Choose companies with one currency.',
  'ledger.intercompanyAccountKind':
    'What the partner owes needs an account for other current assets, and what you owe the partner one for other current liabilities. Choose active accounts of these kinds.',
  'ledger.intercompanyAccountUnknown':
    'One of the account codes is not in the chart of its company, or is switched off. Check both codes.',
  'ledger.intercompanyDesignated':
    'These accounts are already used for this partner or for another one. Choose accounts of their own.',
  'ledger.intercompanyNotDesignated':
    'Set the accounts for this partner in both companies first.',
  'ledger.intercompanyOffsetRefused':
    'The accounts between the two companies are booked by this step itself. Choose another account on each side.',
  'noBillYet.changed':
    'Something changed since you looked. Nothing was made. Look at the row again.',
  'noBillYet.notAllowed':
    'You may not make a journal draft here. Nothing was made.',
  'noBillYet.notEnded': 'The month has not ended yet. Nothing was made.',
  'noBillYet.notNow':
    'This entry was drafted for something that is expected and not here, and it cannot be posted now. Look at “Expected and not here”.',
  'ledger.repeatAccount':
    'One of the accounts is not active in this company. Correct it on the journal first.',
  'ledger.repeatAmount':
    'An amount has more decimals than its currency, or is 0. Correct it.',
  'ledger.repeatBeforeFirst':
    'That month is before the journal began to repeat. Set up another one for the earlier months.',
  'ledger.repeatInvalid':
    'The journal to repeat is not complete. Give it its first month, its day and its lines.',
  'ledger.repeatMonthMade':
    'The draft of a month is made already, and what was made stays. Change that draft itself, and start from the month after it.',
  'ledger.repeatNotDue': 'Its day has not come yet.',
  'ledger.repeatRunEarlier':
    'It is asked that it is prepared by itself only from a later month on. A person makes the earlier ones.',
  'ledger.repeatRunOff':
    'Nobody asks any more that it is prepared by itself, or it was changed since.',
  'ledger.repeatRunPerson':
    'Only a person asks that a draft is prepared by itself.',
  'ledger.repeatRunRight':
    'Whoever asked that it is prepared by itself may not make journal drafts here any more.',
  'ledger.repeatTwice':
    'This journal is set up to repeat already. Change the one that stands, or stop it first.',
  'ledger.repeatUnbalanced':
    'Debit and credit are not the same. Correct a line.',

  // ---- Posting rules --------------------------------------------------------
  'postingRule.alreadyPosted':
    'This record is posted with other amounts. Take its reverse step first, then post again.',
  'postingRule.amountMissing':
    'An amount that this step posts is empty. Fill it in first.',
  'postingRule.currencyChanged':
    'This record is posted in another currency. Take its reverse step first, then post again.',
  'postingRule.dateChanged':
    'This record is posted on another day. Take its reverse step first, then post again.',
  'postingRule.dateMissing':
    'The date it is booked on is empty. Fill it in first.',
  'postingRule.forwardDate':
    'Its date is after today, and the books take no future day. Correct the date, or wait for that day.',
  'postingRule.fractionalMinorUnit':
    'An amount has more decimals than its currency. Shorten it.',
  'postingRule.leftPosted':
    'This record is posted. Only its reverse step takes it out of that stage; take that step first.',
  'postingRule.negativeAmount':
    'An amount that this step posts is below 0. Correct it first.',
  'postingRule.recordPosted':
    'This record is posted. Take its reverse step before you change it.',
  'postingRule.worthChanged':
    'What this step books changed since you read it, so nothing was booked. Open it again and read the new figures.',
  'postingRule.worthUnread':
    'This step books an amount in another currency, and nobody read its rate yet. Open the record, press the step there and read it first. Nothing was booked.',
  'postingRule.roleUnmapped':
    'This company has no active account for a part of this posting. Ask your bookkeeper to add it or to switch it on.',
  'postingRule.roleAmbiguous':
    'More than one active account fits a part of this posting. Ask your bookkeeper to say which one is used.',
  'postingRule.roleSetAside':
    'The only account for a part of this posting is set aside for amounts between your own companies. Ask your bookkeeper to say which one is used.',

  'postingRule.namedOff':
    'The account that is used for a part of this posting is switched off. Ask your bookkeeper to switch it on again or to say another.',
  'postingRule.still':
    'This step books by a rule that has never booked, and nobody has switched it on yet. Whoever may change that rule can do it in Customize. Nothing was booked.',
  'postingRule.beforeSwitchedOn':
    'This record is dated before the day on which the rule of this step was switched on. It never books an earlier day. Nothing was booked.',

  // ---- Invoices, bills, payments and credits --------------------------------
  'listFile.again':
    'Other files of this view are being made at this moment. Nothing was made. Try again.',
  'listFile.changed':
    'A record was changed while the file was being made. Nothing was made. Press it again.',
  'listFile.kept':
    'A file that was made stays on the list as it is. It can only be taken back, once.',
  'listFile.reason': 'Say in a few words why the file is taken back.',
  'listFile.records': 'A file holds between 1 and 5,000 records.',
  'listFile.right':
    'Only somebody who may post or change these records can make a file of them, or take one back.',
  'openItem.approvalRequired':
    'This needs your confirmation. Open the review again and confirm it.',
  'openItem.approvalExpired':
    'The confirmation is too old. Open the review again and confirm it.',
  'openItem.approvalSpent':
    'This confirmation was used already. Open the document to see how it stands before you confirm again.',
  'openItem.alreadyUnapplied':
    'This payment was already taken off the document.',
  'openItem.amountInvalid':
    'An amount cannot be read, or has more decimals than its currency. Correct it.',
  'openItem.amountMissing': 'The amount is empty. Fill it in first.',
  'openItem.amountNegative': 'The amount is below 0. Correct it first.',
  'openItem.applicationMismatch':
    'This payment and this document do not belong together. Open the payment again and choose the document there.',
  'openItem.applied':
    'A payment or credit is applied to this. Take that off first.',
  'openItem.companyMismatch':
    'The two documents belong to different companies. Choose one of the same company.',
  'openItem.counterpartyMismatch':
    'The two documents are for different customers or suppliers. Choose one for the same.',
  'openItem.creditAgainOpen':
    'Say first whether the work this credit takes back is billed again.',
  'openItem.creditVoidCrossed':
    'Something else was billed or credited in the place of this credit. Void the later document first.',
  'openItem.currencyMismatch':
    'The two documents are in different currencies. Choose one in the same currency.',
  'openItem.currencyMissing': 'The document has no currency. Fill it in first.',
  'openItem.directionMismatch':
    'Money that came in goes on what is owed to you, and money that went out on what you owe. Choose another document.',
  'openItem.dueDateUnknown':
    'It cannot be told when this is due. Fill in the document date and the days to pay, or type the due date.',
  'openItem.duplicateLine':
    'One document is named twice. Name each one once, with the whole amount.',
  'openItem.exceedsBalance':
    'That is more than is still open. Lower the amount to what is left.',
  'openItem.figureMissing':
    'An amount this document needs is empty. Fill it in first.',
  'openItem.holdAboveWorth':
    'The deposit is more than its record is worth. Lower the deposit.',
  'openItem.lineAmountMissing':
    'A line has no amount. Fill it in, or take the line off.',
  'openItem.lineTaxAnswer':
    'The tax rules have no answer for a line. Open the document: it says which line and what is missing.',
  'openItem.lineTaxCodeMissing':
    'A line has no tax code. Choose one on the line first.',
  'openItem.noLines': 'The document has no lines. Add one first.',
  'openItem.waits':
    'A rule of your company stops this now. Open the document: it says why.',
  'openItem.notApplied':
    'This payment is not applied to that document, so there is nothing to take off.',
  'openItem.notDraft':
    'This is not a draft any more, so it cannot be issued or changed here. Open it to see how it stands.',
  'openItem.notOpen':
    'This document is not open any more, or something is applied to it. Open it to see how it stands.',
  'openItem.postingRequired':
    'This has to be posted in the books in the same step, and it was not. Open it again and use its own button.',
  'openItem.sourceNotOpen':
    'The payment or credit has nothing left to use, or was made void. Choose another one.',
  'openItem.supplyTaxCodeMissing':
    'Something that is billed here has no tax code. Choose one where it is kept, then bill again.',
  'openItem.targetNotOpen':
    'The document to pay is not open any more. Choose another one.',
  'openItem.taxExemptionInvalid':
    'A line says it is not taxed but not why, or for which tax. Fill in both, or neither.',
  'openItemPost.allocationMissing':
    'The tax of a line has not been worked out. Look at the document again, then issue it.',
  'openItemPost.carryInRequired': `That document was issued before the books started and is not in them yet, so nothing new goes on it. ${buttonNamed('bringOlderPapersIn')} brings it in, from the list of papers issued before the books began. One with sales tax inside waits until your accountant has said how it comes in. If you have no such button, ask whoever sets up the books.`,
  'openItemPost.costObjectRole':
    'Only a line of income or cost can name a record that collects costs. Choose such an account for the line, or clear its record.',
  'openItemPost.creditAccountRetired': `An account that the invoice was booked on is switched off, and its credit has to go back there. ${BOOKKEEPER} to switch it on.`,
  'openItemPost.creditAmountMissing': `Every line of a credit note needs an amount above 0. ${CREDIT}`,
  'openItemPost.creditAssetLine':
    'A line of that bill bought a fixed asset, and the list of assets keeps its cost. Take the asset out of service first if it never was one; otherwise ask your bookkeeper.',
  'openItemPost.creditBeforeInvoice': `A credit note cannot be dated before its invoice. ${CREDIT}`,
  'openItemPost.creditCurrencyDiffers': `A credit note has the currency of its invoice. ${CREDIT}`,
  'openItemPost.creditInvoiceAccounts': `It cannot be read any more which accounts that invoice was booked on, so its lines cannot be credited. ${BOOKKEEPER}.`,
  'openItemPost.creditInvoiceNotPosted':
    'That invoice was issued before the books began, so they do not say which account each of its lines stands on, and a credit cannot take lines of it back. Make a credit that names no invoice, a credit that stands by itself, and use it on that invoice.',
  'openItemPost.creditInvoiceTaxed':
    'That invoice has sales tax and this credit note has none, or the other way round. Use a credit note of the same kind.',
  'openItemPost.creditInvoiceUnavailable': `The invoice is still a draft, was made void, or cannot be found. Choose an issued one. ${CREDIT}`,
  'openItemPost.creditLineOfAnotherInvoice': `A line credits something of another invoice. Give each invoice a credit note of its own. ${CREDIT}`,
  'openItemPost.creditMarkUnknown': `It cannot be read which record a line of that invoice was booked for. ${BOOKKEEPER}.`,
  'openItemPost.creditOtherPrice':
    'That bill had another price than its goods came in at, so its lines cannot be credited one by one. Enter what the supplier gives back as an ordinary credit note.',
  'openItemPost.creditTaxInCost':
    'Tax on that bill is not claimed back and is part of what its goods cost, so its lines cannot be credited one by one. Enter what the supplier gives back as an ordinary credit note.',
  'openItemPost.creditOverInvoice': `Together the credits would be more than the invoice. ${CREDIT}`,
  'openItemPost.creditOverLine': `Together the credits of a line would be more than was billed on it. ${CREDIT}`,
  'openItemPost.creditOverQuantity': `A line credits a larger quantity than was billed on it. ${CREDIT}`,
  'openItemPost.creditPartyDiffers': `The credit note and its invoice are for different customers or suppliers. ${CREDIT}`,
  'openItemPost.creditQuantityInvalid': `A quantity on the credit note has to be more than 0, or empty. ${CREDIT}`,
  'openItemPost.creditUnavailable':
    'That credit has nothing left to use, or was made void. Choose another one.',
  'openItemPost.creditUseOverInvoice':
    'Together the credits used on this invoice would be more than it billed. Use less.',
  'openItemPost.dimensionRole':
    'Only a line of income or cost can be marked this way. Choose such an account for the line, or clear the mark.',
  'openItemPost.documentDateMissing':
    'The document date is empty. Fill it in, then issue again.',
  'openItemPost.forwardDate':
    'The document date is after today. Correct it, or issue on that day.',
  'openItemPost.scaleExceedsCurrency':
    'An amount of this document can have more decimals than its currency. Ask whoever may change the application to correct the field.',
  'openItemPost.stockLineExpense':
    'A line for goods kept in stock is booked on stock, not on a cost. Clear the account of that line, or bill something that is no stock.',
  'openItemPost.targetEndsDiffer':
    'The payment and the document do not have the same customer or supplier, company and currency. Choose another one.',
  'openItemPost.targetNotPosted':
    'The document to pay is not in the books, or was made void. Issue it first, or choose another one.',
  'openItemPost.unearnedSuppliedLine':
    'A line bills time that is not over on the document date. Date it later, or bill less time.',
  // BILL-TWICE-CURE: two answers to a question of the program, before a bill is
  // refused because of an older one. No press of a person ends in them.
  'openItem.voidGoes':
    'The older document can be made void. Make it void first, then try again. Nothing was changed.',
  'openItem.voidNotAsked':
    'It cannot be told whether the older document can be made void. Open it to see how it stands, then try again. Nothing was changed.',
  'openItemPost.voidBeforeBooks':
    'This was issued before the books started, so its void cannot be booked. Ask your bookkeeper how to correct it.',
  'openItemPost.voidTaxBeforeBooks':
    'This was issued before the books started and holds sales tax. Your accountant has to say how that tax is taken back, so it cannot be made void here yet.',
  'openItemCarryIn.amountMismatch':
    'The amounts of this open bill do not fit together. Check its total and what is left to pay.',
  'openItemCarryIn.alreadyCarried': 'This open bill was brought in already.',
  'openItemCarryIn.cutoverNotReached':
    'Open bills are booked on the day before your books start, and that day has not come yet.',
  'openItemCarryIn.exceedsGross':
    'More is left to pay than the bill was for. Check both amounts.',
  'openItemCarryIn.linesRefused':
    'An open bill is brought in as one amount, without lines. Take the lines off.',
  'openItemCarryIn.numberInSeriesRange':
    'Your own numbering will give out this number later. Let your numbering start above it, or enter the old number with something in front, such as OLD-.',
  'openItemCarryIn.numberMissing': 'Type the number of the old bill.',
  'openItemCarryIn.sourceKeyTaken': 'This open bill was brought in already.',

  // ---- Papers issued here before the books began (ADOPT-1) ------------------
  'openItemAdopt.alreadyIn':
    'This document is in the books already. Look at the list again.',
  'openItemAdopt.datedInsideTheBooks':
    'This document has a date on or after the first day of the books, so it is no older paper. While nothing is booked yet, the first day can be moved. Or make this document void and issue it again.',
  'openItemAdopt.groupSize':
    'More than 250 documents hold each other’s money, too many to enter in one go. Take an older use of a payment off, so that they come apart.',
  'openItemAdopt.listSize':
    'More than 10,000 documents stand in one list. Bring them in with several lists.',
  'openItemAdopt.nameUnavailable':
    'The customer or supplier of a document was removed. Bring that name back first.',
  'openItemAdopt.needsAPerson':
    'Bringing older papers into the books needs the yes of the person who does it.',
  'openItemAdopt.neverBooked':
    'A document of this kind never goes into the books. Leave it off the list.',
  'openItemAdopt.nothingOnIt':
    'There is no amount on this document, so there is nothing to bring into the books. Leave it off the list.',
  'openItemAdopt.notIssued':
    'This document is still a draft. Issue it, or leave it off the list.',
  'openItemAdopt.paperChanged':
    'A document changed since the list was read, for example because it was paid. Read the list again, then say yes.',
  'openItemAdopt.paperTwice':
    'A document stands in the list twice. Read the list again.',
  'openItemAdopt.paperUnavailable':
    'A document of the list is not there, or is of a kind you may not issue. Ask who gives out access, or leave it off the list.',
  'openItemAdopt.paperVoid':
    'A document of the list was made void. It has nothing to bring into the books.',
  'openItemAdopt.taxInside':
    'There is sales tax in this document. Your accountant has to say how it comes into the books, so it stays out until then.',
  'openItemAdopt.usedOutside':
    'Money lies between this document and one that is not on the list with it. They enter the books together: read the list again.',
  'openItemAdopt.useInOtherCurrency':
    'An older payment in another currency is used on this document. Take that use off, bring both in, and put it on again.',
  'openItemAdopt.yesEnded':
    'Your yes to this list has ended: a day has passed, or the first day, an account or the application changed. Read the list again, then say yes.',
  'openItemAdopt.yesUnavailable':
    'This list was agreed to by somebody else, or is not there. Read it and say yes yourself.',

  // ---- Bills for goods, and credits from a supplier -------------------------
  'billClaim.alreadyVoided': 'This bill was made void already.',
  'billClaim.amountInvalid':
    'An amount of this bill cannot be read, or is below 0. Correct it.',
  'billClaim.entitlementExhausted':
    'These goods are billed in full already. Open the arrival to see on which bill.',
  'billClaim.exactCostRequired':
    'What these goods came in at is not known to the cent, so they cannot be billed here. Ask your bookkeeper to check the arrival.',
  'billClaim.goodsReturned':
    'Goods of this bill went back to the supplier. The bill stays, and the supplier’s credit note corrects it. It can be voided only when all of them are taken in again.',
  'billClaim.linesRequired':
    'The bill has no line for goods that arrived. Add one, or use an ordinary bill.',
  'billClaim.liveSettlement':
    'A bill stands for these goods. Void that bill first.',
  'billClaim.postingRequired':
    'This press also moves goods that are not on this bill. Issue the bill on its own.',
  'billClaim.quantityExceedsRemaining':
    'A line bills more than arrived and is not billed yet. Lower its quantity.',
  'billClaim.quantityInvalid': 'A line needs a quantity above 0.',
  'billClaim.reliefExceeded':
    'A line bills more than arrived and is not billed yet. Lower its quantity.',
  'supplierCredit.accountInactive': `The account for goods received and not yet billed is switched off. ${BOOKKEEPER} to switch it on.`,
  'supplierCredit.accountMissing': `This company has no active account for a difference in price. ${BOOKKEEPER} to add one.`,
  'supplierCredit.amountMissing':
    'Every line of the credit needs an amount above 0.',
  'supplierCredit.beforeReturn':
    'The credit is dated before the goods went back. Date it that day or later.',
  'supplierCredit.currencyDiffers':
    'The credit has another currency than the goods came in at. Correct the currency.',
  'supplierCredit.exceedsDue':
    'More is credited than went back and is not credited yet. Lower it.',
  'supplierCredit.lineOfAnotherReturn':
    'A line is for goods of another return. Give each return a credit of its own.',
  'supplierCredit.lineTwice':
    'The same goods stand on two lines. Put them on one line.',
  'supplierCredit.moreThanReturned':
    'A line credits more than went back. Lower its quantity.',
  'supplierCredit.nothingWaits':
    'No credit is waiting for these goods: they went back before they were billed, or are credited already.',
  'supplierCredit.notInBooks':
    'This credit has to be booked, and its date is outside the books. Correct the date.',
  'supplierCredit.quantityMissing':
    'Every line of the credit needs a quantity above 0.',
  'supplierCredit.returnTwoBills':
    'These goods were billed on two bills with sales tax. Send back at most what one bill has left, and the rest on another return after it.',
  'supplierCredit.stockNotInBooks':
    'This company does not keep its stock in the books, so a credit for goods sent back has nothing to correct. Use an ordinary credit note.',
  'supplierCredit.supplierDiffers':
    'The goods came from another supplier than this credit names. Choose that supplier.',
  'supplierCredit.taxAccount': `It cannot be told which account the tax of that bill was booked on. ${BOOKKEEPER}.`,
  'supplierCredit.taxAccountRetired': `The account the tax of that bill was booked on is switched off. ${BOOKKEEPER} to switch it on.`,
  'supplierCredit.taxTwoBills':
    'These goods were billed on two bills with sales tax. Enter one credit for each bill.',
  'supplierCredit.taxed':
    'The bill of these goods has sales tax and this credit has none. Use a credit with tax lines.',
  'supplierCredit.voidUnavailable':
    'This credit cannot be made void: it was made void already, or it was never booked for goods.',

  // ---- Costs and revenue over months ----------------------------------------
  'recognition.alreadyRecognized': 'That month is booked already.',
  'recognition.alreadyReversed': 'This was taken back already.',
  'recognition.costsBooked': `Months of the cost of this bill are in the books. Take them back first with ${buttonNamed('reverseRecognized')}, the latest first, then void the bill. ${whereButton('reverseRecognized')}`,
  'recognition.creditCurrency': `The credit note has another currency than its invoice. ${CREDIT}`,
  'recognition.creditExceedsInvoice': `Together the credits would be more than the invoice. ${CREDIT}`,
  'recognition.creditInvoiceNotIssued': `That invoice is not issued yet. Choose an issued one. ${CREDIT}`,
  'recognition.creditInvoiceVoided': `That invoice was made void. Choose another one. ${CREDIT}`,
  'recognition.creditOtherCompany': `That invoice belongs to another company. ${CREDIT}`,
  'recognition.creditOtherCustomer': `That invoice is for another customer. ${CREDIT}`,
  'recognition.creditStands':
    'A credit note shortened the months of this invoice. Void that credit note first.',
  'recognition.dateUnavailable': NO_CALENDAR,
  'recognition.earlierPeriodOpen':
    'An earlier month is not booked yet. Book the months in their order.',
  'recognition.earlyMonth':
    'A month can be booked from its last day. Wait for that day.',
  'recognition.endBeforeStart':
    'The last day of a line is not after its first day. Correct the days.',
  'recognition.futureDate':
    'That day is after today. Choose today or an earlier day.',
  'recognition.lineIncomplete':
    'A line that runs over several months needs its first day and its last day or number of months. Fill them in, or clear them all.',
  'recognition.lineRoleDeferred':
    'A line is booked straight on the account for money earned later. Choose the income it is for: the months take care of the rest.',
  'recognition.lineRoleNotIncome':
    'Only income can be spread over months here. Choose an income account for the line, or clear its days.',
  'recognition.notRecognized':
    'That month is not booked, so there is nothing to take back.',
  'recognition.periodsInvalid':
    'The number of months of a line must be a whole number from 1 to 120.',
  'recognition.reversalPeriodClosed':
    'The books are closed for the day that was booked on. Ask who may reopen them.',
  'recognition.reverseLaterRunFirst':
    'Later months are booked too. Take the latest back first.',
  'recognition.roleNotIncome':
    'Only an account for income or for costs can be spread over months. Choose another one.',
  'recognition.runUnavailable':
    'There is nothing booked month by month that could be taken back here.',

  // ---- The bank -------------------------------------------------------------
  'bank.depositTotalChanged':
    'The receipts that were chosen do not come to the total that was typed. Check the receipts and the total, then do it again.',
  'bank.outstandingChanged':
    'The number or the total of the outstanding items is not what stands there now. Leave both empty, read what the review shows, then confirm that.',
  'bank.accountNotBank': 'That account is no bank account. Choose one that is.',
  // ---- The account a line says (BILL-ACCOUNT-1), without the line at hand ----
  'openItemPost.lineAccountGoods': lineAccountSentence(
    'openItemPost.lineAccountGoods',
  )!,
  'openItemPost.lineAccountKind':
    'A line says an account of another kind than the line posts to. Choose another one on that line, then issue it again.',
  'openItemPost.lineRoleInvalid':
    'A line does not say what it is booked as, or says something this document may not be booked as. Choose it in “Posting role” on that line, or choose its account where the line has a field for one, then issue it again. Nothing was issued.',
  'openItemPost.lineAccountRole':
    'A line says an account of a kind this document does not post to. Choose another one on that line, then issue it again.',
  'openItemPost.lineAccountReserved':
    'A line says an account that is set aside for dealings with another company. Choose another one on that line, then issue it again.',
  'openItemPost.lineAccountRetired':
    'A line says an account that is switched off. Choose another one on that line, then issue it again.',
  'openItemPost.lineAccountUnknown':
    'A line says an account number that this company does not have. Choose another one on that line, then issue it again.',
  'recognition.accountRetired':
    'A month that is due goes to an account that is switched off. Switch it on again, then book the months.',
  'recognition.creditAccount':
    'A line of the credit note goes to another account than the months of its invoice. Choose the account of the months on that line.',
  'recognition.creditAccounts':
    'The lines of this invoice go to more than one account, so a credit note that names it cannot say whose income it takes back. Make the credit note without naming the invoice, or void the invoice and issue it again.',
  // BANK-LINES-1: lines and what brought them.
  'bank.accountHasNoLines':
    'An account can have statement lines if it is something the company has or owes, and no list of customers, suppliers or own companies keeps it. Choose another one.',
  'bank.accountTakesNoLines':
    'This account takes no statement lines. Say first that it does.',
  'bank.balancesRequired':
    'Lines that were read from a paper need both balances. Write them down.',
  'bank.importCameAgain':
    'A later statement brought lines that this one had changed or withdrawn, so they would stand twice. Take that one back first.',
  'bank.importOfReconciliation':
    'These lines were typed for a reconciliation. Discard that one, and they go with it.',
  'bank.importReplacedSince':
    'A later statement changed lines of this one. Take that one back first.',
  'bank.importTakenBack': 'This statement was taken back already.',
  'bank.importOfConnection':
    'A connection brought these lines, and would bring them again. End it first.',
  'bank.importConnectionFirst':
    'A connection changed lines of this one, or brought them again. End that connection first, then take back what it brought, and then this.',
  'bank.rowAnswer':
    'This is no answer for this row. Read it again, and answer once more.',
  'bank.dayClosed':
    'The days of this line are closed: they lie in a finished reconciliation, or in closed books.',
  'outside.ended': 'This connection was ended.',
  'outside.accountThereTaken':
    'This account already fills another account. End that connection first.',
  'outside.accountHereTaken':
    'Another connection fills this account in that currency. End that one first.',
  'outside.tooFarBack': 'The first day lies more than ten years back.',
  'outside.accountTakesNone':
    'This account takes no lines. Say first that it does.',
  'outside.askedJustNow':
    'It was asked in the last ten minutes. Try again in a little while.',
  'outside.keyNeeded':
    'The service does not take the key any more. Give a new one first.',
  'outside.noKeyLeft': 'No old key is left to be taken away.',
  'bank.lateLineRefused':
    'One of the ticked lines is not one that came late. Read the list again.',
  'bank.lateLines':
    'Lines of finished days came in later. Start from the lines, and tick which of them this statement shows.',
  'bank.lineBound':
    'A line that would change stands in a reconciliation, is matched, or something was made of it. Discard that one, undo the match, or undo what was made, first.',
  'bank.linesBound':
    'Lines of this statement stand in a reconciliation, are matched, or something was made of them. Discard that one, undo the matches, or undo what was made, first.',
  'bank.linesUnsure':
    'Some lines may be here already, and nobody can tell. Say which they are.',
  'bank.noLines': 'This file has no lines of a statement. Choose another one.',
  'bank.nothingNew': 'Every line of this file is here already.',
  'bank.notYourImport':
    'Somebody else brought this statement in. Your role takes back only its own.',
  'bank.accountRetired': `One of the accounts of this deposit is switched off. ${BOOKKEEPER} to switch it on.`,
  'bank.accountUnknown':
    'There is no account with that code in this company. Check the code.',
  'bank.amountInvalid':
    'An amount cannot be read, or has more decimals than its currency. Write it like 1200.50.',
  'bank.amountMismatch':
    'The entries and the line of the statement are not the same amount. Choose entries that add up to it.',
  'bank.asksAPerson':
    'Your company wants a person to say yes to this. Open the line and match it yourself.',
  'bank.currencyMismatch':
    'The entry is in another currency than this bank account. Choose another one.',
  'bank.depositBeforeReceipt':
    'The deposit is dated before some of its money came in. Date it that day or later.',
  'bank.comesWithPayout':
    'This payment came online. It is brought to the bank with the payout it comes in, under “Payouts”.',
  'bank.countsTwice':
    'The paper on this line is in the books too, so one purchase would count twice. Match the line with the entry of its paper, or take the paper off the line.',
  'bank.paperLineBooked':
    'This record is on a line of the bank that something else booked already, so it would count twice. Ask who matches the bank: they undo that match, or take the record off the line.',
  'bank.paperNotNow':
    'This line cannot take this paper now. Ask who matches the bank.',
  'bank.lineNotThere':
    'This line is not there any more, or it is not yours to see. Look again.',
  'bank.paperThere': 'This record is on that line already.',
  'bank.paperNotThere': 'This record is not on that line any more. Look again.',
  'bank.paperAsked':
    'This record was asked for from its line. Undo that on the list of what was made from rows.',
  'bank.holderUnavailable':
    'What this record says about the account changed. Look again, then say it again.',
  'bank.holderNamesNobody':
    'This record names nobody who can sign in. Name the person on it first.',
  'bank.accountHeld':
    'It is said already who holds this account from that very day. Take that back first, or choose another day.',
  'bank.depositExists': 'This deposit was recorded already.',
  'bank.depositReconciled':
    'This deposit is matched with a bank statement. Reopen that month of the bank first.',
  'bank.depositVoided': 'This deposit was made void already.',
  'bank.differenceWithoutMatch':
    'A difference is booked only together with its match. Nothing was booked. Look at the line again.',
  'bank.differenceNotZero':
    'The bank and the books still differ. Match the remaining lines, or book what is missing, until the difference is 0.00.',
  'bank.entryAfterPeriod':
    'That entry is later than the statement. Match it with a later one.',
  'bank.entryLeft':
    'Less than that is left of one of the entries. Look at what is left and choose again.',
  'bank.entryMatched': 'It is matched with the bank. Undo the match first.',
  'bank.entryFinished':
    'It is matched with a bank statement that is finished. Take it back on a later day than that statement ends, or reopen the statement first.',
  'bank.entryFinishedReopen':
    'It is matched with a bank statement that is finished, and it can only be taken back on its own day. Reopen the statement first.',
  'bank.lineMatched':
    'This line of the bank is matched, so it stays. Undo the match first.',
  'bank.lineBooked':
    'Something was made of this line of the bank. Undo that first, on the list of what was made.',
  'rowMake.taken': 'Somebody did this just now. Look again.',
  'rowMake.undone': 'This was undone already.',
  'rowMake.asksAPerson':
    'A person is asked for this one: the rule may not go by itself here. Nothing was done.',
  'rowMake.refused':
    'You need the right to make what this makes, and to do each step of it here.',
  'rowMake.notTakenBack':
    'What was made still stands, so its row is not let go. Nothing was changed.',
  'rowMake.kept':
    'What was made of a row stays written down as it was. It is undone, never changed or deleted.',
  'rowMake.notTied':
    'What was made does not stand with the line of the bank. Nothing was changed.',
  'bank.lineTaken': 'Somebody matched this line just now. Look again.',
  'bank.lineUnavailable':
    'That line of the bank is not there any more. Look again.',
  'bank.matchNotWhole':
    'A match has to account for the whole line. Choose what is still missing and match it again.',
  'bank.matchUnavailable': 'That match is not there. Look again.',
  'bank.matchUndone': 'That match was undone already.',
  'bank.partCrosses':
    'A line is matched only with entries of its own company, account and currency. Choose another entry.',
  'bank.partsDoNotAddUp':
    'What was chosen does not add up to the line, and the difference is more than your company allows.',
  'bank.differenceOneLine':
    'Only one line of a match can have a difference. Match the others by themselves.',
  'bank.differenceNeedsRight': `A difference is written into the books. ${BOOKKEEPER} to match this line.`,
  'bank.differenceAccount':
    'The account your company named for differences is not in use, or is no account for income or costs. Say another one in Customize.',
  'bank.entryAlreadyMatched':
    'That entry is matched already. Choose another one.',
  'bank.entryReversed':
    'That entry was taken back, so it matches nothing. Choose another one.',
  'bank.entryUnknown': 'That is no entry of this company. Check its number.',
  'bank.feeAccountRefused':
    'A bank fee is booked on an account for bank fees or other expenses. Choose such an account.',
  'bank.interestAccountRefused':
    'Interest is booked on an account for other income. Choose such an account.',
  'bank.laterReconciliationExists':
    'A later month of this bank account is started or completed. Reopen or discard that one first.',
  'bank.mixedCurrencies':
    'One deposit holds one currency. Make a deposit for each currency.',
  'bank.notMatched':
    'That line is not matched, so there is nothing to take off.',
  'bank.notUndepositedReceipt':
    'Some of this money does not wait for the bank any more. Read the list again and choose what is still there.',
  'bank.notYourMatch':
    'That line was matched by somebody else, or its fee or interest is in the books. Your role takes back only its own matches.',
  'bank.onePostedLinePerStep': 'Take back one booked line at a time.',
  'bank.openingMismatch':
    'The statement does not begin with the balance the last one ended with. Check its first balance, or enter the statement between them first.',
  'bank.outstandingConfirmationRequired':
    'Read what is still outstanding and confirm it, then complete the month.',
  'bank.outstandingRefused':
    'One of these entries is no older item that is still outstanding. Check the entry numbers.',
  'bank.periodInvalid':
    'The first and the last day of the statement cannot be read, or the last is before the first.',
  'bank.periodOverlaps':
    'These days are partly on an earlier statement. Begin the day after that one ended.',
  'bank.reasonRequired': 'Say why, in a few words.',
  'bank.receiptAlreadyDeposited':
    'Some of this money is in another deposit already. Read the list again.',
  'bank.receiptDeposited':
    'This money is in a bank deposit. Void the deposit first.',
  'bank.reconciliationAmbiguous':
    'More than one month of this bank account fits. Open the one you mean.',
  'bank.reconciliationExists': `This statement was entered already. ${BANK_AGAIN}`,
  'bank.reconciliationLocked': `This month of the bank is completed or was discarded. ${BANK_AGAIN}`,
  'bank.reconciliationNotCompleted': `This month of the bank is not completed. ${BANK_AGAIN}`,
  'bank.reconciliationNotOpen': `This month of the bank is not in progress. ${BANK_AGAIN}`,
  'bank.reconciliationOpen':
    'Another month of this bank account is still in progress. Complete or discard it first.',
  'bank.statementCsv':
    'The file of the statement cannot be read. It needs a day, a text and an amount on each line.',
  'bank.statementDoesNotAddUp':
    'The first balance and the lines do not add up to the last balance. Check whether a line is missing.',
  'bank.statementLineInvalid':
    'A line of the statement has no day within the statement, no text or no amount. Correct it.',
  'bank.statementLineMatched':
    'That line of the statement is matched already. Take the match off first.',
  'bank.statementLinesUnmatched':
    'Lines of the statement are not matched yet. Match them, or book what is missing.',
  'bank.voidBeforeDeposit':
    'The void is dated before the deposit. Date it that day or later.',

  // ---- Fixed assets ---------------------------------------------------------
  'fixedAsset.accountRefused':
    'That account cannot be used here. Check its kind, that it is active, and that it is no stock account and none for what customers or suppliers owe.',
  'fixedAsset.accountUnknown':
    'There is no account with that code in this company. Check the code.',
  'fixedAsset.accountsNotSet': 'Set the fixed asset accounts first.',
  'fixedAsset.alreadyRegistered': 'This asset is in the list already.',
  'fixedAsset.amountInvalid':
    'An amount cannot be read, or has more decimals than its currency.',
  'fixedAsset.assetUnknown':
    'There is no asset with that number in this company. Check the number.',
  'fixedAsset.costLineRefused':
    'No such line: type the number of the journal entry and of a debit line on a fixed asset account. A line of the balances that were brought in when the books started cannot be taken: what is worn already would be written off again.',
  'fixedAsset.costLineRegistered':
    'That line is in service as another asset already.',
  'fixedAsset.costReversalDue':
    'The purchase of this asset is to be reversed. Ask your bookkeeper to clear that reversal first.',
  'fixedAsset.depreciationLive':
    'This asset has depreciation in the books. Take its months back first, the latest first.',
  'fixedAsset.disposalDate':
    'Type a day from the day it went into service up to today.',
  'fixedAsset.disposed': 'This asset was sold or scrapped already.',
  'fixedAsset.fromStock':
    'This asset came out of stock. Press “Back into stock” on the unit.',
  'fixedAsset.fullyDepreciated': 'This asset is depreciated in full already.',
  'fixedAsset.futurePeriod':
    'That month has not begun yet. Choose an earlier one.',
  'fixedAsset.inServiceBeforeCost':
    'It went into service before it was bought. Choose the day it was bought or a later one.',
  'fixedAsset.inServiceClosed':
    'That month is closed, or before the books start. Choose a day in an open month, or ask who may reopen the books.',
  'fixedAsset.invalidDate': 'A day cannot be read. Write it as YYYY-MM-DD.',
  'fixedAsset.invalidDisposal':
    'Check the day, what was received, and the account it was received on.',
  'fixedAsset.invalidMonth': 'Type the month as YYYY-MM.',
  'fixedAsset.invalidTerms':
    'Fill in the name, the entry and line it was bought with, the day it went into service (YYYY-MM-DD) and its life in months.',
  'fixedAsset.journalReadDenied':
    'You need the right to read the journal to see what it was bought with. Ask who gives out roles.',
  'fixedAsset.laterPeriodPosted':
    'This asset is depreciated for that month or a later one. Take those months back first.',
  'fixedAsset.methodUnsupported':
    'This way of depreciation is not offered. Choose equal months.',
  'fixedAsset.halfBooked':
    'Whether the first financial year counts half is said before its first month is booked. Take the booked months back first, the latest first.',
  'fixedAsset.halfLife':
    'Half in the first financial year needs a life of 12 months or more. Use a longer life, or a way without it.',
  'fixedAsset.halfYear':
    'Its first financial year counts half and is not over in the books. Change it once that year is booked, or take its months back first.',
  'fixedAsset.rateNeeded':
    'This way of wear needs a rate. Type the percent a year, for example 30.',
  'fixedAsset.rateOutside':
    'The rate is a percent a year above 0 and up to 100, with at most four decimals.',
  'fixedAsset.rateUnasked':
    'This way of wear has no rate. Leave the percent empty.',
  'fixedAsset.wayUnknown': 'Choose from the list how it wears.',
  'fixedAsset.wearBooked':
    'A month is booked by the last change. Take the booked months back first, or choose a way again for the months to come.',
  'fixedAsset.wearNoChange':
    'Nothing was changed on this asset, so nothing can be taken back.',
  'fixedAsset.wearOf':
    'Choose an account, or type the number of one asset: one of the two.',
  'fixedAsset.wearSame':
    'It wears that way already. There is nothing to change.',
  'fixedAsset.notInService': 'This asset was not in service yet in that month.',
  'fixedAsset.notPosted':
    'That month is not booked for this asset, so there is nothing to take back.',
  'fixedAsset.nothingDue': 'No asset has depreciation to book for that month.',
  'fixedAsset.periodSkipped':
    'An earlier month of this asset is not booked yet. Book the months in their order.',
  'fixedAsset.proceedsAccount':
    'Type the account the money was received on when there is money, and leave it empty when there is none.',
  'fixedAsset.recordRegistered':
    'This record stands for another asset already.',
  'fixedAsset.sourceCapitalized':
    'A fixed asset in service was bought with this. Take that asset out of service first.',
  'fixedAsset.sourceDisposed':
    'A fixed asset was bought with this and has since been sold or scrapped, so its cost has left the books. Ask your bookkeeper to correct the rest.',
  'fixedAsset.withdrawn': 'This asset was taken out of service already.',

  // ---- Stock ----------------------------------------------------------------
  'stock.arrivalsHeld':
    'Goods on order are kept for other records, and this change would forget for whom. Settle those orders first, or leave that part in.',
  'stock.askedByKind':
    'A booking asks for things of this kind without saying which ones, and without this stock there would not be enough. Take less, or lower that booking first.',
  'stock.creditsWaiting':
    'Goods that went back still wait for a credit from the supplier, and this change would forget them. Enter those credits first.',
  'stock.heldByBooking':
    'This stock is booked, or is out with somebody on a booking. Return it or cancel its booking first.',
  'stock.heldByBookingAndOrders':
    'What would be left of this stock is booked or kept for an order. Take less, or let a booking or an order go first.',
  'stock.numberHeldByBooking':
    'This lot or serial number is booked, or is out on a booking. Take another one, or cancel that booking first.',
  'stock.partReturnsUsed':
    'Goods were put back in part, and this change could no longer read that. Leave that part in the application.',
  'stockAccounting.approvalRequired':
    'This needs your confirmation. Open the review again and confirm it.',
  'stockAccounting.beforeBooks':
    'That is before the day the books of this company start. Choose that day or a later one.',
  'stockAccounting.beforeFunding':
    'Earlier stock of these items was booked on a later day. Choose that day or a later one.',
  'stockAccounting.costChanged':
    'What the goods cost changed after it was confirmed. Look at the arrival again and confirm it again.',
  'stockAccounting.costHoldRefused':
    'Every line needs what one unit cost, all in one currency, before the goods come into the books.',
  'stockAccounting.costOrder':
    'A later movement of this item is in the books already. Choose a later day.',
  'stockAccounting.damagedReceipt':
    'What this arrival cost cannot be read any more, so it cannot be booked. Ask your bookkeeper to check it.',
  'stockAccounting.deliveredCost':
    'Goods that go straight to the customer leave at exactly what they came at. Read the arrival again and confirm it again.',
  'stockAccounting.heldInList':
    'The books cannot take these goods now: their month is closed, or an account for them is missing. Nothing was done. Ask your bookkeeper, then do it again.',
  'stockAccounting.heldReversal':
    'This arrival still waits for the books. Release it first, then take it back.',
  'stockAccounting.liveEntry':
    'The journal holds entries on the stock account that no document made. Ask your bookkeeper to clear them before stock is kept in the books.',
  'stockAccounting.negativePolicy':
    'A company that keeps its stock in the books cannot go below nothing on hand. Leave that switched on.',
  'stockAccounting.nonEmpty':
    'This company has stock movements already, so stock can no longer be set up this way. Ask your bookkeeper how to begin.',
  'stockAccounting.notHeld':
    'This arrival does not wait for the books, or was released already.',
  'stockAccounting.partialReversal':
    'An arrival is taken back whole, every line with its full quantity.',
  'stockAccounting.receiptInUse':
    'Some of these goods have left, or an entry of theirs still waits. Take those goods back or release that entry first.',
  'stockAccounting.releaseBeforeReceipt':
    'That is before the goods came in. Choose that day or a later one.',
  'stockAccounting.returnAccount': `An account this arrival was booked on is switched off. ${BOOKKEEPER} to switch it on.`,
  'stockAccounting.returnBeforeBooks':
    'These goods came in before stock was kept in the books, so they cannot go back here. Enter a count instead.',
  'stockAccounting.returnBilled':
    'The supplier has billed these goods already. Only goods that are received and not yet billed can go back here.',
  'stockAccounting.returnClosed':
    'The books are closed for that day. Choose a later day, or ask who may reopen them.',
  'stockAccounting.returnExceeds':
    'More goes back than this arrival still holds. Lower the quantity.',
  'stockAccounting.returnHeld':
    'This arrival still waits for the books. Release it before its goods go back.',
  'stockAccounting.returnOrderLine':
    'A line names another order line than its goods arrived for. Choose the order line of the arrival.',
  'stockAccounting.returnReview':
    'Something about these goods changed since you looked, for example the supplier billed them. Look at the document again.',
  'stockAccounting.returnValue':
    'Without these goods, what is left of an item would be worth less than nothing. Send back fewer, or ask your bookkeeper.',
  'stockAccounting.takeBackExceeds':
    'More is taken in again than still waits for a credit from the supplier. Lower the quantity.',
  'stockAccounting.takeBackUnbilled':
    'These goods went back before they were billed, so no credit waits for them. Enter them as a new arrival.',
  'stockAccounting.valuedRefused':
    'This company keeps its stock in the books, and this step does not book it. Use the button that takes or receives the goods.',
  'stockAccounting.voidValue':
    'Without this arrival, what is left of an item would be worth less than nothing. Take back the goods that left first.',
  'stockDifference.closed':
    'The books are closed for that day. Choose a later day, or ask who may reopen them.',
  'stockDifference.costInvalid':
    'What one unit costs cannot be read. Write it like 12.50.',
  'stockDifference.costKnown':
    'The books know what this item costs, so no cost is typed for it. Clear it.',
  'stockDifference.costNeeded':
    'Nobody knows yet what this item costs. Type what one unit costs.',
  'stockDifference.costRight':
    'A cost has to be typed here, and you may not see costs. Ask somebody who may. While no record type brings goods in at a cost, only the owner may, and after such a type was taken out only an owner who could read it.',
  'stockDifference.costUnknown':
    'What this item costs is not known, so the difference cannot be booked. Release the entries that still wait for it first.',
  'stockDifference.currencies':
    'These items are kept in different currencies. Count them on separate documents.',
  'stockDifference.leftSince':
    'Some of this stock left after it was counted. Count it again.',
  'stockDifference.manyAccounts': `More than one active account fits a stock difference. ${BOOKKEEPER} to leave only one switched on.`,
  'stockDifference.noAccount': `This company has no active account for stock differences. ${BOOKKEEPER} to add one.`,
  'stockDifference.notOpen':
    'Counting stock that is kept in the books is not switched on here. Ask whoever looks after the application.',
  'stockDifference.otherCurrency':
    'The cost is in another currency than this item is kept in. Type it in that currency.',
  'stockDifference.previewed':
    'This was only a look ahead. Nothing was booked.',
  'stockDifference.unread':
    'The figures of this difference were not shown before the yes. Look at them again, then confirm.',
  'stockLot.companyUnknown': 'Choose a company you may work in.',
  'stockLot.correctionReason': 'Say why the day of this lot changes.',
  'stockLot.dateInvalid': 'That is no day that exists. Write it as YYYY-MM-DD.',
  'stockLot.daysInvalid': 'Type the number of days as a whole number.',
  'stockLot.expired':
    'A lot is past its last day. Take another one, or say why it still goes out.',
  'stockLot.itemOff':
    'This item does not keep a last day for its lots. Switch that on for the item first.',
  'stockLot.kept':
    'What was recorded of a lot stays. Enter a correction instead.',
  'stockLot.notOpen':
    'Last days of lots are not switched on here. Ask whoever looks after the application.',
  'stockLot.ownerOnly': 'Only an owner can do this.',
  'stockLot.partInvalid':
    'Say which item the last days are for. The pick list is for the whole company.',
  'stockLot.quantityInvalid': 'The quantity has to be more than 0.',
  'stockLot.reasonRequired': 'Say why this lot still goes out.',
  'stockLot.refused':
    'A lot is past its last day, and this company does not let it go out. Take another one.',
  'stockLot.refusedHere':
    'This company does not let a lot go out after its last day. Take another one.',
  'stockOpening.costNeeded': 'Type what one unit of each item cost.',
  'stockOpening.day':
    'Opening stock is booked on the day before the books start. Use that day.',
  'stockOpening.followed':
    'An item moved after its opening stock was brought in, so that cannot be taken back. Count it again instead.',
  'stockOpening.manyAccounts': `More than one active account fits opening balances. ${BOOKKEEPER} to leave only one switched on.`,
  'stockOpening.moved':
    'An item has moved already, so it can no longer be brought in as opening stock. Count it with an ordinary count.',
  'stockOpening.noAccount': `This company has no active account for opening balances. ${BOOKKEEPER} to add one.`,
  'stockOpening.notOpen':
    'Bringing in opening stock is not switched on here. Ask whoever looks after the application.',
  'stockOpening.notReached':
    'Opening stock is booked on the day before your books start, and that day is not over yet.',
  'stockOpening.onlyAdds':
    'Opening stock can only add. Leave out what is not there.',
  'stockOpening.previewed': 'This was only a look ahead. Nothing was booked.',
  'stockOpening.sealed': 'The start of the books is closed for opening stock.',
  'stockReason.companyUnknown': 'Choose one of your own active companies.',
  'stockReason.noStock':
    'This company cannot keep stock yet. Its stock has to be set up first.',
  'stockReason.notOpen':
    'A reason without the words is not open here yet. Ask whoever set this system up.',
  'stockReason.ownerOnly':
    'Only the owner says whether a company asks why stock is corrected.',
  'stockSetup.accountChanged':
    'An account you confirmed was renamed or changed since. Look at the accounts again, then confirm.',
  'stockSetup.accountKind':
    'One of these accounts is switched off or of another kind than it is needed for. Choose another one.',
  'stockSetup.alreadyChosen':
    'The stock accounts of this company are chosen and stay. Only what is missing can be added.',
  'stockSetup.alreadySetUp':
    'Stock is set up for this company already. There is nothing to add.',
  'stockSetup.costNotUsed':
    'The application has no step that takes goods out of stock, so no account for their cost is needed. Leave it empty.',
  'stockSetup.notConfirmed': 'Look at the accounts and confirm them first.',
  'stockSetup.notNeeded': 'There is nothing to set up here.',
  'stockSetup.openingNotOpen':
    'Bringing in opening stock is not switched on here, so the accounts cannot be chosen before a stock action is live. Ask whoever looks after the application.',
  'stockSetup.permanenceNotConfirmed':
    'This cannot be undone later. Confirm that you know that first.',
  'stockSetup.personOnly': 'Only a person can set up stock in the books.',
  'stockSetup.reviewRefused':
    'The accounts could not be looked at. Check that each one is there and active, then try again.',
  'stockTransfer.closed':
    'The books are closed for that day. Choose a later day, or ask who may reopen them.',
  'stockTransfer.notOpen':
    'Moving stock that is kept in the books between places is not switched on here. Ask whoever looks after the application.',
  'stockFinish.oneLine':
    'Finished goods go into stock as one item on one line. Take the other lines off.',
  'custody.beforeIssue':
    'That is before these goods left. Choose that time or a later one.',
  'custody.exceedsIssue': 'More comes back than is out. Lower the quantity.',
  'custody.invalidQuantity': 'The quantity has to be a number above 0.',
  'inventory.documentApprovalRequired':
    'This needs your confirmation. Open the review again and confirm it.',
  'inventory.documentCostOrder':
    'Stock of an item on it moved at a later time already, and its cost is fixed. Give a later day and time.',
  'inventory.returnExceedsIssue':
    'More is put back than went out. Lower the quantity.',
  'inventory.returnMismatch':
    'What is put back is not what went out: another item, place or unit. Put it back from the slip it left with.',
  'pickList.notAdded': 'The pick list is not part of this application yet.',

  // ---- Bookings -------------------------------------------------------------
  'booking.activeAllocation':
    'Something is still booked by this record, or it is booked itself. Finish or cancel the booking first.',
  'booking.approvalSpent':
    'This confirmation was used already. Open the record to see its booking before you confirm again.',
  'booking.availabilityLimit':
    'There are too many bookings in that time to show them all. Choose fewer days.',
  'booking.beforeBooksStart':
    'That is before the day the books of this company start, so its stock cannot move then. Choose a later time.',
  'booking.classMemberActive':
    'It belongs to a kind that is booked by number. Take it out of that kind first.',
  'booking.classMemberAssigned':
    'It is booked or out right now. Return it or cancel that booking first.',
  'booking.classPartialReturn':
    'What was asked for by kind comes back all together. Return the full number.',
  'booking.classPlacesAssigned':
    'More are given out by name already than you ask for now. Take some of them off first.',
  'booking.classUnitNotAssigned':
    'That one is not given to this booking. Read the record again.',
  'booking.closed':
    'This booking was closed already, or its hold ran out. Hold it again.',
  'booking.invalidQuantity': 'The number has to be a whole number above 0.',
  'booking.kindHasThings':
    'Things still belong to this kind. Move them to another kind first.',
  'booking.reasonRequired': 'Say why, in a few words.',
  'booking.stockUnitsOut':
    'Units that left as stock are still out, and this change would forget their stock. Return them first.',
  'booking.unitOutage':
    'It is out, booked, or marked as not usable for part of that time. Choose another time, or another one.',
  'booking.usageLimit':
    'There are too many bookings on this record to show them all. Open them from their own list.',

  // ---- Billing what was used ------------------------------------------------
  'billing.checkpointRequiresCutoverEvidence':
    'It is not recorded up to when this was billed before it came into this application. Enter that first.',
  'billing.coverageUnknown':
    'An earlier draft or invoice was made with a price rule that is gone, so it cannot be told what is billed already. Issue or remove that draft, or put the earlier price rule back.',
  'billing.customerChanged':
    'This was billed to another customer before. Void those invoices first, or put the customer back.',
  'billing.endNotAgreed':
    'The record has no agreed end. Fill it in, then bill again.',
  'billing.startNotAgreed':
    'What was booked was lost before the agreed start, so there is nothing to bill.',
  'billing.agreedEndDiffersFromBooking':
    'The agreed end of the record and of its booking are not the same. Correct one of them first.',
  'billing.invalidServicePeriod':
    'The start and the end to bill do not fit together. Check both on the record.',
  'billing.lineTaxCodeMissing':
    'The price rule has no tax code for a line. Choose one where the prices are kept.',
  'billing.movedAcrossPrices':
    'With the new start, days that were billed at different prices fall into one period. Void the invoices of those days first, or bill the difference by hand.',
  'billing.movedBeforePrices':
    'The new start is before the first price. Add a price for those days, or choose a later start.',
  'billing.negativeDifference':
    'A meter shows less than the last time it was billed. Correct the reading.',
  'billing.neverHandedOver':
    'It was never handed over, so there is nothing to bill.',
  'billing.pauseNeedsReadings':
    'There is no meter reading for the time it was down. Enter one from the start and the end of that time.',
  'billing.pendingReadings':
    'A meter reading is missing. Enter it, then bill again.',
  'billing.possessionBeforeStart':
    'It was handed over before the record starts. Put the start of the record right first.',
  'billing.pricedItemMissing':
    'The record has nothing booked that has a price. Book it, or bill by hand.',
  'billing.quantityAdded':
    'Units were added under a price that counts from the first day. Bill the added ones on a record of their own.',
  'billing.returnedBeforeStart':
    'It came back before the record starts. Put the dates right first.',
  'billing.rhythmUnclear':
    'The record does not say clearly how often it is billed. Fill that in.',
  'billing.sourceChanged':
    'What is to be billed changed at this moment. Bill again.',
  SOURCE_LIST_CHANGED:
    'The application was changed while this list was read. Open the page again.',
  // Its own words stand in its place wherever it gives them.
  SOURCE_LIST_REFUSED:
    'Something this list is worked out from has to be put right first.',
  SOURCE_LIST_TOO_MANY:
    'There is too much to work this list out at once, so nothing is shown. Open the list of the records instead.',
  BILLING_PRICE_ALREADY_BILLED:
    'Days from that date on are billed already, so a new price cannot begin there. Choose a later day.',
  BILLING_PRICED_ITEM_INVALID:
    'What the price is chosen by cannot be read on the record. Fill it in.',
  BILLING_RHYTHM_UNREADABLE:
    'The record that says how often it is billed is archived, or cannot be read. Choose another one.',
  BILLING_TERMS_INVALID:
    'The price that was confirmed is not the one that is stored. Look at it again, then publish it.',
  BILLING_TERMS_PRICED_BY:
    'This price is chosen by what is booked. Open the price on that record.',
  BILLING_UNITS_INVALID:
    'There are too many records to work out at once. Choose fewer.',
  RECEIPT_ISSUE_BOOKS_UNAVAILABLE:
    'The books of this company have not started, or are closed for that day. Choose another date.',
  RECEIPT_ISSUE_EXACT_REQUIRED:
    'What the goods came in at is not known to the cent. Ask your bookkeeper to check the arrival.',
  RECEIPT_ISSUE_HELD:
    'The arrival of these goods still waits for the books. Release it first, then issue the bill.',
  RECEIPT_ISSUE_REVIEW_REQUIRED:
    'Look at the bill again and confirm it, then it is issued.',
  ALREADY_REVERSED: 'This was taken back already.',
  EXACT_REQUIRED:
    'What the goods came in at is not known to the cent. Ask your bookkeeper to check the arrival.',
  MATCH_ACCOUNT_MISMATCH:
    'A line of the bill is on another account than its goods. Clear the account of that line.',
  MATCH_AMOUNT_MISMATCH:
    'The amount of a line is not its quantity times its price. Correct it.',
  MATCH_CURRENCY_MISMATCH:
    'The bill, the order and the arrival are not all in one currency. Correct the currency.',
  MATCH_DRAFT_REQUIRED:
    'Only a draft can be compared. This bill is no draft any more.',
  MATCH_PRODUCT_MISMATCH:
    'A line bills another item than arrived. Choose the right arrival or item.',
  MATCH_QUANTITY_OVER_CAP:
    'A line bills more than arrived and is not billed yet. Lower its quantity.',
  MATCH_RECEIPT_SOURCE_MISMATCH:
    'A line names an arrival of another order. Choose the right one.',
  MATCH_REFERENCE_REQUIRED:
    'A line does not say which order or arrival it bills. Choose it.',
  MATCH_SOURCE_REQUIRED:
    'A line does not say which order or arrival it bills. Choose it.',
  MATCH_UNIT_MISMATCH:
    'A line has another unit than its order or arrival. Use the same unit.',

  // ---- Records --------------------------------------------------------------
  'upgrade.answersClosed':
    'What a new version of the application asks cannot be answered here yet. Your current version keeps working, and you can go on changing it.',
  'release.underWay':
    'Something is under way that nobody could end any more in that design: somebody is on the clock, or a booking is out or still to come. End it first.',
  MODULE_ARCHIVE_RESTRICTED:
    'Other records still name this one. Archive those first, or leave this one as it is.',
  MODULE_CHANGE_APPROVAL_ALREADY_PENDING:
    'A change of this record already waits for a decision. Decide that one first.',
  MODULE_CHANGE_APPROVAL_APPLY_REQUIRED:
    'A proposed change is approved by applying it. Use the button that applies it.',
  MODULE_CHANGE_APPROVAL_NOT_NEEDED:
    'This change needs no approval now. Make it directly.',
  MODULE_DERIVED_PRICING_INVALID:
    'The price of a line cannot be worked out. Check its quantity, its price and its discount.',
  MODULE_DERIVED_VALUE_OVERFLOW:
    'A worked out amount is too large for its field. Check the numbers for a digit too many.',
  MODULE_DERIVED_VALUE_ZONE_MISMATCH:
    'Two times were taken in different time zones, so the days between them cannot be counted. Enter both again.',
  MODULE_DOCUMENT_SEQUENCE_EXHAUSTED:
    'The next number no longer fits its field. Ask whoever may change the application to make the numbers longer.',
  MODULE_FIELD_VALUE_INVALID:
    'A field has a value it cannot take. Check what you typed or chose.',
  MODULE_FIELD_VALUE_NOT_ALLOWED:
    'A field has a value it cannot take. Choose one of those that are offered.',
  MODULE_LEGAL_ENTITY_CREATE_INACTIVE:
    'This company is not active, so nothing new can be entered in it. Choose another company.',
  MODULE_LINE_MAXIMUM_EXCEEDED:
    'The record has more lines than it can hold. Put the rest on another record.',
  DOCGEN_SECOND_TOTAL:
    'This record has an agreed total already, and a bill can follow one only. Take the other one off first, or mark this line as an extra.',
  MODULE_LINK_SET_DOOR:
    'A link of a saved record is changed only on the page of the record, where you read what changes with it. Open the record and change it there.',
  MODULE_LINK_SET_PLACE_LOST:
    'This was reported lost, so it lies nowhere and its place cannot change. Take that report back where it was made, then change the place.',
  MODULE_LINK_SET_RESTS:
    'Something was done for this record already that goes by this link. Open the record to read what it is, and take that back first.',
  MODULE_LOGIC_GUARD_REFUSED:
    'A rule of this application does not allow this now. Look at the record again, or ask who set the rule.',
  MODULE_LOGIC_RING_REFUSED:
    'A program of your company did not allow this, or did not do what it states. Nothing was saved. Ask whoever manages Customize to look at it.',
  MODULE_MERGE_REFUSED:
    'These two records cannot be merged as they are. Open the preview again: it says why.',
  MODULE_MOVE_APPROVAL_ALREADY_REQUESTED:
    'This version of the record already waits for a decision, or is approved.',
  MODULE_MOVE_APPROVAL_NOT_DECLARED:
    'This action needs no approval. Do it directly.',
  MODULE_OPERATION_PRECONDITION_REFUSED:
    'This cannot be done at the stage the record is in now. Open it again to see how it stands.',
  MODULE_POSTED_AMOUNT_FROZEN:
    'This document is issued or posted, so its amounts stay. Void it or reverse it first.',
  MODULE_RELATION_VIOLATION:
    'A record that is named here is archived, or cannot be used here. Choose another one.',
  MODULE_REQUIRED_FIELD_CLEAR_FORBIDDEN:
    'A field that has to be filled was emptied. Fill it in.',
  MODULE_REQUIRED_FIELD_EMPTIED:
    'A field that has to be filled would be left empty by this. Nothing was changed.',
  MODULE_REQUIRED_FIELD_MISSING:
    'A field that has to be filled is empty. Fill it in, then save again.',
  MODULE_REQUIRED_RELATION_MISSING:
    'A record that has to be chosen is missing. Choose it, then save again.',
  MODULE_RESOLUTION_HEADER_LOCKED:
    'This field is fixed while the document has lines. Take the lines off first.',
  MODULE_RESOLVED_OVERRIDE_DENIED:
    'You may not change a value that is filled in by itself. Clear what you typed, or ask who gives out roles.',
  MODULE_RESOLVED_VALUE_UNAVAILABLE:
    'A value that is filled in by itself was not found. Choose another customer or item, or type the value.',
  MODULE_ROLLUP_VALUE_OVERFLOW:
    'A total is too large for its field. Check the lines for a digit too many.',
  MODULE_TRANSITION_GUARD_REFUSED:
    'A rule of this application does not allow this now. Look at the record again, or ask who set the rule.',
  MODULE_UNIQUE_VIOLATION:
    'Another record already has this value, and it can be used only once. Type another one, or open that record.',
  MODULE_VALIDATION_OPERAND_UNREADABLE:
    'A rule of this record reads something you may not see. Ask somebody who may see it.',
  DATE_TIME_CALENDAR_REQUIRED: NO_CALENDAR,
  DATE_TIME_COMPANY_REQUIRED: 'Choose the company first, then the time.',
  DATE_TIME_ZONE_INVALID:
    'A time was sent in another time zone than this company’s. Enter it again.',
  UNIT_CODE_RESERVED: 'This name of a unit is taken. Choose another one.',
  UNIT_CONVERSION_AMBIGUOUS:
    'Two rules say differently how these units convert. Ask whoever keeps the units to leave one.',
  UNIT_CONVERSION_UNAVAILABLE:
    'Nobody has said how this unit converts to the unit of the item. Use the unit of the item, or add the conversion.',
  UNIT_ENTRY_GROUP_INVALID: 'Fill in both the quantity and its unit.',
  'docgen.alreadyRaised':
    'A record was made from this already. Open it instead of making a second one.',
  'lineFill.missingOperand':
    'A quantity needed to fill in the lines is missing.',
  'lineFill.nonpositiveBatch':
    'The number the template is made for has to be more than 0.',
  'lineFill.roundsToZero':
    'A quantity would round to 0. Make more, or add the line by hand.',
  'lineFill.targetNotEmpty':
    'The record has lines already. Take them off first, or add the others by hand.',
  'link.duplicateExternal':
    'This record is linked with another one of the connected system. Take that link off first.',
  'merge.agreedPrices': 'Agreed prices stand on it. End or move them first.',
  'merge.connection':
    'A connected system keeps this record up to date. Disconnect it there first.',
  'merge.contactAccount':
    'This contact has a customer sign-in, and a sign-in cannot move to another contact.',
  'merge.fixedAsset':
    'A fixed asset stands for it. Take that asset out of service first.',
  'merge.held': 'It is held for another record. Let it go there first.',
  'merge.namedLive':
    'Something that is still open names it. Finish or cancel that first.',
  'merge.runningClock': 'Somebody is clocked in on it. Clock out first.',
  'merge.staffLink':
    'The sign-in of a colleague is linked to it. Take that link off on the Staff page first.',
  'recordHold.noExchange':
    'What was exchanged here cannot be exchanged back any more, because more was done since. Return it and book the other one.',
  'template.answerRequired': 'Answer every question first.',
  'template.assignmentRequired': 'Choose the template first.',
  STRUCTURE_BATCH: 'The number to make has to be more than 0.',
  STRUCTURE_CYCLE:
    'Something in this list of parts contains itself. Take that line off.',
  STRUCTURE_QUANTITY: 'A line of the list of parts needs a quantity above 0.',
  STRUCTURE_TOO_DEEP:
    'This list of parts has too many levels. Make a part of it on its own.',
  STRUCTURE_TOO_LARGE:
    'This list of parts has too many lines. Make a part of it on its own.',
  LOGIC_BLOCK_LIMIT_EXCEEDED:
    'A calculation of this application took too long and was stopped. Try again, and tell whoever may change the application if it goes on.',
  LOGIC_BLOCK_NO_ROOM:
    'Programs of a company cannot run right now. Nothing was changed. Try again in a moment.',
  WORKFLOW_APPROVAL_LAPSED:
    'The approval of this step no longer stands. Ask for it again.',
  'workflow.changedMeanwhile':
    'What the workflow asks for has changed since you read it. Nothing was done. Read it again.',
  'workflow.nothingDone':
    'The step the workflow asked for was not done, so your yes was not kept. Read it again.',
  'workflow.oneYesOnePress':
    'One yes answers one question of a workflow. Answer the others one by one.',
  'workflow.otherPress':
    'What was done is not what the workflow asked for, so nothing was kept. Read it again.',

  // ---- Orders, arrivals, deliveries -----------------------------------------
  FULFILLMENT_CUSTOMER_INELIGIBLE:
    'The customer of this order is archived or not active. Restore it first, or choose another one.',
  FULFILLMENT_ORDER_NOT_RELEASED:
    'This order is not released, so nothing can leave for it. Release it first.',
  FULFILLMENT_QUANTITY_OUT_OF_BOUNDS:
    'That is more than the order line still has open, or another item or unit. Correct the quantity.',
  FULFILLMENT_RESERVATION_SHORTAGE:
    'There is not enough free stock at this place. Take less, or choose another place.',
  FULFILLMENT_RESERVATION_STATE_CONFLICT:
    'What was kept for this order changed meanwhile. Open the order again.',
  INVENTORY_ADJUSTMENT_REASON_REQUIRED:
    'Say why the stock is corrected: press Edit and choose a Reason. If this company asks for it, write in Narrative what happened as well. Then post it again.',
  INVENTORY_BACKDATE_LIMIT_EXCEEDED:
    'That is longer ago than stock may still be entered. Choose a later day.',
  INVENTORY_BASE_UNIT_IMMUTABLE:
    'Stock of this item has moved, so its unit can no longer change. Make a new item with the other unit.',
  INVENTORY_COUNT_COMPENSATION_CONFLICT:
    'A correction belongs to one posted count at the same place. Choose that count.',
  INVENTORY_COUNT_EXPECTED_STALE:
    'Stock moved here since it was counted. Count again.',
  INVENTORY_COUNT_REASON_REQUIRED:
    'Say why the count differs: choose a Reason, and write in Narrative what happened.',
  INVENTORY_COUNTED_LATER:
    'A later count of the same stock is posted already. Put this one away; if something is still wrong, count again.',
  INVENTORY_DOCUMENT_APPROVAL_REQUIRED:
    'This needs the yes of a person. Open the review and confirm it.',
  INVENTORY_DOCUMENT_COST_CURRENCY:
    'The currency of the cost is not known. Use its three capital letters, for example CAD.',
  INVENTORY_DOCUMENT_REVIEW_CHANGED:
    'The document changed after you looked at it. Look at it again, then confirm.',
  INVENTORY_FOLLOWED_LATER:
    'This company follows the item in another way since a later day. Date it that day or later.',
  INVENTORY_FORWARD_DATE_REFUSED:
    'That day has not come yet. Choose today or an earlier day.',
  INVENTORY_ITEM_INACTIVE:
    'An item is archived. Restore it first, or choose another one.',
  INVENTORY_ITEM_UNIT_MISMATCH:
    'A line is not in the unit its item is kept in. Use that unit.',
  INVENTORY_LEGAL_ENTITY_INACTIVE:
    'This company is not active, so its stock cannot move. Choose another company.',
  INVENTORY_LOCATION_INACTIVE:
    'A place is archived. Restore it first, or choose another one.',
  INVENTORY_MERGE_COST_UNKNOWN:
    'What this stock is worth is not known exactly, so it cannot move to the other item. Release the entries that still wait for it first.',
  INVENTORY_MERGE_CURRENCY:
    'The stock of these two items was bought in different currencies, so they cannot become one.',
  INVENTORY_PERIOD_CLOSED:
    'Stock is closed for that day. Choose a later one, or ask whoever closes stock periods to open it.',
  INVENTORY_POSTING_CONFIGURATION_INVALID:
    'Stock is not set up completely for this company. Ask whoever looks after the application.',
  INVENTORY_POSTING_CONFIGURATION_UNDECLARED:
    'Stock is not set up for this company yet. Ask whoever looks after the application.',
  INVENTORY_RECORDED_AT_REGRESSION:
    'Stock moved here at almost the same moment. Try it again.',
  INVENTORY_STOCK_ACCOUNTING_REFUSED:
    'The books do not take this stock movement. Check that the books are open for that day and that every item has a cost.',
  INVENTORY_STOCK_NEGATIVE:
    'There would be less than nothing left in stock. Take less, or enter what arrived first.',
  INVENTORY_TRACKING_NUMBER_INVALID:
    'A lot or serial number has 1 to 80 characters that can be seen. Correct it.',
  INVENTORY_TRACKING_NUMBER_NOT_THE_SAME:
    'Another lot or serial number is kept for this line. Take that one, or change what is kept first.',
  INVENTORY_TRACKING_NUMBER_NOT_TRACKED:
    'This item is not followed by lot or serial number. Clear the number.',
  INVENTORY_TRACKING_NUMBER_REQUIRED:
    'This item is followed by lot or serial number. Fill it in.',
  INVENTORY_TRACKING_SWITCH_OFF:
    'Lot and serial numbers are switched off for this company. Clear the number, or switch them on first.',
  INVENTORY_TRACKING_UNIT_DUPLICATE:
    'That serial number is in stock already. Check the number.',
  INVENTORY_TRACKING_UNIT_QUANTITY:
    'A serial number stands for exactly one. Give every one its own line.',
  PAYABLES_ORDER_BILLED:
    'A bill stands for this order, so it cannot be cancelled. Void the bill first.',
  PROGRESS_FLOOR_BELOW_CONSUMED:
    'More of this line is delivered or billed already than would be left. Keep at least that quantity.',
  PROGRESS_LINES_REQUIRED:
    'Nothing on it names the line it comes from. Choose that line first.',
  PROGRESS_QUANTITY_INVALID: 'The quantity has to be more than 0.',
  PROGRESS_SOURCE_FLOOR:
    'Something was delivered or billed for this line already, so it cannot be taken away or be made smaller than that.',
  PROGRESS_UNIT_MISMATCH:
    'A line has another unit than the one it comes from. Use the same unit.',
  RECEIPT_CORRECTION_INVALID:
    'A correction belongs to a posted arrival of this order. Choose that arrival.',
  RECEIPT_COST_REQUIRED:
    'Type what one unit cost and the currency, or say that the cost is not known.',
  RECEIPT_FORWARD_DATE_REFUSED:
    'Goods cannot arrive after today. Choose today or an earlier day.',
  RECEIPT_ORDER_NOT_RELEASED:
    'This order is not open for arrivals. Release it, or reopen it, first.',
  RECEIPT_QUANTITY_OUT_OF_BOUNDS:
    'Then more would have arrived than was ordered, or less than nothing. Correct the quantity.',
  SUPPLIER_RETURN_ALREADY_BILLED:
    'The supplier has billed these goods already. Only goods that are received and not yet billed can go back here.',
  SUPPLIER_RETURN_INVALID:
    'What goes back needs its quantity and the arrival it came with. Fill in both.',
  COST_CURRENCY_UNKNOWN:
    'The currency of the cost is not known. Use its three capital letters, for example CAD.',
  COST_POOL_INSUFFICIENT:
    'There is less of an item in the books than leaves. Take less, or enter what arrived first.',
  COST_QUANTITY_INVALID: 'The quantity has to be more than 0.',
  COST_UNIT_COST_NEGATIVE: 'What one unit costs cannot be below 0. Correct it.',
  DOCUMENT_TOLERANCE_INVALID:
    'The limits cannot be read. Type each one as a number of 0 or more.',
  STOCK_TRACKING_BUSY:
    'Somebody is saving right now, so nothing was turned on. Press it again.',
  STOCK_TRACKING_CONFIRMATION_REQUIRED:
    'Lot and serial numbers cannot be switched off again. Confirm that you know that first.',
  STOCK_TRACKING_SWITCH_ONE_WAY:
    'Lot and serial numbers cannot be switched off once they are on.',

  // ---- Paying online ---------------------------------------------------------
  // Where the name of the part is known, the press says it (`part-press.ts`).
  'part.away':
    'This belongs to a part of the program that this company does not have.',
  'part.ending':
    'This part is ending here: nothing new begins. What is open can still be finished.',
  'part.busy':
    'Somebody is saving something right now, so nothing was changed. Press again in a moment.',
  'part.changeAltered':
    'The change no longer matches what was approved. Review it again before turning it on.',
  'part.invalid':
    'This choice does not fit the part. Open the part again and choose where to begin or end it.',
  'part.notByCompany':
    'This part applies to all companies together. Remove the company choices and review the change again.',
  'part.notInTheSwitch':
    'The part must change when the new version goes live. Open the approved version and turn it on there.',
  'part.notInTheWrite':
    'Save how the item is followed together with the item. Open the item and save it again.',
  'part.reviewChanged':
    'What is open in your companies changed since this was reviewed. Review the change again, then turn it on.',
  'part.requiresReadCommitted':
    'The latest changes to this part could not be checked. Open the part again before saving.',
  'part.thingUnknown':
    'The item could not be found. Choose an item you can open in this company.',
  'part.thingsUnreadable':
    'Check whether each part is for everyone, one company or one item, then review the change again.',
  'part.companiesNotSaid':
    'All your companies have this part now. Say which of them keep it, and make the change again.',
  'part.companyHasNot':
    'This company does not have the part. Begin the part for the company first.',
  'part.companyUnknown': 'Choose a company you may work in.',
  'part.dayNotToday':
    'A part begins or ends on the day itself. Leave the day out, and do it on that day.',
  'part.denied': 'Only an owner can do this.',
  'part.followedOtherwise':
    'An item is followed in a way that this version would lose, by batch or by its serial number. Nothing went live. Add the part for that way as well, then turn it on again.',
  'part.kept':
    'What was written down about a part stays. Begin or end the part instead.',
  'part.momentAhead':
    'The last movement of this item is dated in the future. Check the date and time of it first.',
  'part.notLive':
    'The application is not running here yet. Try again when it is.',
  'part.notThere': 'This part has ended here already, or it was never begun.',
  'part.oneAnswer':
    'This item is followed in another way here. End that first, then begin the new way.',
  'part.thereAlready': 'This part is there already.',
  'part.thingHasMoved':
    'How this item is followed began on a day, so it cannot be changed by an edit. An owner ends it on the page of the parts.',
  'part.unknown': 'There is no such part that one company can have by itself.',
  'part.unknownSource':
    'What is still open in this part cannot be counted yet, so the part cannot be changed for one company. Nothing was changed.',
  'pay.answer':
    'The payment service answered something that does not belong to what was asked. Nothing was changed; it is asked again.',
  'pay.bookFirst':
    'This payment is not booked yet. Book it first, then take back what came back.',
  'pay.bookedAlready': 'This payment is booked already.',
  'pay.bookedOtherwise':
    'What was to be booked is not what the payment service confirmed. Nothing was booked.',
  'pay.broughtAlready': 'This payout was brought to the bank already.',
  'pay.changed':
    'This paper changed since you looked at it. Open it again and ask once more.',
  'pay.connection':
    'This account with the payment service does not take payments in this currency, or is not switched on. Choose another one.',
  'pay.connectionInput':
    'A connection that takes payments needs its account there and at least one currency. Fill in both.',
  'pay.connectionStands':
    'The account and the currencies of a connection do not change once an owner said yes to it. Make a new connection.',
  'pay.message':
    'This message of the payment service cannot be read. Nothing was kept of it.',
  'pay.more':
    'That is more than is left to ask for. What was asked for already counts until its page is closed. Ask for less.',
  'pay.notConfirmed':
    'The payment service has not confirmed this payment yet. It is asked again by itself.',
  'pay.nothingBack':
    'Nothing of this payment went back that is not taken back already.',
  'pay.otherAccount':
    'This is of another account than this connection, so it is not booked here.',
  'pay.partNotBooked':
    'A payment in this payout is not booked yet. Book it first.',
  'pay.partNotTakenBack':
    'Money that went back is in this payout and is not taken back in the books yet. Do that first.',
  'pay.payoutDiffers':
    'What the payment service says of this payout and what stands in the books do not agree. Its row says why, and what to do.',
  'pay.payoutBefore':
    'This payout holds money from before this company connected the account, so it is not brought here. Its row says what to do.',
  'pay.payoutOnlyCosts':
    'This payout holds no payment, only what the payment service charged. Post its line of the bank as a cost.',
  'pay.payoutNotSent': 'The payment service has not sent this payout yet.',
  'pay.pagesOpen':
    'Pages of this connection can still take money. They are being closed; it ends when the last one is.',
  'pay.payoutsToCome':
    'Money that this connection took is not paid out yet. End it, and it is over by itself after the last payout.',
  'pay.requestConflict':
    'This form was used for another request already. Open the paper again and ask once more.',
  'pay.rowsStand':
    'What was asked for and what the payment service confirmed stays as it is.',
  'pay.ticketGone':
    'This question to the payment service was answered already, or took too long. It is asked again by itself.',
  'pay.trial': 'This is a trial: no money came.',
  'pay.unavailable':
    'You may not do this for payments of this company. Ask an owner.',
  'pay.until':
    'The last day to pay has to be today or later, and within a year. Choose another day.',
  'pay.wentBack':
    'All of this went back to the payer, and it is taken back in the books.',

  // ---- Settings, sign-in, connections, scheduled work ------------------------
  'calendar.changeNotFutureDayStart':
    'A change of the calendar begins at the start of a day that is still to come. Choose tomorrow or later.',
  'calendar.changedSince':
    'The time zone or the start of the day was changed since you looked. Look at it again.',
  'calendar.companyOwn':
    'This company has a time zone and a day of its own, so it cannot be set here.',
  'calendar.dayNotOffered':
    'That day has begun, or is too near or too far. Choose the day again.',
  'calendar.formOther':
    'This form was sent before with something else in it. Open it again.',
  'calendar.overrideBackdated':
    'This company has stock or other work in that time already, so its calendar cannot begin there. Choose a later day.',
  'calendar.sameAsBefore':
    'This is how it is already. Choose another time zone or another hour.',
  'calendar.sharedPlace':
    'This business has more than one place to work in, and they share one time zone. It cannot be set here.',
  'calendar.timeZoneUnknown':
    'This time zone is not known. Choose one from the list.',
  'calendar.tooFarAtOnce':
    'This moves the clock by a whole day at once, so a day would be left out or come back. Change the time zone first, and the hour of the day from a later day on.',
  'calendar.undeclared': NO_CALENDAR,
  INVENTORY_TENANT_CALENDAR_UNDECLARED: NO_CALENDAR,
  'calendar.versionOutOfOrder':
    'A later change of this calendar stands already. Choose a day after it.',
  'companySetup.notLive':
    'No version of the application is live, so no company can be made. Tell whoever looks after the application.',
  'companySetup.notThisWrite':
    'Only the save that makes a company, or brings it back, prepares its stock. Make the company on its own page.',
  'companySetup.scope':
    'You are no longer signed in here. Sign in again and try once more.',
  'confirmation.grantCapReached':
    'Too many confirmations of yours are open at once. Wait a few minutes, then review again.',
  'confirmation.grantInvalid':
    'This confirmation is not valid any more. Open the review again and confirm it.',
  'confirmation.sessionExpired':
    'Your sign-in has ended. Sign in again, then review once more.',
  'connection.accountTaken':
    'This account of the other system is connected to a company already. Disconnect it there first.',
  'connection.activationNeedsProof':
    'A connection is switched on by an owner who confirms it with their passkey. Ask an owner.',
  'connection.companyUnknown': 'Choose an active company you may work in.',
  'connection.ownerOnly':
    'Only an owner of this company can do this. Ask one of them.',
  'connection.principalFixed':
    'The account of a connection never changes. Make a new connection.',
  'connection.changeOver':
    'The old key can work beside the new one for at most 7 days. Choose an earlier day.',
  'connection.nameTaken':
    'Your company has an app of this name already. Give this one another name.',
  'connection.roleNotForApps':
    'This role is no longer there for apps. Choose another one.',
  'connection.tooManyApps':
    'Your company has 20 apps. End one that is not used any more first.',
  'connection.notOpen':
    'Connecting an app is not open yet. Nothing was changed.',
  'connection.noProgram':
    'This connection is not for a program, so it takes no key. Make a new connection for the program.',
  // DOOR-1: a company's own program. The program reads none of these; whoever
  // sees one is a person who tried to put a program in a person's place.
  'program.attribution':
    'A program acts under its own name only, never in the name of a person.',
  'program.needsAPerson':
    'Only a person can confirm this or give a right. Sign in and do it there.',
  'program.notAPerson': 'A program cannot stand here. Choose a person.',
  'program.notCalling': 'The call of this program is over. Let it ask again.',
  'program.asks':
    'The app cannot do this by itself now. It has to ask a person.',
  'program.tooManyToday':
    'The app did as many changes today as you allow it by itself.',
  'program.beyondTheAct':
    'The app tried to write more than you signed. Nothing was saved.',
  'program.namesAJoinedRecord':
    'This record was joined with another one, so an app cannot name it.',
  'program.falseHistory':
    'What the app told of its change is not what it did. Nothing was saved.',
  'program.actNotWhole':
    'The app did not finish its change in time. Nothing was saved.',
  'program.roleForApps':
    'This role is for an app. Give the person another role.',
  // PROGRAMS-ROLE-1: the role of a workflow that a record starts.
  'program.roleNotSigned':
    'A workflow holds only the role that an owner signed for it in this company. Choose its role on the list of clocks, and sign it.',
  'workflowRole.fixed':
    'This choice was signed or replaced already, so it does not change any more. Choose again. Nothing was changed.',
  'workflowRole.notLive':
    'This workflow is not live any more, or something else starts it now. Nothing was chosen.',
  'program.otherCompany':
    'A program works for the one company it is connected to. Choose that company.',
  'connection.notActive':
    'This connection is not switched on. Switch it on first.',
  'webhook.subscriptionLimit':
    'A company can have 20 of these at once. Take one off first.',
  'analysis.queueFull':
    'Too many analyses are waiting. Try again in a few minutes.',
  'analysis.stopped':
    'Analyses are switched off at the moment. Ask whoever looks after the application.',
  'agent.noProof':
    'What the assistant had read for this could not be written down, so nothing was done. Ask it once more.',
  'agent.proofKept':
    'What the assistant read and did is kept as it was. It cannot be changed or taken away.',
  'agent.limitOther':
    'This form was used for another limit already. Open the page again and add the limit once more.',
  'agent.limitsByOwner':
    'Only an owner of the business can add or lift a limit on the AI. An AI never can.',
  'agent.tellOther':
    'This form sent another message already. Open a new one to send this.',
  'agent.stopFirst':
    'This chat is still at work. Stop it first, then erase what was said in it.',
  'assistant.sessionRequired':
    'Sign in again, then ask the assistant once more.',
  'import.alreadyCommitted':
    'These rows were brought in already. Nothing was added a second time.',
  'import.humanDecisionRequired':
    'A person has to look at the rows and say yes. Open the file’s page and confirm it.',
  'import.rateLimited':
    'Too many files were brought in within a short time. Wait a few minutes, then try again.',
  'inbox.recipientLimit': 'Name at most ten people in one message.',
  'daily.notOpen':
    'This daily work is not running any more: it was stopped, or whoever signed for it may no longer do it.',
  // What a role's tick does not cover (ROLE-SHARED-1).
  'rolePress.email':
    'Papers are emailed to that address, so your role does not change it. Ask the owner to do that.',
  'rolePress.field':
    'Your role does not fill in one of these fields. Leave it empty, or ask the owner.',
  'rolePress.kind':
    'Your role does not choose this. Choose one of those the form offers.',
  'rolePress.usedElsewhere':
    'Your role does not change this record, because another company uses it or nobody uses it yet. Ask the owner.',
  'schedule.backlogTooLong':
    'Too many days were missed to catch up. Start it again from today.',
  'schedule.notActive':
    'This is stopped, so it does nothing now. Start it again first.',
  'programs.closed':
    'Workflows and apps of your company are not open here yet. Nothing was done.',
  'schedule.startRefused':
    'A clock cannot start this: the live version has no such workflow, or it starts by something else.',
  'schedule.holderGone':
    'Whose clock this is may have none any more. Set the clock yourself, and it is yours.',
  'schedule.stillRuns': 'The last one still runs, so this time was left out.',
  'schedule.paused': 'This is paused. Start it again before you change it.',
  'schedule.resumeRefused':
    'Only something that is paused can be started again.',
  'schedule.retryExhausted':
    'This was tried three times already. Look at why it fails before you go on.',
  'schedule.retryRefused': 'Only what failed can be tried again.',
  'schedule.stepPastRefused':
    'This day cannot be skipped: it is not the next one, or the work is not running.',
  'outside.noRestoreNumber':
    'Whoever set this system up must first give it the number that is changed when a backup is put back.',
  'outside.notChecked':
    'The design that is live now is still being checked. Try again in a minute.',
  'outside.noteNotDue':
    'The pages for people outside were checked by somebody else meanwhile. Nothing is left to do.',
  'outside.notHeld':
    'You may not read all that these pages show, so you cannot open them.',
  'outside.nothing':
    'There is no page for these people with something that can go out.',
  'outside.notOpenedHere':
    'Showing pages outside is not open here yet. Ask whoever set this system up.',
  'outside.notTheirCustomer':
    'This person does not belong to that customer any more, or one of the two was archived. Choose the customer again.',
  'outside.onlyEnds':
    'What was signed for these pages can only be ended, not changed. Close them and sign again.',
  'outside.ownerOnly': 'Only an owner can do this.',
  'outside.proofRequired':
    'These pages open only with the passkey of the owner who wrote them down.',
  'outside.unavailable': 'This company cannot be opened now.',
  'erasing.companies':
    'Choose companies that are there. For records all companies share, choose none.',
  'erasing.copyOlder':
    'The copy kept outside lacks something this database knows. Look for the newest copy.',
  'erasing.copyOther': 'The copy kept outside belongs to another database.',
  'erasing.designUnread':
    'A design that was live before cannot be read, so it is not known what it left behind. No rule holds until it can be.',
  'erasing.holdTheRecord':
    'This is a line of another record and goes with it. Press “Do not erase” on that record.',
  'erasing.mayNotHold':
    'You may not press “Do not erase” here. An owner can give your role that right.',
  'erasing.noBackupDays':
    'No rule can be signed yet: whoever set this system up must first say how long backups stay and where the copy outside stands.',
  'erasing.noRestoreNumber':
    'Whoever set this system up must first give it the number that is changed when a backup is put back.',
  'erasing.notChecked':
    'The design that is live now is still being checked. Try again in a minute.',
  'erasing.noteNotDue':
    'The rules were checked by somebody else meanwhile. Nothing is left to do.',
  'erasing.notOpenedHere':
    'Rules for how long something is kept are not open here yet. Ask whoever set this system up.',
  'erasing.onlyForward':
    'What was signed can only be stopped, not changed. Write the rule down and sign it anew.',
  'erasing.ownerOnly': 'Only an owner can do this.',
  'erasing.proofRequired':
    'A rule holds only with the passkey of who signs it.',
  'erasing.read':
    'Something in the design reads a value this rule names, so it cannot be signed. Change the rule in Customize.',
  'erasing.ruleUnreadable':
    'This rule names something that is not stored any more. Change it in Customize.',
  'erasing.sayWhy': 'Say why, in 1 to 500 characters.',
  'erasing.secondRequired':
    'Somebody else can approve too, so that person has to confirm this rule.',
  'erasing.unavailable':
    'This is not there any more, or you may not read it. Look again.',
  'standingYes.otherUnit':
    'These goods use a different unit from the one approved. Check the unit before you continue.',
  'standingYes.otherDay':
    'The date falls outside the approved period. Check the date and ask for a new approval if it is correct.',
  'standingYes.otherCompany':
    'This approval covers one company. Check that each record belongs to that company.',
  'standingYes.closed':
    'Letting a program act by itself is not open yet. Nothing was written down.',
  'standingYes.crosses':
    'Another standing yes counts by this field, or lets a program fill in what this one counts by. End that one first.',
  'standingYes.never':
    'No program does this by itself, whoever signs for it. Open the form again: it says why.',
  'standingYes.tooManyWords':
    'What you would sign is longer than the page of a signature holds. Name fewer fields in one yes, or a shorter reason. Nothing was written down.',
  'standingYes.notPrepared':
    'This program does not prepare that any more. Choose again what it may do.',
  'standing.needsAPerson':
    'This needs a person. Do it yourself on its own page.',
  'standing.notAPerson': 'Only a person can sign for this.',
  'standing.notListed':
    'What was signed for does not include this. An owner signs for it again with this step in it.',
  'standing.notOpen':
    'The signature for this work has ended. An owner signs for it again.',
  'standing.onlyEnds':
    'What was signed for can only be ended, not changed. End it and sign again.',
  'standing.ownerOnly': 'Only an owner can sign for this.',
  'standing.proofRequired': 'Confirm it with your passkey first.',
  'standing.requesterUnknown':
    'The person this was signed by is not here any more. An owner signs for it again.',
  'staffActivation.ownerOnly': 'Only an owner can do this.',
  'tax.personRequired': 'Only a person can change the tax settings.',
  'tax.printedAmbiguous':
    'Two taxes on this document have the same name, so a printed figure cannot be told apart. Leave that tax out of “Tax as printed”.',
  'tax.printedNotBorne':
    '“Tax as printed” has an amount for a tax that no line bears. Correct the tax code of a line, or the figure.',
  'tax.printedOverLimit':
    'A printed tax differs too much from the one worked out here. Check the figure, the amounts and the tax codes.',
  'tax.printedTwice':
    '“Tax as printed” names a tax twice. Write each tax once.',
  'tax.printedUnknown':
    '“Tax as printed” names a tax that is not on this document. Write each tax by its name on the list of taxes.',
  'tax.unknownJurisdiction':
    'This place is not known here. Choose one from the list.',
  'taxReturn.account':
    'Choose an account in use of the kind “Other current debts” or “Other current assets” that is no account of a tax. Nothing was filed.',
  'taxReturn.booksNotStarted':
    'The books of this company have not started, or hold nothing yet. Nothing was filed.',
  'taxReturn.boxDiffers':
    'The box that says what is owed is not what the tax accounts say. Read the form again. Nothing was filed.',
  'taxReturn.changed':
    'Something changed in the books since you read this. Read it again. Nothing was filed.',
  'taxReturn.closed':
    'The books are closed for that day. Name a later day for the entry, or ask who may to open that month again.',
  'taxReturn.currency':
    'Choose one of the currencies the tax of this office stands in; a return follows the currency of the last one that booked something. Nothing was filed.',
  'taxReturn.currencies':
    'These days hold tax in another currency than the return, for which the books hold no rate. Void those papers, a credit before the paper it credits, or turn the entry back if it was made by hand, and ask your accountant how to enter it. Nothing was filed.',
  'taxReturn.days':
    'Give a first and a last day, the first not after the last and not before the books start. Nothing was filed.',
  'taxReturn.entryDay':
    'The entry stands on the last day of the return or later, up to today. Nothing was filed.',
  'taxReturn.filedEntry':
    'This entry belongs to a tax return that was filed. It is turned back only by taking the return back, beside the return on the list of returns. Nothing was turned back.',
  'taxReturn.laterFiled':
    'A later return of this tax office is filed. Take that one back first. Nothing was taken back.',
  'taxReturn.notNext':
    'A return starts on the day after the last one that was filed. Nothing was filed.',
  'taxReturn.notOver':
    'A return is filed when its last day is over. Nothing was filed.',
  'taxReturn.notTied':
    'The tax of a paper is not what the books hold for it. Open “Trial balance” on the page of the company, press the tax account and find the entry by its number. Put it right first. Nothing was filed.',
  'taxReturn.officeUnknown':
    'Choose a tax office from the list. Nothing was filed.',
  'taxReturn.undoDay':
    'Name a day from the day of the return’s entry up to today. Nothing was taken back.',
  'taxReturn.undone': 'This return is taken back already. Nothing was changed.',
  'taskJournal.limit':
    'You have too many tasks open at once. Finish or close some of them first.',
  'taskJournal.started':
    'This task was begun already. Open the record to see what is done, then start a new one if something is missing.',
  'taskJournal.tooLarge':
    'This task holds more than can be kept. Do it in smaller parts.',
  STAFF_ANSWERS_ASKED:
    'Somebody else answered this meanwhile. Open Customize again to read who.',
  STAFF_ANSWERS_INVALID:
    'These answers cannot be read, or are more than one new version can hold. Open Customize again and answer there.',
  STAFF_ANSWERS_SHUT: 'Answering a new version is not open here yet.',
  STAFF_ANSWERS_STALE:
    'The application changed meanwhile. Open Customize again and answer what is asked there now.',
  STAFF_ANSWERS_YOURS_WAIT:
    'You answered this already, otherwise than now. Open Customize again and withdraw those answers first.',
  STAFF_KIND_STAYS_CLOSED:
    'This kind of change cannot be made here. Ask whoever looks after the application.',
  STAFF_REVIEW_ALREADY_SUBMITTED: 'This change waits for its approval already.',
  STAFF_REVIEW_AUTHOR_LIMIT:
    'You have too many changes waiting for approval. Wait until one is decided, or take one back.',
  STAFF_REVIEW_AUTHOR_REQUIRED:
    'Only the person who made this change can send it for approval.',
  STAFF_REVIEW_SESSION_REQUIRED: 'Sign in again, then send it once more.',
  STAFF_REVIEW_TENANT_LIMIT:
    'Too many changes of this business wait for approval. Decide some of them first.',
  REPORT_DEADLINE:
    'This report took too long and was stopped. Choose a shorter time or fewer rows.',

  // ---- Refusals that bring their own sentence: these stand in for it when it
  // ---- cannot be shown (plain-refusals.ts) ----------------------------------
  CUSTOMIZE_DRAFT_STALE:
    'Somebody changed this draft meanwhile. Open it again, then make your change.',
  DOCGEN_LINE_INVOICED:
    'This is on an invoice already, so it cannot change. Void that invoice first, or take the line off its draft.',
  INVENTORY_DELIVERY_REFUSED:
    'Goods that go straight to the customer are received and taken back only with their own buttons. Open the arrival and use those.',
  INVENTORY_DOCUMENT_COST_ORDER:
    'Stock of an item on it moved at a later time already, and its cost is fixed. Give a later day and time.',
  INVENTORY_DOCUMENT_RETURN_PLACE:
    'Stock in this place is offered again. Choose a place where it is not.',
  INVENTORY_DOCUMENT_RETURN_QUANTITY:
    'More is put back than is out. Lower the quantity.',
  INVENTORY_ITEM_MERGED:
    'An item on it was merged into another one. Choose the item that stayed.',
  INVENTORY_LOT_EXPIRED: 'A lot is past its last day. Take another one.',
  INVENTORY_STOCK_HELD:
    'Some of these goods are held, so nothing was taken. Take other stock, or ask whoever may release it.',
  INVENTORY_RETURN_NOT_CARRIED:
    'These goods went out as an item that was merged into another one, and they cannot come back as that one. Enter a count instead.',
  INVENTORY_STOCK_ACCOUNTING_INCOMPLETE:
    'Something the books need for this stock movement is missing. Look at the document again, then confirm it.',
  INVENTORY_STOCK_ACTION_NOT_ENABLED:
    'This company does not do this step with stock that is kept in the books. Ask whoever looks after the application.',
  INVENTORY_STOCK_BOOKED:
    'This stock is booked, or is out on a booking. Return it or cancel its booking first.',
  INVENTORY_TRANSFER_REASON_REQUIRED:
    'Say why the goods are moved: press Edit and choose a Reason. Then post it again.',
  INVENTORY_UNIT_RESERVED:
    'It is kept for an order. Let that order go first, or choose another one.',
  LINE_COST_OTHER_RECORD:
    'The cost of this line stands on another record. Move it with its own button first.',
  LINE_STOCK_PARTS_OUT:
    'Parts of this line are out of stock already. Put them back first, then change the line.',
  LINE_STOCK_DRAFT_REFUSED:
    'No slip was prepared. Check that every line has an item, a place and a quantity that is still to take.',
  LINE_STOCK_SET_PARTS:
    'What this set is made of cannot be worked out. Look at its parts list and at the quantity.',
  LINE_STOCK_SLIP_WAITING:
    'A slip of these lines still waits. Take it from stock or discard it first.',
  MODULE_ARCHIVE_BOOKED:
    'Something is still booked by this record. Finish or cancel the booking first.',
  MODULE_BOOKED_DATE_KEPT:
    'This date is also the date of a booking. Change it with the button for the dates of the booking.',
  MODULE_COMPANY_NOT_SET_UP:
    'The company was not saved, because its stock could not be prepared. Tell whoever looks after the application.',
  MODULE_DIRECT_ORDER_REFUSED:
    'An order that goes straight to a customer has one address for all its lines. Make an order of its own for the others.',
  MODULE_MERGE_STOCK_MOVED:
    'This record was merged and its stock moved to the one that stayed, so it cannot be restored. Use the one that stayed.',
  MODULE_METER_READING_REFUSED:
    'The reading is lower than the one before it. Correct it.',
  MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN:
    'The amount of this record cannot be worked out, so nobody can approve it yet. Fill in the missing price or amount first.',
  MODULE_MOVE_APPROVAL_ASKED_BY_GIVER:
    'You already approved a step of this, so you cannot be the one who asks for the others. Let somebody else ask.',
  MODULE_MOVE_APPROVAL_NOT_NEEDED:
    'This amount needs no approval. Do it directly.',
  MODULE_MOVE_APPROVAL_REASON_REQUIRED:
    'Say why this goes through; the reason stays in the history.',
  MODULE_NAMED_RECORD_MERGED:
    'A record that is named here was merged into another one. Choose the one that stayed.',
  MODULE_PARTNER_CODE_TAKEN:
    'This code is in use at this partner already, for something else. Use another code, or change the one that is there.',
  MODULE_RECORD_TREE_TOO_LARGE:
    'Too many records stand under this one to go through at once. Open one further down.',
  MODULE_RECORD_TREE_TOO_DEEP:
    'More levels stand under this one than a tree may have, so it cannot be shown whole. Move the lowest records further up.',
  MODULE_RECORD_TREE_REFUSED:
    'A record cannot stand inside itself, in two places of one tree, or too deep in it. Choose another place.',
  MODULE_PIECE_STAYS:
    'What was finished here is used or booked already, so this cannot be taken back. Free it first.',
  MODULE_POSTED_VALUE_FROZEN:
    'This was issued or posted, so it stays as it is. Void it or reverse it first.',
  MODULE_POSTING_RULE_REFUSED:
    'The books do not take this step as the record stands. Check its date and its amounts.',
  MODULE_RECORD_KEPT:
    'This record stays as it was agreed. Make a new one for what changed.',
  MODULE_STARTING_VALUE_REFUSED:
    'A field that fills itself in found nothing, or two answers. Type the value yourself.',
  MODULE_VALIDATION_REFUSED:
    'A rule of this record does not allow this. Check what you typed.',
  NO_SPARE_CONNECTION:
    'Too many people are working at this moment. Try it again.',
  ORDERED_FOR_EXTRA:
    'More is ordered than the record needs. Say what the rest is for, or order less.',
  PROGRESS_QUANTITY_EXCEEDED:
    'A line has a larger quantity than its source line still has left. Lower it to what is left.',
  STAFF_SESSION_HELD:
    'This could not be saved because one of its own checks was waiting for it. Try it again.',
  'ai_employee.attribution':
    'An assistant cannot do this in the name of nobody. Ask it again from your own sign-in.',
  'ai_employee.issuanceRefused':
    'This assistant may not begin work now. An owner looks at its settings.',
  'ai_employee.notADecider':
    'An assistant cannot decide this. A person has to.',
  'ai_employee.notAPerson':
    'This sign-in belongs to a person, so it cannot become an assistant. Make a new one.',
  'ai_employee.ownPolicy':
    'An assistant cannot change who may do what. An owner has to.',
  'ai_employee.ownerOnly': 'Only an owner can do this.',
  'ai_employee.requesterUnknown':
    'It is not known who asked the assistant for this. Ask it again from your own sign-in.',
  'ai_employee.settingsInvalid':
    'The settings of the assistant cannot be read. Check each of them.',
  'ai_employee.settingsMissing':
    'The assistant has no settings yet. An owner fills them in first.',
  'ai_employee.stopped':
    'The assistant is switched off. An owner can switch it on again.',
  'ai_employee.unknown':
    'There is no such assistant any more. Read the list again.',
  'ai_employee.unknownRole':
    'There is no such role any more. Choose another one.',
  'ai_employee.unknownState':
    'Choose whether the assistant works or is stopped.',

  // ---- Said better with the record at hand; here without it -----------------
  'billPrice.beforeGoods':
    'This bill is dated before its goods came in. Date it that day or later.',
  'billPrice.beforeBill':
    'The price on the bill of these goods counts from a later day. Date this that day or later.',
  'billPrice.beforeVoid':
    'The bill of these goods was made void on a later day. Date this that day or later.',
  'billPrice.belowZero':
    'This bill is cheaper than its goods came in at, and the stock of one of its items was worth less than the difference. Date the bill later, or bill the goods at the price they came in at and enter the difference as a credit note.',
  'booking.invalidState':
    'This booking cannot be changed that way at the stage it is in now. Read the record again.',
  'booking.ownerStateNotAllowed':
    'Nothing can be booked while the record is at the stage it is in now.',

  // ---- INTERCO-BILL-1: a bill in another of your own companies ---------------
  'intercompany.billStands':
    'This invoice has its bill in the other company already. It is made once.',
  'intercompany.noLines': 'This invoice has no lines to copy.',
  'intercompany.notIssued':
    'Only an issued invoice becomes a bill. Issue it first; one that was voided makes none.',
  'intercompany.otherCurrency':
    'This invoice is in another currency than the books of the two companies. Nothing is converted, so no bill is made.',
  'intercompany.partyTaken':
    'This record stands for another company in these books already. Choose another record, or take that away first.',
  'intercompany.partyUnavailable':
    'This customer or supplier was removed, or you may not open it. Choose another one.',
  'intercompany.supplierMissing':
    'Nobody has said yet which supplier in the other company stands for this company, so no bill is made.',
  'intercompany.taxed':
    'This invoice was worked out for tax, or one of the two companies is registered for sales tax. How tax between your own companies is treated is for your accountant to say, so no bill is made.',
  'intercompany.unavailable':
    'This cannot be done between these two companies here, or you may not do it in both of them. Nothing was changed.',
  'stockCost.beforeCost':
    'A cost was added to these goods on a later day. Date this that day or later, or undo that cost first.',
  'stockCost.closed':
    'The books are closed for the day this would be posted on. Ask who may reopen them, or leave the cost as it is.',
  'stockCost.moreThanLeft':
    'That is more than is left of this charge. Lower the amount.',
  'stockCost.otherCurrency':
    'The bill and a chosen line are in different currencies. Choose lines in the currency of the bill.',
  'stockCost.typedTotal':
    'The typed amounts do not add up to the amount to add. Make them equal.',
  'stockFinish.allDone':
    'All of this record is finished already. If more were made, raise the number on the record first.',
  'stockFinish.afterToday': 'That day is still to come. Name an earlier one.',
  'stockFinish.beforeCost':
    'A cost of this record has a later date. Date the finish that day or later.',
  'stockFinish.beforePress':
    'The cost of this record was put aside or finished on a later day. Name that day or a later one.',
  'stockFinish.chosenFrom':
    'Something else is chosen from a later day. Name that day or a later one.',
  'stockFinish.closed':
    'The books are closed for the day this would be posted on. Ask who may reopen them.',
  'stockFinish.currencies':
    'The cost of this record stands in more than one currency, so it cannot be put on one item. Ask your bookkeeper.',
  'stockFinish.hoursWithoutRate':
    'Some hours have no cost rate of work. Add one, or leave hours out of the cost.',
  'stockFinish.tooMany':
    'That is more than is still to finish on this record. Finish fewer, or raise the number on the record first.',
  'stockFinish.undoEarlier':
    'These goods cannot be taken out on so early a day. Choose a later one.',
  'stockFinish.undoWhole':
    'Take all of this finish out again, not a part of it.',
  'stockFinish.usedFor':
    'Say how many the cost so far was for: at least what you finish now, and at most what is still to finish. Leave it empty for all of them.',
  'stockFinish.waitsMore':
    'More waits here than this record still has of cost. Give it back first.',
  // GOODS-ODD-1: its buttons word these themselves; here for whatever else asks.
  'goodsOdd.changed':
    'Something here changed since you opened this. Open it again, and look at what it says now.',
  'goodsOdd.costDenied':
    'You may not see what goods cost here, so you cannot say what these cost. Leave it empty, or ask an owner.',
  'goodsOdd.denied':
    'You may not do this in this company. Ask an owner for the box on your role.',
  'goodsOdd.kept':
    'What was noted about used goods stays as it was written. Settle it instead, where goods used on a record are listed.',
  'goodsOdd.noOneCost':
    'These goods have no one cost in the books, so no other one can be said for them.',
  'goodsOdd.notOpen':
    'This is not switched on here. Ask whoever looks after the application.',
  'goodsOdd.reasonRequired': 'Say why in a few words, at most 300 letters.',
  'goodsOdd.stillOpen':
    'Goods were used here that the list of stock did not have, and nobody settled them yet. Settle them first, where goods used on a record are listed.',
  // ASKED-SHORT-1: a note beside a refusal; whoever pressed hears the refusal.
  'askedShort.denied':
    'You may not read records of this kind in this company, so nothing was noted for you.',
  'askedShort.invalid':
    'It could not be read what was asked for, so nothing was noted. What you pressed was refused for its own reason.',
  'askedShort.stays':
    'What was asked for and not to be had stays on its list. It cannot be taken off.',
  'ownEquipment.closed':
    'The books are closed for today. Ask who may reopen them.',
  'ownEquipment.ready':
    'It cannot be ready for use before the day it becomes equipment.',
  'ownEquipment.wearDue':
    'Post its wear up to the month before this one first.',
  'stockHold.busy':
    'Stock is being booked right now. Nothing was held or released. Press again.',
  'stockHold.held':
    'Some of these goods are held, so nothing was taken. Take other stock, or ask whoever may release it.',
  'stockHold.notOpen':
    'Holding stock is not open for this company. Ask whoever looks after the application.',
  'stockHold.reasonRequired': 'Say why, in 3 to 300 characters.',
});

const KIND_OF: ReadonlyMap<string, Kind> = new Map(
  (Object.entries(KINDS) as [Kind, Readonly<Record<string, string>>][]).flatMap(
    ([kind, families]) =>
      Object.entries(families).flatMap(([family, names]) =>
        names
          .split(' ')
          .map((name): [string, Kind] => [
            family === 'codes' ? name : `${family}.${name}`,
            kind,
          ]),
      ),
  ),
);
/** For the architecture test: every code this list words itself. */
export const LISTED_REFUSAL_CODES: readonly string[] = Object.freeze([
  ...Object.keys(OWN),
  ...CURRENCY_REFUSALS,
  ...KIND_OF.keys(),
]);

const CODE =
  /^((?:[a-z][A-Za-z_]*(?:\.[A-Za-z]+)+)|(?:[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+))(?=$|[: ])/u;
const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );
const dayInWords = (day: string): string => {
  const [year = '', month = '', date = ''] = day.split('-');
  return `${String(Number(date))} ${MONTHS[Number(month) - 1] ?? month} ${year}`;
};

/** The books are closed: through which day, when the ledger names it. */
export function closedBooksSentence(message: string): string | null {
  const closed = /\bledger\.closedBooks(?:: (\d{4}-\d{2}-\d{2}))?/u.exec(
    message,
  );
  return closed
    ? `The books are closed${closed[1] ? ` through ${dayInWords(closed[1])}` : ' for that day'}. Use a later date, or ask who may reopen them.`
    : null;
}

/** What the tables that were there before say of a code, when nobody asked
 * them with the record at hand. */
function elsewhere(error: Error): string | null {
  const { message } = error;
  const family = message.split('.', 1)[0];
  const known = (words: string, unknown: string) =>
    words === unknown ? null : words;
  switch (family) {
    case 'timeClock':
    case 'worker':
      return known(
        timeClockSentence(message, { name: null }),
        timeClockSentence('timeClock.', { name: null }),
      );
    case 'companyMove': {
      const said = known(
        companyMoveSentence(message, NO_NAMES) ?? '',
        companyMoveSentence('companyMove.unlisted', NO_NAMES)!,
      );
      return said && `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
    }
    case 'recordCode':
      return recordCodeSentence(message);
    case 'readySet':
      return readySetSentence(message);
    case 'mail':
      return mailRefusalSentence(message);
    case 'workLog':
      return known(workLogSentence(message), workLogSentence('workLog.'));
    case 'tax':
      return (
        documentTaxRefusal(error) ??
        known(taxRefusalSentence(message), taxRefusalSentence('tax.'))
      );
    default:
      return (
        ledgerRefusalSentence(error) ??
        costSpreadSentence(message) ??
        personFacingRefusal(error)?.sentence ??
        billPriceSentence(message) ??
        stockCostSentence(message) ??
        stockFinishSentence(message) ??
        openingBillSentence(message) ??
        ownEquipmentSentence(message) ??
        null
      );
  }
}

export interface RefusalWords {
  readonly code: string;
  readonly sentence: string;
  /** The refusal alone proves that its step wrote nothing. */
  readonly certain: boolean;
}

const DEPTH = 4;
/**
 * What a listed refusal says, or null for one nobody listed: the page then
 * keeps its cautious words. A code that a refusal carries under another one
 * (its cause) speaks only when the outer one is not listed.
 */
export function refusalWords(error: unknown): RefusalWords | null {
  // Another currency is said wherever it stands: under a posting of stock too.
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < DEPTH;
    at = at.cause, depth += 1
  ) {
    for (const told of [at.message, carriedRefusal(at)]) {
      const sentence = told === undefined ? null : currencySentence(told);
      if (sentence)
        return { code: CODE.exec(told!)![1]!, sentence, certain: true };
    }
  }
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < DEPTH;
    at = at.cause, depth += 1
  ) {
    const { code: carried, why } = at as {
      readonly code?: unknown;
      readonly why?: unknown;
    };
    // DEMAND-1: why an engine gives no list, whole and in its own words.
    if (carried === 'SOURCE_LIST_REFUSED' && typeof why === 'string')
      return { code: carried, sentence: why, certain: true };
    // LOGIC-MUST-1: what a company's calculation gave and its field cannot
    // take. The sentence holds labels and limits of the design, never a value.
    // RING-1: nor does what a program in its ring is refused for, or says.
    // PARTS-2: which part, by the name the design gives it.
    if (
      (carried === 'MODULE_LOGIC_VALUE_INVALID' ||
        carried === 'MODULE_LOGIC_RING_REFUSED' ||
        carried === 'MODULE_PART_AWAY' ||
        carried === 'MODULE_PART_BUSY') &&
      at.message
    )
      return { code: carried, sentence: at.message, certain: true };
    // PARTS-1: it names a box and its part, wherever the act met it.
    if (
      carried === 'MODULE_FIELD_VALUE_NOT_ALLOWED' &&
      (at as { readonly details?: { readonly part?: string } }).details?.part
    )
      return { code: carried, sentence: at.message, certain: true };
    const codes = [
      // WORDS-PLAIN: what a layer replaced it with says nothing of the reason.
      carriedRefusal(at),
      CODE.exec(at.message)?.[1],
      typeof carried === 'string' ? carried : undefined,
    ];
    for (const code of codes) {
      if (code === undefined) continue;
      const closed = code === 'ledger.closedBooks';
      const own = closed
        ? (closedBooksSentence(at.message) ?? closedBooksSentence(code))
        : // ACCRUE-1: the check at the Post says what came, to who may read it.
          code === 'noBillYet.notNow' && at.message.startsWith(`${code}: `)
          ? at.message.slice(code.length + 2)
          : ((Object.hasOwn(OWN, code) ? OWN[code]! : null) ??
            (code.includes('.') ? elsewhere(new Error(code)) : null));
      if (own) return { code, sentence: own, certain: true };
      const kind = KIND_OF.get(code);
      if (kind) {
        const { certain, say } = KIND_WORDS[kind];
        return { code, sentence: say(code), certain };
      }
    }
  }
  return null;
}
