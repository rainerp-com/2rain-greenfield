import { engineFigurePlan, engineTotals, } from './engine-figures.js';
import { dayWanted, namedWork } from './clock-starts.js';
import { lineItemSetters } from '../../canonical-model/src/line-stock.js';
import { takenUpWords } from './taken-up-words.js';
import { askingStagesIn } from './first-stage.js';
import { requireOneTotal } from './bill-rules-read.js';
import { madeLinks, madeTotal, madeTotalInputSql, madeTotalPlan, } from './made-totals-read.js';
import { companyDayWords } from '../../runtime/src/company-time.js';
import { NOT_VISIBLE_TO_YOU, } from '../../canonical-model/src/role-reads.js';
import { pricedValues, LEFT_EMPTY_INPUT, mayBeLeftEmpty, suggestedStarts, startingEvidence, startingValueFields, startingValues, } from '../../canonical-model/src/starting-value-schema.js';
import { inAnotherCurrency, namesOf, notTypedOver, chosenByPerson, couldNotFollow, LEFT_EMPTY, ONLY_SUGGESTED, nothingInPlaces, sameStartingValue, samePlaceValue, saysChosen, saysStays, saysSince, sinceThen, startingValueOf, staysFilled, StartingValueRefusal, TYPED_ONLY, typedOver, } from '../../canonical-model/src/starting-value.js';
import { withoutTrailing } from '../../canonical-model/src/linear-text.js';
import { passOn } from './waiting-stock.js';
import { datedOwner, followedStop } from '../../runtime/src/booking-dates.js';
import { exchangeAsksOf } from '../../canonical-model/src/exchange-asks.js';
import { ownerDatesKey } from './booking-capability-executor.js';
import { bookedStep, followersLetGo, followersOf, followSources, lockFollows, madeUnder, whileRemoving, } from './record-follows-host.js';
import { sendsWhereLaterIsBooked } from '../../canonical-model/src/record-hold.js';
import { stockBesideMove } from '../../canonical-model/src/stock-beside-move.js';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import { TIME_ENTRIES_READ_CAPABILITY, WORK_PLAN_MAXIMUM, bookingRolesOf, derivedStateFieldId, resourcePlanOf, workDayAfter, planPlaces, plansByTime, stagesOpenForEdit, workPlansOf, } from '@north-star/canonical-model';
import { planAroundDiary, planToday, withoutPlan, } from './work-plan-read.js';
import { standingAuthorityOf } from '@north-star/runtime';
import { madeByPerson } from './line-maker.js';
import { companyRoleKey, ROLE_READS_POLICY_INPUT_KIND, } from '../../canonical-model/src/role-reads.js';
import { everyHeldRoleKept } from '../../runtime/src/role-reads.js';
import { bookedDateRefusal, givesABookingItsHours, recordHours, } from './booked-dates.js';
import { PostingRuleRefusal, requirePostingRuleUnlocked, } from './posting-rule-step.js';
import { mergeFieldChanges, recordMoveAfter } from './record-move-after.js';
import { billsLines, holdBilledLine, isBilledLine, takeOffDrafts, } from './billed-line-removal.js';
import { requireCollectedUnchanged, requireNotInvoiced, standsOnInvoice, standsOnIssued, } from './docgen-invoiced-guard.js';
import { refuseBilledMove, toldBefore, toldOf, toldReads, } from './billed-stands.js';
import { BILLED_REST, BILLED_REST_KEPT, billedRestYes, } from '../../canonical-model/src/billed-moves.js';
import { linkGroupsBody } from '../../canonical-model/src/report-pivot.js';
import { LINE_STOCK_HOLD_MOVE_FEEDS_LINES, lineStockHoldMoveFeedsLines, lineStockLineFieldsWritten, requireNothingWaiting, } from './line-stock-guard.js';
import { isStockPlace, stockPlaceIdentities, stockPlaceRest, } from './stock-place-change.js';
import { holdsFollowLine, lockStockOfLines, LINE_STOCK_HOLD_REFUSED, applyLineStockHold, holdsArrivalsFor, holdsForLines, itemsTaken, lineStockHoldIdentities, helpOwnLines, holdSavedLine, settleArrivedHolds, } from './line-stock-hold.js';
import { closesLinesOf, settleEditedLine } from './line-stock-owed.js';
import { asksOrderedBeyond, lockOrderedForLine, ORDERED_FOR_EXTRA, ORDERED_FOR_EXTRA_SENTENCE, } from './ordered-for-asked.js';
import { DIRECT_ORDER_REFUSED, directOrderMixed, lockDirectOrder, markKept, openPairedPress, readPairedPress, } from './direct-delivery.js';
import { lineBelowBilled, openLinePutBack, readLinePutBack, } from './line-put-back.js';
import { requireAcyclicStructure } from './structure-guard.js';
import { FOLLOW_UP_OPEN, openFollowUpOfNew } from './due-follow-up.js';
import { METER_READING_REFUSED, requireMeterReading, } from './meter-readings.js';
import { buildSearchKeyPredicate, keyReads, plainTextSql, searchKeyServesText, withinSearchKeyCut as columnWithinSearchKeyCut, } from './search-key-predicate.js';
import { holdNamedRecords, namedRecordIds } from './record-merge-lock.js';
import { itemMergedSentence } from './inventory-posting-error.js';
import { stockInBooks } from './record-merge-carry.js';
import { MERGED_INTO, MERGED_STOCK, activeMerge, carriedOn, finalTargets, readMergeDocuments, standingMerges, } from './record-merge-state.js';
import { pricedCustomer } from '../../runtime/src/priced-customer.js';
import { DOCGEN_BACK_LINE_CAP, DOCGEN_LINE_CAP, } from '../../canonical-model/src/document-generation.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { findStartingPrice, mustBeFilled, rankedPriceSql, startingPriceOf, } from './starting-prices.js';
import { baseUnitOf, lastPaidPrice } from './last-paid-price.js';
import { pricingCivilDay } from '../../runtime/src/civil-date.js';
import { compareCodeUnits } from '../../canonical-model/src/diagnostics.js';
import { quantityStorageProblem } from '../../compiler/src/quantity-storage.js';
import { parseNormalizedApplicationPackageJson } from '../../canonical-model/src/index.js';
import { readsLinkedRecords } from '../../canonical-model/src/linked-view-filter.js';
import { hasCondition } from '../../canonical-model/src/list-conditions.js';
import { listConditions } from './list-condition-sql.js';
import { DEFAULT_TIME_TOTAL_SCALE } from '../../canonical-model/src/time-totals.js';
import { countBetweenMoments, } from '../../canonical-model/src/civil-calendar.js';
import { actionInWords, guardMoveDefaultMessage, linkedInGuardShape, stagesInWords, } from '../../customization/src/guard-move.js';
import { CONTEXT_OPERAND_IDS, isViewerOperand, } from '../../canonical-model/src/surface-presentation-schema.js';
import { quantityOutputs } from '../../canonical-model/src/quantity-entry.js';
import { prepareQuantities } from './quantity-mutation.js';
import { registeredQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { issueLegalEntityReadScope, } from '../../runtime/src/request-runtime-view.js';
import { readOpenItemDetail, companyAccountHorizon, } from './open-item-detail.js';
import { summarizeOpenItems, accountAgingReport, } from '../../canonical-model/src/open-item-detail.js';
import { timelineBinding, timelinePayload, timelineToken, timelineTraversal, TimelinePageInput, } from '../../runtime/src/timeline-read.js';
import { BOOKING_WINDOW_BINDING } from '../../canonical-model/src/booking.js';
import { readBookingWindow, traversalHash } from './booking-window.js';
import { calendarBinding, calendarCursor, readCalendarCursor, } from './calendar-page.js';
import { calendarEntry, civilDay, calendarWindow, } from '../../runtime/src/calendar-window.js';
import { emptyAmountNotes, filledAmount, LineFillRefusal, scaledLineValue, } from '../../canonical-model/src/line-fill.js';
import { canonicalDecimalText, exactOf, } from '../../canonical-model/src/line-totals.js';
import { declaresLinkedStep, digestOperationInput, } from '../../runtime/src/semantic-operation-gateway.js';
import { z } from 'zod';
import { calledByNumber } from '../../canonical-model/src/called-by-number.js';
import { activeNumbering } from './active-numbering.js';
import { recordCreations, recordTransitions, } from './record-creation-occurrences.js';
import { derivedOperandIds, derivedOperandsChanged, evaluateDerivedField, sameDecimal, sameDerivedValue, sameStoredOperand, termHeaderReads, pathOperandKey, } from '../../canonical-model/src/line-totals.js';
import { catalogPostingRules, frozenValueIds, isPostedState, postedAmountRules, } from '../../canonical-model/src/posted-amounts.js';
import { declaresTemplateCreate, templateCreateSurface, } from '../../runtime/src/record-template-library.js';
import { registeredSemanticQueryFromPinnedView, } from '../../runtime/src/semantic-query-gateway.js';
import { trustedContextForRequestRuntimeView, legalEntityIdsFromIssuedReadScope, } from '../../runtime/src/request-runtime-view.js';
import { REPORT_READER_POLICY, reportCsv, reportHash, reportPage, voidPapersLeftOut, } from '../../runtime/src/declared-report.js';
import { sourceReportCsv } from '../../runtime/src/source-report.js';
import { runSourceReport, sourceReadable, } from './source-report-run.js';
import { activeReportCompany, readGroupedSnapshot, withMovedDays, reportHorizon, reportIndexReady, } from './grouped-report.js';
import { readFigureRecords, readGroupedSnapshotV2, } from './grouped-report-v2.js';
import { joinOrOpenReadSnapshot } from './request-context.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { linkGroupKeySql, linkGroupRoutePredicate } from './link-group.js';
import { commitConfirmedSteps, rehearseConfirmedSteps, insideRecordWrite, rehearsingRecordWrite, rehearsedForApproval, actionLineOwner, letActionTakeNumber, letActionWriteLine, recordWriterAttempt, withConfirmedStepRequest, withRecordRead, withRecordWriterChildRequest, writeTogether, withRecordWrite, } from './record-writer-transaction.js';
import { noteRuleReads } from './rule-reads.js';
import { mapPageBinding, finishMapPage, } from './map-page.js';
import { addressColumns, addressScalars, hasAddress, isAddressComponent, readAddress, } from './address-storage.js';
import { addressColumnId, addressComponents, addressJson, } from '@north-star/canonical-model';
import { declaredDateTimeFields } from './date-time-admission.js';
import { bindHistoryWriteInvariants, bindWriteInvariants, historyWriteInvariantRefusal, MODULE_WRITE_INVARIANT_REFUSAL_CODE, stateWriteInvariantRefusal, validatedWriteInvariantProviders, } from './module-write-invariants.js';
import { enqueueAddress } from './address-geocodes.js';
import { DateTimeEntryError, dateTimeCheck, dateTimeChecks, dateTimeColumnExpression, dateTimeStorageDisagreement, expandDateTimePatch, isDateTimeComponent, readDateTime, resolveDateTimePatch, } from './date-time-storage.js';
import { PROGRESS_REMAINING_CAPABILITY, CONTENT_HASH_DOMAIN, DateTimeWriteSchema, SavedDateTimeSchema, canonicalZone, formatRecordZone, } from '@north-star/canonical-model';
import { AddressWriteSchema, SavedAddressSchema, } from '@north-star/canonical-model';
import { createHash, randomUUID } from 'node:crypto';
import { SurfaceBoardSchema, PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION, PREDICATE_LOWERING_PLAN_VERSION, PREDICATE_POSITION_PROFILE_VERSION, VERIFICATION_SENTINEL_PREFIX, canonicalize, inspectPredicateForExecution, unicodeCaseFold, } from '@north-star/canonical-model';
import { PROJECTION_FAMILY_IDS, SUPPORTED_STORAGE_TARGET_PAYLOAD_VERSIONS, } from '@north-star/compiler';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import { CHANGE_APPROVAL_REQUIRED, CHANGE_APPROVAL_STALE, MOVE_APPROVAL_REQUIRED, } from '../../canonical-model/src/move-approval.js';
import { approvedMoveOf } from '../../runtime/src/approved-move.js';
import { readLinesOver } from './approval-lines-read.js';
import { formatCents, frozenRate, orderTotalCents, } from './commercial-amounts.js';
import { approvalCompanyPredicate, consumeMoveApproval, stagedChangeApplication, gateChangeApproval, requesterNarrowing, withOwnApproval, } from './move-approval.js';
import { approvedOperands, keepApprovedAmount, requireAmountLinkKept, } from './approved-amount.js';
import { assertRecordStateMove } from './record-state-move.js';
import { finishedLinks, holdLinks, linksThatHold, readHolds, unitNow, RECORD_STILL_HELD, writeOwnMove, } from './record-holds.js';
import { RECORD_KEPT } from '../../canonical-model/src/kept-records.js';
import { keptAfterArchive, requireNotKept, } from './kept-records.js';
import { unmetConditions } from './move-conditions.js';
import { stockBesideNote } from './stock-beside-move.js';
import { stillToComeWarning } from './ordered-for-end.js';
import { notWhileFinished, outsideBefore } from './record-stays.js';
import { linksBrought, linksDiffering } from './linked-record-facts.js';
import { LINE_STOCK_PARTS_OUT, linePartsOut, linePartsOutRefusal, } from './line-stock-out.js';
import { activeLineMoving } from './line-moving.js';
import { activeLineCostMove, costForKept, LINE_COST_OTHER_RECORD, newLineCostFor, } from './line-cost-for.js';
import { activeLinkChange, followingLinkChange, PAPERS_ENDED, } from './link-change.js';
import { linkRestsNow } from './link-rests.js';
import { ownClockOuts } from './record-finish.js';
import { asRuntime, factCatalogs, outagesOfRecord, } from './record-facts.js';
import { readPaid } from './bills-paid-fact.js';
import { goingOut } from './going-out.js';
import { creditLimitAnswer, figuresOf, figuresSeen, throughRefusal, } from './credit-limit-fact.js';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import { hasOwnRecords, ownRecordsAsOpened, ownRecordsFor, } from '../../runtime/src/role-reads.js';
import { RULE_READ_REFUSED, RULE_READ_UNSURE, ruleReadNotSeen, } from '../../runtime/src/refusal-sentences.js';
import { LINKED_RULE_READ_POLICY_INPUT_KIND } from '../../canonical-model/src/formula-validation.js';
import { sharedRecordFieldIds } from '../../canonical-model/src/role-choices.js';
import { isUnitOfItem } from '../../canonical-model/src/shared-names.js';
import { linkLabel } from './page-labels.js';
import { countsOthersRecords, creditLimitRules } from './credit-exposure.js';
import { requireAgreedWithinLimit, countedWork, requireCountedWithinLimit, } from './credit-limit-kept.js';
import { CREDIT_AMOUNTS, FIGURES_SEEN, letsThroughCredit, } from '../../canonical-model/src/credit-limit.js';
import { recordFactReads } from '../../canonical-model/src/record-fact.js';
import { undoesFinish, exchangeRecordKey, openedRecordKey, } from '../../runtime/src/opened-record-run.js';
import { aheadOfOpening, beforeOpening, lockOpeningKeys, linkedBy, openedRecordRevision, pieceAhead, piecesOfUndo, planOpenedRecord, standsOnPiece, takeOver, } from './opened-records.js';
import { MOVE_CONDITION_SENTENCES, } from '../../canonical-model/src/move-condition.js';
/**
 * X30 (X6): the writes that apply a decided staged change, by the header whose
 * editable-state guard the decision supersedes. Set only by prepareMutation's
 * change gate after the decision is consumed in the same transaction.
 */
const appliedChangeHeaders = new WeakMap();
// LINKED-STEP S1 (A3): the company a move's UPDATE returned, per request.
const movedCompanies = new WeakMap();
/** ROLE-LINE-1: a write that has not asked yet which linked fields its rules
 * may read. It is asked where the write is prepared, on its own connection. */
const ASK_RULE_READS = Object.freeze(new Set());
/** What a person may see changed while a write asked, or could not be asked. */
const RULE_READS_UNSURE = 'ruleReadsUnsure';
/** One field that a rule reads through a link, as a person may read it. */
const ruleField = (path) => `${path.readQueryId} ${path.fieldId}`;
/** Whether they may; an item's unit is read for whoever may write the line. */
const mayReadForRule = (reads, path) => isUnitOfItem(path.targetEntityId, path.fieldId) || reads.has(ruleField(path));
/** BOOKING-EDGES-1: the holders' reads this person was granted for a write. */
const holderReads = new WeakMap();
/** OWN-NAMES-1: the types of which this person sees only their own records,
 * beside the reads they were granted. Absent: not known, so nothing is theirs. */
const ownAmong = new WeakMap();
/** Reads that were granted, taken over with whose records they show. */
const takeReads = (to, granted) => {
    for (const one of granted)
        to.add(one);
    const own = ownAmong.get(granted);
    if (own)
        ownAmong.set(to, own);
    return to;
};
/** Of these reads, the ones that show this person every record: figures over
 * all of them are told through no other. */
const wholeReads = (view, granted) => {
    const own = ownAmong.get(granted);
    return new Set([...granted].filter((queryId) => {
        const read = registeredSemanticQueryFromPinnedView(view, queryId);
        return own && read && !own.has(read.sourceEntityId);
    }));
};
/** SELL-HOME-1: of a linked step's own request, the record that is pressed. */
const pressedOn = new WeakMap();
/** X30 (X6): the stable refusals of a change that needs an approval. */
const CHANGE_APPROVAL_CODES = Object.freeze({
    required: CHANGE_APPROVAL_REQUIRED,
    stale: CHANGE_APPROVAL_STALE,
    notDecidable: 'MODULE_CHANGE_APPROVAL_NOT_DECIDABLE',
    selfRefused: 'MODULE_CHANGE_APPROVAL_SELF_REFUSED',
    alreadyDecided: 'MODULE_CHANGE_APPROVAL_ALREADY_DECIDED',
});
const CHANGE_APPROVAL_MESSAGES = Object.freeze({
    required: 'This change needs an approval now: propose it, and it is applied when approved.',
    stale: 'The record or its lines changed since this change was proposed; decline it and propose again.',
    notDecidable: 'This proposed change was not found.',
    selfRefused: 'You cannot approve your own proposed change.',
    alreadyDecided: 'This proposed change was already decided.',
});
import { BUSINESS_DATE_FIELD_ID, } from '../../canonical-model/src/formula-validation-bindings.js';
import { formulaVerificationBusinessDate, parseFormulaValidationBindings, } from '../../canonical-model/src/formula-validation-projection.js';
import { withCalculatedDisplay } from '../../runtime/src/calculated-display.js';
import { MALFORMED_AGGREGATE_VALUE, observeValidationRefusals, } from '../../runtime/src/formula-validation.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_RESULT_VERSION, evaluateRegisteredOperationPrecondition, } from '../../runtime/src/semantic-operation-gateway.js';
import { QUERY_BOUNDARY_PERMISSION_ID, QUERY_POLICY_INPUT_VERSION, isCompanyListQuery, unavailableProgressResult, SEMANTIC_AGGREGATE_RESULT_VERSION, SEMANTIC_QUERY_RESULT_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { authorizeCurrentPolicy, LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, legalEntityReadScopePolicyInput, } from '../../runtime/src/request-runtime-view.js';
import { encodeSharedListCursor, SHARED_LIST_RESULT_VERSION, SharedListContractError, sharedListFigureKinds, } from '../../runtime/src/list-behavior/index.js';
import { currentPolicyVersionOf, withRecordCompanyPolicyClient, isCurrentPolicyVersion, } from './current-policy.js';
import { withReadSnapshot, withTrustedRequestRead, isStaffSessionRefusal, NoSpareConnectionError, verifyHeldStaffSession, withTrustedRequestTransaction, } from './request-context.js';
import { lockIdempotencyBinding, PostgresTrustService, } from './trust/postgres-trust-service.js';
import { BusinessWriteFenceError, holdBusinessWriteFence, WRITE_FENCE_REFUSAL_CODE, } from './write-fence.js';
import { applyLogicBlockUses, LogicBlockUseRefusal, logicBlocksUsedOn, } from './logic-block-binding.js';
import { evaluateApprovedLogicBlock } from './logic-block-runtime.js';
import { COMPANY_RULE_SENTENCES, ruledSteps, withSteps, } from '../../runtime/src/company-rules.js';
import { askRules, readRules, askedLinks, requireSameRuleInputs, rulesOnMove, } from './company-rule-press.js';
import { logicBlockCycleProblems, logicBlockSetClassification, logicBlockTargetProblem, } from '@north-star/canonical-model';
import { checkRaisedBefore, LinkedStepRefusalError, checkActionStep, checkReviewedRevisions, moveTargetNow, prepareLinkedSteps, previewLinkedSteps, readLinkedRecord, readMoveTarget, readActionTarget, runLinkedMove, runLinkedSteps, } from './linked-step-runner.js';
import { CustodyBookingRefused } from './document-stock-custody.js';
import { plannedUnitStock, readStepStock, stepStockIdentities, stepStockOperation, } from './linked-step-stock.js';
import { isReviewedLinkedAction, postsWhatItMakes, isReviewedLinkedMove, stillHeldBy, } from '../../canonical-model/src/linked-step.js';
import { actsOnTarget } from '../../canonical-model/src/step-catalog.js';
import { carryFault, passingCauseOf, } from '../../runtime/src/operation-fault.js';
import { actionKind, stepRequestId } from '../../runtime/src/step-actions.js';
import { bookedByList, planTakeBack, pressedBefore, carriedOut, pressStep, keysOfTakeBack, takeBackPlan, } from './press-steps.js';
import { sameKeys } from './same-record.js';
import { goodsHosts, goodsIdentities, goodsMoved, } from './goods-moved.js';
import { companyDayOf, readStepDraft, stepRevision } from './step-draft.js';
import { listEntries, lockOpenDrafts, mirrorRefusalSentence, namedRecords, planJournalEntries, } from './entry-plan.js';
import { lockIssueNumbers } from './issue-locks.js';
import { readStepPostings } from './step-postings.js';
import { lockStepCharges } from './step-charges-lock.js';
import { billedLineRecords, lockConflict, creditedCustomers, issuedSequences, lockStepKeys, sharedDrafts, lockStepRecords, slipsTaken, stepLockRecords, } from './step-locks.js';
import { undoneStepNotes, undoneStepValue } from './step-notes.js';
/** LOST-UNIT-2: the record type that a type of lines belongs to. */
const lineOwnerOf = (storage, entityId) => storage.relations.find((relation) => relation.ownership === 'parentScopedChild' &&
    relation.sourceEntityId === entityId)?.targetEntityId;
const artifactMediaType = 'application/vnd.northstar.canonical+json';
const identifierPattern = /^[a-z][a-z0-9_]{0,62}$/;
const unicodeCaseFoldFunctionName = 'nsm_unicode_case_fold_v1';
const sha256Pattern = /^[0-9a-f]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class ModuleRuntimeInterpreterError extends Error {
    code;
    subjectId;
    name = 'ModuleRuntimeInterpreterError';
    details;
    providerMetadata;
    constructor(code, message, subjectId = null, details = Object.freeze({}), providerMetadata = null) {
        super(message);
        this.code = code;
        this.subjectId = subjectId;
        this.details = Object.freeze({ ...details });
        this.providerMetadata = providerMetadata
            ? Object.freeze({ ...providerMetadata })
            : null;
    }
}
export class PostgresModuleRuntimeInterpreter {
    pool;
    actorIssuer;
    observeAggregateCache;
    #pinnedStorageTargets;
    #providerErrorMappings;
    #writeInvariants;
    #boundInvariants = new WeakMap();
    #trust;
    #capabilityFactories;
    #reportLimits;
    // Tests inject the instant a run captures; production reads the database clock.
    #reportClock;
    #recordFactReader;
    // Set to the sentinel only by `forReleaseVerification` (ruling A6).
    #documentNumbers = 'sequence';
    #workflowRunId;
    #validationReadPolicy;
    /**
     * G13 fix round 2 (B3): set by every query gateway built over this
     * interpreter with a policy narrowing (the get's own source, never a
     * separate option). Under it a rule's read of a total is unreadable, as the
     * get withholds the total. Fix round 3 (B3): fail closed. An interpreter
     * starts `unstated`; only a composition that states its read ingress's
     * narrowing (none, or one) moves it. A rule reads a total only under a
     * stated `none`: unstated (a workflow dispatch or any composition built
     * without the hook) or narrowed is unreadable, never "no narrowing".
     */
    #queryPolicyNarrowing = 'unstated';
    #linkedSteps;
    constructor(pool, actorIssuer, providerErrorMappings = [], observeAggregateCache = undefined, observePinnedStorageTargetCache = undefined, options = {}) {
        this.pool = pool;
        this.actorIssuer = actorIssuer;
        this.observeAggregateCache = observeAggregateCache;
        this.#linkedSteps = options.linkedSteps;
        this.#recordFactReader = options.recordFactReader;
        this.#reportLimits = { ...REPORT_READER_POLICY, ...options.reportLimits };
        this.#reportClock = options.reportClock;
        for (const [k, value] of Object.entries(this.#reportLimits))
            if (!Number.isSafeInteger(value) ||
                value < 1 ||
                value > REPORT_READER_POLICY[k])
                throw new RangeError('Invalid report reader limit ' + k);
        this.#workflowRunId = options.workflowRunId;
        this.#capabilityFactories = options.capabilityFactories ?? [];
        this.#validationReadPolicy = options.validationReadPolicy;
        this.#pinnedStorageTargets = new ValidatedPinnedStorageTargetCache(observePinnedStorageTargetCache);
        this.#providerErrorMappings = validatedProviderErrorMappings(providerErrorMappings);
        this.#writeInvariants = validatedWriteInvariantProviders(options.writeInvariants ?? []);
        this.#trust = new PostgresTrustService(pool);
    }
    /**
     * The verifier-only constructor (WRITE-FENCE-1 ruling A6). Release
     * verification arranges records for a candidate that is by design not live:
     * sentinel document numbers and the verifier-only trust service, whose
     * writes are the only ones not fenced to the live generation. No option
     * reaches this mode; an architecture test (write-fence-placement) confines
     * this factory to the release verification service and its tests.
     */
    static forReleaseVerification(pool, actorIssuer, providerErrorMappings = [], writeInvariants, validationReadPolicy, capabilityFactories) {
        const interpreter = new PostgresModuleRuntimeInterpreter(pool, actorIssuer, providerErrorMappings, undefined, undefined, {
            ...(writeInvariants && { writeInvariants }),
            ...(validationReadPolicy && { validationReadPolicy }),
            ...(capabilityFactories && { capabilityFactories }),
        });
        interpreter.#documentNumbers = 'verificationSentinel';
        interpreter.#trust = PostgresTrustService.forReleaseVerification(pool);
        return interpreter;
    }
    #boundWriteInvariants(storage) {
        let bound = this.#boundInvariants.get(storage);
        if (!bound) {
            bound = Object.assign(bindWriteInvariants(this.#writeInvariants, storage), {
                history: bindHistoryWriteInvariants(this.#writeInvariants, storage),
            });
            this.#boundInvariants.set(storage, bound);
        }
        return bound;
    }
    execute(request) {
        return 'arguments' in request
            ? this.#executeQuery(request).then((result) => {
                if (result.kind !== 'semanticQueryResult') {
                    throw failure('MODULE_QUERY_RESULT_INVALID', 'record query returned an aggregate result', request.definition.queryId);
                }
                return request.view.projections.formulaRule && result.records.length
                    ? Object.freeze({
                        ...result,
                        records: Object.freeze(result.records.map((record) => withCalculatedDisplay(request.view, request.definition, record))),
                    })
                    : result;
            })
            : this.#executeOperation(request);
    }
    async executeOpenItemDetail(request) {
        const { view, binding, scope, company, remaining } = request;
        const context = trustedContextForRequestRuntimeView(view);
        const companies = legalEntityIdsFromIssuedReadScope(scope, view);
        if (companies.length !== 1 ||
            companies[0] !== company ||
            scope.policyVersion !== view.entryPolicyVersion)
            return { kind: 'unavailable' };
        const limits = {
            ...this.#reportLimits,
            facts: Math.min(request.maximumFacts, this.#reportLimits.facts),
        };
        // RB-3a I0: the aging report reads through the same READ ONLY report
        // snapshot as every grouped report.
        const result = await withReportReadSnapshot(this.pool, context, async (client, held) => {
            if (currentPolicyVersionOf(held.policyVersion) !== view.entryPolicyVersion)
                return { kind: 'unavailable' };
            await client.query("SELECT set_config('statement_timeout',$1,true)", [
                String(Math.min(limits.statementMs, remaining())),
            ]);
            const horizon = await companyAccountHorizon(client, company);
            const storage = await this.#loadPinnedStorageTarget(client, {
                view,
                context,
            });
            return withModuleRuntimeRole(client, async () => {
                if (!(await activeReportCompany(client, storage.entities, view.tenantId, view.environmentId, company)))
                    return { kind: 'unavailable' };
                const detail = await readOpenItemDetail(client, storage, binding, {
                    tenantId: view.tenantId,
                    environmentId: view.environmentId,
                    company,
                    partyId: request.partyId,
                    partyCompanyIds: request.partyCompanyIds,
                }, limits);
                if (detail.kind !== 'detail')
                    return detail;
                const accounts = summarizeOpenItems(detail.rows, horizon.businessDate);
                const aging = accountAgingReport({ accounts, horizon });
                const balances = {
                    accounts,
                    aging,
                    ...(detail.selectedParty && {
                        selectedParty: detail.selectedParty,
                    }),
                };
                if (accounts.length > limits.groups ||
                    Buffer.byteLength(JSON.stringify(balances)) > limits.bytes)
                    return { kind: 'narrow' };
                return {
                    kind: 'accounts',
                    ...balances,
                    horizon,
                    coverage: {
                        kind: 'releasedPopulation',
                        company,
                        counterpartyEntityId: binding.population.counterpartyEntityId,
                        sourceEntityIds: binding.sources.map((s) => s.item.entityId),
                    },
                };
            });
        });
        if (result.kind === 'accounts')
            await withTrustedRequestTransaction(this.pool, context, (client) => verifyReportAuthority(client, view, remaining), remaining);
        return result;
    }
    #sourceRun(view, company, queries, remaining, { groups }) {
        const context = trustedContextForRequestRuntimeView(view);
        return {
            pool: this.pool,
            view,
            company,
            storage: (client) => this.#loadPinnedStorageTarget(client, { view, context }),
            ask: queries.askRests(view, company),
            queries,
            remaining,
            groups,
        };
    }
    /** BOOKS-REPORT-1: over what an engine lists, under the engine's own right. */
    async #executeSourceReport(request, engine, limits) {
        const { view, input, report, remaining, queries } = request;
        const verifyAuthority = (client) => verifyReportAuthority(client, view, remaining);
        const answer = await runSourceReport(this.#sourceRun(view, input.company, queries, remaining, limits), engine, input.parameters);
        if (answer.kind !== 'source')
            return answer;
        // The minute it was made is no part of what it says: a file asked for a
        // little later holds the same.
        const resultDigest = reportHash([
            view.principalId,
            view.tenantId,
            view.environmentId,
            input.company,
            view.release.releaseId,
            view.pointer.fence,
            view.entryPolicyVersion,
            report.revision.revisionId,
            input.parameters,
            {
                ...answer,
                made: null,
                ...(answer.workedOut && {
                    workedOut: { ...answer.workedOut, asAt: null },
                }),
            },
        ]);
        const page = { ...answer, resultDigest };
        if (Buffer.byteLength(JSON.stringify(page)) > limits.bytes)
            return { kind: 'narrow' };
        if (!input.export) {
            await withTrustedRequestTransaction(this.pool, trustedContextForRequestRuntimeView(view), verifyAuthority, remaining);
            return page;
        }
        // The file holds what the page showed; when that changed, look again.
        if (input.export.resultDigest !== resultDigest)
            return { kind: 'refresh' };
        const bytes = sourceReportCsv(engine, page, input.company);
        if (Buffer.byteLength(bytes) > limits.bytes)
            return { kind: 'narrow' };
        return this.#issueReportCsv(request, bytes, verifyAuthority, {
            source: engine.source.sourceId,
            times: page.times,
            today: page.today,
            rows: page.parts.reduce((all, part) => all + part.rows.length, 0),
        });
    }
    /** Whether the engine shows this person anything here (menus, links). */
    sourceReportReadable(request) {
        return sourceReadable(this.#sourceRun(request.view, request.company, request.queries, () => this.#reportLimits.deadlineMs, this.#reportLimits), request.reads);
    }
    /** REPORT-OPENS-1: the records behind a figure, read as the figure is. */
    async executeReportRecords(request) {
        const answer = await this.executeGrouped(request, {
            figure: request.figure,
            offset: request.offset,
            count: request.input.pageSize,
        });
        if (answer.kind === 'records')
            return answer;
        return { kind: answer.kind === 'narrow' ? 'narrow' : 'unavailable' };
    }
    async executeGrouped(request, open) {
        const { view, input, report, remaining } = request;
        const context = trustedContextForRequestRuntimeView(view);
        const companies = legalEntityIdsFromIssuedReadScope(request.scope, view);
        if (companies.length !== 1 ||
            companies[0] !== input.company ||
            request.scope.policyVersion !== view.entryPolicyVersion)
            return { kind: 'unavailable' };
        const limits = {
            ...this.#reportLimits,
            facts: Math.min(this.#reportLimits.facts, request.maximumFacts),
        };
        if (input.pageSize > limits.page)
            return { kind: 'narrow' };
        const { reads: engine } = request;
        if (engine === null)
            return { kind: 'gone' };
        if (engine)
            return open
                ? { kind: 'unavailable' }
                : this.#executeSourceReport(request, engine, limits);
        // NEW-YEAR-1: what is read, where a first day was moved.
        let used = input;
        let moved = {};
        const snapshot = await withReportReadSnapshot(this.pool, context, async (client) => {
            // I0: a report run reads only inside a READ ONLY snapshot, staff
            // sessions included; it never writes a ledger, stock or booking row.
            const sealed = await client.query("SELECT pg_catalog.set_config('statement_timeout',$1,true), pg_catalog.current_setting('transaction_read_only') AS read_only", [String(Math.min(limits.statementMs, remaining()))]);
            if (sealed.rows[0]?.read_only !== 'on')
                throw new Error('Report snapshot is not read-only');
            const storage = await this.#loadPinnedStorageTarget(client, {
                view,
                context,
            });
            const entity = requiredEntity(storage, report.revision.body.source.entityId);
            const horizon = await reportHorizon(client, view.tenantId, this.#reportClock?.());
            return withModuleRuntimeRole(client, async () => {
                if (!(await activeReportCompany(client, storage.entities, view.tenantId, view.environmentId, input.company)))
                    return { kind: 'unavailable' };
                ({ input: used, moved } = await withMovedDays(client, report, input));
                const asked = { ...request, input: used };
                const scoped = (scope) => scope ? { [scope.operand.parameterId]: input.company } : {};
                if (open || report.revision.body.version !== 'grouped-report/v1') {
                    const links = report.links ?? [];
                    // Every join carries its own issued narrowing, or none runs.
                    if ((request.linkFilterPlans?.length ?? 0) !== links.length)
                        return { kind: 'unavailable' };
                    const linkEntities = links.map((l) => requiredEntity(storage, l.entityId));
                    const reading = [
                        client,
                        entity,
                        linkEntities,
                        asked,
                        horizon,
                        {
                            grain: (alias, values, predicates) => appendQueryFilterPredicates(entity, request.filterPlans, values, predicates, alias, scoped(report.legalEntityScope)),
                            link: (i, alias, values, predicates) => {
                                const plans = request.linkFilterPlans?.[i];
                                if (!plans) {
                                    predicates.push('FALSE');
                                    return;
                                }
                                // The company master is tenant-shared physically. A
                                // link group resolves it only inside the working company.
                                if (linkGroupsBody(report.revision.body) &&
                                    linkEntities[i].legalEntityMaster) {
                                    predicates.push(qualified(alias, linkEntities[i].recordIdentity.column) +
                                        ' = ' +
                                        parameter(values, input.company) +
                                        '::uuid');
                                }
                                appendQueryFilterPredicates(linkEntities[i], plans, values, predicates, alias, scoped(links[i].legalEntityScope));
                            },
                        },
                        limits,
                        (table, index, keys) => reportIndexReady(client, table, index, keys),
                    ];
                    return open
                        ? readFigureRecords(open, ...reading)
                        : readGroupedSnapshotV2(...reading);
                }
                return readGroupedSnapshot(client, entity, asked, horizon, (values, predicates) => appendQueryFilterPredicates(entity, request.filterPlans, values, predicates, undefined, report.legalEntityScope
                    ? {
                        [report.legalEntityScope.operand.parameterId]: input.company,
                    }
                    : {}), limits);
            });
        });
        remaining();
        if ('kind' in snapshot) {
            if (snapshot.kind !== 'records')
                return snapshot;
            await withTrustedRequestTransaction(this.pool, context, (client) => verifyReportAuthority(client, view, remaining), remaining);
            return Buffer.byteLength(JSON.stringify(snapshot)) <= limits.bytes
                ? { ...snapshot, ...(Object.keys(moved).length && { moved }) }
                : { kind: 'narrow' };
        }
        // Bound to the days that were read: the page's links carry those.
        const paged = reportPage(view, report, used, snapshot, limits);
        if (paged.kind !== 'page')
            return paged;
        const page = Object.keys(moved).length ? { ...paged, moved } : paged;
        const verifyAuthority = (client) => verifyReportAuthority(client, view, remaining);
        if (!input.export) {
            await withTrustedRequestTransaction(this.pool, context, verifyAuthority, remaining);
            return Buffer.byteLength(JSON.stringify(page)) <= limits.bytes
                ? page
                : { kind: 'narrow' };
        }
        const bytes = reportCsv(report, snapshot, input.company, voidPapersLeftOut(report, input));
        if (Buffer.byteLength(bytes) > limits.bytes)
            return { kind: 'narrow' };
        const issued = { ...request, input: used };
        return this.#issueReportCsv(issued, bytes, verifyAuthority, {
            measures: report.revision.body.measures.map((m) => m.measureId),
            horizon: snapshot.horizon,
            facts: snapshot.facts,
            groups: snapshot.groups.length,
            totals: snapshot.totals.length,
        });
    }
    /** The file is handed over only once its receipt is stored. */
    async #issueReportCsv({ view, input, report, remaining }, bytes, verifyAuthority, counted) {
        const context = trustedContextForRequestRuntimeView(view);
        const actor = await this.actorIssuer.issue(context);
        const receiptId = randomUUID();
        const digest = createHash('sha256').update(bytes).digest('hex');
        const metadata = Object.fromEntries(Object.entries({
            companyId: input.company,
            fence: view.pointer.fence,
            reportId: report.revision.reportId,
            revisionId: report.revision.revisionId,
            parameterDigest: reportHash(input.voidPapers
                ? [input.parameters, input.voidPapers]
                : input.parameters),
            ...counted,
            format: 'csv',
            byteCount: Buffer.byteLength(bytes),
            outputDigest: digest,
        }).map(([k, value]) => [k, classified('INTERNAL', value)]));
        await this.#trust.executeAcceptedMutation(context, actor, {
            actionId: 'northstar.runtime:action.issue_report_csv',
            channel: 'UI',
            causationId: null,
            correlationId: randomUUID(),
            invocationId: receiptId,
            metadata,
            releaseId: view.release.releaseId,
            releaseContentHash: view.release.contentHash,
            policy: {
                decision: 'ALLOW',
                evaluatorVersion: 'northstar.postgres-current-policy/v1',
                policyVersion: view.entryPolicyVersion,
                relevantInputs: metadata,
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            },
            change: {
                changeDocumentId: randomUUID(),
                recordType: 'northstar.runtime:entity.report_issuance',
                recordId: receiptId,
                revision: 1,
                changes: [
                    {
                        fieldId: 'outputDigest',
                        classification: 'INTERNAL',
                        oldState: { state: 'ABSENT' },
                        newState: { state: 'VALUE', value: digest },
                    },
                ],
            },
            event: {
                eventId: randomUUID(),
                eventType: 'northstar.runtime:event.report_issued',
                eventSchemaVersion: 'northstar.report-issued/v1',
                payload: metadata,
            },
            outbox: { outboxId: randomUUID(), deduplicationKey: receiptId },
        }, verifyAuthority);
        remaining();
        return { kind: 'csv', bytes, receiptId };
    }
    async executeAggregate(request) {
        const result = await this.#executeQuery(request);
        if (result.kind !== 'semanticAggregateResult') {
            throw failure('MODULE_AGGREGATE_RESULT_INVALID', 'aggregate query returned a record result', request.definition.queryId);
        }
        return result;
    }
    runTogether(context, attemptId, work) {
        return commitConfirmedSteps(this.pool, context, attemptId, work);
    }
    /** STEPS-1 (c): the same run, undone at its end, for a review. */
    rehearseTogether(context, attemptId, work, patient = false) {
        return rehearseConfirmedSteps(this.pool, context, attemptId, work, patient);
    }
    /** STEPS-1: one engine action of the list, under a request of its own. */
    withStepRequest(view, requestId, run) {
        return withConfirmedStepRequest(view, requestId, run);
    }
    /** STEPS-1: the revision an engine action of the list is asked with. */
    /** BILL-FIRST-1: a record a step posts that no step made, as `StepDraft`. */
    standingRecord(request) {
        const { step, recordId } = request;
        return withRecordWrite(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            return {
                stepId: step.stepId,
                entityId: step.targetEntityId,
                recordIds: [recordId],
                digest: '',
                ...(await companyDayOf(client, requiredEntity(storage, step.targetEntityId), recordId, (run) => withModuleRuntimeRole(client, run))),
            };
        });
    }
    stepRevision(request) {
        return withRecordWrite(this.pool, request.context, async (client) => stepRevision(client, await this.#loadPinnedStorageTarget(client, request), request, (run) => withModuleRuntimeRole(client, run)));
    }
    #pressRead(request, work) {
        return withRecordWrite(this.pool, request.context, async (client) => work({
            client,
            storage: await this.#loadPinnedStorageTarget(client, request),
            view: request.view,
            scope: request.context,
            under: (run) => withModuleRuntimeRole(client, run),
        }));
    }
    async #pressCompany(read, step, entityId, recordId) {
        const own = await read.under(() => readActionTarget(read.client, read.storage, { stepId: step.stepId, targetEntityId: entityId }, recordId));
        if (!own?.company)
            throw new LinkedStepRefusalError('unavailable', step.stepId);
        return own.company;
    }
    #pressedType(view, operationId) {
        const effect = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.operationId === operationId)?.effect;
        if (effect?.kind !== 'transitionStateEffect')
            throw new LinkedStepRefusalError('refused', operationId);
        return effect.entity.targetId;
    }
    /** LOST-UNIT-1B: `press-steps.ts`, in the list's own transaction. */
    async pressStep(request) {
        return this.#pressRead(request, async (read) => (await pressedBefore(read, request.press))
            ? null
            : this.#pressStep(read, request));
    }
    async #pressStep(read, request) {
        const { step } = request;
        // RENT-STOPS-1: a step on a record linked to it is that record's company.
        const owner = step.acts && actsOnTarget(step.acts)
            ? step.targetEntityId
            : this.#pressedType(request.view, request.press.operationId);
        const answer = await pressStep(read, step, {
            recordId: request.recordId,
            company: await this.#pressCompany(read, request.step, owner, request.recordId),
            requestKey: request.requestKey,
            given: request.given,
            ...(request.moment === undefined ? {} : { moment: request.moment }),
            pressed: {
                entityId: this.#pressedType(request.view, request.press.operationId),
                recordId: request.pressedRecordId ?? request.recordId,
            },
        });
        if (request.step.acts === 'addLine') {
            const line = String(answer.input.recordId);
            // LOST-UNIT-2: a line may add to a table of the record it belongs to.
            letActionWriteLine(lineOwnerOf(read.storage, request.step.targetEntityId) ?? owner, line);
            if (answer.takes)
                letActionTakeNumber(line, answer.takes);
        }
        return answer;
    }
    /** LOST-SAYS-1: `carriedOut`, read in the list's own transaction. */
    async carriedOut(request) {
        const { press, recordId, steps, view } = request;
        return this.#pressRead(request, async (read) => {
            if (!(await pressedBefore(read, press)))
                return null;
            const entityId = this.#pressedType(view, press.operationId);
            const company = (await read.under(() => readActionTarget(read.client, read.storage, { stepId: press.operationId, targetEntityId: entityId }, recordId)))?.company ?? null;
            const found = await carriedOut(read, press, steps, { entityId, recordId }, company);
            return found && { ...found, company };
        });
    }
    async takeBackPlan(request) {
        const entityId = this.#pressedType(request.view, request.press.operationId);
        const owners = new Map();
        const plan = await this.#pressRead(request, async (read) => {
            if (await pressedBefore(read, request.press))
                return null;
            const found = await takeBackPlan(read, request.step.undoes, { entityId, recordId: request.recordId }, await this.#pressCompany(read, request.step, entityId, request.recordId), request.mayRead);
            for (const { entityId: line } of found.removes)
                owners.set(line, lineOwnerOf(read.storage, line) ?? entityId);
            return found;
        });
        for (const { entityId: line, recordId } of plan?.removes ?? [])
            letActionWriteLine(owners.get(line) ?? entityId, recordId);
        return plan;
    }
    planTakeBack(view, context, plan) {
        return this.#pressRead({ view, context }, (read) => planTakeBack(read, plan.company, plan));
    }
    takeBackRefusal(error) {
        const { sentence } = (error ?? {});
        return (mirrorRefusalSentence(error) ??
            (typeof sentence === 'string' ? sentence : null));
    }
    /** STEPS-1 (c): what an engine action of the list drafted, in its transaction. */
    async readStepDraft(request) {
        const { view, step } = request;
        const kind = actionKind(step, parsePinnedOperationCatalog(view.projections.operation.payload), view.projections.surface.payload
            .documentGenerations);
        if (!kind)
            throw new LinkedStepRefusalError('refused', step.stepId);
        return withRecordWrite(this.pool, request.context, async (client) => readStepDraft(client, await this.#loadPinnedStorageTarget(client, request), view, {
            stepId: step.stepId,
            operationId: step.operationId,
            kind,
            requestKey: request.requestKey,
            press: request.press,
            result: request.result,
            posted: request.posted,
            entityId: step.targetEntityId,
            makes: step.makes,
        }, (run) => withModuleRuntimeRole(client, run)));
    }
    async recordNonAccepted(request) {
        // CREDIT-PART-1: a refused step of an all-or-nothing attempt has already
        // ended their transaction; the gateway records it once that is undone.
        if (recordWriterAttempt(this.pool, request.context)?.whole)
            return;
        const actor = await this.actorIssuer.issue(request.context);
        const metadata = Object.freeze({
            operationId: classified('INTERNAL', request.operationId),
            requestKind: classified('INTERNAL', 'generic-o0'),
            // LINKED-STEP-MOVE (amendment 14): a refused step's trace on A.
            ...Object.fromEntries(Object.entries(request.failureDetails ?? {}).map(([key, value]) => [
                key,
                classified('INTERNAL', value),
            ])),
        });
        await this.#trust.recordNonAcceptedInvocation(request.context, actor, Object.freeze({
            actionId: request.operationId,
            causationId: null,
            channel: request.channel,
            correlationId: randomUUID(),
            failureCode: request.failureCode,
            invocationId: randomUUID(),
            metadata,
            outcome: request.outcome,
            policy: Object.freeze({
                decision: request.policyDecision,
                evaluatorVersion: 'northstar.semantic-gateway-policy-evaluator/v1',
                policyVersion: request.policyVersion,
                relevantInputs: metadata,
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            }),
            releaseContentHash: request.view.release.contentHash,
            releaseId: request.view.release.releaseId,
        }));
    }
    async #executeQuery(request) {
        // Clocked totals require more than one statement: the parent membership
        // and each count/sum must observe the same set of ended entries. Reuse
        // an enclosing page snapshot, or open one for a standalone get.
        const clocked = request.definition.queryType === 'get'
            ? (request.definition.rollups ?? []).flatMap((total) => total.source === 'timeEntries' ||
                // MADE-PLAN-1: the links and the amounts are two reads as well.
                total.source === 'made' ||
                // FACTS-OF-DATES-1: so is the time of a booking.
                total.source === 'booking' ||
                total.aggregandTotal?.source === 'timeEntries'
                ? [total.fieldId]
                : [])
            : [];
        // BATCH-263: a write under way is no snapshot. An engine's button in a list
        // of steps reads its record back inside the action's write, and a record
        // that shows clocked hours refused the whole action there. Its hours are
        // left out as for a person who may not see them: named, never a number.
        if (clocked.length && insideRecordWrite())
            return this.#queryInContext(withoutTotals(request, clocked), false);
        return clocked.length
            ? withReadSnapshot(this.pool, () => this.#queryInContext(request, true), {
                joinExisting: true,
                retry: false,
            })
            : this.#queryInContext(request, false);
    }
    async #queryInContext(request, clocked) {
        try {
            // A company-scoped aggregate keeps a cached anchor (an advisory lock
            // and an insert), so it is no pure read: it never joins a page's read
            // snapshot and runs in its own transaction, as before (SPEED-1).
            if (request.definition.queryType === 'aggregate')
                return await withRecordWrite(this.pool, request.context, async (client) => {
                    // The anchor this transaction may write is cached evidence of a
                    // read authorized under the scope's policy version: written only
                    // while that version is still the live one (SPEED-1 S5).
                    await assertScopePolicyCurrent(client, request);
                    const storage = await this.#loadPinnedStorageTarget(client, request);
                    return withModuleRuntimeRole(client, () => executeQueryOnClient(client, storage, request, this.observeAggregateCache, null, this.#recordFactReader));
                });
            if (request.definition.queryType === 'list' &&
                isRecord(request.arguments) &&
                'timelinePage' in request.arguments) {
                const req = request, ask = TimelinePageInput.parse(req.arguments &&
                    req.arguments.timelinePage);
                const timeline = timelineBinding(req.view, req.definition, ask);
                return await withTrustedRequestRead(this.pool, req.context, async (client, snapshot) => {
                    const storage = await this.#loadPinnedStorageTarget(client, req);
                    const axis = timeline.body.axis;
                    const cal = axis.kind === 'iana'
                        ? {
                            zone: axis.zone,
                            boundary: '00:00:00',
                            id: axis.zone,
                            version: 0,
                        }
                        : (await client.query('SELECT time_zone AS zone,business_day_boundary::text AS boundary,calendar_id AS id,version FROM platform.business_calendar_read($1)', [ask.company])).rows[0];
                    if (!cal)
                        throw new Error('calendar.undeclared');
                    if (timeline.body.sources[0]?.kind === 'plannedWork')
                        return readWorkPlan(client, storage, req, snapshot, ask, timeline, cal);
                    return withModuleRuntimeRole(client, () => readRelatedTimeline(client, storage, req, snapshot, ask, timeline, cal.zone, cal.boundary, cal.id, cal.version));
                });
            }
            if (request.definition.queryType === 'list' &&
                request.definition.readModel?.binding === BOOKING_WINDOW_BINDING)
                return await withTrustedRequestRead(this.pool, request.context, (client) => readBookingWindow(client, request));
            if (request.arguments?.calendarPage !==
                undefined) {
                const req = request;
                const { input, view } = calendarBinding(req);
                const loaded = await withTrustedRequestRead(this.pool, req.context, async (client, snapshot) => {
                    const storage = await this.#loadPinnedStorageTarget(client, req);
                    let zone, boundary = '00:00:00.000';
                    if (view.body.axis.kind === 'iana')
                        zone = view.body.axis.zone;
                    else {
                        if (!input.company)
                            throw failure('MODULE_LIST_FIELD_INVALID', 'Choose a working company.');
                        const calendar = await client.query('SELECT time_zone AS zone,business_day_boundary::text AS boundary FROM platform.business_calendar_read($1)', [input.company]);
                        if (!calendar.rows[0])
                            throw failure('MODULE_LIST_FIELD_INVALID', 'Business calendar unavailable.');
                        ({ zone, boundary } = calendar.rows[0]);
                    }
                    if (snapshot)
                        return { storage, zone, boundary };
                    return {
                        result: await withModuleRuntimeRole(client, () => readCalendarPage(client, storage, req, null, input, view, zone, boundary)),
                    };
                });
                if ('result' in loaded)
                    return loaded.result;
                return withTrustedRequestRead(this.pool, req.context, async (client, snapshot) => {
                    const read = () => readCalendarPage(client, loaded.storage, req, snapshot, input, view, loaded.zone, loaded.boundary);
                    return snapshot ? read() : withModuleRuntimeRole(client, read);
                }, MODULE_RUNTIME_READ_ROLE);
            }
            if (request.arguments?.mapPage !==
                undefined) {
                if (request.definition.queryType !== 'list' ||
                    request.definition.readModel ||
                    request.list)
                    throw failure('MODULE_LIST_FIELD_INVALID', 'Invalid Map collection.');
                const mapRequest = request;
                return await withRecordRead(this.pool, request.context, async (client, snapshot) => {
                    const storage = await this.#loadPinnedStorageTarget(client, request);
                    const candidates = await withModuleRuntimeRole(client, () => readMapCandidates(client, storage, mapRequest, snapshot));
                    return finishMapPage(client, mapRequest, candidates);
                });
            }
            // The pinned storage target is read as the runtime login role (release
            // artifacts); alone, the read then switches to the module role itself.
            const loaded = await withRecordRead(this.pool, request.context, async (client, snapshot) => {
                if (clocked &&
                    (!snapshot ||
                        // The candidate verifier issues a synthetic policy. As in
                        // assertScopePolicyCurrent, only this provider's live policy
                        // version identifies a PostgreSQL epoch.
                        (isCurrentPolicyVersion(request.view.entryPolicyVersion) &&
                            currentPolicyVersionOf(snapshot.policyVersion) !==
                                request.view.entryPolicyVersion)))
                    throw failure('MODULE_READ_SCOPE_POLICY_CHANGED', 'Clocked totals require the authorized snapshot.');
                const pinned = await this.#loadPinnedStorageTarget(client, request);
                const storage = this.#documentNumbers === 'verificationSentinel' &&
                    request.definition.queryType === 'resolve'
                    ? await withoutUnbuiltFolds(client, pinned, request.definition.sourceEntityId)
                    : pinned;
                if (snapshot)
                    return { storage };
                if ('companyListScope' in request && request.companyListScope)
                    await assertScopePolicyCurrent(client, request);
                return {
                    result: await withModuleRuntimeRole(client, () => executeQueryOnClient(client, storage, request, this.observeAggregateCache, null, this.#recordFactReader)),
                };
            });
            if ('result' in loaded)
                return loaded.result;
            // In a page's read snapshot the read runs as the module role the
            // snapshot holds (verified once per snapshot), and an identical read --
            // the same query, arguments, plans and company scope on the same
            // release -- runs once: the snapshot cannot change between the two.
            return await withRecordRead(this.pool, request.context, async (client, snapshot) => {
                const execute = () => executeQueryOnClient(snapshot ? statementMemoClient(client, snapshot) : client, loaded.storage, request, this.observeAggregateCache, snapshot, this.#recordFactReader);
                // The snapshot finished in between: a read of its own, as alone.
                if (!snapshot) {
                    if ('companyListScope' in request && request.companyListScope)
                        await assertScopePolicyCurrent(client, request);
                    return withModuleRuntimeRole(client, execute);
                }
                const key = identicalReadKey(request);
                return key === null ? execute() : snapshot.memo(key, execute);
            }, MODULE_RUNTIME_READ_ROLE);
        }
        catch (error) {
            if (request.definition.queryType === 'get' &&
                request.definition.readModel?.capability.targetId ===
                    PROGRESS_REMAINING_CAPABILITY &&
                error instanceof ModuleRuntimeInterpreterError &&
                error.code === 'MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND')
                return unavailableProgressResult(request.definition.queryId);
            if (error instanceof NoSpareConnectionError)
                throw error;
            throw providerBoundaryFailure(error, request.definition.sourceEntityId, this.#providerErrorMappings);
        }
    }
    /**
     * HELD-SESSION-2: decide on the connection this write already holds. The
     * write holds the signed-in person's session row, so a decision on a second
     * connection would wait for it for ever. The session is verified again and
     * the same live policy read runs here; a decision asked for under the module role is read as the trusted
     * runtime login, the only role that may read grants.
     */
    #decideOnWrite(client, context, decide) {
        return asTrustedRuntimeLogin(client, async () => {
            await verifyHeldStaffSession(client, context);
            return withRecordCompanyPolicyClient(this.pool, client, context, decide);
        });
    }
    /**
     * LINK-START-1: each place a value starts from is read by the writer's own
     * right: the record type and its company as a get of the record is, the
     * fields as the page withholds them, and whose record it is.
     */
    #startReads(request) {
        // One press asks once per type, field and company, and reads a linked
        // record once, whatever number of lines it makes.
        const rights = new Map();
        const may = async (client, storage, { entityId, recordId, fieldIds, company }) => {
            if (this.#documentNumbers === 'verificationSentinel')
                return true;
            const { view, context } = request;
            const companies = company === null ? [] : [company];
            const key = JSON.stringify([entityId, fieldIds, company]);
            const decided = rights.get(key);
            const asked = decided ??
                this.#decideOnWrite(client, context, async () => {
                    if (!this.#validationReadPolicy ||
                        !(await this.#authorizeLinkTargetRead({ view, policyVersion: null }, company, entityId)))
                        return null;
                    const policy = await this.#validationReadPolicy(view.release.releaseId);
                    const hidden = await fieldsWithheldFrom(policy, view, fieldIds, undefined, companies);
                    if (fieldIds.some((id) => hidden.has(id)))
                        return null;
                    return hasOwnRecords(view)
                        ? ((await ownRecordsFor(policy, view, companies)).get(entityId) ??
                            [])
                        : [];
                });
            rights.set(key, asked);
            const own = await asked;
            return (own !== null &&
                (own.length === 0 ||
                    (await isOwnRecord(client, storage, recordId, own))));
        };
        return { may, records: new Map() };
    }
    #quantityGrant(context, view, policyVersion) {
        const decide = async (queryId, company) => {
            const query = registeredQueryFromPinnedView(view, queryId);
            if (!query ||
                query.lifecycle !== 'active' ||
                query.tier !== 'q0' ||
                query.queryType !== 'list' ||
                query.readModel ||
                inspectPredicateForExecution(query.filter).outcome !== 'accepted' ||
                !this.#validationReadPolicy)
                return false;
            const policy = await this.#validationReadPolicy(view.release.releaseId);
            try {
                await issueLegalEntityReadScope(policy, view, [company]);
                for (const permission of [
                    QUERY_BOUNDARY_PERMISSION_ID,
                    query.permissionId,
                ]) {
                    const decision = await authorizeCurrentPolicy(policy, view, permission, {
                        arguments: { legalEntityId: company },
                        kind: permission === QUERY_BOUNDARY_PERMISSION_ID
                            ? 'semanticQueryPolicyInput'
                            : 'registeredSemanticDependentReadPolicyInput',
                        queryId,
                        requestId: view.requestId,
                        schemaVersion: QUERY_POLICY_INPUT_VERSION,
                    });
                    if (decision.decision !== 'ALLOW' ||
                        decision.policyVersion !== policyVersion)
                        return false;
                }
                return true;
            }
            catch (error) {
                // The session's own refusal is never read as a missing permission.
                if (isStaffSessionRefusal(error))
                    throw error;
                return false;
            }
        };
        const mayTouchLine = (client, operation, line, company) => this.#decideOnWrite(client, context, async () => {
            // Not known which roles give it: held to its own lines.
            const groups = this.#validationReadPolicy &&
                (await authorizeCurrentPolicy(await this.#validationReadPolicy(view.release.releaseId), view, operation.permissionId, Object.freeze({
                    arguments: Object.freeze({}),
                    kind: ROLE_READS_POLICY_INPUT_KIND,
                    operationId: operation.operationId,
                    requestId: view.requestId,
                    schemaVersion: QUERY_POLICY_INPUT_VERSION,
                }))).heldRoleGroups;
            const own = new Set(operation.ownRoleKeys.map(companyRoleKey));
            if (groups &&
                !everyHeldRoleKept(groups, company ? [company] : [], (role) => own.has(role)))
                return true;
            return madeByPerson(client, context, line);
        });
        const isTheirs = async (client, storage, { entityId, recordId }, company) => {
            if (!hasOwnRecords(view))
                return true;
            const own = await this.#decideOnWrite(client, context, async () => this.#validationReadPolicy
                ? ownRecordsAsOpened(await this.#validationReadPolicy(view.release.releaseId), view, company)
                : null);
            const plans = own?.get(entityId);
            return (own !== null &&
                (!plans || (await isOwnRecord(client, storage, recordId, plans))));
        };
        return Object.assign((client, queryId, company) => this.#decideOnWrite(client, context, () => decide(queryId, company)), { mayTouchLine, isTheirs });
    }
    /** ROLE-SHARED-2: what the page of a press by a tick asks before anybody
     * types. The press asks the same again where it writes. */
    async offerTickPress({ context, operationId, recordId, companyIds, }) {
        return withTrustedRequestRead(this.pool, context, async (client) => {
            const { rows } = await client.query('SELECT offered,never FROM platform.role_shared_offer($1,$2,$3)', [
                companyIds,
                operationId,
                recordId !== null && uuidPattern.test(recordId) ? recordId : null,
            ]);
            return {
                companyIds: rows[0].offered,
                neverFieldIds: rows[0].never,
            };
        });
    }
    /** LINK-START-1: read in the places the owner named, by this person's own
     * right, in the company of the new record. Nothing is written. */
    async suggestLinks({ definition, relations, company, ...request }) {
        // What is no ID suggests nothing; the save that follows refuses it.
        const links = Object.fromEntries(Object.entries(relations).filter(([, id]) => uuidPattern.test(id)));
        if (company !== null && !uuidPattern.test(company))
            return [];
        return withTrustedRequestTransaction(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const entity = requiredEntity(storage, definition.effect.entity.targetId);
            const contract = definition.inputContract?.systemInput;
            const input = {
                recordId: randomUUID(),
                expectedRevision: null,
                patch: {},
                relations: links,
                systemInput: contract && company !== null ? { contract, value: company } : null,
            };
            const reads = this.#startReads(request);
            return withModuleRuntimeRole(client, async () => {
                const found = [];
                for (const rule of suggestedStarts(definition.inputContract)) {
                    if (relations[rule.fieldId])
                        continue;
                    const { value, basis } = await readPlaces(client, storage, entity, rule, input, links, 0, reads);
                    if (typeof value === 'string' && basis !== null)
                        found.push({
                            relationId: rule.fieldId,
                            recordId: value,
                            from: basis,
                        });
                }
                return found;
            });
        });
    }
    async previewLineFill(request) {
        return withTrustedRequestTransaction(this.pool, request.context, async (client) => {
            const scope = await this.#openLineFill(client, request);
            return withModuleRuntimeRole(client, async () => {
                // BOM-2: an append is refused only by a live fill of this source image.
                if (request.binding.mode !== 'append')
                    await assertLineFillEmpty(client, scope, request.binding, request.recordId);
                const preview = await readLineFillPreview(client, request, scope);
                if (request.binding.mode === 'append')
                    await assertLineFillEmpty(client, scope, request.binding, request.recordId, null, preview.source);
                return {
                    rows: preview.rows,
                    input: preview.input,
                    ...(preview.notes ? { notes: preview.notes } : {}),
                };
            });
        });
    }
    /** Read without locks; what changed since is refused as a stale preview. */
    async #lockCopiedStock(client, request) {
        const { view, binding, context, recordId } = request;
        const catalog = view.projections.operation.payload;
        if (!holdsArrivalsFor(catalog, binding.targetLineEntity))
            return;
        const storage = await this.#loadPinnedStorageTarget(client, request);
        const target = requiredEntity(storage, binding.targetEntity);
        const lines = requiredEntity(storage, binding.sourceLineEntity);
        const columnOf = (relationId) => storage.relations.find((r) => r.relationId === relationId)?.relationColumn
            .physicalName;
        const links = binding.map.flatMap(({ from, to }) => {
            const column = columnOf(from);
            return column === undefined ? [] : [{ to, column }];
        });
        await withModuleRuntimeRole(client, async () => {
            const { rows } = await client.query(`SELECT DISTINCT ${links.map(({ column }, at) => `l.${quoted(column)}::text AS c${String(at)}`).join(', ') || 'NULL AS none'}
           FROM north_star_module.${quoted(lines.physicalTableName)} l
           JOIN north_star_module.${quoted(target.physicalTableName)} t
             ON t.${quoted(columnOf(binding.sourceLink))} = l.${quoted(columnOf(binding.sourceLines))}
            AND t.tenant_id = l.tenant_id AND t.environment_id = l.environment_id
          WHERE t.tenant_id = north_star_internal.trusted_tenant_id()
            AND t.environment_id = north_star_internal.trusted_environment_id()
            AND t.${quoted(target.recordIdentity.column)} = $1
            AND l.${quoted(lines.archive.archivedAtColumn)} IS NULL`, [recordId]);
            await lineStockHoldIdentities(client, storage, catalog, rows.map((row) => ({
                operationId: request.create.operationId,
                effectKind: 'createRecordEffect',
                entityId: binding.targetLineEntity,
                recordId,
                relations: {
                    ...Object.fromEntries(links.map(({ to }, at) => [to, row[`c${String(at)}`]])),
                    [binding.targetLines]: recordId,
                },
            })), context);
        });
    }
    async #openLineFill(client, request) {
        const { view, binding } = request;
        const fenced = await holdBusinessWriteFence(client, {
            ...view.pointer,
            releaseId: view.release.releaseId,
        });
        if (!fenced ||
            (await lockedPolicyVersion(client, request)) !== view.entryPolicyVersion)
            throw new LineFillRefusal('lineFill.stalePreview');
        const storage = await this.#loadPinnedStorageTarget(client, request);
        const target = requiredEntity(storage, binding.targetEntity);
        const source = requiredEntity(storage, binding.sourceEntity);
        const link = storage.relations.find((r) => r.relationId === binding.sourceLink);
        if (!target.legalEntity)
            throw new LineFillRefusal('lineFill.sourceUnavailable');
        const companyColumn = quoted(target.legalEntity.column);
        // Discover only the keys needed for authorization and the stable lock order.
        const routing = await withModuleRuntimeRole(client, () => client.query(`SELECT ${companyColumn} AS company, ${quoted(link.relationColumn.physicalName)} AS source
       FROM north_star_module.${quoted(target.physicalTableName)}
       WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
       AND ${quoted(target.recordIdentity.column)}=$1 AND ${quoted(target.archive.archivedAtColumn)} IS NULL`, [request.recordId]));
        const route = routing.rows[0];
        if (routing.rowCount !== 1 || !route?.source)
            throw new LineFillRefusal('lineFill.sourceUnavailable');
        const { company } = route;
        const unseen = await withRecordCompanyPolicyClient(this.pool, client, request.context, () => request.authorize(company));
        const sources = await withModuleRuntimeRole(client, async () => {
            if (!(await lockActiveCompany(client, storage, company)))
                throw new LineFillRefusal('lineFill.sourceUnavailable');
            const keys = [
                { entity: target, id: request.recordId },
                { entity: source, id: route.source },
            ];
            keys.sort((a, b) => {
                const x = a.entity.entityId + '/' + a.id.toLowerCase(), y = b.entity.entityId + '/' + b.id.toLowerCase();
                return x < y ? -1 : x > y ? 1 : 0;
            });
            const rows = new Map();
            for (const { entity, id } of keys) {
                const extra = entity === target ? [link.relationColumn.physicalName] : [];
                const locked = await fillRecords(client, entity, company, entity.recordIdentity.column, id, 'FOR UPDATE', extra);
                if (locked.length !== 1)
                    throw new LineFillRefusal('lineFill.sourceUnavailable');
                rows.set(entity.entityId + id.toLowerCase(), locked[0]);
            }
            const targetRow = rows.get(target.entityId + request.recordId.toLowerCase());
            if (targetRow[link.relationColumn.physicalName] !== route.source)
                throw new LineFillRefusal('lineFill.stalePreview');
            return {
                header: rawRecord(target, targetRow),
                template: rawRecord(source, rows.get(source.entityId + route.source)),
            };
        });
        return { storage, company, unseen: new Set(unseen), ...sources };
    }
    async executeLineFill(request, confirmation, channel) {
        const { binding, context, view, recordId } = request;
        const { input, idempotencyKey } = confirmation;
        const actor = await this.actorIssuer.issue(context);
        const inputDigest = digestOperationInput(input);
        const writer = {
            view,
            context,
            channel,
            idempotencyKey,
            input,
            inputDigest,
            definition: request.create,
            readBackDefinition: request.readBack,
            parentGuards: request.parentGuards,
            policyVersion: view.entryPolicyVersion,
        };
        let scope;
        const pendingReceipt = this.#trust.executeIdempotentAcceptedMutation(context, actor, {
            actionId: binding.id,
            idempotencyKey,
            inputDigest,
            ...view.pointer,
            releaseId: view.release.releaseId,
            releaseContentHash: view.release.contentHash,
        }, async (client) => {
            if (channel === 'WORKFLOW')
                await assertWorkflowWriteFence(client, writer, this.#workflowRunId);
            return withModuleRuntimeRole(client, async () => {
                if (binding.mode !== 'append')
                    await assertLineFillEmpty(client, scope, request.binding, request.recordId);
                const preview = await readLineFillPreview(client, request, scope).catch((err) => {
                    // A once-reviewable source can become unrepresentable before confirmation.
                    if ((err instanceof LineFillRefusal &&
                        [
                            'lineFill.missingOperand',
                            'lineFill.nonpositiveBatch',
                            'lineFill.roundsToZero',
                        ].includes(err.code)) ||
                        (err instanceof ModuleRuntimeInterpreterError &&
                            err.code.startsWith('MODULE_FIELD_VALUE_')))
                        throw new LineFillRefusal('lineFill.stalePreview');
                    throw err;
                });
                if (canonicalize(preview.input) !== canonicalize(input))
                    throw new LineFillRefusal('lineFill.stalePreview');
                // Read under the target header lock the fill holds (#openLineFill).
                if (binding.mode === 'append')
                    await assertLineFillEmpty(client, scope, request.binding, request.recordId, null, preview.source);
                const line = requiredEntity(scope.storage, binding.targetLineEntity);
                const generated = [];
                const startReads = this.#startReads({ view, context });
                for (const row of preview.rows) {
                    const id = randomUUID();
                    const seed = parseMutationInput(request.create, {
                        recordId: id,
                        legalEntityId: scope.company,
                        values: row.values,
                        relations: {
                            ...row.relations,
                            [binding.targetLines]: recordId,
                        },
                    }, view.projections.surface.payload);
                    const numbered = await assignDocumentNumbers(client, line, request.create, await withCostFor(client, view, line, request.create, seed, true), this.#documentNumbers);
                    const derived = await deriveStoredDecimals(client, scope.storage, line, request.create, view, 
                    // LOOKUP-KEEP-1: a filled line starts as a typed one does. (A
                    // fill never writes lines priced from a price list.)
                    await resolveStartingValues(client, scope.storage, line, request.create, view, numbered, {
                        verifying: this.#documentNumbers === 'verificationSentinel',
                        reads: startReads,
                    }));
                    await lockTotalledParents(client, scope.storage, line, request.create, derived.input);
                    const reads = await this.#decideOnWrite(client, context, () => this.#authorizeValidationReads(writer, derived.input, scope.company));
                    const prepared = await prepareMutationOnClient(this.#quantityGrant(context, view, view.entryPolicyVersion), client, writer, scope.storage, line, derived.input, false, reads, this.#boundWriteInvariants(scope.storage));
                    refuseDerivedOverflow(derived.overflow, derived.zoneMismatch);
                    await insertRecord(client, scope.storage, line, expandedInput(line, prepared.input), request.parentGuards, view, this.#documentNumbers);
                    generated.push(id);
                    await keepCostFor(client, scope.storage, view, line, id, request.create.operationId);
                    // TAKEN-LINE-1: a copied line is held as an added one is.
                    await settleHeldLine(client, scope.storage, line, writer, prepared.input);
                }
                const entity = requiredEntity(scope.storage, binding.targetEntity);
                const revision = quoted(entity.optimisticRevision.column);
                const updated = await client.query(`UPDATE north_star_module.${quoted(entity.physicalTableName)} SET ${revision}=${revision}+1
            WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
            AND ${quoted(entity.legalEntity.column)}=$1 AND ${quoted(entity.recordIdentity.column)}=$2`, [scope.company, recordId]);
                if (updated.rowCount !== 1)
                    throw new LineFillRefusal('lineFill.stalePreview');
                const readBack = toDto(entity, { ...scope.header, revision: scope.header.revision + 1 }, request.readBack.selections);
                const lineFill = {
                    company: scope.company,
                    targetEntity: binding.targetEntity,
                    targetId: recordId,
                    lineEntity: binding.targetLineEntity,
                    lines: generated,
                    // BOM-2: the claim records the source image an append came from.
                    ...(binding.mode === 'append'
                        ? {
                            source: {
                                id: preview.source.id,
                                digest: preview.source.digest,
                            },
                        }
                        : {}),
                    // JOB-GAPS-276: the amounts that stayed empty, and why.
                    ...(preview.notes ? { notes: [...preview.notes] } : {}),
                };
                const command = acceptedCommand({
                    ...writer,
                    definition: { ...request.update, operationId: binding.id },
                }, {
                    changes: [
                        {
                            fieldId: auditFieldId(binding.id + '.generatedLines'),
                            classification: 'INTERNAL',
                            oldState: { state: 'ABSENT' },
                            newState: valueState(generated),
                        },
                    ],
                    recordId,
                    projectedRevision: scope.header.revision + 1,
                    expectedRevision: scope.header.revision,
                    input: {
                        expectedRevision: scope.header.revision,
                        recordId,
                        patch: {},
                        relations: {},
                        systemInput: null,
                    },
                }, {
                    changeDocumentId: randomUUID(),
                    correlationId: randomUUID(),
                    eventId: randomUUID(),
                    invocationId: randomUUID(),
                    outboxId: randomUUID(),
                }, this.#workflowRunId ?? null, 'line-fill-o1');
                return { command, mutationResult: { lineFill, readBack } };
            });
        }, undefined, async (client) => {
            scope = await this.#openLineFill(client, request);
        }, (_client, stored) => Promise.resolve({
            ...stored,
            readBack: toDto(requiredEntity(scope.storage, binding.targetEntity), scope.header, request.readBack.selections),
        }), 
        // TAKEN-LINE-1: the stock its lines will hold, before the company and
        // the records, as a line's own save, a receipt and a slip take it.
        (client) => this.#lockCopiedStock(client, request));
        const receipt = await pendingReceipt.catch((error) => {
            if (error instanceof BusinessWriteFenceError)
                throw new LineFillRefusal('lineFill.stalePreview');
            throw error;
        });
        return {
            kind: 'semanticOperationResult',
            operationId: binding.id,
            outcome: 'succeeded',
            schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
            readBack: receipt.mutationResult.readBack,
            capabilityResult: receipt.mutationResult.lineFill,
            unsupportedReason: null,
            trust: {
                changeDocumentId: receipt.changeDocumentId,
                domainEventId: receipt.domainEventId,
                invocationId: receipt.invocationId,
                outboxId: receipt.outboxId,
            },
        };
    }
    /** RECORD-FOLLOWS-1: a press and what it does to the records that follow. */
    follows = Object.freeze({
        verifying: () => this.#documentNumbers === 'verificationSentinel',
        inside: () => insideRecordWrite(),
        together: (view, attemptId, undo, work) => (undo ? rehearseConfirmedSteps : commitConfirmedSteps)(this.pool, trustedContextForRequestRuntimeView(view), attemptId, work),
        asPart: withConfirmedStepRequest,
        removing: whileRemoving,
        open: (view, press) => this.#openFollows(view, press),
        sources: (view, entries, records) => this.#followScope(view, (scope) => followSources(scope, entries, records)),
        followers: (view, entry, source) => this.#followScope(view, (scope) => followersOf(scope, entry, source)),
        made: (view, entityIds, keys) => this.#followScope(view, (scope) => madeUnder(scope, entityIds, keys)),
    });
    #followScope(view, run) {
        const context = trustedContextForRequestRuntimeView(view);
        return withRecordWrite(this.pool, context, async (client) => run({
            client,
            view,
            storage: await this.#loadPinnedStorageTarget(client, { view, context }),
        }));
    }
    /** As `openStepList` opens a list: the stock, the press's own key, the
     * serving release, and then the locks of the press and its deeds. */
    #openFollows(view, press) {
        const context = trustedContextForRequestRuntimeView(view);
        return this.#followScope(view, async (scope) => {
            const { client, storage } = scope;
            const definition = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.operationId === press.operationId);
            const [own] = press.records;
            // START-UNDO-1: the stock its call-offs let go of, before any other key.
            if (press.made?.length)
                await withModuleRuntimeRole(client, () => lineStockHoldIdentities(client, storage, view.projections.operation.payload, press.steps.map(({ compiled, reviewed }) => ({
                    operationId: compiled.operationId,
                    effectKind: 'transitionStateEffect',
                    entityId: compiled.targetEntityId,
                    recordId: reviewed.targetRecordId,
                })), context));
            // LINES-MOVE-1: and that of lines that go to another record.
            if (press.moves?.length && press.company)
                await withModuleRuntimeRole(client, () => lockStockOfLines(client, storage, view.projections.operation.payload, context, press.company, press.moves.map((line) => line.recordId)));
            // SHOP-PLAN-2: what each of the records holds in stock, in one plan.
            if (press.edits)
                await withModuleRuntimeRole(client, () => lineStockHoldIdentities(client, storage, view.projections.operation.payload, press.edits.map(({ operationId, record }) => ({
                    operationId,
                    effectKind: 'updateRecordEffect',
                    entityId: record.entityId,
                    recordId: record.recordId,
                })), context));
            else if (own &&
                (definition?.effect.kind === 'transitionStateEffect' ||
                    definition?.effect.kind === 'updateRecordEffect'))
                await this.#lockListStock(client, {
                    view,
                    context,
                    definition: definition,
                }, own.recordId, press.steps);
            // EXCHANGE-ASKS-1: the stock an exchange moves, which its posting locks
            // before anything else by hand.
            if (own && press.units?.length) {
                const owner = requiredEntity(storage, own.entityId);
                const holder = press.company ??
                    (await withModuleRuntimeRole(client, () => readRecordCompany(client, owner, own.recordId, { unlocked: true })));
                if (holder)
                    await lineStockHoldIdentities(client, storage, view.projections.operation.payload, [], context, [], stepStockIdentities(context, holder, press.units.map((stock) => ({ reviewed: { stock } }))));
            }
            // In one order, whichever others are written with them.
            for (const { operationId, idempotencyKey } of [
                ...(press.edits ?? [press]),
            ].sort((a, b) => (a.idempotencyKey < b.idempotencyKey ? -1 : 1)))
                await lockIdempotencyBinding(client, context, {
                    actionId: operationId,
                    idempotencyKey,
                });
            const before = await client.query(`SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3)
            AND idempotency_key = ANY($4::uuid[])`, [
                context.tenantId,
                context.environmentId,
                context.principalId,
                // A change of dates leaves the receipt of the record's own edit; an
                // exchange that of the record it is written down as, or calls off.
                press.edits?.map((one) => one.idempotencyKey) ?? [
                    press.idempotencyKey,
                    ownerDatesKey(press.idempotencyKey),
                    ...['create', 'move'].map((part) => openedRecordKey(exchangeRecordKey(press.idempotencyKey), part)),
                ],
            ]);
            // SHOP-PLAN-2: carried out before only where every edit was. Where some
            // were, another press wrote them in between.
            if (press.edits &&
                before.rowCount &&
                before.rowCount < press.edits.length)
                throw failure('MODULE_REVISION_CONFLICT', 'some of these records were changed meanwhile', press.operationId);
            if (before.rowCount)
                return 'done';
            // RENT-STOPS-1: a press on a booking alone leaves the booking's receipt.
            if (definition &&
                followedStop(view, definition, false) &&
                (await withModuleRuntimeRole(client, () => client.query('SELECT north_star_internal.booking_pressed($1) AS done', [press.idempotencyKey]))).rows[0].done)
                return 'done';
            const booked = own &&
                definition &&
                (datedOwner(view, definition) ||
                    followedStop(view, definition, false) ||
                    exchangeAsksOf(definition)?.record)
                ? bookedStep(view, definition, own)
                : undefined;
            if (!(await holdBusinessWriteFence(client, {
                pointerId: view.pointer.pointerId,
                releaseId: view.release.releaseId,
                fence: view.pointer.fence,
            })))
                throw failure(WRITE_FENCE_REFUSAL_CODE, 'the application changed since this was read', press.operationId);
            const entity = own && requiredEntity(storage, own.entityId);
            const company = press.company ??
                (entity?.legalEntity
                    ? await withModuleRuntimeRole(client, () => readRecordCompany(client, entity, own.recordId, {
                        unlocked: true,
                    }))
                    : null);
            const also = [];
            const shared = [];
            const chargedDrafts = [];
            const undone = own && definition
                ? await this.#keysOfTakeBack(client, {
                    view,
                    context,
                    definition: definition,
                }, press.steps, own.recordId, company)
                : null;
            chargedDrafts.push(...(undone?.drafts ?? []));
            await lockFollows(scope, {
                ...press,
                company,
                ...(booked ? { booked } : {}),
                customers: undone?.customers ?? [],
            }, (id) => lockActiveCompany(client, storage, id), 
            // SEVERAL-UNITS-1: what the removal of a line takes by itself comes
            // before its row here too, as in Generate and a booking; the draft it
            // comes off is taken after the company, as by whoever types a line.
            async () => {
                // LOST-SAYS-1: the open drafts of the list, first of all rows.
                const none = async () => {
                    if (company && press.steps.length)
                        shared.push(...(await lockOpenDrafts(client, storage, view, context, company, press.steps.filter(({ compiled }) => !compiled.madeBy), chargedDrafts)).filter(({ entityId }) => !entityId.endsWith(':entity.item')));
                };
                if (!own || definition?.effect.kind !== 'archiveRecordEffect')
                    return none;
                const { surface, operation } = view.projections;
                const holdDrafts = billsLines(surface.payload)
                    ? await holdBilledLine(client, { surface: surface.payload, operation: operation.payload }, storage, context, own.entityId, own.recordId)
                    : none;
                await client.query('SELECT platform.lock_record_allocations($1,$2)', [
                    own.entityId,
                    own.recordId,
                ]);
                return holdDrafts;
            }, also, 
            // LOST-SAYS-1: the coverage of the charges before the first diary, as
            // a list without followers takes it (`lockStepKeys`).
            async () => {
                if (own && company && press.steps.length) {
                    const { records, drafts } = await lockStepCharges(client, storage, view, context, company, [...press.steps, ...(undone?.charges ?? [])]);
                    also.push(...records);
                    chargedDrafts.push(...drafts);
                }
            }, shared, 
            // LOST-UNIT-2: the diaries of a list that ends a booking, here too.
            async () => {
                if (!own || !company || !press.steps.length)
                    return [];
                const booked = (await this.#bookedByList(client, {
                    view,
                    context,
                    definition: definition,
                }, press.steps, own.recordId)).of.map(({ unit }) => unit);
                also.push(...booked, ...(undone?.records ?? []));
                return [...booked, ...(undone?.units ?? [])];
            });
            return 'new';
        });
    }
    /** GREEN-TAG-1: a step and the record it opens, in one transaction. */
    openedRecords = Object.freeze({
        together: (context, work) => writeTogether(this.pool, context, work),
        child: withRecordWriterChildRequest,
        lockKeys: (requests) => withRecordWrite(this.pool, requests[0].context, async (client) => lockOpeningKeys(client, await this.#loadPinnedStorageTarget(client, requests[0]), requests)),
        before: (request) => withRecordWrite(this.pool, request.context, async (client) => beforeOpening(client, await this.#loadPinnedStorageTarget(client, request), request)),
        takeOver: (request) => withRecordWrite(this.pool, request.context, async (client) => takeOver(client, await this.#loadPinnedStorageTarget(client, request), request)),
        plan: (request) => withRecordWrite(this.pool, request.context, async (client) => planOpenedRecord(client, await this.#loadPinnedStorageTarget(client, request), request)),
        pieceAhead: (request) => withRecordWrite(this.pool, request.context, async (client) => pieceAhead(client, await this.#loadPinnedStorageTarget(client, request), request)),
        pieces: (request) => this.#madePieces(request),
        linked: (request) => withRecordWrite(this.pool, request.context, async (client) => linkedBy(client, await this.#loadPinnedStorageTarget(client, request), request)),
        dayWanted: (request) => withRecordWrite(this.pool, request.context, async (client) => dayWanted(client, await this.#loadPinnedStorageTarget(client, request), request)),
        namedWork: (request) => withRecordWrite(this.pool, request.context, async (client) => namedWork(client, await this.#loadPinnedStorageTarget(client, request), request)),
        revision: (request) => withRecordWrite(this.pool, request.context, async (client) => openedRecordRevision(client, await this.#loadPinnedStorageTarget(client, request), request)),
    });
    /**
     * MADE-UNIT-1: what a finish made of the piece this undo takes out, refused
     * in words while a record names it or it is booked. Names are the person's
     * own to read. The archive asks the same again.
     */
    #madePieces(request) {
        const { view, context, company } = request;
        const step = request.definition.label ?? 'This step';
        return withRecordWrite(this.pool, context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const { pieces, gone, merged } = await piecesOfUndo(client, storage, request);
            const refuse = (why) => {
                throw failure('MODULE_PIECE_STAYS', `${step} is not possible: ${why} Nothing was changed.`);
            };
            if (gone)
                refuse('a record was made of this piece, of a kind this application no longer has. Bring that kind back first.');
            const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
            /** Type and title of each, as this person may read them. */
            const said = async (ones) => {
                const reads = new Map();
                const permissions = new Map();
                for (const { entityId } of ones) {
                    const get = catalog.find(({ lifecycle, effect }) => lifecycle !== 'retired' &&
                        effect.kind === 'createRecordEffect' &&
                        effect.entity.targetId === entityId)?.readBackQueryId;
                    const query = get && registeredSemanticQueryFromPinnedView(view, get);
                    if (!query)
                        continue;
                    reads.set(entityId, query.queryId);
                    permissions.set(query.queryId, query.permissionId);
                }
                const readable = await withRecordCompanyPolicyClient(this.pool, client, context, () => this.#grantedReads(view, permissions, company, null, new Set()));
                return withModuleRuntimeRole(client, async () => {
                    const names = recordNames(client, storage, reads, readable, company);
                    const told = await names.told(ones);
                    return ones.map(({ entityId, recordId }) => {
                        const title = told(entityId, recordId)?.title;
                        return `${names.type(entityId)}${title ? ` “${title}”` : ''}`;
                    });
                });
            };
            if (merged) {
                const [from, into] = await said([merged.from, merged.into]);
                refuse(`${from} was made of this piece and was merged into ${into}, which stands for it now. Restore the first one, then take the goods out.`);
            }
            // One that would follow it is asked for too: it stays with nobody here.
            const stays = keptAfterArchive(view.projections.operation.payload);
            const made = [];
            for (const piece of pieces) {
                const on = await standsOnPiece(client, storage, piece, stays);
                const [words, named] = await said(on ? [piece, on] : [piece]);
                if (named)
                    refuse(`${words} was made of this piece, and ${named} still names it. Archive that one first; if it has to stay, the piece stays in stock too.`);
                const archive = catalog.find(({ lifecycle, effect }) => lifecycle === 'active' &&
                    effect.kind === 'archiveRecordEffect' &&
                    effect.entity.targetId === piece.entityId);
                if (!archive)
                    return refuse(`${words} was made of this piece, and records of that kind cannot be archived.`);
                await client.query('SAVEPOINT piece_bookings');
                try {
                    await withModuleRuntimeRole(client, () => client.query('SELECT north_star_internal.require_record_archivable($1,$2)', [piece.entityId, piece.recordId]));
                    await client.query('RELEASE SAVEPOINT piece_bookings');
                }
                catch (error) {
                    if (!(error instanceof Error) ||
                        error.message !== 'booking.activeAllocation')
                        throw error;
                    await client.query('ROLLBACK TO SAVEPOINT piece_bookings');
                    refuse(`${words} was made of this piece, and it is booked or out on a booking. Cancel or return that booking first.`);
                }
                made.push({ ...piece, archive: archive.operationId, words: words });
            }
            return made;
        });
    }
    /**
     * COMPANY-RULES-1: one short read of the pressed record, then the rules, with
     * nothing held. The record is this customer's (the tenant wall) and of the
     * company the page is in, or there is nothing to ask about.
     */
    async askCompanyRules(request) {
        if (this.#documentNumbers === 'verificationSentinel')
            return null;
        const { effect } = request.definition;
        const read = await withRecordWrite(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const entity = requiredEntity(storage, effect.entity.targetId);
            const rules = rulesOnMove(storage.logicBlockDefinition, entity.entityId, effect.transition.targetId);
            const pressed = await withModuleRuntimeRole(client, () => loadRawRecord(client, entity, request.recordId, false, [], false, request.company));
            if (!pressed || !rules.length)
                throw new LinkedStepRefusalError('unavailable', effect.linkedSteps[0].stepId);
            // FACTS-OF-DATES-1: and whether each link it asks about is filled in.
            const record = {
                ...pressed,
                values: {
                    ...pressed.values,
                    ...(await linkAnswers(client, storage, entity, request.recordId, askedLinks(rules))),
                },
            };
            return readRules(rules, record);
        });
        return askRules(read, { tenant: request.context.tenantId });
    }
    /**
     * LINKED-STEP S1 (note §3.1): read-only review of a move's linked step --
     * A's revision and link, and the live booking in the step's role on B.
     */
    previewLinkedSteps(request) {
        return withRecordWrite(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            // LINKED-STEP-MOVE-2: the very call the confirm makes, undone at
            // once, so the review and the confirm cannot disagree about which
            // decision counts and the review never uses one up.
            const stands = async (definition, recordId, expectedRevision, company) => {
                await client.query('SAVEPOINT linked_move_approval');
                const covered = await withModuleRuntimeRole(client, () => consumeMoveApproval(client, storage, requiredEntity(storage, definition.effect.entity.targetId), {
                    view: request.view,
                    definition,
                    input: { recordId, expectedRevision },
                    ...this.#approvalAmount(client, storage, request.view, definition, recordId, company),
                }, recordId, company));
                await client.query('ROLLBACK TO SAVEPOINT linked_move_approval');
                return covered;
            };
            const review = await previewLinkedSteps(client, storage, request, (run) => withModuleRuntimeRole(client, run), (target, ...record) => stands(target.definition, ...record), this.#documentNumbers === 'verificationSentinel');
            // ONE-DOOR-1: the same question for the move itself.
            return withOwnApproval(review, !request.definition.effect.approval ||
                // STEPS-2: asked after the rehearsal, of the figures
                // (`ownApprovalStands`); release verification rehearses nothing and
                // is told at once.
                (this.#documentNumbers !== 'verificationSentinel' &&
                    postsWhatItMakes(request.definition.effect.linkedSteps)) ||
                (await stands(request.definition, request.recordId, review.expectedRevision, request.company)));
        });
    }
    /**
     * BOOKING-EDGES-1 (N8): what the owner wants a person warned of before a
     * move, read now: the move's own `warn` conditions, and those of the move
     * its linked step makes on the record it links to. Read only.
     */
    previewMoveWarnings(request) {
        return withTrustedRequestTransaction(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const own = request.definition.effect;
            const steps = own.kind === 'transitionStateEffect' ? (own.linkedSteps ?? []) : [];
            const readable = async (names) => {
                const reads = new Map();
                for (const queryId of names.values()) {
                    const get = registeredSemanticQueryFromPinnedView(request.view, queryId);
                    if (get)
                        reads.set(get.queryId, get.permissionId);
                }
                // Decided on this connection: a signed-in person's session holds one.
                return withRecordCompanyPolicyClient(this.pool, client, request.context, () => this.#grantedReads(request.view, reads, request.company, null, new Set()));
            };
            const looked = [{ definition: request.definition, recordId: request.recordId }];
            for (const target of request.linkedMoveTargets) {
                const step = steps.find((one) => one.stepId === target.stepId);
                const linked = step
                    ? await withModuleRuntimeRole(client, () => readLinkedRecord(client, storage, own.entity.targetId, step, request.recordId))
                    : null;
                // The one this record has now, also once a booking exchanged it.
                if (step && linked?.target)
                    linked.target = await moveTargetNow(client, request.view, request.definition, step, target, request.recordId, linked.target);
                // A linked record already where the step takes it is not moved.
                const now = linked?.target &&
                    (await withModuleRuntimeRole(client, () => readMoveTarget(client, storage, target, linked.target, false)));
                // BOOKING-EDGES-1: or by its own move from where it stands.
                const moved = now &&
                    [target, ...(target.elsewhere ?? [])].find(({ definition }) => definition.effect.fromStateId === now.state);
                if (moved)
                    looked.push({
                        definition: moved.definition,
                        recordId: linked.target,
                        pressing: {
                            entityId: own.entity.targetId,
                            recordId: request.recordId,
                        },
                    });
            }
            const warnings = [];
            const operations = parsePinnedOperationCatalog(request.view.projections.operation.payload);
            for (const { definition: declared, recordId, pressing } of looked) {
                const definition = saysWhoWaits(operations, declared);
                // BILLED-STANDS-1: what is billed, or not billed yet, where the
                // design does not say that this move closes it or takes it back.
                const { effect } = definition;
                const move = effect.kind === 'transitionStateEffect' && {
                    from: effect.fromStateId,
                    to: effect.toStateId,
                    cancels: effect.cancels === true,
                };
                const { view, company } = request;
                const told = move &&
                    company &&
                    toldOf(view, storage, effect.entity.targetId, move);
                if (told) {
                    const granted = await readable(new Map(toldReads(view, storage).map((id) => [id, id])));
                    const said = await withModuleRuntimeRole(client, () => toldBefore({ client, storage, view, company }, { entityId: effect.entity.targetId, recordId }, told, {
                        company: () => Promise.resolve(company),
                        mayOpen: (queryId) => Promise.resolve(granted.has(queryId)),
                    }));
                    if (said)
                        warnings.push(said);
                }
                // CANCELLED-CHARGES-1: from when one that is taken up is charged.
                const again = move &&
                    (await takenUpWords(client, view, storage, { entityId: effect.entity.targetId, recordId }, move.to));
                if (again)
                    warnings.push(again);
                const coming = await stillToComeWarning(client, storage, request.view, {
                    operationId: declared.operationId,
                    recordId,
                    company: request.company,
                }, readable, (run) => withModuleRuntimeRole(client, run));
                if (coming)
                    warnings.push(coming);
                const credit = creditLimitsOf(definition);
                const conditions = conditionsOf(definition, 'warn').filter(({ kind }) => kind !== 'creditLimit' && kind !== 'billsPaid');
                const beside = stockBesideMove(operations, definition.effect);
                const asks = asksNobodyHas(definition);
                if (!conditions.length && !credit.length && !beside && !asks)
                    continue;
                const granted = await readable(namingReads(request.view, definition));
                // CREDIT-LIMIT-2: the three figures and the limit stand on the review
                // before the yes, also of a record that stays within it.
                warnings.push(...(await withModuleRuntimeRole(client, () => creditFiguresOf(client, storage, request.view, definition, recordId, request.company, credit, granted))).flatMap(({ sentence }) => sentence ?? []));
                // SELL-HOME-1: a time out of service, and that its stock stays.
                if (beside || asks) {
                    const said = await withModuleRuntimeRole(client, async () => {
                        const { given, names } = await conditionSubject(client, storage, request.view, definition, recordId, request.company, granted);
                        const out = asks ? await outagesOfRecord(client, given) : [];
                        const note = await stockBesideNote(client, storage, operations, definition, given, given.subject, names);
                        return [
                            ...(out.length
                                ? [MOVE_CONDITION_SENTENCES.outOfService(given.subject, out)]
                                : []),
                            ...(note ? [note] : []),
                        ];
                    });
                    warnings.push(...said);
                }
                if (!conditions.length)
                    continue;
                warnings.push(...(await withModuleRuntimeRole(client, () => unmetConditionsOf(client, storage, request.view, definition, recordId, request.company, conditions, granted, pressing))));
            }
            // BOOKING-EDGES-1: a cancelled or archived record lets go of what it
            // has; where that is left is said before the yes.
            // GREEN-TAG-1: what the record this step opens then has, and who else
            // has it; where it takes the other one over, nothing is left behind.
            const { sentences, passed } = await openingAhead(client, storage, request, readable);
            warnings.push(...sentences);
            for (const link of endedLinks(request.view, request.definition)) {
                if (passed.has(link.heldEntityId))
                    continue;
                const reads = new Map([
                    [link.entityId, link.readQueryId],
                    [link.heldEntityId, link.heldReadQueryId],
                ]);
                warnings.push(...(await leftWhere(client, storage, request.view.release.releaseId, link, request.recordId, reads, await readable(reads), request.company)));
            }
            return warnings;
        });
    }
    /**
     * CREDIT-LIMIT-2: the figures a person reads before letting a record through,
     * and their one name, which the confirmed input carries back.
     */
    previewCreditFigures(request) {
        const { view, context, definition, recordId, company } = request;
        return withTrustedRequestTransaction(this.pool, context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const reads = new Map();
            for (const queryId of namingReads(view, definition).values()) {
                const get = registeredSemanticQueryFromPinnedView(view, queryId);
                if (get)
                    reads.set(get.queryId, get.permissionId);
            }
            const readable = await withRecordCompanyPolicyClient(this.pool, client, context, () => this.#grantedReads(view, reads, company, null, new Set()));
            const figures = await withModuleRuntimeRole(client, () => creditFiguresOf(client, storage, view, definition, recordId, company, creditLimitsOf(definition).filter(({ stops }) => !stops), readable));
            return {
                sentence: figures.flatMap(({ sentence }) => sentence ?? []).join(' ') || null,
                seen: figures.map(({ seen }) => seen).join('.'),
            };
        });
    }
    /**
     * BOOKING-EDGES-1: what the owner's own rules refuse a move for as its
     * record stands now, by the very checks the state writer makes and in its
     * words: the older guard rules first, then the conditions of the move. Read
     * only; the writer asks again under the record's lock.
     */
    previewMoveRefusal(request) {
        const { view, context, definition, recordId, company } = request;
        return withTrustedRequestTransaction(this.pool, context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const entity = requiredEntity(storage, definition.effect.entity.targetId);
            const prior = await withModuleRuntimeRole(client, () => loadRawRecord(client, entity, recordId, false, [], false, company));
            // Gone, archived or another company's: the press says that itself.
            if (!prior)
                return null;
            const press = {
                context,
                definition,
                input: { recordId, expectedRevision: prior.revision },
                policyVersion: view.entryPolicyVersion,
                view,
            };
            const input = {
                ...parseMutationInput(definition, press.input, view.projections.surface.payload, view.projections.operation.payload),
                editCompany: company,
            };
            const readable = await withRecordCompanyPolicyClient(this.pool, client, context, () => this.#authorizeValidationReads(press, input, company));
            const rules = validationBindingsFor(press, input).filter((binding) => binding.rule.boundOperationIds.includes(definition.operationId));
            try {
                await withModuleRuntimeRole(client, async () => {
                    if (rules.length)
                        await requireFormulaValidation(client, press, storage, entity, input, rules, null, readable, prior, undefined, undefined, true);
                    await requireConditionsMet(client, storage, press, recordId, company);
                });
                return null;
            }
            catch (error) {
                if (error instanceof ModuleRuntimeInterpreterError &&
                    error.code === 'MODULE_TRANSITION_GUARD_REFUSED')
                    return error.message;
                throw error;
            }
        });
    }
    /** GOING-OUT-1: the bills of a record that are in draft or still owe. */
    previewUnpaid({ view, context, entityId, recordId, company, }) {
        return withTrustedRequestTransaction(this.pool, context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, {
                view,
                context,
            });
            const reads = new Map();
            for (const { effect } of parsePinnedOperationCatalog(view.projections.operation.payload))
                if (effect.kind === 'transitionStateEffect' &&
                    effect.entity.targetId === entityId)
                    for (const one of (effect.conditions ??
                        []))
                        if (one.kind === 'billsPaid')
                            for (const queryId of [
                                ...one.billReadQueryIds,
                                ...one.heldReadQueryIds,
                            ])
                                reads.set(queryId, queryId);
            if (!reads.size)
                return [];
            const permissions = new Map([...reads.keys()].flatMap((queryId) => {
                const get = registeredSemanticQueryFromPinnedView(view, queryId);
                return get ? [[queryId, get.permissionId]] : [];
            }));
            const readable = await withRecordCompanyPolicyClient(this.pool, client, context, () => this.#grantedReads(view, permissions, company, null, new Set()));
            const whole = wholeReads(view, readable);
            if (![...reads.keys()].every((one) => whole.has(one)))
                return [];
            return withModuleRuntimeRole(client, async () => {
                const { bills } = await readPaid({
                    client,
                    storage,
                    given: {
                        view,
                        releaseId: view.release.releaseId,
                        principalId: view.principalId,
                        entityId,
                        recordId,
                        company,
                        subject: '',
                    },
                }, false);
                const names = recordNames(client, storage, new Map([...reads.keys()].flatMap((queryId) => {
                    const get = registeredSemanticQueryFromPinnedView(view, queryId);
                    return get ? [[get.sourceEntityId, queryId]] : [];
                })), readable, company);
                const open = bills
                    .filter((one) => one.draft || one.owes > 0n)
                    .slice(0, 10)
                    .map((one) => ({ ...one, recordId: one.id }));
                const told = await names.told(open);
                return open.map(({ entityId, recordId, number, draft }) => ({
                    entityId,
                    recordId,
                    name: number?.trim() || told(entityId, recordId)?.title || null,
                    draft,
                }));
            });
        });
    }
    /** GOING-OUT-1: a hand-over by a step is asked what one by its own button is
     * asked, once it is written; the refusal undoes the action whole. */
    async #asksOfHandedOver(client, storage, view, step, runs, company, onWriteClient) {
        const handed = runs.filter(({ outcome }) => outcome === 'handedOver');
        if (!handed.length)
            return;
        const ask = await goingOut((queryIds) => onWriteClient(async () => wholeReads(view, await this.#grantedReads(view, new Map(queryIds.flatMap((queryId) => {
            const get = registeredSemanticQueryFromPinnedView(view, queryId);
            return get ? [[queryId, get.permissionId]] : [];
        })), company, null, new Set()))), view, storage, company, step.targetEntityId);
        for (const { targetRecordId, stepId } of ask ? handed : []) {
            const why = await ask(client, { entityId: step.targetEntityId, recordId: targetRecordId }, true);
            if (why)
                throw new LinkedStepRefusalError('rule', stepId, null, {
                    operationId: step.operationId,
                    message: `${why} Nothing was done.`,
                });
        }
    }
    /** APPROVE-BY-AMOUNT-1: how the gate reads what a record adds up to. */
    #approvalAmount(client, storage, view, definition, recordId, company) {
        return {
            amountNow: () => readApprovalAmount(client, storage, view, definition, recordId, company),
            asksEverybody: this.#documentNumbers === 'verificationSentinel',
        };
    }
    /**
     * STEPS-2: whether a standing approval covers the action as it is now AND the
     * figures its list would post. It uses none up.
     */
    ownApprovalStands(request) {
        const { view, definition, input, company } = request;
        return withTrustedRequestTransaction(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            await client.query('SAVEPOINT own_move_approval');
            const covered = await withModuleRuntimeRole(client, () => consumeMoveApproval(client, storage, requiredEntity(storage, definition.effect.entity.targetId), {
                view,
                definition,
                input,
                ...this.#approvalAmount(client, storage, view, definition, input.recordId, company),
            }, input.recordId, company));
            await client.query('ROLLBACK TO SAVEPOINT own_move_approval');
            return covered;
        });
    }
    /** STEPS-2, S1: what this record's own presses posted and still stands. */
    async linkedRecord(context) {
        return withRecordRead(this.pool, context, async (client) => {
            const { rows } = await client.query('SELECT record_id FROM north_star_internal.staff_linked_record_read()');
            return rows[0]?.record_id ?? null;
        });
    }
    async recordCompanies(request) {
        if (!UUID_TEXT.test(request.recordId))
            return [];
        return withRecordRead(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const entity = requiredEntity(storage, request.entityId);
            const owner = entity.legalEntity;
            if (!owner)
                return [];
            return withModuleRuntimeRole(client, async () => {
                const { rows } = await client.query(`SELECT ${quoted(owner.column)}::text AS company
             FROM north_star_module.${quoted(entity.physicalTableName)}
            WHERE tenant_id = north_star_internal.trusted_tenant_id()
              AND environment_id = north_star_internal.trusted_environment_id()
              AND ${quoted(entity.recordIdentity.column)} = $1::uuid`, [request.recordId.toLowerCase()]);
                return rows.map(({ company }) => company);
            });
        });
    }
    /** READ-SCOPE-1: decided by the very condition a read is put under. */
    async ownsRecords(request) {
        return withRecordRead(this.pool, request.context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            return withModuleRuntimeRole(client, async () => {
                for (const { recordId, plans } of request.records)
                    if (!(await isOwnRecord(client, storage, recordId, plans)))
                        return false;
                return true;
            });
        });
    }
    readStepPostings(request) {
        return withTrustedRequestTransaction(this.pool, request.context, async (client) => readStepPostings(client, await this.#loadPinnedStorageTarget(client, request), request.view, request, (run) => withModuleRuntimeRole(client, run)));
    }
    /**
     * LINKED-STEP S1 (note §7): the runs the linked record B shows, read by the
     * definer under B's own owner-read permission for the linkable operation.
     */
    readLinkedStepRuns(request) {
        return withTrustedRequestTransaction(this.pool, request.context, async (client) => {
            const { recordId, through } = request;
            const linked = through === undefined
                ? recordId
                : await this.#linkedThrough(client, request, recordId, through);
            if (!linked)
                return [];
            const { runs } = (await client.query('SELECT platform.linked_step_runs_for($1,$2,$3) AS runs', [request.view.release.releaseId, request.operationId, linked])).rows[0];
            return through === undefined
                ? runs
                : runs.filter((run) => run.aRecord === recordId);
        });
    }
    /** The record a link of this one points at; null when it is empty. */
    async #linkedThrough(client, request, recordId, relationId) {
        const storage = await this.#loadPinnedStorageTarget(client, request);
        const relation = storage.relations.find((r) => r.relationId === relationId);
        const entity = storage.entities.find((e) => e.entityId === relation?.sourceEntityId);
        if (!relation || !entity)
            return null;
        const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT ${quoted(relation.relationColumn.physicalName)}::text AS id FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [request.context.tenantId, request.context.environmentId, recordId]));
        return rows[0]?.id ?? null;
    }
    executeWithRecordCompany(request, authorize) {
        return this.#executeOperation(request, authorize);
    }
    /**
     * X5-DOCGEN slice 1 (N1): the target's own create operation, run with a
     * server-built header input and the lines the docgen capability read from
     * the source's stored lines. The lines never travel in the operation input
     * (no caller can send them through the gateway); they go through the one
     * line-insert path a template create's lines take.
     */
    executeRaisedCreate(request, raised) {
        if (request.definition.effect.kind !== 'createRecordEffect')
            throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'Raise runs a create operation only.', request.definition.operationId);
        // X5-DOCGEN-3 (I2): the first record's input refusal names its line too.
        try {
            parseMutationInput(request.definition, request.input, request.view.projections.surface.payload, request.view.projections.operation.payload);
        }
        catch (error) {
            return Promise.reject(namedLineFailure(raised.label, error));
        }
        return this.#executeOperation(request, undefined, raised);
    }
    async #executeOperation(asked, authorize, raised) {
        let request = withNumberAsked(asked);
        let policyVersion = request.policyVersion;
        const surfacePayload = request.view.projections.surface.payload;
        let parsedInput = withoutUnseen(request, parseMutationInput(request.definition, request.input, surfacePayload, request.view.projections.operation.payload));
        // G13: a rule reading a total is authorized in the write, for the
        // record's own company, once the live policy epoch is known current.
        const readsAggregates = validationBindingsFor(request, parsedInput).some((binding) => binding.aggregates?.length);
        let aggregatePolicyCurrent = false;
        const authorizeAggregate = (client, queryId, permissionId, legalEntityId) => aggregatePolicyCurrent
            ? this.#decideOnWrite(client, request.context, () => this.#authorizeAggregateRead(request, queryId, permissionId, legalEntityId))
            : Promise.resolve(false);
        // G16 A1: a company-scoped target get is authorized in the SOURCE
        // record's company: the authorized create company here, and on update
        // the owner locked in the authorize step below (never membership-only).
        const deferValidationReads = !!authorize && request.definition.effect.kind !== 'createRecordEffect';
        const authorizedValidationReads = deferValidationReads
            ? new Set()
            : await this.#authorizeValidationReads(request, parsedInput, typeof parsedInput.systemInput?.value === 'string'
                ? parsedInput.systemInput.value
                : null);
        const actor = await this.actorIssuer.issue(request.context);
        const creating = request.definition.effect.kind === 'createRecordEffect' &&
            !!parsedInput.systemInput;
        const surface = creating
            ? templateCreateSurface(request.view, request.definition.operationId)
            : undefined;
        const verifier = this.#documentNumbers === 'verificationSentinel';
        const lines = surface?.recordTemplateBinding.body.lineEntityId ??
            raised?.lines?.lineEntityId;
        const needsQuantityLock = request.definition.inputContract?.quantityEntries?.length ||
            (lines &&
                parsePinnedOperationCatalog(request.view.projections.operation.payload).some((op) => op.effect.kind === 'createRecordEffect' &&
                    op.effect.entity.targetId === lines &&
                    'inputContract' in op &&
                    Boolean(op.inputContract?.quantityEntries?.length)));
        const prepareMutation = this.#preparing(request, policyVersion);
        const startReads = this.#startReads(request);
        const args = [
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.definition.operationId,
            request.idempotencyKey,
            request.input,
            verifier,
        ];
        let recordCompany = null;
        const otherEditOwners = [];
        let selection = null;
        const progress = request.definition.progress;
        let writeSource;
        // LINKED-STEP S1 (A2): verify the reviewed token here, then attest each
        // hand-over through the issuer login, before A's transaction.
        let linkedDefinition = declaresLinkedStep(request.definition)
            ? request.definition
            : null;
        // DELIVER-UNIT-1: what the stock kernel compares its release with, and what
        // each unit moves, are asked before the transaction, and only when a step's
        // unit is stock.
        const stockAuthority = linkedDefinition?.effect.linkedSteps.some((step) => stepStockOperation(request.view, step) !== null) && this.#linkedSteps;
        const stockRelease = stockAuthority
            ? ((await stockAuthority.stockRelease?.(request.view.release.releaseId)) ?? null)
            : null;
        const linkedPlan = linkedDefinition
            ? await prepareLinkedSteps(this.#linkedSteps, request, linkedDefinition, actor, recordWriterAttempt(this.pool, request.context), stockAuthority && stockRelease
                ? {
                    release: stockAuthority,
                    read: (operationId, reviewed) => this.#stepStockNow(request, stockRelease.storage, operationId, reviewed, parsedInput.recordId),
                }
                : null)
            : null;
        // COMPANY-RULES-1: from here on the action is the one the person said yes
        // to, without the steps its rules did not ask for: the locks, the writer
        // and what follows the move all read one list.
        const pressed = linkedDefinition;
        if (linkedDefinition && linkedPlan?.left?.length) {
            const does = new Set(linkedPlan.steps.map((one) => one.compiled.stepId));
            linkedDefinition = withSteps(linkedDefinition, ({ stepId }) => does.has(stepId));
            request = Object.freeze({ ...request, definition: linkedDefinition });
        }
        // STEPS-1 (c): the gateway runs the engine actions in the transaction of
        // the whole list. Without one they would be left out in silence.
        const ownAttempt = recordWriterAttempt(this.pool, request.context);
        const unrun = linkedPlan?.steps.find(({ reviewed }) => isReviewedLinkedAction(reviewed));
        if (unrun && !ownAttempt?.whole)
            throw new LinkedStepRefusalError('refused', unrun.compiled.stepId);
        const receipt = await this.#trust
            .executeIdempotentAcceptedMutation(request.context, actor, Object.freeze({
            actionId: request.definition.operationId,
            idempotencyKey: request.idempotencyKey,
            inputDigest: request.inputDigest,
            releaseContentHash: request.view.release.contentHash,
            releaseId: request.view.release.releaseId,
            pointerId: request.view.pointer.pointerId,
            fence: request.view.pointer.fence,
        }), async (client) => {
            // The trust service holds the admitting generation on a receipt miss.
            if (needsQuantityLock &&
                (await lockedPolicyVersion(client, request)) !== policyVersion)
                throw failure('UNIT_CONVERSION_UNAVAILABLE', 'Unavailable');
            if (request.channel === 'WORKFLOW')
                await assertWorkflowWriteFence(client, request, this.#workflowRunId);
            await askRolePress(client, request, parsedInput);
            if (authorizedValidationReads.size &&
                this.#documentNumbers !== 'verificationSentinel' &&
                (await lockedPolicyVersion(client, request)) !==
                    request.policyVersion) {
                authorizedValidationReads.clear();
                authorizedValidationReads.add(RULE_READS_UNSURE);
            }
            if (readsAggregates)
                aggregatePolicyCurrent =
                    this.#documentNumbers === 'verificationSentinel' ||
                        (await lockedPolicyVersion(client, request)) ===
                            request.policyVersion;
            const currentStorage = await this.#loadPinnedStorageTarget(client, request);
            const currentEntity = requiredEntity(currentStorage, request.definition.effect.entity.targetId);
            assertOperationSystemInputStorageContract(request.definition, currentEntity, parsedInput);
            const disagreement = dateTimeStorageDisagreement(request.view.projections.operation.payload, currentStorage, currentStorage.retiredDateTimeFields);
            if (disagreement)
                throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'dateTime bindings and storage disagree', disagreement);
            // ADR-0087: the business calendar is read as the runtime login role,
            // inside this write, only when a logical dateTime value is entered.
            const acceptCreate = async (request, parsedInput, raised, selection, fill) => {
                // ONE-DOOR-1: what follows the write, built before it.
                const after = recordMoveAfter({
                    door: 'press',
                    view: request.view,
                    definition: request.definition,
                    entityId: currentEntity.entityId,
                    recordId: parsedInput.recordId,
                    companyOwned: Boolean(currentEntity.legalEntity),
                    verifying: verifier,
                });
                assertOperationSystemInputStorageContract(request.definition, currentEntity, parsedInput);
                const touchesDateTime = Object.entries(parsedInput.patch).some(([fieldId, value]) => value !== null && dateTimeCheck(currentEntity, fieldId));
                const calendar = touchesDateTime
                    ? await readBusinessCalendar(client)
                    : null;
                const dated = datedBindings(request.view.projections.operation.payload);
                const canSupplyOverride = pricedValues(request.definition.inputContract?.resolvedValues).some((r) => r.selectionPolicy && parsedInput.patch[r.fieldId] != null) || selection !== null;
                const overrideEpoch = verifier
                    ? request.policyVersion
                    : canSupplyOverride
                        ? await lockedPolicyVersion(client, request)
                        : null;
                const authorizeOverride = async (permissionId, company) => {
                    const { authorizeResolvedOverride } = request;
                    if (!authorizeResolvedOverride ||
                        !(await this.#decideOnWrite(client, request.context, () => authorizeResolvedOverride(permissionId, company, overrideEpoch))))
                        throw failure('MODULE_RESOLVED_OVERRIDE_DENIED', 'Permission to override this value is required.');
                };
                return withModuleRuntimeRole(client, async () => {
                    try {
                        if (progress?.action === 'floor')
                            await lockProgressSourceParents(client, currentStorage, currentEntity, parsedInput, progress.measures
                                .filter((m) => m.sourceLineType === currentEntity.entityId)
                                .map((m) => m.sourceParentRelation));
                        await requireActiveCreateLegalEntity(client, currentStorage, currentEntity, request.definition, parsedInput);
                        // Assigned before the change is prepared, so the change document
                        // records the number the record is created with.
                        const assigned = await assignDocumentNumbers(client, currentEntity, request.definition, verifier
                            ? parsedInput
                            : await withCostFor(client, request.view, currentEntity, request.definition, parsedInput), this.#documentNumbers);
                        const numbered = touchesDateTime
                            ? await resolveDateTimeInput(client, currentEntity, currentStorage, request.definition.effect.kind, assigned, calendar, request.dateTimeWorkingCompany ?? null, recordCompany)
                            : rejectStrayDateTimeValues(currentEntity, assigned);
                        // The host assigns a new field revision inside the idempotent write.
                        // Retrying the operation returns the original revision through its receipt.
                        const addressInputs = currentEntity.columns.filter((c) => numbered.patch[c.canonicalFieldId] != null &&
                            hasAddress(currentEntity, c.canonicalFieldId));
                        const prior = addressInputs.length &&
                            request.definition.effect.kind !== 'createRecordEffect'
                            ? await loadRawRecord(client, currentEntity, numbered.recordId, false, [], true, numbered.editCompany)
                            : null;
                        const requests = addressInputs.map((c) => {
                            const { locateFor, ...value } = AddressWriteSchema.parse(numbered.patch[c.canonicalFieldId]);
                            const old = SavedAddressSchema.safeParse(prior?.values[c.canonicalFieldId]).data;
                            if (old) {
                                const { revision, ...existing } = old;
                                if (canonicalize(existing) === canonicalize(value))
                                    return {
                                        fieldId: c.canonicalFieldId,
                                        value: { ...value, revision },
                                    };
                            }
                            return {
                                fieldId: c.canonicalFieldId,
                                locateFor,
                                value: { ...value, revision: randomUUID() },
                            };
                        });
                        const entered = requests.length
                            ? {
                                ...numbered,
                                patch: {
                                    ...numbered.patch,
                                    ...Object.fromEntries(requests.map((r) => [
                                        r.fieldId,
                                        addressJson(r.value),
                                    ])),
                                },
                            }
                            : numbered;
                        // ADR-0094 obligation 9: a line write on a totalled relation
                        // locks its existing row, then the header (after the company
                        // lock and dateTime resolution), before any path read; create
                        // and restore count the header's live lines under that lock.
                        // ADR-0094: derived values are computed before the change is
                        // prepared, so validations and write invariants see them. An
                        // update's one locked prior-row read is taken here, before the
                        // header lock, keeping the line-then-header order.
                        // SANDBOXED-LOGIC-2: approved logic blocks used on this
                        // record add their re-validated values inside
                        // `prepareMutation` (applyLogicBlocksToWrite), the site every
                        // writer shares, before any validation or invariant runs.
                        const derived = await deriveStoredDecimals(client, currentStorage, currentEntity, request.definition, request.view, await resolveStoredValues(client, currentStorage, currentEntity, request.definition, request.view, await freezeSelectionHeader(client, currentStorage, currentEntity, dated, entered, request.definition.effect.kind, surfacePayload), request.context.principalId, surfacePayload, authorizeOverride, verifier, fill, startReads));
                        await lockTotalledParents(client, currentStorage, currentEntity, request.definition, 
                        // LINK-START-1: a link that was filled in counts too.
                        { ...entered, relations: derived.input.relations });
                        const input = derived.input;
                        const preparation = await prepareMutation(client, request, currentStorage, currentEntity, input, this.#documentNumbers === 'verificationSentinel', authorizedValidationReads, this.#boundWriteInvariants(currentStorage), authorizeAggregate);
                        // An overflow is raised only after validations pass, so a
                        // validation's refusal is never masked by the same bad input.
                        refuseDerivedOverflow(derived.overflow, derived.zoneMismatch);
                        const ids = {
                            changeDocumentId: randomUUID(),
                            correlationId: randomUUID(),
                            eventId: randomUUID(),
                            invocationId: randomUUID(),
                            outboxId: randomUUID(),
                        };
                        const expanded = expandDateTimeInputs(currentEntity, expandAddressInputs(currentEntity, preparation.input));
                        const write = async () => {
                            const stored = await executeMutationOnClient(client, currentStorage, currentEntity, request, expanded, request.readBackDefinition.selections, this.#capabilityFactories, this.#documentNumbers);
                            await validateSelectionSources(client, currentStorage, currentEntity, dated, input.recordId);
                            return stored;
                        };
                        // The source floor needs the accepted receipt before the real
                        // UPDATE. Project precisely the row that receipt will return
                        // with the physical table's types and the usual read mapping.
                        if (progress?.action === 'floor')
                            writeSource = write;
                        let mutationResult = writeSource
                            ? await projectProgressSourceEdit(client, currentEntity, expanded, request.definition.effect.kind === 'archiveRecordEffect', request.readBackDefinition.selections)
                            : await write();
                        // G16-LINKED-READS-S2: after the header's own write (its own
                        // derived values included), every live line reading a header
                        // field it changed is re-derived; a restored line re-reads its
                        // header. Their changes ride on this change document.
                        const effectKind = request.definition.effect.kind;
                        if (writeSource &&
                            progressEditTouchesHeaderRead(request.definition.inputContract?.headerDependents, preparation.input.patch))
                            throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'A progress edit cannot change a value its lines read.', request.definition.operationId);
                        const readBackNow = async () => {
                            const company = input.editCompany ?? writerCompany(currentEntity, input);
                            const record = await loadRawRecord(client, currentEntity, input.recordId, true, [], false, company);
                            if (!record)
                                throw failure('MODULE_MUTATION_READ_BACK_MISSING', 'successful module mutation had no read-back record');
                            return toDto(currentEntity, record, request.readBackDefinition.selections);
                        };
                        // LOOKUP-KEEP-1: the link was changed, so a value that still
                        // is what was looked up follows it, through the checks of the
                        // record type's own edit.
                        const refilled = effectKind === 'setRelationEffect' && input.linkSet
                            ? await refillAfterLinkSet(client, currentStorage, request, prepareMutation, currentEntity, input, verifier, this.#boundWriteInvariants(currentStorage), fill, startReads)
                            : null;
                        if (refilled)
                            mutationResult = await readBackNow();
                        const { withChanges } = await after.totals({
                            lines: () => effectKind === 'updateRecordEffect' ||
                                effectKind === 'transitionStateEffect'
                                ? rederiveHeaderLines(client, currentStorage, request, prepareMutation, currentEntity, input.recordId, 
                                // SANDBOXED-LOGIC-2: a header field a block set is
                                // re-read by the lines like a typed one.
                                preparation.input.patch, verifier, this.#boundWriteInvariants(currentStorage))
                                : effectKind === 'restoreRecordEffect'
                                    ? rederiveRestoredLine(client, currentStorage, request, prepareMutation, currentEntity, input, verifier, this.#boundWriteInvariants(currentStorage))
                                    : Promise.resolve([]),
                            own: () => refreshOwnTotals(client, currentStorage, request, prepareMutation, currentEntity, input, verifier, this.#boundWriteInvariants(currentStorage)),
                            // The read-back is the row as committed, its own totals too.
                            ownWritten: async () => {
                                mutationResult = await readBackNow();
                            },
                            header: () => refreshHeaderTotals(client, currentStorage, request, prepareMutation, currentEntity, input, verifier, this.#boundWriteInvariants(currentStorage)),
                            kept: preparation.kept,
                        });
                        const memberRows = {};
                        // X5-DOCGEN N1: the one line-insert path a create's lines take,
                        // whether they come from a record template or from Raise. Each
                        // line locks its totalled parent, derives, prepares, refuses an
                        // overflow, inserts and checks its selection sources exactly as
                        // a line create does (ADR-0094 gap d); then the header's totals
                        // are checked once over every inserted line (B2).
                        const lineCreateFor = (lineEntityId) => {
                            const line = requiredEntity(currentStorage, lineEntityId);
                            const create = parsePinnedOperationCatalog(request.view.projections.operation.payload).find((op) => op.effect.kind === 'createRecordEffect' &&
                                op.effect.entity.targetId === line.entityId);
                            if (!create ||
                                create.effect.kind !== 'createRecordEffect' ||
                                !('inputContract' in create))
                                throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'The declared template line create is unavailable.', lineEntityId);
                            return {
                                line,
                                create: create,
                            };
                        };
                        const insertCreatedLines = async (target, parentRelationId, rows) => {
                            const { line, create } = target;
                            for (const row of rows) {
                                const given = parseMutationInput(create, {
                                    recordId: row.recordId,
                                    legalEntityId: parsedInput.systemInput.value,
                                    relations: {
                                        ...row.relations,
                                        [parentRelationId]: parsedInput.recordId,
                                    },
                                    values: row.values,
                                }, surfacePayload);
                                const seed = verifier
                                    ? given
                                    : await withCostFor(client, request.view, line, create, given, true);
                                // ADR-0094 gap d: the template path derives, locks and
                                // counts like any line create.
                                await lockTotalledParents(client, currentStorage, line, create, seed);
                                const derivedLine = await deriveStoredDecimals(client, currentStorage, line, create, request.view, await resolveStoredValues(client, currentStorage, line, create, request.view, seed, request.context.principalId, surfacePayload, authorizeOverride, verifier, undefined, startReads));
                                const derivedSeed = await prepareMutation(client, {
                                    ...request,
                                    definition: create,
                                }, currentStorage, line, derivedLine.input, verifier, 
                                // MAKE-STOCK-1, ROLE-LINE-1: a rule of a line that a
                                // button or a template makes is decided as when the
                                // person adds the line, with that person's own reads.
                                ASK_RULE_READS, this.#boundWriteInvariants(currentStorage));
                                refuseDerivedOverflow(derivedLine.overflow, derivedLine.zoneMismatch);
                                await insertRecord(client, currentStorage, line, 
                                // X7: a derived date-time is expanded into its columns.
                                expandedInput(line, derivedSeed.input), request.parentGuards, request.view, this.#documentNumbers);
                                if (!verifier)
                                    await keepCostFor(client, currentStorage, request.view, line, seed.recordId, request.definition.operationId);
                                await validateSelectionSources(client, currentStorage, line, dated, seed.recordId);
                            }
                        };
                        const requireCreatedTotals = () => requireCreatedTotalsValidation(client, request, currentStorage, currentEntity, input, verifier, authorizedValidationReads, authorizeAggregate);
                        if (selection && surface) {
                            const body = selection.binding.body;
                            const target = lineCreateFor(body.lineEntityId);
                            let ordinal = 0;
                            const lineNumber = () => ({
                                [surface.documentEditor.lineNumberFieldId]: String(++ordinal),
                            });
                            for (const member of selection.assignment?.content.members ??
                                []) {
                                if (member.kind === 'section')
                                    continue;
                                const id = randomUUID();
                                await insertCreatedLines(target, body.parentRelationId, [
                                    {
                                        recordId: id,
                                        values: { ...member.cells, ...lineNumber() },
                                    },
                                ]);
                                memberRows[member.key] = id;
                            }
                            const initial = requireRecord(request.input, 'operation input').templateLines;
                            if (initial !== undefined) {
                                const lines = z
                                    .array(z.strictObject({
                                    recordId: z.uuid(),
                                    values: z.record(z.string(), z.union([z.string(), z.boolean(), z.null()])),
                                }))
                                    .max(DOCGEN_LINE_CAP)
                                    .parse(initial);
                                await insertCreatedLines(target, body.parentRelationId, lines.map((row) => ({
                                    recordId: row.recordId,
                                    values: { ...row.values, ...lineNumber() },
                                })));
                            }
                            // B2: the header's totals now count every inserted line.
                            if (ordinal > 0)
                                await requireCreatedTotals();
                        }
                        else if (raised && raised.rows.length > 0) {
                            // X5-DOCGEN slice 1 (N1): Raise's lines, built by the server
                            // from the source's stored lines, through the same path.
                            const into = raised.lines;
                            // The button's own cap, 100 for most, was asked before this.
                            if (!into || raised.rows.length > DOCGEN_BACK_LINE_CAP)
                                throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', `Raise copies up to ${String(DOCGEN_BACK_LINE_CAP)} lines into a line table.`, request.definition.operationId);
                            await insertCreatedLines(lineCreateFor(into.lineEntityId), into.parentRelationId, raised.rows.map((row, index) => ({
                                recordId: randomUUID(),
                                relations: row.relations,
                                values: into.lineNumberFieldId
                                    ? {
                                        ...row.values,
                                        [into.lineNumberFieldId]: String(index + 1),
                                    }
                                    : row.values,
                            })));
                            await requireCreatedTotals();
                        }
                        return Object.freeze({
                            after,
                            memberRows,
                            addresses: requests.filter((r) => !r.value.pin),
                            owner: requests.length && currentEntity.legalEntity
                                ? (input.editCompany ??
                                    writerCompany(currentEntity, input) ??
                                    (await readRecordCompany(client, currentEntity, input.recordId)))
                                : null,
                            outboxId: ids.outboxId,
                            command: acceptedCommand({ ...request, policyVersion }, withChanges(refilled
                                ? {
                                    ...preparation,
                                    changes: mergeFieldChanges(preparation.changes, refilled.changes),
                                }
                                : preparation), ids, 
                            // ADR-0073 A1: a write a workflow run commits names the run
                            // as its causation, taken from the run row, never the script.
                            this.#workflowRunId ?? null),
                            mutationResult,
                        });
                    }
                    catch (error) {
                        if (error instanceof LineFillRefusal)
                            throw error;
                        if (isStaffSessionRefusal(error))
                            throw error;
                        throw translateModuleProviderError(error, currentStorage, currentEntity.entityId, this.#providerErrorMappings, request.view.projections.surface.payload, Boolean(progress));
                    }
                });
            };
            // X5-DOCGEN-3 (I2): a refusing per-line record names its line.
            const naming = async (label, run) => {
                try {
                    return await run();
                }
                catch (error) {
                    throw namedLineFailure(label, error);
                }
            };
            const accept = (fill) => naming(raised?.label, () => acceptCreate(request, parsedInput, raised, selection, fill));
            let accepted = await fillingWhatMayChange(client, request, accept, () => startReads.records.clear());
            // X5-DOCGEN-3 (batch, design note §Batch): a per-line Raise's
            // further records, each through this same create path in this one
            // transaction; each is persisted as its own accepted command (its
            // change document) beside the receipt's.
            const furtherCommands = [];
            for (const extra of raised?.further ?? []) {
                if (extra.request.definition.operationId !==
                    request.definition.operationId)
                    throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'Raise runs one create operation per press.', request.definition.operationId);
                furtherCommands.push((await naming(extra.label, () => acceptCreate(extra.request, parseMutationInput(extra.request.definition, extra.request.input, surfacePayload, request.view.projections.operation.payload), { ...raised, rows: extra.rows, further: undefined }, null))).command);
            }
            await raised?.afterCreates?.(client);
            // ONE-DOOR-1: after the module-role scope has closed, in the same
            // transaction: the posting rule, then the steps (LINKED-STEP S1, A3).
            // Note §7: A's change document carries each step's outcome (handed
            // over, or already handed over by whom and when), so A's history
            // shows it beside the move.
            let linkedCommands = [];
            const linkedRequests = new Map();
            const runSteps = async () => {
                if (!linkedDefinition || !linkedPlan)
                    return;
                // LINKED-STEP-MOVE (note §3-§7): a move step runs B's by-hand
                // press body; B's accepted command becomes its child invocation's
                // evidence (amendment 16). STEPS-1: the steps run in their stored
                // order, each as its family of the catalogue does.
                const parent = accepted.command;
                const hooks = {
                    lockedEpoch: () => lockedPolicyVersion(client, request),
                    onWriteClient: (decide) => withRecordCompanyPolicyClient(this.pool, client, request.context, decide),
                    run: async (target, recordId, expectedRevision, company, stepId) => {
                        // STEPS-1: each move of a list is a request of its own, so an
                        // automation hears two of the same action. One step alone
                        // stays under its action's request, as it always was.
                        const own = linkedPlan.steps.length > 1
                            ? stepRequestId(request.idempotencyKey, stepId)
                            : null;
                        const under = (requestId) => client.query("SELECT set_config('north_star.request_id', $1, true)", [requestId]);
                        if (own)
                            await under(own);
                        const command = await this.#runLinkedMove(client, currentStorage, request, target, recordId, expectedRevision, company, policyVersion, parent.correlationId, own);
                        if (own) {
                            await under(request.context.requestId);
                            linkedRequests.set(command.invocationId, own);
                        }
                        return command;
                    },
                };
                const runs = [];
                const moves = [];
                const underModule = (run) => withModuleRuntimeRole(client, run);
                const moved = movedCompanies.get(request) ?? null;
                if (linkedPlan.read && pressed) {
                    const stored = await underModule(() => loadRawRecord(client, currentEntity, parsedInput.recordId, false, []));
                    const rules = rulesOnMove(currentStorage.logicBlockDefinition, currentEntity.entityId, pressed.effect.transition.targetId);
                    requireSameRuleInputs(rules, linkedPlan.read, {
                        ...stored?.values,
                        ...(await linkAnswers(client, currentStorage, currentEntity, parsedInput.recordId, askedLinks(rules))),
                    });
                    await checkRaisedBefore(client, currentStorage, request.view, linkedPlan, { recordId: parsedInput.recordId, company: moved }, underModule);
                }
                // STEPS-1 (c): before any step writes, each record an engine
                // action will draft from is the one that was reviewed.
                for (const { compiled, reviewed } of linkedPlan.steps)
                    if (isReviewedLinkedAction(reviewed) &&
                        !compiled.madeBy &&
                        (!compiled.acts || actsOnTarget(compiled.acts)))
                        await checkActionStep(client, currentStorage, request.view, linkedDefinition, parsedInput.recordId, compiled, reviewed, moved, underModule);
                for (const prepared of linkedPlan.steps)
                    if (isReviewedLinkedMove(prepared.reviewed))
                        moves.push(await runLinkedMove(client, currentStorage, request, linkedDefinition, prepared.compiled, prepared.reviewed, moved, policyVersion, hooks, underModule));
                    else if (!isReviewedLinkedAction(prepared.reviewed)) {
                        const done = await runLinkedSteps(client, currentStorage, request, linkedDefinition, { ...linkedPlan, steps: [prepared] }, moved, actor, policyVersion, underModule, stockRelease === null
                            ? null
                            : {
                                release: {
                                    pool: this.pool,
                                    approvalPool: this.#linkedSteps.approvalPool,
                                    releaseId: request.view.release.releaseId,
                                    releaseContentHash: request.view.release.contentHash,
                                    ...stockRelease,
                                    currentInstant: () => new Date().toISOString(),
                                },
                                onWriteClient: hooks.onWriteClient,
                                correlationId: parent.correlationId,
                            });
                        // GOING-OUT-1: what the company asks before it goes out, of the
                        // record whose booking this step handed over.
                        await this.#asksOfHandedOver(client, currentStorage, request.view, prepared.compiled, done, moved, hooks.onWriteClient);
                        runs.push(...done);
                    }
                linkedCommands = moves.flatMap((move) => move.command ? [move.command] : []);
                accepted = {
                    ...accepted,
                    command: withRuleChanges(withActionStepChanges(withLinkedMoveChanges(withLinkedStepChanges(accepted.command, runs), moves), linkedPlan), linkedPlan),
                };
            };
            await accepted.after.engines(client, runSteps);
            if (selection)
                await client.query('SELECT platform.finish_record_template_create($1,$2,$3,$4,$5,$6,$7)', [...args, accepted.memberRows]);
            if (request.channel === 'UI' &&
                this.#documentNumbers !== 'verificationSentinel') {
                for (const address of accepted.addresses) {
                    const selection = address.locateFor;
                    if (selection &&
                        (!accepted.owner || selection.companyId === accepted.owner))
                        await enqueueAddress(client, request.view, selection.companyId, currentEntity.entityId, parsedInput.recordId, address.fieldId, address.value.revision, accepted.outboxId, selection.installationId, addressScalars(address.value).sourceDigest);
                }
            }
            // LINK-SET-LATER S3: after all that the write did. The limit is
            // asked once, of what will stand; what was done is held against
            // what the person read by the door that carries the yes.
            const changeOfLink = request.definition.effect.kind === 'setRelationEffect' &&
                request.definition.effect.later &&
                parsedInput.linkSet
                ? activeLinkChange({
                    operationId: request.definition.operationId,
                    recordId: parsedInput.recordId,
                    target: parsedInput.linkSet.target,
                })
                : undefined;
            if (changeOfLink) {
                changeOfLink.following = false;
                await requireLimitOfLinked(client, currentStorage, request, currentEntity, parsedInput.recordId, changeOfLink.counted ?? [], recordCompany, authorizedValidationReads);
                changeOfLink.done = {
                    ...changeOfLink.found,
                    changes: [
                        accepted.command,
                        ...furtherCommands,
                        ...linkedCommands,
                    ].flatMap(({ change }) => change.changes.map((one) => ({
                        ...one,
                        entityId: change.recordType,
                        recordId: change.recordId,
                    }))),
                };
            }
            return {
                command: accepted.command,
                mutationResult: accepted.mutationResult,
                ...(furtherCommands.length > 0 && { furtherCommands }),
                ...(linkedCommands.length
                    ? { linkedCommands, linkedRequests }
                    : {}),
                ...(raised?.afterReceipt && { afterReceipt: raised.afterReceipt }),
                // SEVERAL-UNITS-1: a line that was removed leaves its draft.
                ...(request.definition.effect.kind === 'archiveRecordEffect' &&
                    isBilledLine(request.view.projections.surface.payload, currentStorage, currentEntity.entityId) && {
                    afterReceipt: (connection) => takeOffDrafts(connection, {
                        surface: request.view.projections.surface.payload,
                        operation: request.view.projections.operation.payload,
                    }, currentStorage, request.context, currentEntity.entityId, parsedInput.recordId, {
                        operationId: request.definition.operationId,
                        requestKey: request.idempotencyKey,
                    }),
                }),
                ...accepted.after.counting(async (connection, guardAgain) => {
                    if (!progress)
                        return;
                    try {
                        if (progress.action === 'floor') {
                            await connection.query('SELECT platform.progress_floor($1,$2,$3::uuid[])', [
                                request.view.release.releaseId,
                                request.definition.operationId,
                                [parsedInput.recordId],
                            ]);
                            const stored = await withModuleRuntimeRole(connection, writeSource);
                            if (canonicalize(stored) !==
                                canonicalize(accepted.mutationResult))
                                throw failure('PROGRESS_SOURCE_CHANGED', 'The stored source disagrees with its accepted revision.');
                            // POSTING-RULES-1 (third review R1): the guard above ran
                            // before this deferred write, so the kernel's held-entry
                            // check runs again on the row as written, in this same
                            // transaction, outside the module role (the shared
                            // preparation's lock already refused a record standing
                            // posted under an active rule).
                            await guardAgain();
                        }
                        else {
                            const sql = progress.action === 'apply'
                                ? 'SELECT platform.progress_apply($1,$2,$3,$4)'
                                : 'SELECT platform.progress_undo($1,$2,$3,$4)';
                            await connection.query(sql, [
                                request.view.release.releaseId,
                                request.definition.operationId,
                                request.idempotencyKey,
                                parsedInput.recordId,
                            ]);
                        }
                    }
                    catch (error) {
                        if (isStaffSessionRefusal(error))
                            throw error;
                        throw translateModuleProviderError(error, currentStorage, currentEntity.entityId, this.#providerErrorMappings, request.view.projections.surface.payload, Boolean(progress));
                    }
                }),
            };
        }, (raised?.serialize &&
            (async (client) => raised.serialize(client, async (company) => lockActiveCompany(client, await this.#loadPinnedStorageTarget(client, request), company)))) ??
            (request.definition.effect.kind === 'archiveRecordEffect'
                ? async (client) => {
                    const surface = request.view.projections.surface.payload;
                    let holdDrafts;
                    if (billsLines(surface))
                        holdDrafts = await holdBilledLine(client, {
                            surface,
                            operation: request.view.projections.operation.payload,
                        }, await this.#loadPinnedStorageTarget(client, request), request.context, request.definition.effect.entity.targetId, parsedInput.recordId);
                    await client.query('SELECT platform.lock_record_allocations($1,$2)', [
                        request.definition.effect.entity.targetId,
                        parsedInput.recordId,
                    ]);
                    await holdDrafts?.();
                }
                : linkedPlan?.steps.length
                    ? async (client) => {
                        const live = await this.#lockStepList(client, request, linkedPlan.steps, parsedInput.recordId, ownAttempt?.opened !== true);
                        // STEPS-2 (a): a step before the action set a field of this
                        // very record; it was compared when the list was opened.
                        if (ownAttempt?.opened && live !== null)
                            parsedInput = { ...parsedInput, expectedRevision: live };
                    }
                    : undefined), async (client) => {
            if (creating &&
                (surface ||
                    requireRecord(request.input, 'operation input').templateLines !==
                        undefined ||
                    (!verifier &&
                        declaresTemplateCreate(request.view, request.definition.operationId)))) {
                selection = (await client.query('SELECT platform.open_record_template_create($1,$2,$3,$4,$5,$6) AS selection', args)).rows[0].selection;
                if ((requireRecord(request.input, 'operation input').templateLines !==
                    undefined &&
                    !selection) ||
                    (surface && !selection) ||
                    (selection &&
                        !selection.applied &&
                        selection.binding.revisionId !==
                            surface?.recordTemplateBinding.revisionId))
                    throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'Creation from this record template requires a current reviewed application.', request.definition.operationId);
            }
            if (!authorize &&
                request.definition.effect.kind === 'createRecordEffect')
                return;
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const entity = requiredEntity(storage, request.definition.effect.entity.targetId);
            if (!authorize) {
                if (entity.legalEntity)
                    throw failure('MODULE_RECORD_COMPANY_AUTHORIZATION_REQUIRED', 'mutating a company-owned record requires owner authorization', entity.entityId);
                return;
            }
            const staged = stagedChangeApplication.getStore();
            const update = request.definition.effect.kind === 'updateRecordEffect' ||
                request.definition.effect.kind === 'setRelationEffect';
            recordCompany = entity.legalEntity
                ? await withModuleRuntimeRole(client, () => readRecordCompany(client, entity, parsedInput.recordId, {
                    pinnedCompany: staged?.operationId === request.definition.operationId &&
                        staged.recordId === parsedInput.recordId
                        ? staged.company
                        : request.recordCompanyId,
                    ...(update ? { otherOwners: otherEditOwners } : {}),
                }))
                : null;
            if (recordCompany)
                parsedInput = { ...parsedInput, editCompany: recordCompany };
            policyVersion = await withRecordCompanyPolicyClient(this.pool, client, request.context, () => authorize(recordCompany));
            // LINK-SET-LATER S1 (P3): the actor must be able to read the new
            // target's type in the record's stored company, decided at this
            // write's policy epoch, before any target row is looked up.
            const linkSet = parsedInput.linkSet;
            if (linkSet && linkSet.target !== null)
                parsedInput = {
                    ...parsedInput,
                    linkSet: Object.freeze({
                        ...linkSet,
                        targetReadable: await withRecordCompanyPolicyClient(this.pool, client, request.context, () => this.#authorizeLinkTargetRead(request, recordCompany, storage.relations.find((relation) => relation.relationId === linkSet.relationId &&
                            relation.sourceEntityId === entity.entityId)?.targetEntityId ?? null)),
                    }),
                };
            // G16 N2: decided on this write's locked client, so an update
            // never holds one connection while waiting for a second.
            if (deferValidationReads)
                takeReads(authorizedValidationReads, await withRecordCompanyPolicyClient(this.pool, client, request.context, () => this.#authorizeValidationReads(request, parsedInput, recordCompany)));
        }, async (client, stored) => {
            // Older receipts do not carry an owner. If a UUID was reused, a
            // replay may disclose its stored image only to an actor authorized
            // for every possible owner of that receipt.
            for (const owner of otherEditOwners)
                await withRecordCompanyPolicyClient(this.pool, client, request.context, () => authorize(owner));
            if (!selection?.applied)
                return stored;
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const entity = requiredEntity(storage, request.definition.effect.entity.targetId);
            return withModuleRuntimeRole(client, async () => {
                const current = await loadRawRecord(client, entity, parsedInput.recordId, true, [], false, recordCompany);
                return current
                    ? toDto(entity, current, request.readBackDefinition.selections)
                    : null;
            });
        }, 
        // CUSTOM-RESERVATION-SOURCE-1 (F2): a hold move takes the stock
        // identity locks of the record's lines before the request key.
        // PART-FOR-JOB-1: so does a write of a line that holds what arrived,
        // and an edit of a record that calculates such lines again.
        // TAKEN-LINE-1: and a line added to a record that holds.
        // MOVE-IN-BOOKS-1: and the new place of a booked record.
        request.definition.effect.kind === 'transitionStateEffect' ||
            (parsedInput.linkSet &&
                isStockPlace(request.view.projections.operation.payload, parsedInput.linkSet.relationId)) ||
            holdsArrivalsFor(request.view.projections.operation.payload, request.definition.effect.entity.targetId) ||
            (request.definition.effect.kind === 'updateRecordEffect' &&
                request.definition.inputContract?.headerDependents?.some(({ lineEntityId }) => holdsArrivalsFor(request.view.projections.operation.payload, lineEntityId)))
            ? async (client) => {
                await this.#lockListStock(client, request, parsedInput.recordId, linkedPlan?.steps ?? [], parsedInput.relations, parsedInput.linkSet && request.recordCompanyId
                    ? {
                        ...parsedInput.linkSet,
                        recordId: parsedInput.recordId,
                        company: request.recordCompanyId,
                    }
                    : undefined);
            }
            : undefined)
            .catch((error) => {
            // STEPS-1 (b): another person's press won; a page never shows the
            // database's own words for that.
            const [first] = linkedPlan
                ? [...linkedPlan.steps, ...(linkedPlan.left ?? [])]
                : [];
            if (first && lockConflict(error))
                throw new LinkedStepRefusalError('tryAgain', first.compiled.stepId, null, { passing: passingCauseOf(error) });
            // COMPANY-RULES-1: the rule answered about the record as it was.
            if (first &&
                linkedPlan?.read &&
                error instanceof ModuleRuntimeInterpreterError &&
                error.code === 'MODULE_REVISION_CONFLICT')
                throw new LinkedStepRefusalError('stale', first.compiled.stepId, null, { message: COMPANY_RULE_SENTENCES.changed });
            // Workflow keeps its own refusal code for the same fence.
            throw error instanceof BusinessWriteFenceError
                ? request.channel === 'WORKFLOW'
                    ? failure('WORKFLOW_STALE_FENCE', 'Workflow write fence changed', request.definition.operationId)
                    : failure(WRITE_FENCE_REFUSAL_CODE, error.message, request.definition.operationId)
                : // BOOKED-STOCK-1: a declared refusal the database makes at commit.
                    (registeredProviderFailure(error, request.definition.effect.entity.targetId, this.#providerErrorMappings) ?? error);
        });
        return Object.freeze({
            kind: 'semanticOperationResult',
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: receipt.mutationResult &&
                withCalculatedDisplay(request.view, request.readBackDefinition, receipt.mutationResult),
            schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
            // STEPS-1 (d): a step left undone is said on the page, and said again to
            // a repeated request: it is read from what the action stored.
            ...(linkedPlan?.steps.some(({ compiled }) => compiled.whenRefused)
                ? await undoneStepNotes(this.pool, request.context, receipt.changeDocumentId, linkedPlan.steps
                    .filter(({ compiled }) => compiled.whenRefused)
                    .map(({ compiled }) => auditFieldId(compiled.stepId)), parsePinnedOperationCatalog(request.view.projections.operation.payload))
                : {}),
            trust: Object.freeze({
                changeDocumentId: receipt.changeDocumentId,
                domainEventId: receipt.domainEventId,
                invocationId: receipt.invocationId,
                outboxId: receipt.outboxId,
            }),
            unsupportedReason: null,
        });
    }
    /** DELIVER-UNIT-1: what one reviewed step's unit moves now, read on its own
     * before the press's transaction (or, in a list, on the list's connection);
     * null where it moves nothing, or says too little to. */
    #stepStockNow(request, storage, stockOperationId, reviewed, recordId) {
        const { stock, stated, bookingId, bookingRevision, expect } = reviewed;
        if (!stock)
            return Promise.resolve(null);
        return withRecordRead(this.pool, request.context, async (client) => {
            const plan = await this.#loadPinnedStorageTarget(client, request);
            return withModuleRuntimeRole(client, async () => {
                const own = await readActionTarget(client, plan, {
                    stepId: reviewed.stepId,
                    targetEntityId: request.definition.effect.entity.targetId,
                }, recordId);
                if (!own?.company)
                    return null;
                return readStepStock(client, storage, request, stockOperationId, {
                    company: own.company,
                    unitId: stock.unitId,
                    bookingId,
                    revision: bookingRevision,
                    phase: expect === 'return' ? 'back' : 'out',
                    at: stated?.at ?? null,
                    // Without the choice the step itself refuses it (`runStepStock`).
                    corrects: true,
                }).catch((error) => {
                    if (error instanceof CustodyBookingRefused)
                        return null;
                    throw error;
                });
            });
        });
    }
    /**
     * The stock identities one press may hold or let go of, of its own record
     * and (STEPS-1) of the linked records its steps move, in one plan.
     */
    async #lockListStock(client, request, recordId, steps, 
    /** TAKEN-LINE-1: the links of a line as this press saves it. */
    relations, 
    /** MOVE-IN-BOOKS-1: the link this write changes. */
    link) {
        const storage = await this.#loadPinnedStorageTarget(client, request);
        // LOST-UNIT-1B: what a line the list adds will take out of stock.
        const booked = await this.#bookedByList(client, request, steps, recordId);
        const lost = booked.of.flatMap(({ itemId, locationId }) => itemId && locationId && booked.company
            ? [
                {
                    tenantId: request.context.tenantId,
                    environmentId: request.context.environmentId,
                    legalEntityId: booked.company,
                    itemId,
                    locationId,
                },
            ]
            : []);
        // LOST-UNIT-2: and what a list that takes back a press puts back.
        const undone = await this.#keysOfTakeBack(client, request, steps, recordId, booked.company);
        // BILL-FIRST-1: and what a document of the list brings in or sends back.
        const goods = await this.#goodsOfList(client, request, storage, recordId, steps);
        if (goods)
            lost.push(...goodsIdentities(request.context, goods.at.company, goods.moved));
        lost.push(...undone.stock.map((one) => ({
            tenantId: request.context.tenantId,
            environmentId: request.context.environmentId,
            legalEntityId: booked.company,
            ...one,
        })));
        await withModuleRuntimeRole(client, async () => {
            // DELIVER-UNIT-1: and the stock of each unit the list hands over or takes
            // back, which its posting locks before anything else by hand.
            const own = steps.some(({ reviewed }) => 'stock' in reviewed)
                ? await readActionTarget(client, storage, {
                    stepId: steps[0].compiled.stepId,
                    targetEntityId: request.definition.effect.entity.targetId,
                }, recordId)
                : null;
            return lineStockHoldIdentities(client, storage, request.view.projections.operation.payload, [
                {
                    operationId: request.definition.operationId,
                    effectKind: request.definition.effect.kind,
                    entityId: request.definition.effect.entity.targetId,
                    recordId,
                    // LINES-FOLLOW-1: the item this write chooses is held after it.
                    relations: link
                        ? { ...relations, [link.relationId]: link.target }
                        : relations,
                },
                ...steps
                    .filter(({ reviewed }) => isReviewedLinkedMove(reviewed))
                    .map(({ compiled, reviewed }) => ({
                    operationId: compiled.operationId,
                    effectKind: 'transitionStateEffect',
                    entityId: compiled.targetEntityId,
                    recordId: reviewed.targetRecordId,
                })),
            ], request.context, 
            // STEPS-2 (b): and those of the lines whose slip the list takes.
            slipsTaken(steps), [
                ...(own?.company
                    ? stepStockIdentities(request.context, own.company, steps)
                    : []),
                ...(link
                    ? await stockPlaceIdentities(client, storage, request.view.projections.operation.payload, link, request.context)
                    : []),
                ...lost,
            ]);
        });
    }
    /** LOST-UNIT-2: `keysOfTakeBack`, for a list that takes back a press. */
    async #keysOfTakeBack(client, request, steps, recordId, company) {
        const undoing = steps.filter(({ compiled }) => compiled.undoes);
        if (!undoing.length || !company)
            return {
                stock: [],
                customers: [],
                units: [],
                records: [],
                charges: [],
                drafts: [],
            };
        return keysOfTakeBack({
            client,
            storage: await this.#loadPinnedStorageTarget(client, request),
            view: request.view,
            scope: request.context,
            under: (run) => withModuleRuntimeRole(client, run),
        }, undoing.map(({ compiled }) => compiled), { entityId: request.definition.effect.entity.targetId, recordId }, company);
    }
    /** LOST-UNIT-1B: the booked ones the list's steps act on (`bookedByList`). */
    async #bookedByList(client, request, steps, recordId) {
        const own = steps.filter(({ compiled }) => compiled.acts);
        if (!own.length)
            return { of: [] };
        const storage = await this.#loadPinnedStorageTarget(client, request);
        const under = (run) => withModuleRuntimeRole(client, run);
        const company = (await under(() => readActionTarget(client, storage, {
            stepId: own[0].compiled.stepId,
            targetEntityId: request.definition.effect.entity.targetId,
        }, recordId)))?.company;
        return company
            ? {
                company,
                of: await bookedByList({
                    client,
                    storage,
                    view: request.view,
                    scope: request.context,
                    under,
                }, own.map(({ compiled }) => compiled), recordId, company),
            }
            : { of: [] };
    }
    /** BILL-FIRST-1: the goods a list moves on its documents; null when none. */
    async #goodsOfList(client, request, storage, recordId, steps) {
        if (!steps.some(({ compiled }) => compiled.acts === 'moveGoods'))
            return null;
        const under = (run) => withModuleRuntimeRole(client, run);
        const company = (await under(() => readActionTarget(client, storage, {
            stepId: steps[0].compiled.stepId,
            targetEntityId: request.definition.effect.entity.targetId,
        }, recordId)))?.company;
        if (!company)
            return null;
        const at = {
            client,
            storage,
            view: request.view,
            context: request.context,
            company,
            under,
        };
        return { at, moved: await goodsMoved(at, steps) };
    }
    /**
     * STEPS-1 (b): every record a list touches, in one order: the engines' keys
     * first, as each engine's own button takes them, then the rows. `compare`:
     * each linked record is as the person reviewed it, asked once under those
     * locks. Returns the pressed record's revision as it is now.
     */
    async #lockStepList(client, request, steps, recordId, compare) {
        const storage = await this.#loadPinnedStorageTarget(client, request);
        const under = (run) => withModuleRuntimeRole(client, run);
        const first = steps[0].compiled.stepId;
        const all = steps;
        // STEPS-2 (b), (c): what a step of the list makes is nobody else's yet.
        steps = steps.filter(({ compiled }) => !compiled.madeBy);
        const own = {
            stepId: first,
            targetEntityId: request.definition.effect.entity.targetId,
        };
        const company = request.recordCompanyId ??
            (await under(() => readActionTarget(client, storage, own, recordId)))
                ?.company;
        const charged = [];
        const chargedDrafts = [];
        const booked = [];
        // LOST-SAYS-1: what a list that takes back a press will change, told by
        // that press's own receipts: each in its place of the one order.
        const undone = await this.#keysOfTakeBack(client, request, all, recordId, company);
        chargedDrafts.push(...undone.drafts);
        // BILL-FIRST-1: a draft that stands and is issued here, with its sources.
        chargedDrafts.push(...steps.flatMap(({ compiled, reviewed }) => compiled.acts === 'issueBill'
            ? [
                {
                    entityId: compiled.targetEntityId,
                    recordId: reviewed.targetRecordId,
                },
            ]
            : []));
        const goods = await this.#goodsOfList(client, request, storage, recordId, all);
        // An arrival in a list stands in the books or not at all (0407).
        if (goods)
            await client.query("SELECT set_config('north_star.goods_in_list','yes',true)");
        if (company)
            await lockStepKeys(client, storage, request.view, request.context, company, steps, request.definition.operationId, () => under(() => lockActiveCompany(client, storage, company)), [
                ...(await under(() => creditedCustomers(client, storage, request.view, request.context, all))),
                ...undone.customers,
            ], await under(async () => [
                ...(await sharedDrafts(client, storage, request.view, request.context, company, steps)),
                // BILL-FIRST-1: of "the same one", with the keys of the engines.
                ...(await sameKeys(client, storage, request.definition.effect.kind === 'transitionStateEffect'
                    ? request.definition.effect.conditions
                    : undefined, recordId)),
            ]), 
            // LOST-UNIT-2: after every key and before the first diary and row.
            async () => {
                const { records, drafts } = await lockStepCharges(client, storage, request.view, request.context, company, [...steps, ...undone.charges]);
                charged.push(...records);
                chargedDrafts.push(...drafts);
            }, 
            // LOST-UNIT-1B: the diary of each booked one, before its record, as
            // the booking engine takes them.
            async () => {
                booked.push(...(await this.#bookedByList(client, request, all, recordId)).of);
                return [...booked.map(({ unit }) => unit), ...undone.units];
            }, all.filter(({ compiled }) => compiled.madeBy));
        const records = await stepLockRecords(client, request.view.release.releaseId, parsePinnedOperationCatalog(request.view.projections.operation.payload), { entityId: own.targetEntityId, recordId }, steps);
        const entries = listEntries(request.view, request.definition.effect, all);
        // LEDGER-ENTRIES-1: what the steps only name. Items are locked by the plan,
        // as the stock engine takes them; the others here, with the rows.
        const named = async () => entries
            ? await namedRecords(client, storage, request.view, request.context, steps)
            : [];
        const isItem = ({ entityId }) => entityId.endsWith(':entity.item');
        // The open draft a bill of the list goes onto comes first of all rows.
        // LOST-SAYS-1: in every list, and those its charges stand on too: Issue
        // holds such a draft and then wants the records.
        const drafted = company
            ? await lockOpenDrafts(client, storage, request.view, request.context, company, steps, chargedDrafts)
            : [];
        // DELIVER-UNIT-1: and the places a unit of the list moves between.
        const others = [
            ...[...drafted, ...(await under(named))].filter((one) => !isItem(one)),
            ...(entries ? plannedUnitStock(storage, all).places : []),
            ...[...booked, ...undone.stock].flatMap(({ locationId }) => locationId
                ? [
                    {
                        entityId: storage.entities.find(({ entityId }) => entityId.endsWith(':entity.location')).entityId,
                        recordId: locationId,
                    },
                ]
                : []),
        ];
        // BILL-FIRST-1: who waits for these goods, or holds what goes back; and a
        // line that they are bought for, with its record, as the posting takes it.
        const hosts = goods
            ? await under(() => goodsHosts(goods.at, goods.moved))
            : [];
        const bought = goods
            ? others.filter(({ entityId }) => holdsForLines(request.view.projections.operation.payload, entityId))
            : [];
        const revision = await under(async () => {
            await lockStepRecords(client, storage, request.context, [
                ...hosts,
                ...bought,
                ...records,
                ...charged,
                ...undone.records,
                ...booked.map(({ unit }) => unit),
                ...(await billedLineRecords(client, storage, request.view, request.context, steps)),
            ], others);
            if (compare)
                await checkReviewedRevisions(client, storage, steps, {
                    view: request.view,
                    definition: request.definition,
                    recordId,
                });
            return ((await readActionTarget(client, storage, own, recordId))?.revision ??
                null);
        });
        // One that began to wait before its record was locked here would be waited
        // for behind the books.
        if (goods) {
            const locked = new Set(hosts.map(({ recordId: id }) => id));
            const now = await under(() => goodsHosts(goods.at, goods.moved));
            if (now.some(({ recordId: id }) => !locked.has(id)))
                throw new LinkedStepRefusalError('tryAgain', first);
        }
        // STEPS-2: after the rows and before anything is posted, as Issue does. A
        // plan takes them itself.
        if (company && !entries)
            await lockIssueNumbers(client, request.context, company, issuedSequences(request.view, all));
        // LEDGER-ENTRIES-1: two or more journal entries: all they lock is locked
        // now, before the first of them. Read again under the row locks: a line or
        // a link that changed in between may name a record nobody holds here.
        if (company && entries) {
            const names = await under(named);
            const items = await under(() => itemsTaken(client, storage, request.view.projections.operation.payload, slipsTaken(all), request.context));
            const held = new Set(others.map(({ recordId: id }) => id));
            if (!items ||
                names.some((one) => !isItem(one) && !held.has(one.recordId)))
                throw new LinkedStepRefusalError('tryAgain', first);
            await planJournalEntries(client, request.view.release.releaseId, {
                ...entries,
                companyId: company,
                items: [
                    ...items,
                    ...[...drafted, ...names]
                        .filter(isItem)
                        .map(({ recordId: id }) => id),
                    ...plannedUnitStock(storage, all).items,
                    ...(goods?.moved.map(({ item }) => item) ?? []),
                    ...booked.flatMap(({ itemId }) => (itemId ? [itemId] : [])),
                ],
            });
        }
        return revision;
    }
    /**
     * STEPS-2 (a): a step writes before the action does. Everything the action
     * would lock is locked here, in the same order: the stock, the press's own
     * key, the serving generation, the engines' keys, the rows. Then each record
     * is compared with what the person reviewed, the pressed one too. The very
     * press done before writes nothing again; its receipt answers.
     */
    openStepList(request) {
        const { view, context, definition, recordId, steps } = request;
        return withRecordWrite(this.pool, context, async (client) => {
            const attempt = recordWriterAttempt(this.pool, context);
            const first = steps[0].compiled.stepId;
            if (!attempt?.whole)
                throw new LinkedStepRefusalError('refused', first);
            try {
                await this.#lockListStock(client, request, recordId, steps);
                await lockIdempotencyBinding(client, context, {
                    actionId: definition.operationId,
                    idempotencyKey: request.idempotencyKey,
                });
                const before = await client.query(`SELECT 1 FROM platform.semantic_operation_receipts
            WHERE (tenant_id,environment_id,action_id,idempotency_key)=($1,$2,$3,$4)`, [
                    context.tenantId,
                    context.environmentId,
                    definition.operationId,
                    request.idempotencyKey,
                ]);
                if (before.rowCount)
                    return 'done';
                if (!(await holdBusinessWriteFence(client, {
                    pointerId: view.pointer.pointerId,
                    releaseId: view.release.releaseId,
                    fence: view.pointer.fence,
                })))
                    throw new LinkedStepRefusalError('tryAgain', first);
                const revision = await this.#lockStepList(client, request, steps, recordId, true);
                if (revision === null)
                    throw new LinkedStepRefusalError('unavailable', first);
                if (revision !== request.expectedRevision)
                    throw failure('MODULE_REVISION_CONFLICT', 'the record changed since it was reviewed', definition.operationId);
                attempt.opened = true;
                return 'new';
            }
            catch (error) {
                throw lockConflict(error)
                    ? new LinkedStepRefusalError('tryAgain', first, null, {
                        passing: passingCauseOf(error),
                    })
                    : error;
            }
        });
    }
    /**
     * DROP-SHIP-1: what a receipt, or goods that go back, is one half of. To
     * open it, everything both halves touch is locked here, before either posts:
     * the stock, the press's own key, the serving release, the rows, and then the
     * locks of both journal entries (LEDGER-ENTRIES-1). The halves are read again
     * under those locks.
     */
    readPairedPress(request) {
        const { view, context, open } = request;
        return withRecordWrite(this.pool, context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const read = () => withModuleRuntimeRole(client, () => readPairedPress(client, storage, view, request));
            if (!open)
                return (await read())?.press ?? null;
            if (!recordWriterAttempt(this.pool, context)?.whole)
                throw new Error('A paired press needs one transaction of its own');
            return openPairedPress(client, storage, view, request, read);
        });
    }
    /**
     * LINES-FOLLOW-1: what has to go back when this write lowers a line below what
     * is out; null for any other write. With `open` everything the returns and the
     * line touch is locked here first, and read again under those locks.
     */
    readLinePutBack(request) {
        const { view, context, definition, input, chosen, open } = request;
        return withRecordWrite(this.pool, context, async (client) => {
            const storage = await this.#loadPinnedStorageTarget(client, request);
            const { effect } = definition;
            if (!('entity' in effect) || typeof input.recordId !== 'string')
                return null;
            const entity = requiredEntity(storage, effect.entity.targetId);
            const company = await withModuleRuntimeRole(client, () => readRecordCompany(client, entity, input.recordId));
            if (request.company !== null && request.company !== company)
                return null;
            if (!(await request.mayPutBack(company)))
                return null;
            const grant = this.#quantityGrant(context, view, view.entryPolicyVersion);
            const asked = {
                context,
                company,
                write: {
                    operationId: definition.operationId,
                    effectKind: effect.kind,
                    entityId: entity.entityId,
                    recordId: input.recordId,
                    patch: isRecord(input.patch) ? input.patch : {},
                },
                reader: {
                    company: () => Promise.resolve(company),
                    mayOpen: (queryId, of) => grant(client, queryId, of),
                },
                ...(chosen && { chosen }),
            };
            // What a person may not change is not asked about either.
            const { ownRoleKeys } = definition;
            if (ownRoleKeys)
                await requireOwnLine(grant, client, { ...definition, ownRoleKeys }, { entityId: entity.entityId, recordId: input.recordId }, company);
            if (!open)
                return withModuleRuntimeRole(client, () => readLinePutBack(client, storage, view, asked));
            if (!recordWriterAttempt(this.pool, context)?.whole || !chosen)
                throw new Error('A put-back with its line needs one transaction');
            return openLinePutBack(client, storage, view, {
                ...asked,
                chosen,
                idempotencyKey: open.idempotencyKey,
            });
        });
    }
    /**
     * LINKED-STEP-MOVE (note §3.4, amendment 1): B's move, run as the by-hand
     * press runs it, inside A's transaction. The derived request is exactly:
     * B's pinned definition and admitted read-back, input `{recordId,
     * expectedRevision}`, no arguments, the catalog's parent guards, A's
     * channel, context, view and epoch, and B's company as `editCompany`.
     * The by-hand functions run in the by-hand order: input parse, storage
     * contract, guard read set for B's definition in B's company, then under
     * the module role and the provider-error translation: totalled parents,
     * prepare (revision, approval branch, precondition, guards, waiting
     * slips), the pinned UPDATE with its parent guards and occurrence, and
     * selection sources. The by-hand parts that act only on a patch or a
     * create (numbers, dateTime, addresses, derived and resolved values,
     * selection header, template lines) are not reached: B's input is empty.
     * A calculation on B's move may still set values in the prepared patch
     * (HOLD-WRITERS-1, review M1): the lines reading a header field it changed
     * are re-derived and B's own totals refreshed, as after the by-hand move.
     * The stored totals of a header whose line B is are refreshed last, as
     * after the by-hand move.
     * Returns B's accepted command (its child invocation, amendment 16).
     */
    async #runLinkedMove(client, storage, parent, target, recordId, expectedRevision, company, policyVersion, correlationId, 
    /** STEPS-1: the step's own request in a list of several, else absent. */
    ownRequest = null) {
        // Fix round 1 item 7: B's own input, and its own digest.
        const input = Object.freeze({ recordId, expectedRevision });
        const request = Object.freeze({
            channel: parent.channel,
            context: parent.context,
            definition: target.definition,
            idempotencyKey: ownRequest ?? parent.idempotencyKey,
            input,
            inputDigest: digestOperationInput(input),
            parentGuards: parent.parentGuards,
            policyVersion,
            readBackDefinition: target.readBackDefinition,
            view: parent.view,
        });
        const pressed = parent.definition.effect;
        const { recordId: pressedId } = parent.input;
        if (pressed.kind === 'transitionStateEffect' &&
            typeof pressedId === 'string')
            pressedOn.set(request, {
                entityId: pressed.entity.targetId,
                recordId: pressedId,
            });
        let parsed = parseMutationInput(request.definition, request.input, request.view.projections.surface.payload, request.view.projections.operation.payload);
        // B's input is empty; a calculation on B's move may still add values to
        // its prepared patch, which are re-derived below as by hand.
        if (Object.keys(parsed.patch).length > 0)
            throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'A linked move asks for no values.', request.definition.operationId);
        parsed = { ...parsed, editCompany: company };
        const entity = requiredEntity(storage, request.definition.effect.entity.targetId);
        // SMALL-GAPS-275: B's own number, as when B's action is pressed by hand.
        parsed = await withModuleRuntimeRole(client, () => assignDocumentNumbers(client, entity, request.definition, parsed, this.#documentNumbers));
        // POSTING-RULES-3 (review M-2): the compile refuses a linked step that
        // would skip a posting rule; this is its run-time backstop, so a caller
        // added tomorrow cannot move a ruled record past the kernel unseen.
        // ONE-DOOR-1: counting and a step of its own are refused there too.
        const after = recordMoveAfter({
            door: 'linkedMove',
            view: request.view,
            definition: request.definition,
            entityId: entity.entityId,
            recordId,
            companyOwned: Boolean(entity.legalEntity),
            verifying: this.#documentNumbers === 'verificationSentinel',
        });
        assertOperationSystemInputStorageContract(request.definition, entity, parsed);
        // Amendment 1a: the guard read set for B's definition in B's locked
        // company, decided on this write's client at A's (locked) epoch.
        const authorizedValidationReads = takeReads(new Set(), await withRecordCompanyPolicyClient(this.pool, client, request.context, () => this.#authorizeValidationReads(request, parsed, company)));
        const verifier = this.#documentNumbers === 'verificationSentinel';
        const dated = datedBindings(request.view.projections.operation.payload);
        // Fix round 1 item 2: B's transition occurrence is B's own, named by
        // B's action (its batch is sealed by B's own outbox row when the trust
        // service writes the child evidence); A's action is restored after.
        const parentAction = (await client.query("SELECT nullif(current_setting('north_star.creation_action', true), '') AS action")).rows[0]?.action;
        if (!parentAction || parentAction === 'sealed')
            throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'A linked move runs inside its parent governed write.', request.definition.operationId);
        await client.query("SELECT set_config('north_star.creation_action', $1, true)", [request.definition.operationId]);
        const command = await withModuleRuntimeRole(client, async () => {
            try {
                await lockTotalledParents(client, storage, entity, request.definition, parsed);
                const preparation = await prepareMutationOnClient(this.#quantityGrant(request.context, request.view, policyVersion), client, request, storage, entity, parsed, verifier, authorizedValidationReads, this.#boundWriteInvariants(storage), (writer, queryId, permissionId, legalEntityId) => this.#decideOnWrite(writer, request.context, () => this.#authorizeAggregateRead(request, queryId, permissionId, legalEntityId)));
                await executeMutationOnClient(client, storage, entity, request, expandDateTimeInputs(entity, expandAddressInputs(entity, preparation.input)), request.readBackDefinition.selections, this.#capabilityFactories, this.#documentNumbers);
                await validateSelectionSources(client, storage, entity, dated, parsed.recordId);
                const prepare = this.#preparing(request, policyVersion);
                // HOLD-WRITERS-1 (review M1): B asks for no values, but its prepared
                // patch carries what a calculation set on the move. As the by-hand
                // press does, every live line reading a header field it changed is
                // re-derived, and then B's own totals over them, with the same
                // changes recorded on B's change document.
                const { withChanges } = await after.totals({
                    lines: () => rederiveHeaderLines(client, storage, request, prepare, entity, parsed.recordId, preparation.input.patch, verifier, this.#boundWriteInvariants(storage)),
                    own: () => refreshOwnTotals(client, storage, request, prepare, entity, parsed, verifier, this.#boundWriteInvariants(storage)),
                    // CALCULATIONS-JOINT-1: B may be a line. Its state move refreshes
                    // its header's stored formulas over a total of its lines (a total
                    // of the lines in some stages), as the by-hand move does.
                    header: () => refreshHeaderTotals(client, storage, request, prepare, entity, parsed, verifier, this.#boundWriteInvariants(storage)),
                    kept: preparation.kept,
                });
                return acceptedCommand(request, withChanges(preparation), {
                    changeDocumentId: randomUUID(),
                    correlationId,
                    eventId: randomUUID(),
                    invocationId: randomUUID(),
                    outboxId: randomUUID(),
                }, this.#workflowRunId ?? null);
            }
            catch (error) {
                if (isStaffSessionRefusal(error))
                    throw error;
                throw translateModuleProviderError(error, storage, entity.entityId, this.#providerErrorMappings, request.view.projections.surface.payload, false);
            }
        });
        // ONE-DOOR-1: the same second half as a press: the posted-record guard.
        // It has nothing to post, count or step (refused above).
        await after.engines(client);
        await client.query("SELECT set_config('north_star.creation_action', $1, true)", [parentAction]);
        return command;
    }
    /**
     * LINK-SET-LATER S1 (P3): may the actor read the set target's record type,
     * in the record's stored company? Decided exactly as a direct get of the
     * target would be: the query boundary, the target get's own permission and,
     * for a company-owned target, the company read scope -- at this write's
     * policy epoch, for every active record get of the target type (no read
     * model). A missing get is "no"; a fault is not a decision and propagates
     * (review N2).
     */
    async #authorizeLinkTargetRead(request, company, targetEntityId) {
        const { view } = request;
        if (this.#documentNumbers === 'verificationSentinel')
            return true;
        if (!this.#validationReadPolicy || !targetEntityId)
            return false;
        const queries = view.projections.query.payload.queries;
        // Review N4: every active RECORD get of the target type (get, active, no
        // read model -- the rule the record page uses for its primary get), in id
        // order, never the first one the catalog happens to list; the actor may
        // read the target only if EVERY one of them allows it (fail closed). A
        // read-model get (a report such as a trial balance) is not a read of the
        // record and does not decide (S2 review P1).
        const definitions = (Array.isArray(queries) ? queries : [])
            .filter((query) => query.queryType === 'get' &&
            query.lifecycle === 'active' &&
            query.sourceEntityId === targetEntityId &&
            typeof query.queryId === 'string')
            .map((query) => query.queryId)
            .sort()
            .map((queryId) => registeredSemanticQueryFromPinnedView(view, queryId))
            .filter((definition) => !definition || !('readModel' in definition) || !definition.readModel);
        if (!definitions.length || definitions.some((definition) => !definition))
            return false;
        // Review N2: no catch-all here. A policy-store fault, a deadlock or a lost
        // connection propagates under its own name and aborts the write (fail
        // closed); only a decision that says "no" becomes "not readable".
        const policy = await this.#validationReadPolicy(view.release.releaseId);
        // LINES-FOLLOW-1: whoever may see an item's name puts it on a new line, so
        // the name is enough to choose it for a line that is there.
        const nameIsEnough = request.definition !== undefined &&
            lineItemSetters(view.projections.operation.payload).has(request.definition.operationId);
        const current = (decision) => (decision.decision === 'ALLOW' ||
            (nameIsEnough &&
                (decision.namesOnly === true || decision.sharedRecord === true))) &&
            (request.policyVersion === null ||
                decision.policyVersion === request.policyVersion);
        for (const definition of definitions) {
            if (!definition)
                return false;
            const scope = definition.legalEntityScope?.operand.parameterId;
            if (scope) {
                if (company === null)
                    return false;
                if (!current(await authorizeCurrentPolicy(policy, view, LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, legalEntityReadScopePolicyInput(view, company))))
                    return false;
            }
            const args = scope && company !== null ? { [scope]: company } : {};
            for (const [permissionId, kind] of [
                [QUERY_BOUNDARY_PERMISSION_ID, 'semanticQueryPolicyInput'],
                [definition.permissionId, 'registeredSemanticQueryPolicyInput'],
            ]) {
                const decision = await authorizeCurrentPolicy(policy, view, permissionId, {
                    kind,
                    queryId: definition.queryId,
                    schemaVersion: QUERY_POLICY_INPUT_VERSION,
                    requestId: view.requestId,
                    arguments: args,
                });
                if (!current(decision))
                    return false;
            }
        }
        return true;
    }
    async #authorizeValidationReads(request, input, company) {
        const { view } = request;
        const projection = view.projections.formulaRule;
        const authorized = new Set();
        const reads = new Map();
        // BOOKING-EDGES-1: a refusal names the record that still holds this one,
        // the linked record it waits for or the record that booked it, only to a
        // person who may read it, by the decision a guard's read takes.
        for (const queryId of [
            ...namingReads(view, request.definition).values(),
            // CREDIT-LIMIT-2: an edit of agreed work may be asked for the limit.
            ...creditReadsOfWrite(view, request.definition),
        ]) {
            const get = registeredSemanticQueryFromPinnedView(view, queryId);
            if (get)
                reads.set(get.queryId, get.permissionId);
        }
        if (reads.size)
            holderReads.set(request, authorized);
        if (!projection && !reads.size)
            return authorized;
        const paths = projection ? rulePathsOf(request, input) : [];
        for (const path of paths)
            reads.set(path.readQueryId, path.readPermissionId);
        // In the check before go-live this is a set of its own.
        const granted = await this.#grantedReads(view, reads, company, request.policyVersion, authorized);
        for (const field of await this.#ruleFieldsRead(view, paths, company, request.policyVersion, granted))
            granted.add(field);
        return granted;
    }
    /** `prepareMutationOnClient` as one write lends it to the writes it makes: a
     * rule of theirs is asked for when it is prepared (`ASK_RULE_READS`). */
    #preparing(request, policyVersion) {
        const quantities = this.#quantityGrant(request.context, request.view, policyVersion);
        const asked = new Map();
        return async (client, written, storage, entity, input, verifying, reads, ...rest) => prepareMutationOnClient(quantities, client, written, storage, entity, input, verifying, reads === ASK_RULE_READS
            ? await this.#askRuleReads(client, written, input, asked)
            : reads, ...rest);
    }
    /** ROLE-LINE-1: the same for a write that a write makes: a line of a button,
     * a line that follows its record. One press asks once for the same reads. */
    async #askRuleReads(client, written, input, asked) {
        const paths = rulePathsOf(written, input);
        if (!paths.length)
            return new Set();
        if (this.#documentNumbers === 'verificationSentinel')
            return new Set(paths.map(ruleField));
        const company = input.editCompany ??
            (typeof input.systemInput?.value === 'string'
                ? input.systemInput.value
                : null);
        const key = JSON.stringify([company, paths.map(ruleField).sort()]);
        const { view, policyVersion } = written;
        const reads = asked.get(key) ??
            this.#decideOnWrite(client, written.context, async () => this.#ruleFieldsRead(view, paths, company, policyVersion, await this.#grantedReads(view, new Map(paths.map((path) => [path.readQueryId, path.readPermissionId])), company, policyVersion, new Set())));
        asked.set(key, reads);
        return reads;
    }
    /**
     * ROLE-LINE-1: which fields the rules of a write may read through its links:
     * of a record type this person reads (`whole`), or of a shared one that a
     * tick of their role shows (ROLE-CHOICES-1), held in the company of the
     * record that is written and only for a field the tick shows. Never a field
     * that is withheld from them. It opens nothing but the linked record.
     */
    async #ruleFieldsRead(view, paths, company, policyVersion, whole) {
        if (this.#documentNumbers === 'verificationSentinel')
            return new Set(paths.map(ruleField));
        const read = new Set();
        if (!paths.length || !this.#validationReadPolicy)
            return read;
        try {
            const policy = await this.#validationReadPolicy(view.release.releaseId);
            const ticks = new Map();
            const byTick = async (path) => {
                const known = ticks.get(path.readQueryId);
                if (known !== undefined)
                    return known;
                const ask = (permissionId, kind) => authorizeCurrentPolicy(policy, view, permissionId, {
                    kind,
                    queryId: path.readQueryId,
                    schemaVersion: QUERY_POLICY_INPUT_VERSION,
                    requestId: view.requestId,
                    arguments: company === null ? {} : { legalEntityId: company },
                });
                const boundary = await ask(QUERY_BOUNDARY_PERMISSION_ID, 'semanticQueryPolicyInput');
                const tick = await ask(path.readPermissionId, LINKED_RULE_READ_POLICY_INPUT_KIND);
                if (policyVersion !== null && tick.policyVersion !== policyVersion)
                    read.add(RULE_READS_UNSURE);
                const shown = boundary.decision === 'ALLOW' &&
                    tick.sharedRecord === true &&
                    (policyVersion === null || tick.policyVersion === policyVersion);
                ticks.set(path.readQueryId, shown);
                return shown;
            };
            const readable = [];
            for (const path of paths)
                if (whole.has(path.readQueryId) ||
                    (sharedRecordFieldIds(path.targetEntityId).has(path.fieldId) &&
                        (await byTick(path))))
                    readable.push(path);
            if (!readable.length)
                return read;
            const hidden = await fieldsWithheldFrom(policy, view, readable.map(({ fieldId }) => fieldId), undefined, company === null ? [] : [company]);
            for (const path of readable)
                if (!hidden.has(path.fieldId))
                    read.add(ruleField(path));
            return read;
        }
        catch (error) {
            // The session's own refusal is never read as a missing permission.
            if (isStaffSessionRefusal(error))
                throw error;
            return new Set([RULE_READS_UNSURE]);
        }
    }
    /** The reads of `reads` this person holds in `company`, at `policyVersion`
     * where one is given (a write), or as decided now (a review). */
    async #grantedReads(view, reads, company, policyVersion, authorized) {
        if (!reads.size)
            return authorized;
        if (this.#documentNumbers === 'verificationSentinel') {
            const all = new Set([...reads.keys(), CREDIT_AMOUNTS]);
            ownAmong.set(all, new Map());
            return all;
        }
        if (!this.#validationReadPolicy)
            return authorized;
        const current = (decided) => policyVersion === null || decided === policyVersion;
        try {
            const policy = await this.#validationReadPolicy(view.release.releaseId);
            const allow = (permissionId, queryId, kind, args) => authorizeCurrentPolicy(policy, view, permissionId, {
                kind,
                queryId,
                schemaVersion: QUERY_POLICY_INPUT_VERSION,
                requestId: view.requestId,
                arguments: args,
            });
            // X3 A4 (G16 too, shared resolver): a direct company-scoped get also
            // needs the company read scope for that company, so the linked read
            // does as well, for the locked owner, at the same policy epoch, and
            // before any target SQL (an unauthorized read is never issued).
            let companyReadable;
            const companyReadScope = async () => {
                if (companyReadable !== undefined)
                    return companyReadable;
                if (company === null)
                    return (companyReadable = false);
                const decision = await authorizeCurrentPolicy(policy, view, LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, legalEntityReadScopePolicyInput(view, company));
                return (companyReadable =
                    decision.decision === 'ALLOW' && current(decision.policyVersion));
            };
            for (const [queryId, permissionId] of reads) {
                // A company-scoped get is checked exactly as a direct get of it in
                // the source record's company would be; without one it stays unread.
                const scope = registeredSemanticQueryFromPinnedView(view, queryId)
                    ?.legalEntityScope?.operand.parameterId;
                if (scope && company === null)
                    continue;
                if (scope && !(await companyReadScope()))
                    continue;
                const args = scope && company !== null ? { [scope]: company } : {};
                const boundary = await allow(QUERY_BOUNDARY_PERMISSION_ID, queryId, 'semanticQueryPolicyInput', args);
                if (boundary.decision !== 'ALLOW' || !current(boundary.policyVersion))
                    continue;
                const decision = await allow(permissionId, queryId, 'registeredSemanticQueryPolicyInput', args);
                if (decision.decision === 'ALLOW' && current(decision.policyVersion))
                    authorized.add(queryId);
            }
            ownAmong.set(authorized, hasOwnRecords(view)
                ? await ownRecordsAsOpened(policy, view, company)
                : new Map());
            // An amount that is worked out from an agreed rate is not told in a
            // limit's figures either (EXT-FIELDS-1).
            const rules = creditLimitRules(view.projections.operation.payload);
            const counted = rules.flatMap((rule) => [
                rule.limitFieldId,
                ...rule.works.map((work) => work.amount.fieldId),
            ]);
            if (authorized.size &&
                counted.length &&
                !(await fieldsWithheldFrom(policy, view, counted)).size &&
                !(await countsOthersRecords(policy, view, rules, company)))
                authorized.add(CREDIT_AMOUNTS);
        }
        catch (error) {
            // The session's own refusal is never read as a missing permission.
            if (isStaffSessionRefusal(error))
                throw error;
            // Keep these reads unavailable if current policy cannot be established.
            authorized.clear();
        }
        return authorized;
    }
    /**
     * G13 fix round 2 (B3): a query gateway built over this interpreter with a
     * policy narrowing hands it here, so the rule read below and the get decide
     * from one narrowing source. Fix round 3: a composition states `null` when
     * its read ingress configures none. A narrowing once stated stays (a later
     * `null` never lifts it).
     */
    withReadSnapshot(work) {
        return joinOrOpenReadSnapshot(this.pool, work);
    }
    observeQueryPolicyNarrowing(narrowing) {
        if (narrowing)
            this.#queryPolicyNarrowing = 'narrowed';
        else if (this.#queryPolicyNarrowing === 'unstated')
            this.#queryPolicyNarrowing = 'none';
    }
    /**
     * G13: whether the writer may read the children a rule's total counts, in
     * the record's own company (a company-scoped grant there suffices; a grant
     * in another company does not). Unauthorized reads leave the total
     * unreadable, so the rule refuses as unreadable: never a partial total.
     */
    async #authorizeAggregateRead(request, queryId, permissionId, legalEntityId) {
        if (this.#documentNumbers === 'verificationSentinel')
            return true;
        if (!this.#validationReadPolicy)
            return false;
        // G13 fix round 2 (B3): the get withholds a total whenever its query
        // gateway carries a policy narrowing; the rule's read consults that same
        // narrowing (handed over by the gateway) and is unreadable under it.
        // Fix round 3: fail closed; only a stated "no narrowing" reads.
        if (this.#queryPolicyNarrowing !== 'none')
            return false;
        const { view } = request;
        try {
            const policy = await this.#validationReadPolicy(view.release.releaseId);
            const queryInput = (kind) => ({
                kind,
                queryId,
                schemaVersion: QUERY_POLICY_INPUT_VERSION,
                requestId: view.requestId,
                arguments: legalEntityId ? { legalEntityId } : {},
            });
            for (const [permission, input] of [
                [QUERY_BOUNDARY_PERMISSION_ID, queryInput('semanticQueryPolicyInput')],
                [permissionId, queryInput('registeredSemanticQueryPolicyInput')],
                // B3: the company read scope a get's company-scoped read needs, for
                // the record's own company (X3 A4's check).
                ...(legalEntityId
                    ? [
                        [
                            LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
                            legalEntityReadScopePolicyInput(view, legalEntityId),
                        ],
                    ]
                    : []),
            ]) {
                const decision = await authorizeCurrentPolicy(policy, view, permission, input);
                if (decision.decision !== 'ALLOW' ||
                    decision.policyVersion !== request.policyVersion)
                    return false;
            }
            return true;
        }
        catch (error) {
            // The session's own refusal is never read as a missing permission.
            if (isStaffSessionRefusal(error))
                throw error;
            return false;
        }
    }
    #loadPinnedStorageTarget(client, request) {
        const key = pinnedStorageTargetCacheKey(request);
        return this.#pinnedStorageTargets.get(key, (observeValidation) => loadPinnedStorageTarget(client, request, observeValidation));
    }
}
// The child writers take FOR SHARE (or stronger) on their parent. Holding
// both headers FOR UPDATE therefore covers inserts, edits, restores and archives.
async function fillRecords(client, entity, company, column, id, suffix, extra = [], includeArchived = false) {
    const predicates = [
        'tenant_id=north_star_internal.trusted_tenant_id()',
        'environment_id=north_star_internal.trusted_environment_id()',
        ...archivePredicate(entity, includeArchived),
        quoted(column) + '=$1',
    ];
    const values = [id];
    if (entity.legalEntity) {
        predicates.push(quoted(entity.legalEntity.column) + '=$2');
        values.push(company);
    }
    return (await client.query(selectSql(entity, predicates, suffix, extra), values)).rows;
}
async function assertLineFillEmpty(client, scope, fill, targetId, restoringInvocation = null, 
// BOM-2: an append (or a restore of an appended line) is refused only by a
// live fill of the same source image, or of an unknown one (an older or
// empty-only fill, whose claim records no source).
source = null) {
    // A restore changes its line without updating the header. A transaction-wide
    // snapshot could still see the line as archived after waiting for that header.
    const isolation = await client.query('SHOW transaction_isolation');
    if (isolation.rows[0]?.transaction_isolation !== 'read committed')
        throw new LineFillRefusal('lineFill.requiresReadCommitted');
    const claims = await client.query(`SELECT line_entity, (source_id IS NULL) AS unknown, array_agg(line_id) AS ids
       FROM north_star_internal.line_fill_claims($1,$2,$3,$4)
      WHERE invocation_id IS DISTINCT FROM $5::uuid
        AND ($6::uuid IS NULL OR source_id IS NULL
          OR (source_id = $6::uuid AND source_digest = $7::text))
      GROUP BY line_entity, (source_id IS NULL)`, [
        scope.company,
        fill.targetEntity,
        targetId,
        fill.id,
        restoringInvocation,
        source?.id ?? null,
        source?.digest ?? null,
    ]);
    for (const claim of claims.rows) {
        const entity = scope.storage.entities.find((e) => e.entityId === claim.line_entity);
        if (!entity?.legalEntity)
            throw new LineFillRefusal('lineFill.targetNotEmpty');
        const live = await client.query(`SELECT 1 FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND ${quoted(entity.legalEntity.column)}=$1 AND ${quoted(entity.recordIdentity.column)}=ANY($2::uuid[]) AND ${quoted(entity.archive.archivedAtColumn)} IS NULL LIMIT 1`, [scope.company, claim.ids]);
        // BOM-2 review 2: lines whose fill recorded no source never clear by a
        // source change; the person removes them first.
        if (live.rowCount)
            throw new LineFillRefusal(!source
                ? 'lineFill.targetNotEmpty'
                : claim.unknown
                    ? 'lineFill.unknownSourceFilled'
                    : 'lineFill.sourceAlreadyFilled');
    }
}
async function assertRestorableLineFill(client, storage, entity, lineId) {
    if (!entity.legalEntity)
        return;
    const company = await readRecordCompany(client, entity, lineId);
    const { rows: [claim], } = await client.query('SELECT * FROM north_star_internal.line_fill_generation($1,$2,$3)', [
        company,
        entity.entityId,
        lineId,
    ]);
    if (!claim)
        return;
    const header = storage.entities.find((e) => e.entityId === claim.target_entity);
    if (!header?.legalEntity)
        throw new LineFillRefusal('lineFill.targetNotEmpty');
    // Serialize with fills and with restores of a different archived generation.
    // Read live claims in a separate statement after acquiring the header lock.
    const locked = await client.query(`SELECT 1 FROM north_star_module.${quoted(header.physicalTableName)}
      WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
        AND ${quoted(header.legalEntity.column)}=$1 AND ${quoted(header.recordIdentity.column)}=$2
      FOR NO KEY UPDATE`, [company, claim.target_id]);
    if (!locked.rowCount)
        throw new LineFillRefusal('lineFill.targetNotEmpty');
    await assertLineFillEmpty(client, { storage, company }, { targetEntity: claim.target_entity, id: claim.fill_id }, claim.target_id, claim.invocation_id, claim.source_id && claim.source_digest
        ? { id: claim.source_id, digest: claim.source_digest }
        : null);
}
async function readLineFillPreview(client, request, scope) {
    const { binding, recordId } = request;
    const { storage, company, header, template, unseen } = scope;
    const round = binding.round ?? 'halfUp';
    if (!binding.allowedStates.some((s) => s === header.values[binding.stateField]))
        throw new LineFillRefusal('lineFill.stateRefused');
    requirePrecondition(request.update.precondition, header.values, 'prior');
    const quantity = header.values[binding.scale.targetQuantityField];
    const batch = binding.scale.sourceBatchField
        ? template.values[binding.scale.sourceBatchField]
        : '1';
    // Check the two header operands even for an empty template or an unscaled map.
    scaledLineValue('0', quantity, batch, 0, round);
    // BOM-2 offset: copied whole numbers continue after the record's lines,
    // archived ones included, so a restore never repeats a number (review 5).
    // The target header is held FOR UPDATE, and line writers lock it first.
    let offset = 0n;
    if (binding.mode === 'append' && binding.offset) {
        const lineEntity = requiredEntity(storage, binding.targetLineEntity);
        const own = storage.relations.find((r) => r.relationId === binding.targetLines);
        for (const row of await fillRecords(client, lineEntity, company, own.relationColumn.physicalName, recordId, '', [], true)) {
            const value = rawRecord(lineEntity, row).values[binding.offset];
            const n = value == null ? 0n : BigInt(String(value));
            if (n > offset)
                offset = n;
        }
    }
    const source = requiredEntity(storage, binding.sourceLineEntity);
    const parent = storage.relations.find((r) => r.relationId === binding.sourceLines);
    const links = new Map(storage.relations
        .filter((r) => r.sourceEntityId === source.entityId)
        .map((r) => [String(r.relationId), r]));
    const raw = await fillRecords(client, source, company, parent.relationColumn.physicalName, template.recordId, 'ORDER BY ' + quoted(source.recordIdentity.column), [...links.values()].map((l) => l.relationColumn.physicalName));
    const rows = [];
    const sourceImage = [];
    const empty = [];
    for (const row of raw) {
        const line = rawRecord(source, row);
        const values = {}, relations = {};
        const references = {};
        for (const pair of binding.map) {
            const link = links.get(pair.from);
            if (link) {
                const id = row[link.relationColumn.physicalName];
                if (id == null)
                    continue;
                const ref = requiredEntity(storage, link.targetEntityId);
                const found = await fillRecords(client, ref, company, ref.recordIdentity.column, id, 'FOR SHARE');
                if (found.length !== 1)
                    throw new LineFillRefusal('lineFill.sourceUnavailable');
                references[pair.from] = rawRecord(ref, found[0]).revision;
                relations[pair.to] = id;
            }
            else {
                const field = request.create.inputContract?.fields.find((f) => f.fieldId === pair.to);
                if (!field)
                    throw new LineFillRefusal('lineFill.unwritableTarget');
                const sourceValue = line.values[pair.from] ?? null;
                let value = sourceValue;
                if (pair.scaled)
                    value = scaledLineValue(sourceValue, quantity, batch, field.bounds.scale ?? 0, round);
                else if (pair.to === binding.offset && value != null)
                    value =
                        typeof value === 'number'
                            ? Number(BigInt(value) + offset)
                            : String(BigInt(String(value)) + offset);
                else if (typeof value === 'string' &&
                    ['quantityFieldType', 'exactDecimalFieldType'].includes(field.fieldKind)) {
                    const decimal = exactOf(value);
                    if (decimal)
                        value = canonicalDecimalText(decimal.coefficient, decimal.scale);
                }
                validateFieldValue(field, value);
                values[pair.to] = value;
            }
        }
        for (const amount of binding.amounts ?? []) {
            const field = request.create.inputContract?.fields.find((f) => f.fieldId === amount.to);
            if (!field)
                throw new LineFillRefusal('lineFill.unwritableTarget');
            const { value, empty: why } = filledAmount(amount, unseen, { record: template.values, line: line.values }, { record: header.values, line: values });
            if (why)
                empty.push({ label: amount.label, why });
            validateFieldValue(field, value);
            values[amount.to] = value;
        }
        sourceImage.push({
            id: line.recordId,
            revision: line.revision,
            // An amount the person may not see is no part of a digest they receive.
            values: unseen.size
                ? Object.fromEntries(Object.entries(line.values).filter(([id]) => !unseen.has(id)))
                : line.values,
            links: Object.fromEntries([...links].map(([id, r]) => [id, row[r.relationColumn.physicalName]])),
            references,
        });
        rows.push({ values, relations });
    }
    const previewDigest = createHash('sha256')
        .update(canonicalize({
        binding,
        company,
        header: header.revision,
        template,
        sourceImage,
        rows,
    }))
        .digest('hex');
    const sourceDigest = createHash('sha256')
        .update(canonicalize({
        id: template.recordId,
        revision: template.revision,
        lines: sourceImage.map((l) => [l.id, l.revision]),
    }))
        .digest('hex');
    return {
        rows,
        ...(empty.length ? { notes: emptyAmountNotes(empty) } : {}),
        input: {
            recordId,
            expectedRevision: header.revision,
            arguments: { previewDigest },
        },
        source: { id: template.recordId, digest: sourceDigest },
    };
}
class ValidatedPinnedStorageTargetCache {
    observe;
    #inFlight = new Map();
    #validated = new Map();
    constructor(observe) {
        this.observe = observe;
    }
    get(key, load) {
        const identity = pinnedStorageTargetCacheIdentity(key);
        const validated = this.#validated.get(identity);
        if (validated) {
            this.#notify(key, 'cacheHit');
            return Promise.resolve(validated);
        }
        const inFlight = this.#inFlight.get(identity);
        if (inFlight) {
            this.#notify(key, 'cacheCoalesced');
            return inFlight;
        }
        this.#notify(key, 'cacheMiss');
        const loading = (async () => {
            try {
                const target = await load((kind) => this.#notify(key, kind));
                this.#validated.set(identity, target);
                this.#notify(key, 'cachePopulated');
                return target;
            }
            finally {
                this.#inFlight.delete(identity);
            }
        })();
        this.#inFlight.set(identity, loading);
        return loading;
    }
    #notify(key, kind) {
        this.observe?.(Object.freeze({ key, kind }));
    }
}
function pinnedStorageTargetCacheKey(request) {
    return Object.freeze({
        contentHash: request.view.release.contentHash,
        environmentId: request.context.environmentId,
        releaseId: request.view.release.releaseId,
        tenantId: request.context.tenantId,
    });
}
function pinnedStorageTargetCacheIdentity(key) {
    return JSON.stringify([
        key.tenantId,
        key.environmentId,
        key.releaseId,
        key.contentHash,
    ]);
}
// PUBLISH-SPEED-1: a frozen parsed catalog (`parsePinnedOperationCatalog`
// reuses one per release payload) has one answer; every write used to rescan
// the whole catalog, which grows with the record types.
const datedBindingsByCatalog = new WeakMap();
export function datedBindings(catalog) {
    const operations = parsePinnedOperationCatalog(catalog);
    const known = datedBindingsByCatalog.get(operations);
    if (known)
        return known;
    const bindings = Object.freeze(operations.flatMap((op) => op.effect.kind === 'createRecordEffect' && 'inputContract' in op
        ? pricedValues(op.inputContract?.resolvedValues).filter((rule) => !!rule.selectionPolicy)
        : []));
    if (Object.isFrozen(operations))
        datedBindingsByCatalog.set(operations, bindings);
    return bindings;
}
const resolvedTable = (e) => 'north_star_module.' + quoted(e.physicalTableName);
function resolvedColumn(e, field) {
    const column = e.columns.find((c) => c.canonicalFieldId === field);
    if (!column)
        throw failure('MODULE_RESOLVED_VALUE_READ_FAILED', 'A declared column is unavailable.', field);
    return quoted(column.physicalName);
}
function resolvedRelation(storage, id) {
    const relation = storage.relations.find((r) => r.relationId === id);
    if (!relation)
        throw failure('MODULE_RESOLVED_VALUE_READ_FAILED', 'A declared relation is unavailable.', id);
    return relation;
}
/** Require a live target and a live matching role for a generated catalog
 * document. Hold both records through commit. Compare canonical UUID text,
 * just as assignments do, so alternate spellings cannot trigger fallback. */
function eligibleCustomer(storage, customer, identity, company, params) {
    const relation = resolvedRelation(storage, customer.role.relationId);
    const target = requiredEntity(storage, relation.targetEntityId);
    const roles = requiredEntity(storage, relation.sourceEntityId);
    const bind = (value) => parameter(params, value);
    const live = (e, a) => [
        a + '.tenant_id = north_star_internal.trusted_tenant_id()',
        a + '.environment_id = north_star_internal.trusted_environment_id()',
        a + '.' + quoted(e.archive.archivedAtColumn) + ' IS NULL',
        ...(e.legalEntity
            ? [
                a +
                    '.' +
                    quoted(e.legalEntity.column) +
                    ' = ' +
                    bind(company) +
                    '::uuid',
            ]
            : []),
    ].join(' AND ');
    const key = 'party.' + quoted(target.recordIdentity.column);
    return `EXISTS (SELECT 1 FROM ${resolvedTable(target)} party
    JOIN ${resolvedTable(roles)} membership
      ON membership.${quoted(relation.relationColumn.physicalName)} = ${key}
    WHERE ${key}::text = ${identity} AND ${live(target, 'party')} AND ${live(roles, 'membership')}
      ${customer.role.filters
        .map((f) => 'AND membership.' +
        resolvedColumn(roles, f.fieldId) +
        '::text = ' +
        bind(f.value))
        .join(' ')}
    FOR SHARE OF party, membership) `;
}
async function freezeSelectionHeader(client, storage, entity, rules, input, kind, pinnedSurface) {
    if (kind !== 'createRecordEffect' && kind !== 'updateRecordEffect')
        return input;
    let patch = input.patch;
    for (const rule of rules) {
        const link = resolvedRelation(storage, rule.parentRelationId);
        if (entity.entityId !== link.targetEntityId)
            continue;
        const p = rule.selectionPolicy;
        const update = kind === 'updateRecordEffect';
        const fields = [
            p.headerDateFieldId,
            rule.sourceByHeader.headerFieldId,
            rule.tables.assignment.headerFieldId,
            ...rule.tables.match.flatMap((m) => 'headerFieldId' in m ? [m.headerFieldId] : []),
        ];
        if (update &&
            ![...fields, p.frozenDateFieldId].some((id) => Object.hasOwn(patch, id)))
            continue;
        patch = { ...patch };
        delete patch[p.frozenDateFieldId];
        const prior = update
            ? await loadRawRecord(client, entity, input.recordId, false, [], true, input.editCompany)
            : null;
        if (update && !prior)
            throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
        const enteredDay = input.patch[p.headerDateFieldId];
        if (prior &&
            typeof enteredDay === 'string' &&
            isValidIsoDate(enteredDay) &&
            enteredDay === prior.values[p.frozenDateFieldId])
            patch = {
                ...patch,
                [p.headerDateFieldId]: prior.values[p.headerDateFieldId],
            };
        const instant = (value) => SavedDateTimeSchema.safeParse(value).data?.instant ?? value;
        const changed = fields.filter((id) => Object.hasOwn(patch, id) &&
            instant(patch[id]) !== instant(prior?.values[id]));
        if (!changed.length)
            continue;
        if (prior) {
            const child = requiredEntity(storage, link.sourceEntityId);
            const live = await client.query(`SELECT 1 FROM ${resolvedTable(child)} WHERE ${quoted(link.relationColumn.physicalName)}=$1::uuid LIMIT 1`, [input.recordId]);
            if (live.rowCount)
                throw failure('MODULE_RESOLUTION_HEADER_LOCKED', 'This field is fixed while the document has lines.', changed[0]);
        }
        const customer = pricedCustomer(rule, pinnedSurface);
        if (customer && (!update || changed.includes(customer.fieldId))) {
            const params = [patch[customer.fieldId] ?? null];
            const predicate = eligibleCustomer(storage, customer, '$1::text', update ? input.editCompany : (input.systemInput?.value ?? null), params);
            const valid = await client.query('SELECT 1 WHERE ' + predicate, params);
            if (!valid.rowCount)
                throw failure('MODULE_RESOLVED_VALUE_UNAVAILABLE', 'Choose an eligible customer.', customer.fieldId);
        }
        if (!changed.includes(p.headerDateFieldId))
            continue;
        const value = enteredDay;
        const dateType = entity.columns.find((c) => c.canonicalFieldId === p.headerDateFieldId).postgresqlType;
        const company = prior ? input.editCompany : input.systemInput?.value;
        const civil = typeof value === 'string' && isValidIsoDate(value);
        const result = await pricingCivilDay(value, async (at) => typeof company === 'string'
            ? readCompanyCivilDays(client, company, at, [0])
            : undefined);
        if (result === undefined)
            throw failure('MODULE_RESOLVED_VALUE_UNAVAILABLE', 'The document date is unavailable.', p.headerDateFieldId);
        // Date-only document controls have always stored midnight UTC as their
        // carrier. Preserve the civil day the clerk actually entered.
        patch = {
            ...patch,
            ...(civil && dateType !== 'date'
                ? { [p.headerDateFieldId]: value + 'T00:00:00.000Z' }
                : {}),
            [p.frozenDateFieldId]: result,
        };
    }
    return { ...input, patch };
}
/** Source edits are infrequent. Serialize edits of this rule in the tenant
 * environment, then check the newly live image in a separate READ COMMITTED
 * statement. A list activation or assignment can introduce a tie too. */
export async function validateSelectionSources(client, storage, entity, rules, recordId) {
    for (const rule of rules) {
        const p = rule.selectionPolicy;
        const row = requiredEntity(storage, rule.rows.entityId);
        const table = requiredEntity(storage, rule.tables.entityId);
        const assign = requiredEntity(storage, rule.tables.assignment.entityId);
        if (![row, table, assign].includes(entity))
            continue;
        const isolation = await client.query('SHOW transaction_isolation');
        if (isolation.rows[0]?.transaction_isolation !== 'read committed')
            throw failure('MODULE_RESOLVED_VALUE_ISOLATION', 'Dated source writes require READ COMMITTED.', rule.fieldId);
        await client.query(`SELECT pg_advisory_xact_lock(hashtextextended(north_star_internal.trusted_tenant_id()::text || '/' ||
      north_star_internal.trusted_environment_id()::text || '/' || $1::text, 0))`, [rule.fieldId]);
        const col = resolvedColumn;
        const fk = (id) => quoted(resolvedRelation(storage, id).relationColumn.physicalName);
        const rowFk = fk(rule.rows.relationId);
        const assignFk = fk(rule.tables.assignment.relationId);
        const sameScope = (a, b, e, other = e) => e.legalEntity && other.legalEntity
            ? ` AND ${a}.${quoted(e.legalEntity.column)} = ${b}.${quoted(other.legalEntity.column)}`
            : '';
        const window = (e, a, range) => `daterange(${a}.${col(e, range.fromFieldId)},${a}.${col(e, range.toFieldId)},'[]')`;
        const live = (e, a) => `${a}.${quoted(e.archive.archivedAtColumn)} IS NULL`;
        if (entity !== table) {
            const range = entity === row ? p.rowRange : p.assignmentRange;
            const keys = entity === row
                ? [
                    rowFk,
                    col(row, rule.rows.referenceFieldId),
                    col(row, rule.rows.minimumFieldId),
                ]
                : [assignFk, col(assign, rule.tables.assignment.fieldId)];
            const overlap = await client.query(`SELECT 1 FROM ${resolvedTable(entity)} x
        WHERE x.record_id=$1 AND ${live(entity, 'x')} AND
        (x.${col(entity, range.fromFieldId)}>x.${col(entity, range.toFieldId)} OR EXISTS
         (SELECT FROM ${resolvedTable(entity)} y WHERE ${live(entity, 'y')} AND y.record_id<>x.record_id
          ${sameScope('x', 'y', entity)} AND ${keys.map((k) => 'x.' + k + '=y.' + k).join(' AND ')}
          AND COALESCE(x.${col(entity, range.toFieldId)},'infinity'::date)>=COALESCE(y.${col(entity, range.fromFieldId)},'-infinity'::date)
          AND COALESCE(y.${col(entity, range.toFieldId)},'infinity'::date)>=COALESCE(x.${col(entity, range.fromFieldId)},'-infinity'::date)))`, [recordId]);
            if (overlap.rowCount)
                throw failure(p.refusals.overlap, 'The validity overlaps an existing row or ends before it starts.', rule.fieldId);
        }
        if (entity === table) {
            for (const match of rule.tables.match)
                if ('allowedValues' in match && match.allowedValues) {
                    const invalid = await client.query(`SELECT 1 FROM ${resolvedTable(table)} WHERE record_id=$1 AND ${quoted(table.archive.archivedAtColumn)} IS NULL AND NOT (${col(table, match.fieldId)} = ANY($2::text[]))`, [recordId, match.allowedValues]);
                    if (invalid.rowCount)
                        throw failure('MODULE_FIELD_VALUE_INVALID', 'The stored code is not a declared choice.', match.fieldId);
                }
        }
        const params = [recordId];
        const matches = rule.tables.match.map((m) => 'value' in m
            ? `t1.${col(table, m.fieldId)}=${parameter(params, m.value)}`
            : 'TRUE');
        const candidates = (n) => {
            const r = 'r' + n, a = 'a' + n, t = 't' + n;
            return `${resolvedTable(table)} ${t} JOIN ${resolvedTable(row)} ${r} ON ${r}.${rowFk}=${t}.record_id${sameScope(r, t, row, table)}
        JOIN ${resolvedTable(assign)} ${a} ON ${a}.${assignFk}=${t}.record_id${sameScope(a, t, assign, table)}${sameScope(a, r, assign, row)}`;
        };
        const dims = [
            rule.tables.rankFieldId,
            ...rule.tables.match.map((m) => m.fieldId),
        ];
        const changed = entity === row ? 'r1' : entity === assign ? 'a1' : 't1';
        // CI-FLAKES-1: the written record's side is anchored first. On freshly
        // created tables (no statistics, every estimate one row) the planner
        // otherwise joined from the far side and filtered the written record
        // last: thousands of inner probes per write, 60-300 ms a call, most of a
        // fresh install's PostgreSQL time. The predicates are unchanged, only
        // split: the written side's own predicates run in the CTE, the pairwise
        // ones outside it.
        const anchored = [];
        const side1 = (alias, column) => {
            const name = quoted(`${alias}_${String(anchored.length)}`);
            anchored.push(`${alias}.${column} AS ${name}`);
            return `c1.${name}`;
        };
        const scope1 = (alias, other, e) => e.legalEntity
            ? ` AND ${side1(alias, quoted(e.legalEntity.column))} = ${other}.${quoted(e.legalEntity.column)}`
            : '';
        const window1 = (e, alias, range) => `daterange(${side1(alias, col(e, range.fromFieldId))},${side1(alias, col(e, range.toFieldId))},'[]')`;
        const windows = [
            window1(row, 'r1', p.rowRange),
            window1(assign, 'a1', p.assignmentRange),
            window(row, 'r2', p.rowRange),
            window(assign, 'a2', p.assignmentRange),
        ];
        const pairwise = `${side1('t1', 'record_id')}<>t2.record_id ${scope1('t1', 't2', table)}
       ${scope1('a1', 'a2', assign)} ${scope1('r1', 'r2', row)}
       AND ${[live(table, 't2'), live(row, 'r2'), live(assign, 'a2')].join(' AND ')}
       AND ${dims.map((id) => side1('t1', col(table, id)) + '=t2.' + col(table, id)).join(' AND ')}
       AND ${side1('a1', col(assign, rule.tables.assignment.fieldId))}=a2.${col(assign, rule.tables.assignment.fieldId)}
       AND ${side1('r1', col(row, rule.rows.referenceFieldId))}=r2.${col(row, rule.rows.referenceFieldId)}
       AND ${side1('r1', col(row, rule.rows.minimumFieldId))}=r2.${col(row, rule.rows.minimumFieldId)}
       AND ${side1('r1', col(row, p.rowRange.fromFieldId))} IS NOT DISTINCT FROM r2.${col(row, p.rowRange.fromFieldId)}
       AND NOT isempty(${windows.join(' * ')})`;
        const clash = await client.query(`WITH c1 AS MATERIALIZED (
        SELECT ${anchored.join(', ')} FROM ${candidates('1')}
        WHERE ${changed}.record_id=$1
         AND ${[live(table, 't1'), live(row, 'r1'), live(assign, 'a1')].join(' AND ')}
         AND ${matches.join(' AND ') || 'TRUE'})
      SELECT 1 FROM c1 CROSS JOIN ${candidates('2')}
      WHERE ${pairwise} LIMIT 1`, params);
        if (clash.rowCount)
            throw failure(p.refusals.ambiguous, 'Matching ranked rows must have distinct precedence.', rule.fieldId);
    }
}
/** Resolve from the pinned storage bindings in the writer's tenant and company.
 * The ranked rows and the fallback share a statement snapshot. A failed read
 * aborts the write. Only an empty set of matching ranked rows admits fallback.
 */
export async function readResolvedValue(client, storage, entity, rule, input, values, company, allowUnpricedOverride = input.patch[rule.fieldId] != null, pinnedSurface) {
    const unreadable = () => failure('MODULE_RESOLVED_VALUE_READ_FAILED', 'A declared value source could not be read.', rule.fieldId);
    const relation = (id) => {
        const found = storage.relations.find((r) => r.relationId === id);
        if (!found)
            throw unreadable();
        return found;
    };
    const column = (e, id) => {
        const found = e.columns.find((c) => c.canonicalFieldId === id);
        if (!found)
            throw unreadable();
        return quoted(found.physicalName);
    };
    const params = [];
    const bind = (value) => parameter(params, value);
    const from = (e) => 'north_star_module.' + quoted(e.physicalTableName);
    const live = (e, a) => [
        a + '.tenant_id = north_star_internal.trusted_tenant_id()',
        a + '.environment_id = north_star_internal.trusted_environment_id()',
        a + '.' + quoted(e.archive.archivedAtColumn) + ' IS NULL',
        ...(e.legalEntity
            ? [
                a +
                    '.' +
                    quoted(e.legalEntity.column) +
                    ' = ' +
                    bind(company) +
                    '::uuid',
            ]
            : []),
    ].join(' AND ');
    const parent = relation(rule.parentRelationId);
    const header = requiredEntity(storage, parent.targetEntityId);
    const ref = requiredEntity(storage, rule.referenceEntityId);
    const table = requiredEntity(storage, rule.tables.entityId);
    const rows = requiredEntity(storage, rule.rows.entityId);
    const assigned = requiredEntity(storage, rule.tables.assignment.entityId);
    const pk = (e) => quoted(e.recordIdentity.column);
    const fk = (id) => quoted(relation(id).relationColumn.physicalName);
    const parentId = input.expectedRevision === null
        ? bind(input.relations[rule.parentRelationId] ?? null) + '::uuid'
        : '(SELECT l.' +
            fk(rule.parentRelationId) +
            ' FROM ' +
            from(entity) +
            ' l WHERE ' +
            live(entity, 'l') +
            ' AND l.' +
            pk(entity) +
            ' = ' +
            bind(input.recordId) +
            '::uuid)';
    const headerValue = (id) => 'h.' + column(header, id);
    const matches = rule.tables.match.map((m) => {
        const rhs = 'value' in m
            ? bind(m.value)
            : m.options
                ? 'CASE ' +
                    headerValue(m.headerFieldId) +
                    ' ' +
                    m.options
                        .map((o) => 'WHEN ' +
                        bind(o.label) +
                        ' THEN ' +
                        bind(o.optionId) +
                        '::text')
                        .join(' ') +
                    ' END'
                : headerValue(m.headerFieldId);
        return 't.' + column(table, m.fieldId) + ' = ' + rhs;
    });
    const selector = values[rule.referenceFieldId];
    const quantity = values[rule.rows.quantityFieldId];
    const unavailable = () => failure('MODULE_RESOLVED_VALUE_UNAVAILABLE', 'No declared source supplies a value.', rule.fieldId);
    if (quantity == null || selector == null)
        throw unavailable();
    const fallback = 'CASE ' +
        headerValue(rule.sourceByHeader.headerFieldId) +
        ' ' +
        rule.sourceByHeader.cases
            .map((c) => 'WHEN ' + bind(c.value) + ' THEN f.' + column(ref, c.sourceFieldId))
            .join(' ') +
        ' END';
    const policy = rule.selectionPolicy;
    const asOf = policy && headerValue(policy.frozenDateFieldId);
    const owner = policy && requiredEntity(storage, policy.companyEntityId);
    if (owner && !owner.legalEntityMaster)
        throw unreadable();
    const ownerJoin = policy && owner
        ? `JOIN ${from(owner)} c ON ${live(owner, 'c')} AND c.${pk(owner)}=${bind(company)}::uuid`
        : '';
    const restricted = policy && owner
        ? 'c.' + column(owner, policy.restrictFallbackFieldId) + ' IS TRUE'
        : 'false';
    // Re-check at price resolution, even for an existing header. The
    // customer may have lost the qualifying role since the last save.
    const customer = pricedCustomer(rule, pinnedSurface);
    const eligible = customer
        ? ' AND ' +
            eligibleCustomer(storage, customer, headerValue(customer.fieldId), company, params)
        : '';
    const sql = `WITH h AS (SELECT * FROM ${from(header)} h WHERE ${live(header, 'h')}
                           AND h.${pk(header)} = ${parentId}${eligible} FOR NO KEY UPDATE)
    SELECT candidate.value::text AS ranked, candidate.source_id, candidate.source_revision, candidate.table_id,
           ${fallback}::text AS fallback, f.${pk(ref)} AS fallback_id, f.${quoted(ref.optimisticRevision.column)}::text AS fallback_revision, ${restricted} AS restricted, ${asOf ?? 'true'} IS NOT NULL AS dated
      FROM h JOIN ${from(ref)} f ON ${live(ref, 'f')} AND f.${pk(ref)}::text = ${bind(selector)}
      ${ownerJoin}
      LEFT JOIN LATERAL (
        ${rankedPriceSql({
        sql: { live, column, table: from, key: pk, link: fk },
        rows,
        valueFieldId: rule.rows.valueFieldId,
        minimumFieldId: rule.rows.minimumFieldId,
        isItem: `r.${column(rows, rule.rows.referenceFieldId)} = f.${pk(ref)}::text`,
        quantity: `${bind(quantity)}::numeric`,
        ...(policy && {
            dated: { asOf: asOf, range: policy.rowRange },
        }),
        list: {
            entity: table,
            relationId: rule.rows.relationId,
            rankFieldId: rule.tables.rankFieldId,
            matches,
            assigned,
            assignedRelationId: rule.tables.assignment.relationId,
            isAssigned: `a.${column(assigned, rule.tables.assignment.fieldId)} = ${headerValue(rule.tables.assignment.headerFieldId)}`,
            ...(policy && { assignedRange: policy.assignmentRange }),
        },
    })}
      ) candidate ON true`;
    let found;
    try {
        found = (await client.query(sql + ' LIMIT 2', params)).rows;
    }
    catch {
        throw unreadable();
    }
    if (policy && found.length > 1)
        throw failure(policy.refusals.ambiguous, 'Matching rows have equal precedence.', rule.fieldId);
    const row = found[0];
    if (!row || !row.dated)
        throw unavailable();
    if (policy && row.restricted && row.source_id === null)
        throw failure(policy.refusals.unresolved, 'No ranked source supplies this value.', rule.fieldId);
    if (row.source_id === null && row.fallback === null) {
        if (!allowUnpricedOverride)
            throw unavailable();
        return null;
    }
    const ranked = row.source_id !== null;
    const value = ranked ? row.ranked : row.fallback;
    const source = ranked ? row.source_id : row.fallback_id;
    if (typeof value !== 'string' ||
        !/^-?\d+(?:\.\d+)?$/u.test(value) ||
        typeof source !== 'string' ||
        (ranked && typeof row.table_id !== 'string'))
        throw unreadable();
    return {
        value,
        source,
        revision: String(ranked ? row.source_revision : row.fallback_revision),
        table: ranked ? String(row.table_id) : null,
        basis: ranked ? rule.basis.ranked : rule.basis.fallback,
    };
}
function resolvedEvidenceFields(rule) {
    return [
        rule.basisFieldId,
        rule.actorFieldId,
        rule.referenceValueFieldId,
        rule.tableFieldId,
        rule.sourceRowFieldId,
        ...(rule.selectionPolicy?.sourceRevisionFieldId
            ? [rule.selectionPolicy.sourceRevisionFieldId]
            : []),
    ];
}
/**
 * LOOKUP-KEEP-1 (design read, D1): whether a saved record's fields may be
 * filled in this write. A create is always filled: nothing was agreed or
 * billed of a record that does not exist yet.
 */
/**
 * LOOKUP-KEEP-1: what a caller sent and may not write. "Empty" for a value the
 * person may not see changes nothing; and the evidence is the server's alone,
 * also while the rule that wrote it is off.
 */
function withoutUnseen(request, input) {
    const left = new Set([
        // A decided change is written whole: its author was asked when it was
        // proposed, and whoever may not see the value cannot decide it.
        ...(input.expectedRevision === null || stagedChangeApplication.getStore()
            ? []
            : (request.emptiedUnseen ?? [])),
        ...(request.view.formerStarts ?? [])
            .filter(({ entityId }) => entityId === request.definition.effect.entity.targetId)
            .flatMap(startingEvidence),
    ]);
    if (!left.size)
        return input;
    const patch = Object.fromEntries(Object.entries(input.patch).filter(([id]) => !left.has(id)));
    if (request.definition.effect.kind === 'updateRecordEffect' &&
        !Object.keys(patch).length)
        throw failure('MODULE_PATCH_EMPTY', 'update patch must not be empty');
    return { ...input, patch };
}
/** The rules that were live before, whose evidence this release still keeps. */
function formerEvidenceOf(request, entity) {
    const former = (request.view.formerStarts ?? []).filter((rule) => rule.entityId === entity.entityId &&
        // A link is no column of its own here; its evidence says enough.
        (rule.places ? startingEvidence(rule) : startingValueFields(rule)).every((id) => entity.columns.some((column) => column.canonicalFieldId === id)));
    if (!former.length)
        return former;
    const live = startingValues(startingUpdateOf(request, entity.entityId)?.inputContract?.resolvedValues);
    return former.filter((rule, at) => !live.some(({ fieldId }) => fieldId === rule.fieldId) &&
        former.findIndex(({ fieldId }) => fieldId === rule.fieldId) === at);
}
const filledIn = (fill, fieldId) => {
    if (!fill)
        return;
    fill.made = true;
    fill.filled.add(fieldId);
};
/**
 * D1: filling in is the platform's own addition to a save, so it never costs
 * the person that save and never writes where a value may not change. The
 * write is tried with it; where any lock, agreed figure, invoice, posting or
 * rule refuses it, everything is taken back to where it began and the same
 * write is made without it, which is what the platform did before a field
 * could start from another record. That one's answer is the answer.
 *
 * LINK-START-1: where a link was changed, one value that cannot follow does
 * not hold back the others. Each is tried, and the one that stays says so.
 */
async function fillingWhatMayChange(client, request, accept, 
/** What was read under a lock that the way back gave up. */
forget) {
    const { effect } = request.definition;
    if ((effect.kind !== 'updateRecordEffect' &&
        effect.kind !== 'setRelationEffect') ||
        (!startingUpdateOf(request, effect.entity.targetId) &&
            !(effect.kind === 'setRelationEffect' &&
                effect.relationId !== undefined &&
                linesPricedBy(request, effect.relationId).length)))
        return accept();
    // Review B3: a decided change is written as it was read and approved, and
    // nothing is added to it.
    if (stagedChangeApplication.getStore())
        return accept({
            allowed: false,
            staged: true,
            made: false,
            filled: new Set(),
        });
    const back = async () => {
        await client.query('ROLLBACK TO SAVEPOINT starting_values');
        forget();
    };
    /** Null: refused with what was filled in, and taken back. */
    const tried = async (how = {}, filled = new Set()) => {
        const fill = {
            ...how,
            allowed: !how.says,
            made: false,
            filled,
        };
        try {
            return { done: await accept(fill) };
        }
        catch (error) {
            const { code } = error;
            if (fill.refused ||
                !(fill.made || how.stay || how.says) ||
                !(error instanceof ModuleRuntimeInterpreterError) ||
                code === 'MODULE_REVISION_CONFLICT')
                throw error;
            await back();
            return null;
        }
    };
    const without = () => accept({ allowed: false, made: false, filled: new Set() });
    await client.query('SAVEPOINT starting_values');
    const filled = new Set();
    let accepted = await tried({}, filled);
    if (!accepted && effect.kind === 'setRelationEffect') {
        // The link itself may be refused: then that is the answer.
        await without();
        await back();
        const stay = new Set(filled);
        if (filled.size > 1)
            for (const fieldId of filled) {
                const others = new Set(stay);
                others.delete(fieldId);
                if (!(await tried({ stay: others, unsaid: true })))
                    continue;
                stay.delete(fieldId);
                await back();
            }
        accepted =
            (await tried({ stay })) ??
                (stay.size < filled.size ? await tried({ stay, unsaid: true }) : null);
    }
    // PRICE-LIST-ANY-1: the price stays, and its note says what it would be;
    // where not even that may be written, the save is made without it.
    else if (!accepted)
        accepted = await tried({ says: true });
    const { done } = accepted ?? { done: await without() };
    await client.query('RELEASE SAVEPOINT starting_values');
    return done;
}
/** The record type's edit, when one of its fields starts from a record. */
function startingUpdateOf(request, entityId) {
    return updatesOf(request, entityId).find((op) => startingValues(op.inputContract?.resolvedValues).length > 0);
}
const anyUpdateOf = (request, entityId) => updatesOf(request, entityId)[0];
const updatesOf = (request, entityId) => parsePinnedOperationCatalog(request.view.projections.operation.payload).filter((op) => op.lifecycle === 'active' &&
    op.effect.kind === 'updateRecordEffect' &&
    op.effect.entity.targetId === entityId);
/** PRICE-LIST-ANY-1: the edits of the lines whose price is the one of the
 * customer this link of their record names. LINK-SET-LATER S3: and of those
 * with a field of their own that starts from what the link names. */
function linesPricedBy(request, relationId) {
    return parsePinnedOperationCatalog(request.view.projections.operation.payload).flatMap((op) => {
        if (op.lifecycle !== 'active' || op.effect.kind !== 'updateRecordEffect')
            return [];
        const update = op;
        const rules = startingValues(update.inputContract?.resolvedValues);
        const priced = new Set(rules.flatMap(({ prices }) => prices?.party.relationId === relationId ? prices.party.via : []));
        const started = rules.flatMap(({ places }) => (places ?? []).flatMap((place) => place.through === relationId ? [place.relationId] : []));
        return [...new Set([...priced, ...started])].map((parentRelationId) => ({
            update,
            parentRelationId,
            otherParty: priced.has(parentRelationId),
        }));
    });
}
/** The same for several links of one record: every line table once, with all
 * the links its values go by. */
function linesFollowing(request, relationIds) {
    const found = new Map();
    for (const relationId of relationIds)
        for (const { update, parentRelationId, otherParty } of linesPricedBy(request, relationId)) {
            const key = `${update.operationId} ${parentRelationId}`;
            const one = found.get(key) ?? {
                update,
                parentRelationId,
                otherParty: false,
                relationIds: new Set(),
            };
            found.set(key, one);
            one.otherParty ||= otherParty;
            one.relationIds.add(relationId);
        }
    return [...found.values()];
}
/** What a price is asked for that stands on the record itself. */
const askedOf = ({ prices }) => prices
    ? [
        prices.quantityFieldId,
        ...(prices.unitFieldId === undefined ? [] : [prices.unitFieldId]),
    ]
    : [];
/** A read of more rows than this is no mark-up table. */
const MAXIMUM_MARK_UP_ROWS = 1_000;
/**
 * LOOKUP-KEEP-1: the fields of this write that start from a linked record.
 * Called where prices from a price list are resolved, by every create and
 * every ordinary save, so a page, an import, the assistant, a step and a
 * raised line cannot differ.
 *
 * - An empty field is filled from the linked record as it is now.
 * - `relinked` (the link was changed in this transaction): a field that still
 *   holds what was looked up follows the new link, also to empty.
 * - Anything else a person wrote stays, and so does a value whose link did
 *   not change, whatever the linked record says today.
 * - MARKUP-1: so does a price made from a cost on this very record when that
 *   cost changes: a customer may have been told it. What it would be now is
 *   said in the evidence, and a person who empties the price takes it.
 *
 * The linked record is read in this record's own company; the evidence is the
 * server's alone, whatever the caller sent.
 */
async function resolveStartingValues(client, storage, entity, definition, view, input, { relinked = null, otherParty = false, above, fill, reads, verifying = false, } = {}) {
    const rules = startingValues(definition.inputContract?.resolvedValues);
    if (!rules.length)
        return input;
    const update = definition.effect.kind === 'updateRecordEffect';
    if (!update && definition.effect.kind !== 'createRecordEffect')
        return input;
    const prior = update
        ? await loadRawRecord(client, entity, input.recordId, false, [], true, input.editCompany)
        : null;
    if (update && !prior)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    const reader = { view, verifying };
    const old = prior?.values;
    const given = input.patch;
    const patch = { ...given };
    /** The links changed in this transaction, by a person or because they start
     * from one that was. */
    const relinks = new Set(relinked === null ? [] : [relinked]);
    /** D1: a record or a line that stands on an invoice is not filled in. */
    let mayFill;
    const fillable = async () => (mayFill ??=
        !old ||
            (fill?.allowed !== false &&
                !(await standsOnInvoice(client, entity.entityId, input.recordId))));
    /** The record as this write leaves it, a cost worked out from it included. */
    const image = async (reads) => {
        const worked = definition.inputContract?.derivedFields?.some((field) => reads.includes(field.fieldId));
        const written = worked
            ? (await deriveStoredDecimals(client, storage, entity, definition, view, { ...input, patch }, prior)).input.patch
            : patch;
        return { ...old, ...written };
    };
    for (const rule of rules) {
        for (const id of startingEvidence(rule))
            delete patch[id];
        // A price that stays says what it would be, further down.
        const stays = fill?.stay?.has(rule.fieldId) === true;
        if (stays && (!rule.prices || fill.unsaid)) {
            // What the person changed by hand has words of its own.
            if (!fill.unsaid && rule.fieldId !== relinked)
                patch[rule.basisFieldId] = couldNotFollow(movedPlace(rule, relinks), namesOf(rule));
            continue;
        }
        if (rule.places) {
            input = await startFromPlaces(client, storage, entity, rule, input, {
                prior,
                given,
                patch,
                relinks,
                above,
                fill,
                fillable,
                reads,
            });
            continue;
        }
        const { fieldId, basisFieldId } = rule;
        const referenceValueFieldId = rule.referenceValueFieldId;
        const own = rule.relationId === undefined
            ? await image([
                rule.sourceFieldId,
                ...(rule.atLeastFieldId ? [rule.atLeastFieldId] : []),
            ])
            : null;
        // PRICE-LIST-ANY-1: a price is asked again for another quantity.
        const { prices } = rule;
        const asked = prices ? await image(askedOf(rule)) : null;
        const askedAgain = !!old &&
            !!asked &&
            (askedOf(rule).some((id) => !sameStartingValue(asked[id] ?? null, old[id] ?? null)) ||
                (otherParty && !!prices?.party.via.length));
        const wanted = Object.hasOwn(patch, fieldId)
            ? patch[fieldId]
            : (old?.[fieldId] ?? null);
        const current = wanted === '' ? null : (wanted ?? null);
        const kept = old?.[referenceValueFieldId] ?? null;
        // Only the link the value came from: a change of the other one is no
        // reason to read a price again that nobody touched.
        const moved = askedAgain ||
            (rule.relationId !== undefined && relinks.has(rule.relationId)) ||
            (prices?.party.via.length === 0 && relinks.has(prices.party.relationId));
        const otherwiseMoved = !moved &&
            rule.otherwise?.kind === 'linked' &&
            relinks.has(rule.otherwise.relationId) &&
            (notTypedOver(old?.[basisFieldId]) === rule.names.otherwise ||
                saysStays(old?.[basisFieldId]));
        if (old && !moved && !otherwiseMoved && current !== null) {
            // Nothing is looked up again: only what the evidence says can change.
            // It is also put right where it was left behind: the value was edited
            // while the rule was off, or by an older release.
            let basis = basisOfTyped(rule, old, current);
            if (own && (fill?.allowed !== false || fill.staged)) {
                const before = old[basisFieldId];
                const changed = [rule.sourceFieldId, rule.atLeastFieldId].some((id) => id !== undefined &&
                    !sameStartingValue(own[id] ?? null, old[id] ?? null));
                // What was said since is of that cost and that price: with either
                // changed it is worked out anew.
                if (!changed &&
                    saysSince(before) &&
                    sameStartingValue(current, old[fieldId] ?? null))
                    basis = before;
                else if (changed || saysSince(before)) {
                    const said = await sinceSaid(client, storage, entity, rule, input, own, basis, current, fill?.staged === true, reader);
                    if (!sameStartingValue(said[basisFieldId] ?? null, old[basisFieldId] ?? null)) {
                        filledIn(fill, fieldId);
                        Object.assign(patch, said);
                    }
                    continue;
                }
            }
            if (sameStartingValue(current, old[fieldId] ?? null)) {
                if (kept === null ||
                    fill?.allowed === false ||
                    sameStartingValue(basis, old[basisFieldId] ?? null))
                    continue;
                filledIn(fill, fieldId);
            }
            patch[basisFieldId] = basis;
            continue;
        }
        const follows = current === null ||
            (old && kept !== null && sameStartingValue(current, kept));
        const cleared = current === null &&
            old?.[fieldId] != null &&
            Object.hasOwn(input.patch, fieldId);
        // PRICE-LIST-ANY-1 (review 1): on a saved record an empty price is found
        // only for another quantity, item or customer, or when a person empties it
        // in this very save. Filled in at an edit of a remark it would move an
        // amount somebody typed.
        if (prices && old && current === null && !moved && !cleared)
            continue;
        // MARKUP-1 (B1): emptied by the person in this very write: it is worked out
        // again wherever they may write it, on a drafted bill too, or the write is
        // refused. Left blank it would come off that bill.
        const emptied = cleared && !fill?.staged;
        if (follows && !emptied && (stays || !(await fillable()))) {
            // Emptied by the person all the same: nothing is left to explain.
            if (current === null && old?.[fieldId] != null) {
                patch[basisFieldId] = null;
                patch[referenceValueFieldId] = null;
            }
            // It stays at what a bill or an approval says of it; the note tells
            // what it would be for the new quantity.
            else if (prices &&
                moved &&
                (stays
                    ? !fill.unsaid
                    : fill?.allowed !== false || fill.staged || fill.says)) {
                filledIn(fill, fieldId);
                Object.assign(patch, await sinceSaid(client, storage, entity, rule, input, asked, basisOfTyped(rule, old, current), current, fill?.staged === true, reader));
            }
            continue;
        }
        let found;
        try {
            found = await readStartingValue(client, storage, entity, rule, 
            // LINK-START-1: a currency that was just filled in is read as typed.
            { ...input, patch }, update, otherwiseMoved, own ?? asked, reader);
        }
        catch (error) {
            if (!(error instanceof StartingValueRefusal))
                throw error;
            // A person's own amount needs no answer from the owner's table.
            if (!follows)
                found = { value: null, basis: null };
            // Two prices equally close: nobody can say which, so nothing is saved
            // at a price of before (the first try must not become a silent second).
            else if (prices && moved) {
                if (fill)
                    fill.refused = true;
                throw failure('MODULE_STARTING_VALUE_REFUSED', error.message, fieldId);
            }
            // LINK-START-1: a changed link never stops at one value of many: that
            // one stays as it was and says so, whatever the order of the rules.
            else if (old && (moved || otherwiseMoved)) {
                filledIn(fill, fieldId);
                patch[basisFieldId] = couldNotFollow(movedPlace(rule, relinks), namesOf(rule));
                continue;
            }
            // Nor does an edit of something else wait for one.
            else if (old && !moved && !otherwiseMoved && old[fieldId] == null)
                continue;
            else
                throw failure('MODULE_STARTING_VALUE_REFUSED', error.message, fieldId);
        }
        // A field that must be filled is not saved empty: said in words, before
        // the table refuses it.
        if (follows &&
            found.value === null &&
            entity.columns.some((column) => column.canonicalFieldId === fieldId && !column.nullable)) {
            // BATCH-277: a person who changes the quantity can type the price, so
            // the old one is not kept for them; one who changes a link cannot.
            const typeable = prices && relinked === null && !otherParty;
            if (typeable && fill)
                fill.refused = true;
            if (old && (moved || otherwiseMoved) && !typeable) {
                filledIn(fill, fieldId);
                patch[basisFieldId] = staysFilled(found.basis, namesOf(rule), rule, current);
                continue;
            }
            throw failure('MODULE_STARTING_VALUE_REFUSED', mustBeFilled(found), fieldId);
        }
        patch[referenceValueFieldId] = found.value;
        if (follows) {
            patch[fieldId] = found.value;
            patch[basisFieldId] = found.basis;
        }
        else
            patch[basisFieldId] =
                found.value !== null && sameStartingValue(current, found.value)
                    ? found.basis
                    : typedOver(found.value === null ? { value: null, basis: null } : found, namesOf(rule));
        // What an edit leaves as it was is no change of the record.
        if (old) {
            for (const id of startingValueFields(rule))
                if (!(id === fieldId && Object.hasOwn(input.patch, id)) &&
                    sameStartingValue(patch[id] ?? null, old[id] ?? null))
                    delete patch[id];
            if (follows &&
                !emptied &&
                !sameStartingValue(patch[fieldId] ?? null, input.patch[fieldId] ?? null))
                filledIn(fill, fieldId);
        }
    }
    return { ...input, patch };
}
/**
 * LINK-START-1: one link, choice, text and the like, or a value from several
 * places. The same promises as above; what differs is said here.
 *
 * - Whether a person chose it is told by the evidence alone.
 * - An amount (it keeps what was looked up) is filled and withheld as today:
 *   an empty one also at a later save, whoever saves.
 * - Everything else is filled when the record is made and when the link it
 *   came through is changed, never by another edit, and only from what the
 *   writer may read. What a person left or made empty stays empty.
 * - The link it came through was changed: what nobody chose follows, from that
 *   place on, also to empty. A place after the one it came from moves nothing.
 */
async function startFromPlaces(client, storage, entity, rule, input, { prior, given, patch, relinks, above, fill, fillable, reads }) {
    const { fieldId, basisFieldId, referenceValueFieldId, linkTo } = rule;
    const places = rule.places;
    const isAmount = referenceValueFieldId !== undefined;
    // Fixed when the record was made: nobody writes it afterwards.
    if (prior && rule.once)
        return input;
    const old = prior?.values;
    const links = prior
        ? await storedLinks(client, storage, entity, input, [
            ...places.map(({ relationId }) => relationId),
            ...(linkTo === undefined ? [] : [fieldId]),
        ])
        : input.relations;
    const before = linkTo === undefined ? (old?.[fieldId] ?? null) : (links[fieldId] ?? null);
    const typed = linkTo === undefined && Object.hasOwn(given, fieldId);
    const wanted = typed ? (given[fieldId] ?? null) : before;
    const current = wanted === '' ? null : wanted;
    const said = old?.[basisFieldId] ?? null;
    const names = namesOf(rule);
    /** A string: what is there does not fit this field, and why. */
    const look = async (from) => {
        try {
            return await readPlaces(client, storage, entity, rule, input, links, from, reads);
        }
        catch (error) {
            if (error instanceof StartingValueRefusal)
                return error.message;
            throw error;
        }
    };
    const say = (basis, value) => {
        patch[basisFieldId] = basis;
        if (referenceValueFieldId !== undefined)
            patch[referenceValueFieldId] = value;
    };
    const required = linkTo === undefined
        ? entity.columns.some((column) => column.canonicalFieldId === fieldId && !column.nullable)
        : !resolvedRelation(storage, fieldId).relationColumn.nullable;
    const mustBeFilled = (why) => failure('MODULE_STARTING_VALUE_REFUSED', `${why}, and this must be filled in. Choose it yourself.`, fieldId);
    // A person has just set or taken away this very link.
    const setNow = linkTo !== undefined && relinks.has(fieldId);
    // Left empty, or emptied, by a person: that is an answer too.
    // So is one that was approved: nothing is added to it but these words.
    const emptied = current === null &&
        !(fill?.staged && isAmount) &&
        (prior
            ? setNow || (typed && before !== null)
            : isLeftEmpty(input, fieldId));
    if (emptied && !isAmount) {
        if (required)
            throw mustBeFilled('It was left empty');
        if (setNow)
            filledIn(fill, fieldId);
        say(LEFT_EMPTY, null);
        return input;
    }
    if (rule.suggest) {
        if (current === null ? !prior : !prior || !samePlaceValue(current, before)) {
            if (current === null && required)
                throw mustBeFilled(ONLY_SUGGESTED);
            say(current === null ? ONLY_SUGGESTED : chosenByPerson(null, []), null);
        }
        return input;
    }
    const cameFrom = places.findIndex(({ name }) => name === said);
    const movedAt = setNow
        ? -1
        : places.findIndex(({ relationId, through }) => relinks.has(relationId) ||
            (above !== undefined &&
                relationId === above.parentRelationId &&
                through !== undefined &&
                above.relationIds.has(through)));
    const follows = prior !== null &&
        movedAt >= 0 &&
        !(saysChosen(said) || (said === null && current !== null)) &&
        samePlaceValue(current, before) &&
        (cameFrom < 0 || movedAt <= cameFrom);
    if (current !== null && !follows) {
        if (prior && !setNow && samePlaceValue(current, before))
            return input;
        // A person's own value needs no answer from the places.
        const asked = await look(0);
        const found = typeof asked === 'string' ? { value: null, basis: null } : asked;
        if (setNow)
            filledIn(fill, fieldId);
        const same = found.value !== null && samePlaceValue(found.value, current);
        say(same
            ? found.basis
            : chosenByPerson(found.value === null ? null : found.basis, names), isAmount ? found.value : null);
        return input;
    }
    if (prior && !follows && (!isAmount || (!emptied && !(await fillable())))) {
        if (before !== null && current === null)
            say(null, null);
        return input;
    }
    if (prior && follows && !(await fillable()))
        return input;
    const found = await look(follows && cameFrom >= 0 ? movedAt : 0);
    if (typeof found === 'string') {
        // An edit of something else does not wait for an amount that is empty.
        if (prior && !follows && !emptied && before === null)
            return input;
        if (!follows)
            throw failure('MODULE_STARTING_VALUE_REFUSED', found, fieldId);
        filledIn(fill, fieldId);
        patch[basisFieldId] = couldNotFollow(movedPlace(rule, relinks), names);
        return input;
    }
    if (found.value === null && required) {
        // On a saved record nobody can leave it empty: what stands there stays.
        if (!follows || before === null)
            throw mustBeFilled(found.basis ?? 'Nothing was found');
        const stays = staysFilled(found.basis, names, rule, before);
        if (stays !== said) {
            filledIn(fill, fieldId);
            // What was looked up stays with it: nobody typed it.
            patch[basisFieldId] = stays;
        }
        return input;
    }
    // A person who changes something else is told nothing new.
    if (prior &&
        !emptied &&
        samePlaceValue(found.value, before) &&
        found.basis === said)
        return input;
    if (prior && !emptied)
        filledIn(fill, fieldId);
    say(found.basis, isAmount ? found.value : null);
    if (linkTo === undefined) {
        patch[fieldId] = found.value;
        return input;
    }
    const target = found.value;
    // The person may not see whom the link is about, and then only this tells
    // that it became another since they looked.
    noteRuleReads(() => [entity.entityId, input.recordId, fieldId, target]);
    if (!prior)
        return target === null
            ? input
            : {
                ...input,
                relations: Object.freeze({ ...input.relations, [fieldId]: target }),
            };
    if (samePlaceValue(target, before))
        return input;
    const relation = resolvedRelation(storage, fieldId);
    if (target !== null)
        await requireRelationTarget(client, storage, relation, target, [], await startCompany(client, entity, input));
    relinks.add(fieldId);
    return {
        ...input,
        startedLinks: Object.freeze({
            ...input.startedLinks,
            [fieldId]: Object.freeze({
                column: relation.relationColumn.physicalName,
                target,
                before: before,
            }),
        }),
    };
}
/** What the place is called whose link was changed. */
const movedPlace = ({ names, otherwise, places }, relinks) => places?.find(({ relationId }) => relinks.has(relationId))?.name ??
    (otherwise?.kind === 'linked' && relinks.has(otherwise.relationId)
        ? names.otherwise
        : undefined) ??
    names.source;
const isLeftEmpty = (input, fieldId) => input.leftEmpty?.includes(fieldId) === true;
/** The company of the record that is written; null on a shared one. */
const startCompany = async (client, entity, input) => !entity.legalEntity
    ? null
    : (input.editCompany ??
        writerCompany(entity, input) ??
        (definitionCreates(input)
            ? null
            : await readRecordCompany(client, entity, input.recordId)));
/** The links of a saved record, as this write leaves them. */
async function storedLinks(client, storage, entity, input, relationIds) {
    const wanted = [...new Set(relationIds)];
    const values = [input.recordId];
    const ofCompany = editCompanyClause(entity, values, input.editCompany);
    const { rows } = await client.query(`SELECT ${wanted
        .map((id, at) => `${quoted(resolvedRelation(storage, id).relationColumn.physicalName)}::text AS l${String(at)}`)
        .join(', ')}
       FROM ${resolvedTable(entity)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(entity.recordIdentity.column)} = $1::uuid
        ${ofCompany}`, values);
    return Object.fromEntries(wanted.map((id, at) => {
        const started = input.startedLinks?.[id];
        return [
            id,
            started ? started.target : (rows[0]?.[`l${String(at)}`] ?? null),
        ];
    }));
}
/** What the places give, asked in the owner's order from `from` on. */
async function readPlaces(client, storage, entity, rule, input, links, from, reads) {
    const company = await startCompany(client, entity, input);
    const asked = [];
    const amount = (source) => rule.decimal
        ? startingValueOf(rule, { source: source }).value
        : source;
    for (const place of rule.places.slice(from)) {
        const answer = await readPlace(client, storage, rule, place, links[place.relationId] ?? null, company, reads);
        if (answer.value !== null && answer.value !== '')
            return {
                value: amount(answer.value),
                basis: place.name,
            };
        asked.push({
            name: place.name,
            ...(answer.why === undefined ? {} : { why: answer.why }),
        });
        // The next place is only for where this one has nothing, and that is not
        // known to this person.
        if (answer.why === 'unseen')
            return { value: null, basis: nothingInPlaces(asked, namesOf(rule)) };
    }
    return rule.otherwise?.kind === 'fixed'
        ? {
            value: startingValueOf(rule, {
                source: null,
                otherwise: rule.otherwise.value,
            }).value,
            basis: rule.names.otherwise ?? null,
        }
        : { value: null, basis: nothingInPlaces(asked, namesOf(rule)) };
}
/** One place: the linked record, or the one it links to in turn. */
async function readPlace(client, storage, rule, place, linked, company, reads) {
    const { linkTo } = rule;
    // An amount is read whoever writes, and withheld from who may not see it.
    const asks = rule.referenceValueFieldId === undefined;
    const open = async (entityId, recordId, fieldIds, lock) => {
        const entity = requiredEntity(storage, entityId);
        if (asks &&
            !(await reads?.may(client, storage, {
                entityId,
                recordId,
                fieldIds,
                company,
            })))
            return { why: 'unseen' };
        const key = `${entityId} ${recordId} ${lock} ${String(company)}`;
        let row = reads?.records.get(key);
        if (row === undefined) {
            const values = [recordId];
            const predicates = [
                'tenant_id = north_star_internal.trusted_tenant_id()',
                'environment_id = north_star_internal.trusted_environment_id()',
                `${quoted(entity.recordIdentity.column)} = $1::uuid`,
            ];
            if (entity.legalEntity)
                predicates.push(`${quoted(entity.legalEntity.column)} = ${parameter(values, company)}::uuid`);
            const { rows } = await client.query(selectSql(entity, predicates, entity.confirmedFact ? 'LIMIT 1' : `LIMIT 1 ${lock}`, storage.relations
                .filter(({ sourceEntityId, relationColumn }) => sourceEntityId === entityId &&
                relationColumn.origin !== 'field')
                .map(({ relationColumn }) => relationColumn.physicalName)), values);
            row = rows[0] ?? null;
            // The record a line stands on changes with its lines.
            if (lock !== 'FOR NO KEY UPDATE')
                reads?.records.set(key, row);
        }
        return row === null
            ? { why: 'company' }
            : { record: rawRecord(entity, row), row };
    };
    const linkOf = (row, relationId) => {
        const value = row[resolvedRelation(storage, relationId).relationColumn.physicalName];
        return typeof value === 'string' ? value : null;
    };
    if (linked === null)
        return { value: null };
    const fieldIds = linkTo === undefined ? [place.fieldId] : [];
    let at = await open(place.viaEntityId, linked, place.through === undefined ? fieldIds : [], 
    // As a linked record a formula reads, and as the record a line stands on.
    resolvedRelation(storage, place.relationId).ownership ===
        'parentScopedChild'
        ? 'FOR NO KEY UPDATE'
        : 'FOR KEY SHARE');
    if ('why' in at)
        return { value: null, why: at.why };
    if (place.through !== undefined) {
        const further = linkOf(at.row, place.through);
        if (further === null)
            return { value: null };
        at = await open(place.entityId, further, fieldIds, 'FOR KEY SHARE');
        if ('why' in at)
            return { value: null, why: at.why };
    }
    if (linkTo !== undefined) {
        const target = linkOf(at.row, place.fieldId);
        if (target === null)
            return { value: null };
        // Held as the insert holds it: nobody archives it in between.
        const named = await open(linkTo, target, [], 'FOR SHARE');
        if ('why' in named)
            return { value: null, why: named.why };
        return named.record.archivedAt === null
            ? { value: target }
            : { value: null, why: 'archived' };
    }
    const value = at.record.values[place.fieldId] ?? null;
    if (value === null)
        return { value: null };
    if (place.options)
        return { value: place.options[String(value)] ?? null };
    if (rule.longest !== undefined &&
        typeof value === 'string' &&
        [...value].length > rule.longest)
        return { value: null, why: 'long' };
    const moment = SavedDateTimeSchema.safeParse(value);
    if (moment.success) {
        const { zoneSource } = moment.data;
        return zoneSource.kind === 'companyBusinessCalendar' &&
            company !== null &&
            zoneSource.companyId !== company
            ? { value: null, why: 'company' }
            : { value: value };
    }
    const address = SavedAddressSchema.safeParse(value);
    return {
        value: (address.success
            ? addressJson({ ...address.data, revision: randomUUID() })
            : value),
    };
}
/**
 * MARKUP-1: the evidence of a price whose cost on the same record changed: the
 * price stays, and what it would be now is said with it, or that it is what
 * the cost makes again. Where the owner's table gives no answer, its sentence
 * is said, which names no amount; it stops no save here.
 */
async function sinceSaid(client, storage, entity, rule, input, own, basis, current, staged, reader) {
    const now = await readStartingValue(client, storage, entity, rule, input, true, false, own, reader).catch((error) => {
        if (error instanceof StartingValueRefusal)
            return { value: null, basis: error.message };
        throw error;
    });
    if (now.value !== null && sameStartingValue(now.value, current))
        return {
            [rule.basisFieldId]: now.basis,
            [rule.referenceValueFieldId]: now.value,
        };
    return {
        [rule.basisFieldId]: sinceThen(basis, now, current, staged
            ? 'agreed'
            : (await standsOnIssued(client, entity.entityId, input.recordId))
                ? 'issued'
                : null, namesOf(rule)),
    };
}
/**
 * MARKUP-1 (R5): a cost the line works out from its record, or from its own
 * lines, changed with no save of the line. The same is said of its price.
 */
async function withSinceSaid(client, storage, entity, update, input, prior, reader) {
    const patch = { ...input.patch };
    const own = { ...prior.values, ...input.patch };
    for (const rule of startingValues(update.inputContract?.resolvedValues)) {
        const { fieldId, basisFieldId, sourceFieldId, atLeastFieldId } = rule;
        const kept = prior.values[basisFieldId] ?? null;
        if ((rule.relationId !== undefined && !rule.prices) ||
            !(rule.prices ? askedOf(rule) : [sourceFieldId, atLeastFieldId]).some((id) => id !== undefined &&
                !sameStartingValue(own[id] ?? null, prior.values[id] ?? null)))
            continue;
        const current = prior.values[fieldId] ?? null;
        // Neither looked up nor typed yet: the next save of it says everything.
        if (current === null && kept === null)
            continue;
        const said = await sinceSaid(client, storage, entity, rule, input, own, current === null
            ? notTypedOver(kept)
            : basisOfTyped(rule, prior.values, current), current, false, reader);
        if (!sameStartingValue(said[basisFieldId] ?? null, kept))
            Object.assign(patch, said);
    }
    return { ...input, patch };
}
/**
 * What the evidence says of a value a person wrote on a saved record: the
 * looked-up one again when it is the same amount, else typed over it.
 */
function basisOfTyped(rule, old, current) {
    if (rule.places) {
        const said = old[rule.basisFieldId];
        if (current === null)
            return null;
        if (samePlaceValue(current, old[rule.fieldId]))
            return typeof said === 'string' ? said : null;
        return chosenByPerson(null, []);
    }
    const kept = old[rule.referenceValueFieldId] ?? null;
    const before = notTypedOver(old[rule.basisFieldId]);
    if (current === null)
        return null;
    if (kept === null || (saysStays(before) && !sameStartingValue(current, kept)))
        return TYPED_ONLY;
    return sameStartingValue(current, kept)
        ? before
        : typedOver({ value: null, basis: before });
}
/**
 * LOOKUP-KEEP-1 (D5): an action may itself write a field that starts from a
 * record (a value asked at the press, a step that sets it). It looks nothing
 * up; what the evidence says stays true of the value beside it. So does an
 * ordinary save while the rule is off.
 */
async function evidenceOfMoved(client, request, entity, input, prior) {
    const former = formerEvidenceOf(request, entity);
    const written = [
        // A save has resolved the live ones already.
        ...(request.definition.effect.kind === 'transitionStateEffect'
            ? startingValues(startingUpdateOf(request, entity.entityId)?.inputContract
                ?.resolvedValues)
            : []),
        ...former,
    ].filter((rule) => Object.hasOwn(input.patch, rule.fieldId) ||
        input.relinked === rule.fieldId);
    if (!written.length)
        return {};
    const old = (prior ??
        (await loadRawRecord(client, entity, input.recordId, false, [], true, input.editCompany)))?.values;
    if (!old)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    return Object.fromEntries(written.flatMap((rule) => {
        const basis = input.relinked === rule.fieldId
            ? chosenByPerson(null, [])
            : basisOfTyped(rule, old, input.patch[rule.fieldId]);
        // Nothing was ever looked up for this record: nothing to explain.
        if (former.some(({ fieldId }) => fieldId === rule.fieldId) &&
            startingEvidence(rule).every((id) => old[id] == null))
            return [];
        return sameStartingValue(basis, old[rule.basisFieldId] ?? null)
            ? []
            : [[rule.basisFieldId, basis]];
    }));
}
/**
 * LOOKUP-KEEP-1: after the one UPDATE of a link, in the same transaction and
 * under the record's row lock: the values that start from it follow, as an
 * edit of the record would write them, with that edit's rules, formulas and
 * locks. The lines that read such a value, and the record's own totals over
 * them, follow as after any edit. A refusal there undoes the change of the
 * link too. Null: nothing follows.
 */
async function refillAfterLinkSet(client, storage, request, prepare, entity, written, verifying, writeInvariants, fill, reads) {
    const relinked = written.linkSet.relationId;
    // LINK-START-1: while the rule is off, what the evidence says of a link a
    // person changes is put right all the same: put on again, it would follow.
    const evidence = formerEvidenceOf(request, entity).some((rule) => rule.fieldId === relinked);
    const update = startingUpdateOf(request, entity.entityId) ??
        (evidence ? anyUpdateOf(request, entity.entityId) : undefined);
    const { recordId, editCompany } = written;
    const again = (of, definition, id, company, how) => refillRecord(client, storage, request, prepare, of, definition, id, company, how, verifying, writeInvariants, fill, reads, evidence && of === entity);
    const prepared = update
        ? await again(entity, update, recordId, editCompany, { relinked })
        : null;
    const lines = prepared
        ? await rederiveHeaderLines(client, storage, prepared.asEdit, prepare, entity, recordId, prepared.patch, verifying, writeInvariants)
        : [];
    // PRICE-LIST-ANY-1: another customer has other prices. The lines are taken
    // as a change of the record takes them: held without waiting, in one order.
    // LINK-SET-LATER S3: whichever link prices them or starts a field of theirs,
    // also one that itself followed the one that was changed; each line once.
    const repriced = [];
    for (const one of linesFollowing(request, [
        relinked,
        ...(prepared?.links ?? []),
    ])) {
        const { update: edit, parentRelationId, otherParty, relationIds } = one;
        // A record that reads this one further on is no line of it.
        if (resolvedRelation(storage, parentRelationId).ownership !==
            'parentScopedChild')
            continue;
        const line = requiredEntity(storage, edit.effect.entity.targetId);
        const company = line.legalEntity
            ? (editCompany ?? (await readRecordCompany(client, entity, recordId)))
            : null;
        for (const id of await heldLines(client, line, resolvedRelation(storage, parentRelationId), recordId, company)) {
            const done = await again(line, edit, id, company, {
                ...(otherParty && { otherParty: true }),
                above: { parentRelationId, relationIds },
            });
            if (done)
                repriced.push(...done.changes.map((change) => Object.freeze({
                    ...change,
                    fieldId: auditFieldId(`line.${id}.${change.fieldId}`),
                })));
        }
    }
    if (!prepared && !repriced.length)
        return null;
    const own = lines.length || repriced.length
        ? await refreshOwnTotals(client, storage, prepared?.asEdit ?? request, prepare, entity, written, verifying, writeInvariants)
        : [];
    return {
        changes: [
            ...mergeFieldChanges(prepared?.changes ?? [], own),
            ...lines,
            ...repriced,
        ],
    };
}
/** The live lines of a record, held for this write without waiting: a line
 * somebody else is saving refuses it by name. */
async function heldLines(client, line, relation, headerRecordId, company) {
    const values = [headerRecordId];
    try {
        const rows = await client.query(`SELECT ${quoted(line.recordIdentity.column)}::text AS id
           FROM north_star_module.${quoted(line.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(relation.relationColumn.physicalName)} = $1${approvalCompanyPredicate(line, company, values)}
            AND ${quoted(line.archive.archivedAtColumn)} IS NULL
          ORDER BY ${quoted(line.recordIdentity.column)}
          FOR UPDATE NOWAIT`, values);
        return rows.rows.map((row) => row.id);
    }
    catch (error) {
        if (error.code === '55P03')
            throw failure(HEADER_LINES_BUSY, 'A line of this record is being changed by someone else. Try again.', line.entityId);
        throw error;
    }
}
/** One record whose link, or whose customer, was changed: its values follow as
 * its own edit would write them. Null: nothing follows. */
async function refillRecord(client, storage, request, prepare, entity, update, recordId, editCompany, how, verifying, writeInvariants, fill, reads, evidence) {
    const prior = await loadRawRecord(client, entity, recordId, false, [], true, editCompany);
    if (!prior)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    const started = await resolveStartingValues(client, storage, entity, update, request.view, {
        recordId,
        expectedRevision: prior.revision,
        patch: {},
        relations: {},
        systemInput: null,
        ...(how.relinked === undefined ? {} : { relinked: how.relinked }),
        ...(editCompany ? { editCompany } : {}),
    }, { ...how, fill, reads, verifying });
    if (!Object.keys(started.patch).length && !evidence)
        return null;
    const derived = await deriveStoredDecimals(client, storage, entity, update, request.view, started, prior);
    const asEdit = {
        ...request,
        definition: update,
        input: { recordId, patch: {} },
    };
    const prepared = await prepare(client, asEdit, storage, entity, derived.input, verifying, ASK_RULE_READS, writeInvariants);
    refuseDerivedOverflow(derived.overflow, derived.zoneMismatch);
    const keepPartsOut = await partsOutKept(client, storage, entity, asEdit, prepared.input, verifying);
    // The evidence said it already.
    if (!Object.keys(prepared.input.patch).length)
        return null;
    await updateRecord(client, { view: request.view, storage }, entity, expandedInput(entity, prepared.input));
    await keepPartsOut();
    return {
        asEdit,
        patch: prepared.input.patch,
        changes: prepared.changes,
        /** The links that followed with it. */
        links: Object.keys(prepared.input.startedLinks ?? {}),
    };
}
/** What the field starts as, from the linked records of the writer's company. */
async function readStartingValue(client, storage, entity, rule, input, update, 
/** Only the other link was changed, and the value came through it. */
otherwiseOnly, 
/** The record itself, where the source stands on it. */
own, reader) {
    if (rule.prices)
        return readStartingPrice(client, storage, entity, rule, rule.prices, input, update, own ?? {}, reader);
    const reads = new Map(rule.relationId === undefined
        ? []
        : [
            [
                rule.relationId,
                new Set([
                    rule.sourceFieldId,
                    ...(rule.atLeastFieldId ? [rule.atLeastFieldId] : []),
                ]),
            ],
        ]);
    const { otherwise, bands } = rule;
    if (otherwise?.kind === 'linked') {
        const fields = reads.get(otherwise.relationId) ?? new Set();
        reads.set(otherwise.relationId, fields.add(otherwise.fieldId));
    }
    const values = await readHeaderOperands(client, storage, entity, input, update, reads);
    const at = (relationId, fieldId) => ((relationId === undefined
        ? own?.[fieldId]
        : values[pathOperandKey(relationId, fieldId)]) ?? null);
    const source = otherwiseOnly ? null : at(rule.relationId, rule.sourceFieldId);
    const { currencies } = rule;
    // The lowest value alone is an amount in that currency too.
    const atLeast = rule.atLeastFieldId && !otherwiseOnly
        ? at(rule.relationId, rule.atLeastFieldId)
        : null;
    if (currencies && (source !== null || atLeast !== null)) {
        const of = (one) => currencyAt(client, storage, entity, one, input, update);
        const mine = await of(currencies.own);
        for (const [one, name] of [
            [currencies.source, rule.names.source],
            [currencies.bands, rule.names.bands ?? ''],
        ])
            if (one && (mine === null || (await of(one)) !== mine))
                return inAnotherCurrency(name);
    }
    return startingValueOf(rule, {
        source,
        ...(rule.atLeastFieldId && !otherwiseOnly ? { atLeast } : {}),
        ...(otherwise
            ? {
                otherwise: otherwise.kind === 'fixed'
                    ? otherwise.value
                    : at(otherwise.relationId, otherwise.fieldId),
            }
            : {}),
        ...(bands && source !== null
            ? { bands: await readMarkUpRows(client, storage, entity, rule, input) }
            : {}),
    });
}
/**
 * PRICE-LIST-ANY-1: the price a line starts from. The record its lines belong
 * to is held as for any value read there, so a line never takes the price of a
 * customer who is being changed at that moment. What is missing leaves the
 * price empty, and the note says what it is.
 */
async function readStartingPrice(client, storage, entity, rule, prices, input, update, own, reader) {
    const nothing = (basis) => ({ value: null, basis });
    const parents = new Set([
        ...prices.party.via,
        ...(prices.day?.via ?? []),
        ...('via' in prices.currency ? prices.currency.via : []),
    ]);
    const { day: dayAt } = prices;
    const held = await readHeaderOperands(client, storage, entity, input, update, new Map([...parents].map((relationId) => [
        relationId,
        new Set(dayAt && dayAt.via[0] === relationId ? [dayAt.fieldId] : []),
    ])));
    const linked = (via, relationId) => linkedAt(client, storage, entity, via, relationId, input, update);
    const itemId = await linked([], rule.relationId);
    if (itemId === null)
        return nothing('No item yet, so no price');
    const quantity = own[prices.quantityFieldId] ?? null;
    if (quantity === null || quantity === '')
        return nothing('No quantity yet, so no price');
    const company = input.editCompany ??
        writerCompany(entity, input) ??
        (definitionCreates(input)
            ? null
            : await readRecordCompany(client, entity, input.recordId));
    const currency = await currencyAt(client, storage, entity, prices.currency, input, update);
    if (currency === null)
        return nothing('No currency yet, so no price');
    if (prices.unitFieldId !== undefined &&
        (await inAnotherUnit(client, storage, rule, itemId, own[prices.unitFieldId])))
        return nothing('Counted in another unit than the item, so no price');
    let day;
    if (dayAt === null) {
        const { rows } = await client.query(
        // The check of a release writes sample records in a company whose
        // calendar it may not read.
        reader.verifying
            ? "SELECT (statement_timestamp() AT TIME ZONE 'UTC')::date::text AS day"
            : 'SELECT day::text FROM north_star_internal.module_civil_days($1::uuid, statement_timestamp(), ARRAY[0])', reader.verifying ? [] : [company]);
        day = rows[0]?.day;
    }
    else if (dayAt.via.length)
        day = held[pathOperandKey(dayAt.via[0], dayAt.fieldId)];
    else
        day = Object.hasOwn(input.patch, dayAt.fieldId)
            ? input.patch[dayAt.fieldId]
            : own[dayAt.fieldId];
    if (typeof day !== 'string' || !isValidIsoDate(day))
        return nothing('No day yet, so no price');
    const ask = {
        itemId,
        partyId: await linked(prices.party.via, prices.party.relationId),
        currency,
        day,
        quantity: String(quantity),
        company,
    };
    const found = await findStartingPrice(client, storage, rule, prices, ask);
    const last = 'none' in found && prices.source.kind === 'offers' && prices.source.lastPaid
        ? await lastPaidPrice(client, storage, reader.view, rule, ask, definitionCreates(input) ? null : input.recordId)
        : null;
    return startingPriceOf(rule, last ?? found);
}
/** Whether a line counts in something else than one of the item. */
async function inAnotherUnit(client, storage, rule, itemId, unit) {
    const entered = typeof unit === 'string' ? unit.trim() : '';
    const item = requiredEntity(storage, resolvedRelation(storage, rule.relationId).targetEntityId);
    const counted = item.columns.find((one) => one.canonicalFieldId === baseUnitOf(storage, rule));
    if (!entered || !counted)
        return false;
    const { rows } = await client.query(`SELECT ${quoted(counted.physicalName)}::text AS unit FROM ${resolvedTable(item)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(item.recordIdentity.column)} = $1::uuid`, [itemId]);
    return rows[0]?.unit?.trim().toLowerCase() !== entered.toLowerCase();
}
/** The record a link names, of this record or of the one its lines are on. */
async function linkedAt(client, storage, entity, via, relationId, input, update) {
    let of = entity;
    let recordId = null;
    let found = null;
    for (const id of [...via, relationId]) {
        const relation = resolvedRelation(storage, id);
        // LINK-START-1: one that follows in this very write is read as it will be.
        const started = recordId === null ? input.startedLinks?.[id] : undefined;
        if (started && started.target === null)
            return null;
        found =
            recordId === null
                ? (started?.target ?? input.relations[id] ?? null)
                : null;
        if (found === null && (recordId !== null || update)) {
            const stored = await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)}::text AS id
           FROM ${resolvedTable(of)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(of.recordIdentity.column)} = $1::uuid`, [recordId ?? input.recordId]);
            found = stored.rows[0]?.id ?? null;
        }
        if (found === null)
            return null;
        recordId = found;
        of = requiredEntity(storage, relation.targetEntityId);
    }
    return found;
}
/**
 * MARKUP-1: the currency a record names for its money, through the links from
 * this one. It is read without a lock: only whether two are the same is asked.
 * Null: not known, which is never the same as another.
 */
async function currencyAt(client, storage, entity, where, input, update) {
    if ('code' in where)
        return where.code;
    let of = entity;
    /** Null: the record that is being written. */
    let recordId = null;
    const stored = async (column) => {
        if (recordId === null && !update)
            return null;
        const { rows } = await client.query(`SELECT ${column}::text AS value
         FROM ${resolvedTable(of)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(of.recordIdentity.column)} = $1::uuid`, [recordId ?? input.recordId]);
        return rows[0]?.value ?? null;
    };
    for (const relationId of where.via) {
        const relation = resolvedRelation(storage, relationId);
        const started = recordId === null ? input.startedLinks?.[relationId] : undefined;
        if (started && started.target === null)
            return null;
        const next = started?.target ??
            (recordId === null ? input.relations[relationId] : null) ??
            (await stored(quoted(relation.relationColumn.physicalName)));
        if (next === null)
            return null;
        recordId = next;
        of = requiredEntity(storage, relation.targetEntityId);
    }
    const typed = recordId === null ? input.patch[where.fieldId] : undefined;
    return typeof typed === 'string'
        ? typed
        : stored(resolvedColumn(of, where.fieldId));
}
/** Every live row of the owner's mark-up table, in the writer's company. */
async function readMarkUpRows(client, storage, entity, rule, input) {
    const bands = rule.bands;
    const table = requiredEntity(storage, bands.entityId);
    const params = [];
    let ofCompany = '';
    if (table.legalEntity) {
        const company = input.editCompany ??
            writerCompany(entity, input) ??
            (definitionCreates(input)
                ? null
                : await readRecordCompany(client, entity, input.recordId));
        if (company === null)
            throw failure('MODULE_STARTING_VALUE_REFUSED', `“${rule.names.bands ?? ''}” belongs to a company and this record names none.`, rule.fieldId);
        ofCompany = `AND ${quoted(table.legalEntity.column)} = ${parameter(params, company)}::uuid`;
    }
    const found = await client.query(`SELECT ${resolvedColumn(table, bands.upToFieldId)}::text AS up_to,
            ${resolvedColumn(table, bands.percentFieldId)}::text AS percent
       FROM ${resolvedTable(table)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(table.archive.archivedAtColumn)} IS NULL
        ${ofCompany}
      LIMIT ${String(MAXIMUM_MARK_UP_ROWS + 1)}`, params);
    if (found.rows.length > MAXIMUM_MARK_UP_ROWS)
        throw new StartingValueRefusal(`“${rule.names.bands ?? ''}” has more than ${String(MAXIMUM_MARK_UP_ROWS)} records, too many to choose from.`);
    return found.rows.map((row) => ({ upTo: row.up_to, percent: row.percent }));
}
/** A create carries no revision of its own yet. */
const definitionCreates = (input) => input.expectedRevision === null;
async function resolveStoredValues(client, storage, entity, definition, view, input, actor, pinnedSurface, authorizeOverride, verifying, fill, reads) {
    input = await resolveStartingValues(client, storage, entity, definition, view, input, { fill, reads, verifying });
    const rules = pricedValues(definition.inputContract?.resolvedValues);
    if (!rules?.length)
        return input;
    const update = definition.effect.kind === 'updateRecordEffect';
    const prior = update
        ? await loadRawRecord(client, entity, input.recordId, false, [], true, input.editCompany)
        : null;
    if (update && !prior)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    const patch = { ...input.patch };
    const values = { ...prior?.values, ...patch };
    const company = update && entity.legalEntity
        ? input.editCompany
        : (input.systemInput?.value ?? null);
    for (const rule of rules) {
        const old = prior?.values;
        // A patch containing only evidence still has a valid projected image.
        for (const id of resolvedEvidenceFields(rule)) {
            if (old && Object.hasOwn(patch, id))
                patch[id] = old[id] ?? null;
            else
                delete patch[id];
        }
        const supplied = patch[rule.fieldId];
        const changedPrice = supplied != null && !sameDecimal(supplied, old?.[rule.fieldId]);
        const changedReference = !old || values[rule.referenceFieldId] !== old[rule.referenceFieldId];
        const changedInput = changedReference ||
            !sameDecimal(values[rule.rows.quantityFieldId], old?.[rule.rows.quantityFieldId]);
        const wasOverride = old?.[rule.basisFieldId] === rule.basis.override;
        if (rule.selectionPolicy) {
            const policy = rule.selectionPolicy;
            const offered = old && !changedPrice && !input.explicitlyEntered?.includes(rule.fieldId)
                ? null
                : supplied;
            if (old && !changedInput && offered == null) {
                if (supplied == null)
                    delete patch[rule.fieldId];
                else
                    patch[rule.fieldId] = old[rule.fieldId] ?? null;
                continue;
            }
            const retain = !!old && wasOverride && !changedReference && offered == null;
            const winner = await readResolvedValue(client, storage, entity, rule, input, values, company, retain || offered != null, pinnedSurface);
            patch[rule.tableFieldId] = winner?.table ?? null;
            patch[rule.sourceRowFieldId] = winner?.source ?? null;
            if (policy.sourceRevisionFieldId)
                patch[policy.sourceRevisionFieldId] = winner?.revision ?? null;
            patch[rule.referenceValueFieldId] = winner?.value ?? null;
            const manual = offered != null && !sameDecimal(offered, winner?.value);
            if (manual)
                await authorizeOverride(policy.overridePermissionId, company);
            if (winner && (manual || retain)) {
                const floor = await client.query('SELECT $1::numeric * 100 < $2::numeric * (100 - $3::int) AS below', [
                    retain ? old[rule.fieldId] : offered,
                    winner.value,
                    policy.maximumReductionPercent,
                ]);
                if (floor.rows[0]?.below)
                    throw failure(policy.refusals.belowFloor, 'The entered value is below the permitted floor.', rule.fieldId);
            }
            if (retain) {
                patch[rule.fieldId] = old[rule.fieldId] ?? null;
                continue;
            }
            patch[rule.fieldId] = manual ? offered : winner.value;
            patch[rule.basisFieldId] = manual ? rule.basis.override : winner.basis;
            patch[rule.actorFieldId] = manual ? actor : null;
            continue;
        }
        if (old && !changedInput && (wasOverride || !changedPrice)) {
            if (changedPrice) {
                patch[rule.basisFieldId] = rule.basis.override;
                patch[rule.actorFieldId] = actor;
            }
            else if (old[rule.basisFieldId] == null) {
                // Legacy rows have no authoritative evidence. Leave an unrelated patch alone.
                delete patch[rule.fieldId];
            }
            else if (Object.hasOwn(patch, rule.fieldId)) {
                patch[rule.fieldId] = old[rule.fieldId] ?? null;
            }
            continue;
        }
        const result = await readResolvedValue(client, storage, entity, rule, input, values, company);
        patch[rule.tableFieldId] = result?.table ?? null;
        patch[rule.sourceRowFieldId] = result?.source ?? null;
        patch[rule.referenceValueFieldId] = result?.value ?? null;
        if (old && wasOverride && !changedReference) {
            // A new quantity changes the reference evidence for the existing override.
            patch[rule.fieldId] = changedPrice
                ? supplied
                : (old[rule.fieldId] ?? null);
            if (changedPrice)
                patch[rule.actorFieldId] = actor;
            continue;
        }
        if (!result) {
            // The scoped read found the reference record but no value for it.
            // Only an explicitly supplied value reaches this branch.
            patch[rule.basisFieldId] = rule.basis.override;
            patch[rule.actorFieldId] = actor;
            continue;
        }
        const override = changedPrice && !sameDecimal(supplied, result.value);
        patch[rule.fieldId] = override ? supplied : result.value;
        patch[rule.basisFieldId] = override ? rule.basis.override : result.basis;
        patch[rule.actorFieldId] = override ? actor : null;
    }
    return { ...input, patch };
}
/**
 * ADR-0094 Contract 1: the derived stored decimals a create or update input
 * contract names. A create derives from its own values; an update derives
 * from ONE locked read of the prior row merged with the patch, and writes the
 * target in the same UPDATE only when its value changes. The evaluator is the
 * only rounding site; an overflow is held for the caller to raise after
 * validations pass.
 */
async function deriveStoredDecimals(client, storage, entity, definition, 
/**
 * UNIVERSAL-CALCULATIONS-2 (d): the pinned view the posted-document rules
 * of `entity` are read from, HERE (re-review A4): no derive site passes
 * the rules itself, so none can leave the platform rule out.
 */
view, input, quantityPrior, 
/**
 * G16-LINKED-READS-S2: the header fields a header write changed; every
 * value reading one of them is recomputed (the header's re-derive).
 */
headerChanged = new Set(), { keepPatched = false, totalsOnly = false } = {}) {
    const derived = definition.inputContract?.derivedFields;
    if (!derived?.length)
        return { input, overflow: null, zoneMismatch: null };
    if (definition.inputContract?.quantityEntries?.length &&
        quantityPrior === undefined)
        return { input, overflow: null, zoneMismatch: null };
    const update = definition.effect.kind === 'updateRecordEffect' ||
        (definition.effect.kind === 'transitionStateEffect' &&
            Object.keys(input.patch).length > 0);
    if (!update && definition.effect.kind !== 'createRecordEffect')
        return { input, overflow: null, zoneMismatch: null };
    const prior = update
        ? (quantityPrior ??
            (await loadRawRecord(client, entity, input.recordId, false, [], true, input.editCompany)))
        : null;
    // A missing row is refused by name when the change is prepared.
    if (update && !prior)
        return { input, overflow: null, zoneMismatch: null };
    // UNIVERSAL-CALCULATIONS-2 (d): a posted or issued document (or a line of
    // one) never has a stored amount recalculated; a write that would change
    // one is refused by name after the write's own checks.
    const postedBy = await postedRuleOf(client, storage, entity, input, prior, postedRulesFor(view, entity.entityId));
    const posted = postedBy !== undefined;
    // X12: the pinned order is the evaluation order; each derived value reads
    // the values before it as this write leaves them, never their prior value.
    const values = prior
        ? { ...prior.values, ...input.patch }
        : { ...input.patch };
    // G16-LINKED-READS-S2: the header's values, read under the header lock in
    // the line's own company, by their own field IDs (no line field shares one).
    const headerReads = derivedHeaderReads(derived);
    if (headerReads.size)
        Object.assign(values, await readHeaderOperands(client, storage, entity, input, update, headerReads));
    // UNIVERSAL-CALCULATIONS-2 ruling 3: the totals of the record's own lines
    // its stored formulas read, as this transaction leaves the lines.
    const totals = storedTotalsOf(derived);
    if (totals.length)
        Object.assign(values, await readStoredTotals(client, storage, entity, totals, prior, input.editCompany ?? writerCompany(entity, input)));
    const patch = { ...input.patch };
    let overflow = null;
    let zoneMismatch = null;
    // X7 fix round (F2): the field IDs this update changes. A derived value
    // none of whose operands changed keeps its stored value, so a tz database
    // upgrade (or a rounding or formula change) never rewrites it on an
    // unrelated edit; a recomputed value that changed joins the set, so its
    // dependents recompute in order.
    const changed = new Set(headerChanged);
    if (prior)
        for (const [fieldId, value] of Object.entries(input.patch))
            if (!sameStoredOperand(prior.values[fieldId] ?? null, value))
                changed.add(fieldId);
    // UNIVERSAL-CALCULATIONS-2 fix (L1, orchestrator ruling 2): the linked
    // records a draft's formulas read are ONE snapshot per save. Every save of
    // a draft re-reads every linked value and recomputes every formula that
    // reads one, so no two formulas of the record hold different values of the
    // same linked field; the stored values are the snapshot. Once the document
    // is posted or issued it is never re-read (the snapshot is frozen with it).
    // Ruling 3: likewise every draft save re-reads every total it reads; a
    // posted or issued document's totals are never re-read (frozen with it).
    if (!posted && prior)
        for (const total of totals)
            changed.add(total.fieldId);
    // APPROVED-AMOUNT-1: but what an approved amount was worked out from stays as
    // it was approved, the whole snapshot with it, until the approval is taken
    // back. A link this write itself follows is read, and refused if it counts.
    if (prior &&
        !posted &&
        !totalsOnly &&
        !(await keepsApprovedSnapshot(client, { view, storage }, entity, input, derived, headerReads)))
        for (const [relationId, fieldIds] of headerReads)
            if (storage.relations.some((relation) => relation.relationId === relationId &&
                relation.sourceEntityId === entity.entityId &&
                relation.ownership === 'reference'))
                for (const fieldId of fieldIds)
                    changed.add(pathOperandKey(relationId, fieldId));
    for (const field of derived) {
        if (!entity.columns.some((c) => c.canonicalFieldId === field.fieldId))
            throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'a derived field has no storage column', field.fieldId);
        if (prior && !derivedOperandsChanged(field, changed)) {
            values[field.fieldId] =
                keepPatched && Object.hasOwn(input.patch, field.fieldId)
                    ? input.patch[field.fieldId]
                    : (prior.values[field.fieldId] ?? null);
            continue;
        }
        if (totalsOnly)
            refuseLinkReadOnRefresh(storage, entity, field);
        let outcome;
        try {
            outcome = evaluateDerivedField(field, values);
        }
        catch {
            throw failure('MODULE_FIELD_VALUE_INVALID', 'a derived value reads an operand that is not a decimal', field.fieldId);
        }
        // BILLING-RULES-REDO-1 fix lane: a priced line whose rule inputs give no
        // price (a percent outside 0..100, a negative amount off, a discount
        // larger than the line) is refused by name on every document, never
        // stored blank and silently left out of a total.
        if (outcome.kind === 'pricingInvalid')
            throw pricingRefusal(outcome.reason, field.fieldId);
        if (outcome.kind === 'overflow')
            overflow ??= field.fieldId;
        // X7: a civil-day duration between date-times captured in two zones has
        // no one clock to count on; it is refused by name, never guessed.
        if (outcome.kind === 'zoneMismatch')
            zoneMismatch ??= field.fieldId;
        // A derived date is civil text; a derived date-time is a whole logical
        // value (its capture copied from its operand), expanded into its
        // private columns with every entered date-time.
        const value = outcome.kind === 'value' ? outcome.value : null;
        values[field.fieldId] = value;
        if (prior) {
            if (sameDerivedValue(field, prior.values[field.fieldId] ?? null, value)) {
                // Fourth review (L-A remainder): under `keepPatched` the write may
                // carry a value derived before this step (a header re-derive's,
                // from the old quantity). A recomputed value equal to the stored
                // one replaces it: the carried value leaves the patch and the
                // stored value stands. A carried value that differed from the
                // stored one is already in `changed` (read from the patch above),
                // so the values reading this field recompute from this value.
                if (keepPatched)
                    delete patch[field.fieldId];
                continue;
            }
            changed.add(field.fieldId);
        }
        // UNIVERSAL-CALCULATIONS-2 fix (S4): refused at once, by name, before
        // the write's own checks: the platform's rule answers, whatever guard
        // an owner (or the compiler) also put on the write.
        if (postedBy?.postingRule)
            throw failure('MODULE_POSTING_RULE_REFUSED', POSTING_RULE_FORMULA_SENTENCE, field.fieldId);
        if (posted)
            throw failure('MODULE_POSTED_AMOUNT_FROZEN', "a posted or issued document's amounts are never recalculated", field.fieldId);
        // N1 (X7 fix round): an absent derived value on a create is written as
        // an explicit NULL, never left to the column's SQL default (an absent
        // sale date must not store a default warranty end such as 1970-01-01).
        patch[field.fieldId] = value;
    }
    return {
        input: Object.freeze({ ...input, patch: Object.freeze(patch) }),
        overflow,
        zoneMismatch,
    };
}
/** Whether the record stands on an approval of an amount that was worked out
 * through one of its links, none of which this write changes. */
async function keepsApprovedSnapshot(client, scope, entity, input, derived, headerReads) {
    if (!headerReads.size || Object.keys(input.startedLinks ?? {}).length)
        return false;
    const operands = await approvedOperands(client, scope, entity, input.recordId, input.editCompany, derived);
    return [...headerReads].some(([relationId, fieldIds]) => [...fieldIds].some((id) => operands.has(pathOperandKey(relationId, id))));
}
/**
 * CALCULATIONS-JOINT-1 (M4c): a totals refresh keeps the record's linked
 * values as its last save stored them, so it never recalculates a value that
 * reads one: the value would be stored from the linked record as it is now,
 * beside the record's older copies. A formula over a total and a link is
 * refused when it is bound; what is left is a calculation that sets, from the
 * new total, a field such a formula reads (refused when it is approved, and
 * here by name).
 */
function refuseLinkReadOnRefresh(storage, entity, field) {
    const reads = termHeaderReads(field.expression).some((read) => storage.relations.some((relation) => relation.relationId === read.relationId &&
        relation.sourceEntityId === entity.entityId &&
        relation.ownership === 'reference'));
    if (reads)
        throw failure('MODULE_LOGIC_BLOCK_REFUSED', "A change of this record's lines would recalculate a value that reads a linked record, which is only read again when the record itself is saved. Save the record itself first, then change its lines.", field.fieldId);
}
/** UNIVERSAL-CALCULATIONS-2 ruling 3: the totals a contract's formulas read. */
function storedTotalsOf(derived) {
    const out = new Map();
    for (const field of derived)
        for (const total of field.totals ?? [])
            out.set(total.fieldId, total);
    return [...out.values()];
}
/**
 * Ruling 3: each total, read in SQL over the record's live lines as this
 * transaction leaves them (the record's row is already locked by the
 * write), in the record's own company. A new record has no lines yet.
 */
async function readStoredTotals(client, storage, entity, totals, prior, company) {
    const out = {};
    for (const total of totals) {
        if (!prior) {
            out[total.fieldId] =
                total.operator === 'min' || total.operator === 'max' ? null : '0';
            continue;
        }
        const plan = resolveAggregatePlan(storage, entity, rollupSpec(total));
        const values = [];
        const expression = rollupExpression(entity, plan, 0, undefined, values);
        const result = await client.query(`SELECT ${expression}
         FROM north_star_module.${quoted(entity.physicalTableName)} AS ${quoted(ROLLUP_RECORD_ALIAS)}
        WHERE ${qualified(ROLLUP_RECORD_ALIAS, 'tenant_id')} = north_star_internal.trusted_tenant_id()
          AND ${qualified(ROLLUP_RECORD_ALIAS, 'environment_id')} = north_star_internal.trusted_environment_id()
          AND ${qualified(ROLLUP_RECORD_ALIAS, entity.recordIdentity.column)} = ${parameter(values, prior.recordId)}${approvalCompanyPredicate(entity, company, values, `${quoted(ROLLUP_RECORD_ALIAS)}.`)}`, values);
        const row = result.rows[0];
        if (!row)
            throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
        if (row.rollup_total_0 === MALFORMED_AGGREGATE_TEXT)
            throw failure('MODULE_FIELD_VALUE_INVALID', 'a total a stored formula reads has a malformed line', total.fieldId);
        out[total.fieldId] =
            withRollupValues(prior, [plan], row).rollupValues?.[total.fieldId] ??
                null;
    }
    return out;
}
/**
 * APPROVE-BY-AMOUNT-1: what the record adds up to now, as its page works it
 * out, from its own rows in this transaction. The caller holds the record's row
 * lock, which every writer of its lines takes too. Nobody's right to read is
 * asked: the figure decides who must approve, and is shown to nobody from here.
 */
export async function readApprovalAmount(client, storage, view, definition, recordId, company, 
/** BILL-CONTROL-1: the move is made now, so lines that count together with
 * those of other records wait for their turn. */
hold = false) {
    const move = approvedMoveOf(definition);
    const declared = move?.approval.amount;
    const over = move?.approval.lines
        ? {
            over: await readLinesOver(client, storage, move.approval.lines, recordId, company, hold),
        }
        : {};
    const nothing = { amount: null, currency: null, ...over };
    if (!declared)
        return nothing;
    const entity = requiredEntity(storage, move.entityId);
    const record = await loadRawRecord(client, entity, recordId, false, [], false, company);
    if (!record)
        return nothing;
    const text = (value) => typeof value === 'string' && value !== '' ? value : null;
    const currency = declared.currencyFieldId
        ? text(record.values[declared.currencyFieldId])
        : (declared.currencyCode ?? null);
    if (declared.kind === 'field')
        return { amount: text(record.values[declared.fieldId]), currency, ...over };
    if (declared.kind === 'lines' && declared.of)
        return {
            amount: await sumOfLines(client, storage, declared.of, recordId, company),
            currency,
            ...over,
        };
    if (declared.kind === 'orderTotal') {
        const cents = await pricedOrderTotal(client, storage, entity, record.values, recordId, company);
        return {
            amount: cents === null ? null : formatCents(cents),
            currency,
            ...over,
        };
    }
    const query = registeredSemanticQueryFromPinnedView(view, declared.queryId);
    if (query?.queryType !== 'get')
        return nothing;
    const made = new Set(declared.totalIds);
    const totals = (query.rollups ?? []).filter(({ fieldId }) => made.has(fieldId));
    const derived = (query.derivedTotals ?? []).filter(({ fieldId }) => made.has(fieldId));
    if (totals.length + derived.length !== made.size)
        return nothing;
    const read = await readStoredTotals(client, storage, entity, totals, record, company);
    const { values } = withRollups({ ...toDto(entity, record, query.selections), values: record.values }, { ...record, rollupValues: read }, { authorized: totals.map(({ fieldId }) => fieldId), withheld: [] }, derived);
    return { amount: text(values[declared.fieldId]), currency, ...over };
}
/** What the live lines of a record add up to; null while one has no amount, or
 * there is none: nothing is a small amount because it is not filled in. */
async function sumOfLines(client, storage, of, recordId, company) {
    const lines = requiredEntity(storage, of.entityId);
    const parent = storage.relations.find((one) => one.relationId === of.relationId);
    const amount = lines.columns.find((one) => one.canonicalFieldId === of.fieldId);
    if (!parent || !amount)
        return null;
    const values = [recordId];
    const column = `l.${quoted(amount.physicalName)}`;
    const { rows } = await client.query(`SELECT CASE WHEN count(*) = count(${column}) THEN trim_scale(sum(${column}))::text END AS sum
       FROM north_star_module.${quoted(lines.physicalTableName)} AS l
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${quoted(parent.relationColumn.physicalName)} = $1
        AND l.${quoted(lines.archive.archivedAtColumn)} IS NULL${approvalCompanyPredicate(lines, company, values, 'l.')}`, values);
    return rows[0]?.sum ?? null;
}
/** An order's total from its live lines, taxes and charges, in cents. */
async function pricedOrderTotal(client, storage, entity, header, recordId, company) {
    const field = (name) => `${entity.entityId.replace(':entity.', ':field.')}_${name}`;
    const relation = storage.relations.find((one) => one.ownership === 'parentScopedChild' &&
        one.targetEntityId === entity.entityId &&
        one.sourceEntityId === `${entity.entityId}_line`);
    const lines = relation && requiredEntity(storage, relation.sourceEntityId);
    if (!lines)
        return null;
    const values = [recordId];
    const { rows } = await client.query(`SELECT * FROM north_star_module.${quoted(lines.physicalTableName)} AS l
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${quoted(relation.relationColumn.physicalName)} = $1
        AND l.${quoted(lines.archive.archivedAtColumn)} IS NULL${approvalCompanyPredicate(lines, company, values, 'l.')}`, values);
    const column = (row, name) => {
        const found = lines.columns.find((one) => one.canonicalFieldId === field(`line_${name}`));
        return found ? row[found.physicalName] : null;
    };
    return orderTotalCents(rows.map((row) => ({
        quantity: column(row, 'ordered_quantity'),
        unitPrice: column(row, 'unit_price'),
        discountPercent: column(row, 'discount_percent'),
        taxRatePercent: frozenRate(column(row, 'tax_code_id'), column(row, 'tax_rate_percent')),
    })), ['freight', 'other_fee'].map((charge) => ({
        amount: header[field(`${charge}_amount`)],
        taxRatePercent: frozenRate(header[field(`${charge}_tax_code_id`)], header[field(`${charge}_tax_rate_percent`)]),
    })));
}
/**
 * JOB-RIGHT-1: the held figures of a record that stays as it was agreed
 * (`heldFigures`, compiled into the rule): its own totals and which lines count
 * in each, the stored money made of them, and what the linked record takes from
 * this one. By the figure's id, compared before and after a press, never shown.
 * The record's row is locked by the caller, so only this transaction changes
 * its lines. Every read is of the write's own company. Clocked time is read
 * elsewhere and no move changes it: there only the lines that count are
 * compared.
 */
async function keptFigures(client, storage, view, kept) {
    const { entityId, rule, recordId, linkedId, company } = kept;
    const { given, totals, values: stored } = rule.held;
    const shown = (of) => view.projections.query.payload.queries.flatMap((query) => query.lifecycle === 'active' && query.sourceEntityId === of
        ? (query.rollups ?? [])
        : []);
    const update = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
        op.effect.kind === 'updateRecordEffect' &&
        op.effect.entity.targetId === entityId);
    const outer = shown(rule.linkedEntityId);
    const inner = [
        ...shown(entityId),
        ...storedTotalsOf(update && 'inputContract' in update
            ? (update.inputContract?.derivedFields ?? [])
            : []),
        ...outer.flatMap((total) => total.aggregandTotal ?? []),
    ];
    const found = new Map();
    const read = async (of, id, ids, from, onlyChild) => {
        if (!ids.length)
            return;
        const plans = ids.flatMap((fieldId) => {
            const total = from.find((one) => one.fieldId === fieldId);
            // Never passed over in silence: what is held must be read.
            if (!total)
                throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'A figure that stays as it was agreed is not in the release.', fieldId);
            const { aggregandTotal, ...plan } = {
                ...resolveAggregatePlan(storage, of, rollupSpec(total), view.release.releaseId),
                ...(onlyChild !== undefined ? { onlyChild } : {}),
            };
            return [
                { ...plan, aggregandColumn: null, operator: 'count', members: true },
                ...(aggregandTotal?.time
                    ? []
                    : [{ ...plan, ...(aggregandTotal ? { aggregandTotal } : {}) }]),
            ];
        });
        const values = [];
        const expressions = plans.map((plan, index) => rollupExpression(of, plan, index, undefined, values));
        const { rows } = await client.query(`SELECT ${expressions.join(', ')}
         FROM north_star_module.${quoted(of.physicalTableName)} AS ${quoted(ROLLUP_RECORD_ALIAS)}
        WHERE ${qualified(ROLLUP_RECORD_ALIAS, 'tenant_id')} = north_star_internal.trusted_tenant_id()
          AND ${qualified(ROLLUP_RECORD_ALIAS, 'environment_id')} = north_star_internal.trusted_environment_id()
          AND ${qualified(ROLLUP_RECORD_ALIAS, of.recordIdentity.column)} = ${parameter(values, id)}${approvalCompanyPredicate(of, company, values, `${quoted(ROLLUP_RECORD_ALIAS)}.`)}`, values);
        plans.forEach(({ fieldId }, index) => found.set(fieldId, `${found.get(fieldId) ?? ''}${JSON.stringify(rows[0]?.[`rollup_total_${String(index)}`] ?? null)};`));
    };
    const type = requiredEntity(storage, entityId);
    await read(type, recordId, totals, inner);
    // Only what this record gives: others are free to change theirs meanwhile.
    await read(requiredEntity(storage, rule.linkedEntityId), linkedId, given, outer, recordId);
    if (stored.length) {
        const record = await loadRawRecord(client, type, recordId, false, [], true, company);
        for (const fieldId of stored)
            found.set(fieldId, JSON.stringify(record?.values[fieldId] ?? null));
    }
    return found;
}
/**
 * UNIVERSAL-CALCULATIONS-2 ruling 3: after a line write (create, edit,
 * archive, restore, state move), its header's stored formulas over a total
 * of these lines are recomputed in the same transaction, through the
 * header's own edit action and checks (a header whose edit is refused in
 * its state refuses the line write by that refusal), and ride on the line's
 * change document. Once the header is posted or issued its totals are not
 * re-read (`deriveStoredDecimals`), so its stored value is kept as posted.
 * The header row is already held (the totalled relation's lock, taken
 * after the line row). The line is read in its own company only (fix
 * round 3, 2a: a record id may also name another company's line).
 */
async function refreshHeaderTotals(client, storage, request, prepare, line, input, verifying, writeInvariants) {
    const changes = [];
    const catalog = parsePinnedOperationCatalog(request.view.projections.operation.payload);
    for (const relation of storage.relations) {
        if (relation.sourceEntityId !== line.entityId ||
            relation.ownership !== 'parentScopedChild')
            continue;
        const headerUpdate = catalog.find((op) => op.lifecycle === 'active' &&
            op.effect.kind === 'updateRecordEffect' &&
            op.effect.entity.targetId === relation.targetEntityId &&
            'inputContract' in op &&
            (op.inputContract?.derivedFields ?? []).some((field) => (field.totals ?? []).some((total) => total.lineEntityId === line.entityId &&
                total.relationId === relation.relationId)));
        if (!headerUpdate || !('inputContract' in headerUpdate))
            continue;
        const header = requiredEntity(storage, relation.targetEntityId);
        let headerId = input.relations[relation.relationId] ?? null;
        let company = input.editCompany ?? writerCompany(line, input);
        if (request.definition.effect.kind !== 'createRecordEffect') {
            const values = [input.recordId];
            const row = await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)} AS header_id${line.legalEntity
                ? `, ${quoted(line.legalEntity.column)} AS owner`
                : ''}
           FROM north_star_module.${quoted(line.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(line.recordIdentity.column)} = $1
            ${editCompanyClause(line, values, input.editCompany)}`, values);
            const value = row.rows[0]?.header_id;
            headerId = typeof value === 'string' ? value : null;
            const owner = row.rows[0]?.owner;
            company = typeof owner === 'string' ? owner : null;
        }
        if (headerId === null)
            continue;
        if (header.legalEntity && company === null)
            continue;
        // LINES-MOVE-1: the record it came from has a line less.
        const move = activeLineMoving({
            entityId: line.entityId,
            recordId: input.recordId,
            effectKind: request.definition.effect.kind,
        });
        for (const one of new Set([headerId, ...(move ? [move.from] : [])]))
            for (const change of await refreshStoredTotals(client, storage, request, prepare, header, headerUpdate, one, company, verifying, writeInvariants))
                changes.push(Object.freeze({
                    ...change,
                    fieldId: auditFieldId(`header.${one}.${change.fieldId}`),
                }));
    }
    return changes;
}
/**
 * Fix round 3 (1a): a header write (an edit, or a move carrying a patch)
 * that re-derived its lines re-reads its own stored formulas over a total of
 * those lines, as this transaction now leaves them, through the same refresh
 * a line write runs. Its changes join the header's own change document.
 */
async function refreshOwnTotals(client, storage, request, prepare, header, input, verifying, writeInvariants) {
    const update = parsePinnedOperationCatalog(request.view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
        op.effect.kind === 'updateRecordEffect' &&
        op.effect.entity.targetId === header.entityId &&
        'inputContract' in op &&
        (op.inputContract?.derivedFields ?? []).some((field) => (field.totals ?? []).length > 0));
    if (!update || !('inputContract' in update))
        return [];
    return refreshStoredTotals(client, storage, request, prepare, header, update, input.recordId, input.editCompany ?? writerCompany(header, input), verifying, writeInvariants);
}
/**
 * Ruling 3: one record's stored formulas over its totals, re-read and, when
 * changed, written through its edit action's checks in this transaction.
 * Fix round 4 (A): the totals only; the header's linked values keep the
 * snapshot of its last save (`totalsOnly`), so no line is left priced from
 * a linked value the header no longer holds.
 */
async function refreshStoredTotals(client, storage, request, prepare, header, update, headerId, company, verifying, writeInvariants) {
    const prior = await loadRawRecord(client, header, headerId, false, [], true, company);
    if (!prior)
        return [];
    const derived = await deriveStoredDecimals(client, storage, header, update, request.view, {
        recordId: headerId,
        expectedRevision: prior.revision,
        patch: {},
        relations: {},
        systemInput: null,
        ...(company ? { editCompany: company } : {}),
    }, prior, new Set(), { totalsOnly: true });
    if (!Object.keys(derived.input.patch).length)
        return [];
    const prepared = await prepare(client, {
        ...request,
        definition: update,
        input: { recordId: headerId, patch: {} },
    }, storage, header, {
        ...(await withSinceSaid(client, storage, header, update, derived.input, prior, { view: request.view, verifying })),
        totalsOnly: true,
    }, verifying, ASK_RULE_READS, writeInvariants);
    // CALCULATIONS-JOINT-1 (M5): the record's approved calculations ran on the
    // new total. One that changes a value the lines read would leave every line
    // stale (this refresh re-derives no line), so the write is refused whole.
    if (progressEditTouchesHeaderRead(update.inputContract?.headerDependents, prepared.input.patch))
        throw failure('MODULE_LOGIC_BLOCK_REFUSED', "A change of this record's lines would make a calculation change a value the lines read. Save the record itself first (its calculation gives a new value its lines read), then change its lines.", header.entityId);
    refuseDerivedOverflow(derived.overflow, derived.zoneMismatch);
    await updateRecord(client, { view: request.view, storage }, header, expandDateTimeInputs(header, prepared.input));
    return prepared.changes;
}
/**
 * UNIVERSAL-CALCULATIONS-2 (d): the record (its stored image) or the
 * document a line belongs to is posted or issued. A create is never posted
 * itself; a line created under a posted document is.
 */
async function documentIsPosted(client, storage, entity, input, prior, rules) {
    return ((await postedRuleOf(client, storage, entity, input, prior, rules)) !==
        undefined);
}
/**
 * POSTING-RULES-3 (review M-3 ruling): a stored formula of a record its
 * posting rule holds stays as it was posted; the refusal speaks of the
 * posting rule, not of a posted or issued document.
 */
const POSTING_RULE_FORMULA_SENTENCE = 'This record is posted. Take its reverse step before changing it. (Its posting rule keeps its stored formulas as they were when it posted.)';
/** The first rule under which the record or its document is posted or issued. */
async function postedRuleOf(client, storage, entity, input, prior, rules) {
    for (const rule of rules) {
        if (rule.relationId === null) {
            if (prior &&
                isPostedState(rule, prior.values[rule.stateFieldId]) &&
                (await endedRuleHolds(client, rule, entity, prior.recordId, null)))
                return rule;
            continue;
        }
        const relation = storage.relations.find((candidate) => candidate.relationId === rule.relationId &&
            candidate.sourceEntityId === entity.entityId);
        if (!relation)
            continue;
        const document = requiredEntity(storage, relation.targetEntityId);
        let documentId = input.relations[relation.relationId] ?? null;
        // UNIVERSAL-CALCULATIONS-2 re-review (section 0): the document is looked
        // up in the line's own company only (the writer's on a create, the
        // stored line's on an update), the predicate `readHeaderOperands` uses.
        // Another company's document is indistinguishable from a missing one:
        // never read, never locked, counted "not posted", so the write's own
        // by-name not-found refusal answers.
        let company = input.editCompany ?? writerCompany(entity, input);
        if (prior) {
            // Fix round 3 (2a): the stored line in the write's own company only.
            const lineValues = [input.recordId];
            const row = await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)} AS document_id${entity.legalEntity
                ? `, ${quoted(entity.legalEntity.column)} AS owner`
                : ''}
           FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(entity.recordIdentity.column)} = $1
            ${editCompanyClause(entity, lineValues, input.editCompany)}`, lineValues);
            const value = row.rows[0]?.document_id;
            documentId = typeof value === 'string' ? value : null;
            const owner = row.rows[0]?.owner;
            company = typeof owner === 'string' ? owner : null;
        }
        if (documentId === null)
            continue;
        if (document.legalEntity && company === null)
            continue;
        const values = [documentId];
        const predicates = [
            'tenant_id = north_star_internal.trusted_tenant_id()',
            'environment_id = north_star_internal.trusted_environment_id()',
            `${quoted(document.recordIdentity.column)} = $1`,
        ];
        if (document.legalEntity)
            predicates.push(`${quoted(document.legalEntity.column)} = $${String(values.push(company))}::uuid`);
        const found = await client.query(selectSql(document, predicates, 
        // S4 (review): read under the header lock (own row, then header),
        // so a posting committing beside this write is waited for, never
        // read as draft.
        'LIMIT 1 FOR NO KEY UPDATE'), values);
        const row = found.rows[0];
        if (row &&
            isPostedState(rule, rawRecord(document, row).values[rule.stateFieldId]) &&
            (await endedRuleHolds(client, rule, document, documentId, company)))
            return rule;
    }
    return undefined;
}
/**
 * BATCH-249C (POSTING-RULES-3 M-3 ruling): an ended posting rule holds a
 * record standing in its posted state only while the kernel says the rule
 * holds an un-mirrored entry for it (`posting_rule_holds`, the kernel's own
 * definition of held, a boolean and nothing else). A record that took the
 * step after the rule ended, or whose posting was reversed, is not held; a
 * record that really posted stays held until its reverse step. Every other
 * rule answers true here without a round trip.
 */
async function endedRuleHolds(client, rule, document, recordId, company) {
    if (rule.postingRule !== true || rule.retired !== true)
        return true;
    if (rule.ruleId === undefined || !document.legalEntity)
        return false;
    // The stored row's company when the caller has not read it (the header).
    const found = await client.query(company === null
        ? `SELECT north_star_internal.posting_rule_holds(${quoted(document.legalEntity.column)}, $2, $1, $3) AS holds
           FROM north_star_module.${quoted(document.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(document.recordIdentity.column)} = $1`
        : 'SELECT north_star_internal.posting_rule_holds($4::uuid, $2, $1::uuid, $3) AS holds', company === null
        ? [recordId, document.entityId, rule.ruleId]
        : [recordId, document.entityId, rule.ruleId, company]);
    return found.rows[0]?.holds === true;
}
/**
 * POSTED-FREEZE-1 (rulings 1 and 2): once a record, or the document its line
 * belongs to, is posted or issued (`postedAmountRules`), no value its
 * posting or open item was computed from changes (`frozenValueIds`, derived
 * once from the published declarations and the pinned calculations). One
 * check, inside `prepareMutationOnClient`, so a person's edit, a line's own
 * move and its arguments, a calculation's value, an approved change, a
 * linked move, import, API, an AI proposal, workflow, archive and restore
 * all meet it with their final values. A value nothing posts or bills stays
 * as editable as before.
 */
async function refuseFrozenValueWrite(client, request, storage, entity, input, prior) {
    const rules = applicableRules(storage, entity, postedRulesFor(request.view, entity.entityId));
    if (!rules.length)
        return;
    const frozen = frozenValuesFor(request.view, storage);
    const kind = request.definition.effect.kind;
    let subject;
    if (kind === 'updateRecordEffect' || kind === 'transitionStateEffect') {
        for (const [fieldId, value] of Object.entries(input.patch))
            if (frozen.has(fieldId) &&
                !(prior && sameStoredOperand(prior.values[fieldId] ?? null, value))) {
                subject = fieldId;
                break;
            }
        subject ??= Object.keys(input.relations).find((id) => frozen.has(id));
        const effect = request.definition.effect;
        if (!subject &&
            kind === 'transitionStateEffect' &&
            effect.stateFieldId &&
            frozen.has(effect.stateFieldId))
            subject = effect.stateFieldId;
    }
    else if (kind === 'createRecordEffect' ||
        kind === 'archiveRecordEffect' ||
        kind === 'restoreRecordEffect')
        // A line created, archived or restored under a posted document changes
        // the set its frozen values were computed from.
        subject = entity.columns.find((column) => frozen.has(column.canonicalFieldId))?.canonicalFieldId;
    if (!subject)
        return;
    const postedBy = await postedRuleOf(client, storage, entity, input, prior, rules);
    if (!postedBy)
        return;
    // Review L1: the field's label from the pinned definition, whatever
    // record type it is on (not only the types a calculation is used on).
    const label = frozenFieldLabel(storage, subject);
    // POSTING-RULES-2 (review M1): a record an owner's posting rule holds is
    // unlocked by its reverse step (the posted-record lock's own sentence).
    if (postedBy.postingRule)
        throw failure('MODULE_POSTING_RULE_REFUSED', `This record is posted. Take its reverse step before changing it. (“${label}” is read by its posting rule.)`, subject);
    const issued = rules.some((rule) => rule.draft !== undefined);
    throw failure('MODULE_POSTED_VALUE_FROZEN', `“${label}” was ${issued ? 'issued' : 'posted'} and cannot change. To correct it, ${issued
        ? 'void it and issue it again, or issue a credit'
        : 'post a reversing document and enter it again'}.`, subject);
}
/**
 * POSTED-FREEZE-1: the frozen value IDs of the pinned release, once per
 * operation catalog AND calculation definition: a saved calculation changes
 * the second without the first.
 */
function frozenValuesFor(view, storage) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const pinned = storage;
    const definition = pinned.logicBlockDefinition ?? NO_BLOCKS;
    // Review L2: once per release (its catalog, parsed once per content) and
    // calculation version (the pinned definition's digest); a target without
    // a digest (built by hand) falls back to the definition object.
    // POSTING-RULES-2: and per query catalog, whose posting rules change
    // without the operation catalog.
    const versionKey = pinned.definitionDigest ?? definition;
    const ruled = pinnedPostingRules(view);
    let byQuery = frozenByCatalog.get(catalog);
    if (!byQuery) {
        byQuery = new Map();
        frozenByCatalog.set(catalog, byQuery);
    }
    let byDefinition = byQuery.get(ruled.key);
    if (!byDefinition) {
        if (byQuery.size >= 32)
            byQuery.clear();
        byDefinition = new Map();
        byQuery.set(ruled.key, byDefinition);
    }
    const known = byDefinition.get(versionKey);
    if (known)
        return known;
    const frozen = frozenValueIds(catalog, (definition.logicBlocks ?? []).flatMap((block) => (block.uses ?? []).map((use) => ({
        entityId: use.entityId,
        inputs: use.inputs,
        sets: use.sets ?? [],
    }))), ruled.rules);
    if (byDefinition.size >= 32)
        byDefinition.clear();
    byDefinition.set(versionKey, frozen);
    frozenValueComputations.count += 1;
    return frozen;
}
const NO_BLOCKS = Object.freeze({});
const frozenByCatalog = new WeakMap();
/**
 * POSTING-RULES-2: the pinned query catalog's posting rules and their
 * content key (the rules change without the operation catalog; the payload
 * object is not stable per release, so the key is the rules' own text).
 */
function pinnedPostingRules(view) {
    const payload = view.projections.query.payload;
    if (typeof payload !== 'object' || payload === null)
        return { rules: [], key: '[]' };
    let known = postingRulesByPayload.get(payload);
    if (!known) {
        const rules = catalogPostingRules(payload);
        known = { rules, key: JSON.stringify(rules) };
        postingRulesByPayload.set(payload, known);
    }
    return known;
}
const postingRulesByPayload = new WeakMap();
/** Review L2: how many times the frozen set was computed (tests read it). */
export const frozenValueComputations = { count: 0 };
/**
 * Review L2: the rules that can apply to a write of `entity`: its own, and a
 * line rule only when that link starts at the entity. A record type that is
 * neither posted nor a posted document's line skips the frozen set.
 */
function applicableRules(storage, entity, rules) {
    return rules.filter((rule) => rule.relationId === null ||
        storage.relations.some((relation) => relation.relationId === rule.relationId &&
            relation.sourceEntityId === entity.entityId));
}
/** Review L1: a frozen field's label, never its ID or a bare "This value". */
function frozenFieldLabel(storage, fieldId) {
    const pinned = storage;
    return (pinned.fieldLabels?.get(fieldId) ??
        pinned.logicBlockDefinition?.fields?.find((field) => field.fieldId === fieldId)?.label ??
        fieldId);
}
/** UNIVERSAL-CALCULATIONS-2 (d): the posted-document rules of an entity. */
function postedRulesFor(view, entityId) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const ruled = pinnedPostingRules(view);
    let byQuery = postedRulesByCatalog.get(catalog);
    if (!byQuery) {
        byQuery = new Map();
        postedRulesByCatalog.set(catalog, byQuery);
    }
    let byEntity = byQuery.get(ruled.key);
    if (!byEntity) {
        if (byQuery.size >= 32)
            byQuery.clear();
        byEntity = new Map();
        byQuery.set(ruled.key, byEntity);
    }
    let rules = byEntity.get(entityId);
    if (!rules) {
        // POSTING-RULES-2 (review M1): an owner's posting rules hold their
        // records as a posted document holds its own.
        rules = postedAmountRules(catalog, entityId, ruled.rules);
        byEntity.set(entityId, rules);
    }
    return rules;
}
const postedRulesByCatalog = new WeakMap();
/**
 * SANDBOXED-LOGIC-2: the values the approved blocks used on this record type
 * give for this write, re-validated against their fields, joined to the
 * change. Review S1: this is the ONE site, inside `prepareMutationOnClient`,
 * that every writer of a record's fields passes through before its checks
 * run -- create, edit, a move with or without arguments, line fill, template
 * and raised lines, and the header-driven re-derivation of a line -- so no
 * writer stores a field a block calculates, or skips a block's guard. A block
 * never writes: nothing is stored unless the whole write (validations,
 * invariants, the write itself) succeeds.
 */
async function applyLogicBlocksToWrite(client, request, storage, entity, input, 
/**
 * Release verification writes synthetic values to prove storage; a block
 * is the tenant's own rule for real records and is not run on them
 * (release verification runs every block against its own examples).
 */
verifying, lockedPrior) {
    const none = {
        input,
        prior: lockedPrior,
        classifications: new Map(),
        setFieldIds: [],
        operations: [],
    };
    const { effect } = request.definition;
    if (verifying)
        return none;
    if (effect.kind !== 'createRecordEffect' &&
        effect.kind !== 'updateRecordEffect' &&
        effect.kind !== 'transitionStateEffect')
        return none;
    const definition = storage
        .logicBlockDefinition;
    // Every storage target a write runs against is the pinned one, which
    // carries the blocks; one without them is refused, never skipped.
    if (!definition)
        throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'the write has no pinned calculation definition', entity.entityId);
    const bound = logicBlocksUsedOn(definition, entity.entityId);
    if (!bound.length)
        return none;
    const create = effect.kind === 'createRecordEffect';
    const stateFieldId = effect.kind === 'transitionStateEffect'
        ? effect.stateFieldId
        : undefined;
    // A move without arguments changes only the state: it runs the blocks
    // only when one reads that state.
    if (effect.kind === 'transitionStateEffect' &&
        !Object.keys(input.patch).length &&
        !bound.some(({ use }) => use.inputs.some(({ fieldId }) => fieldId === stateFieldId)))
        return none;
    // The row is read once, locked, and reused by the rest of the
    // preparation, so the block reads exactly the row the write replaces.
    const prior = create
        ? null
        : (lockedPrior ??
            (await loadRawRecord(client, entity, input.recordId, true, [], true, input.editCompany)));
    // A missing row is refused by name further down the preparation.
    if (!create && !prior)
        return none;
    const operations = logicBlockCatalog(request.view.projections.operation.payload);
    const fieldOf = (fieldId) => definition.fields?.find((field) => field.fieldId === fieldId);
    // Review N1: the write re-derives after the blocks, once; a block reading
    // a value calculated from a block's own result would read it stale, so
    // that use is refused (drafting and approval refuse it first).
    const cycle = logicBlockCycleProblems(operations, bound, fieldOf)[0];
    if (cycle)
        throw failure('MODULE_LOGIC_BLOCK_REFUSED', cycle, null);
    let added;
    try {
        added = await applyLogicBlockUses({
            bound,
            create,
            values: {
                ...(prior?.values ?? {}),
                ...input.patch,
                ...(stateFieldId
                    ? {
                        [stateFieldId]: effect.toStateId,
                    }
                    : {}),
            },
            submitted: input.patch,
            prior: prior?.values ?? null,
            hasColumn: (fieldId) => entity.columns.some((c) => c.canonicalFieldId === fieldId),
            targetProblem: (set) => logicBlockTargetProblem(operations, entity.entityId, set),
            evaluate: (block, readable) => evaluateApprovedLogicBlock(block, readable, {
                tenant: request.context.tenantId,
            }),
        });
    }
    catch (error) {
        if (error instanceof LogicBlockUseRefusal)
            throw failure(error.code, error.message, error.fieldId);
        throw error;
    }
    // POSTED-FREEZE-1 fix (review M1, orchestrator ruling 2): on an issued or
    // posted document a calculation revised after the issue never replaces a
    // frozen value it set before, unless the person's change touches one of
    // its inputs. Untouched, the issued value stands and the write goes on;
    // touched, the freeze refuses it by that input's label (an input of a
    // calculation that sets a frozen value is frozen with it).
    if (prior)
        await keepIssuedCalculatedValues(client, request, storage, entity, input, prior, bound, stateFieldId, added);
    noteRuleReads(() => [entity.entityId, input.recordId, added]);
    if (!Object.keys(added).length)
        return { ...none, prior, operations };
    return {
        input: Object.freeze({
            ...input,
            patch: Object.freeze({ ...input.patch, ...added }),
        }),
        prior,
        setFieldIds: Object.keys(added),
        operations,
        // The audit classifies a value a block set as the actions that write
        // its field do, even when this action's own field list omits it.
        classifications: new Map(Object.keys(added).map((fieldId) => [
            fieldId,
            logicBlockSetClassification(operations, fieldOf(fieldId), fieldId),
        ])),
    };
}
/**
 * POSTED-FREEZE-1 fix (review M1): drop from `added` each frozen value a
 * calculation would change on an issued or posted record when none of the
 * calculations that set it read a value this write changes. The stored
 * (issued) value stands; nothing else of the write changes.
 */
async function keepIssuedCalculatedValues(client, request, storage, entity, input, prior, bound, stateFieldId, added) {
    const rules = applicableRules(storage, entity, postedRulesFor(request.view, entity.entityId));
    // APPROVED-AMOUNT-1: what an approved amount is worked out from stays too.
    const approved = await approvedOperands(client, { view: request.view, storage }, entity, input.recordId, input.editCompany, logicBlockCatalog(request.view.projections.operation.payload).flatMap((one) => one.effect.kind === 'updateRecordEffect' &&
        one.effect.entity?.targetId === entity.entityId
        ? (one.inputContract
            ?.derivedFields ?? [])
        : []));
    if (!rules.length && !approved.size)
        return;
    const frozen = rules.length
        ? frozenValuesFor(request.view, storage)
        : new Set();
    const changes = (fieldId) => fieldId === stateFieldId ||
        (Object.hasOwn(input.patch, fieldId) &&
            !sameStoredOperand(prior.values[fieldId] ?? null, input.patch[fieldId] ?? null));
    const stale = Object.keys(added).filter((fieldId) => (frozen.has(fieldId) || approved.has(fieldId)) &&
        !sameStoredOperand(prior.values[fieldId] ?? null, added[fieldId]) &&
        !bound.some(({ use }) => (use.sets ?? []).some((set) => set.fieldId === fieldId) &&
            use.inputs.some((port) => changes(port.fieldId))));
    if (!stale.length)
        return;
    if (!stale.some((fieldId) => approved.has(fieldId)) &&
        !(await documentIsPosted(client, storage, entity, input, prior, rules)))
        return;
    // POSTING-RULES-2 (POSTED-FREEZE-1 review M-b): a calculation whose
    // frozen value is kept keeps EVERY value it sets, so a record never shows
    // two versions of one calculation; a value it shares with another
    // calculation keeps that one whole too.
    const dropped = new Set(stale);
    let grew = true;
    while (grew) {
        grew = false;
        for (const { use } of bound)
            if ((use.sets ?? []).some((set) => dropped.has(set.fieldId)))
                for (const set of use.sets ?? [])
                    if (!dropped.has(set.fieldId)) {
                        dropped.add(set.fieldId);
                        grew = true;
                    }
    }
    for (const fieldId of dropped)
        delete added[fieldId];
}
/**
 * Review announce item: the pinned operation catalog, parsed once per pinned
 * release payload rather than on every write of a type with a calculation.
 */
const logicBlockCatalogs = new WeakMap();
function logicBlockCatalog(payload) {
    const key = typeof payload === 'object' && payload !== null ? payload : null;
    const cached = key ? logicBlockCatalogs.get(key) : undefined;
    if (cached)
        return cached;
    const parsed = parsePinnedOperationCatalog(payload);
    if (key)
        logicBlockCatalogs.set(key, parsed);
    return parsed;
}
/**
 * Review N1 (orchestrator ruling): after the approved blocks of a write have
 * set their fields, the platform's own formulas that read one of them are
 * re-derived, once, in the pinned evaluation order, from the record as the
 * write now leaves it. Only a value whose operands include a field a block
 * set (or a value re-derived before it) is recomputed; every other value
 * keeps what this write already derived. A move without arguments carries no
 * formulas in its contract, so the record type's own (from its edit action)
 * are used. A recomputed value equal to the stored one leaves the change.
 */
async function rederiveAfterLogicBlocks(client, storage, entity, definition, view, operations, input, prior, setFieldIds) {
    const own = definition.inputContract?.derivedFields;
    const derived = (own?.length
        ? own
        : (operations.find((op) => op.lifecycle !== 'retired' &&
            op.effect.entity?.targetId === entity.entityId &&
            op.effect.kind ===
                (prior ? 'updateRecordEffect' : 'createRecordEffect') &&
            op.inputContract?.derivedFields?.length)?.inputContract?.derivedFields ?? []));
    const unchanged = {
        input,
        overflow: null,
        zoneMismatch: null,
        classifications: new Map(),
    };
    if (!derived.length || !setFieldIds.length)
        return unchanged;
    const image = {
        ...(prior?.values ?? {}),
        ...input.patch,
    };
    const headerReads = derivedHeaderReads(derived);
    if (headerReads.size)
        Object.assign(image, await readHeaderOperands(client, storage, entity, input, prior !== null, headerReads));
    // CALCULATIONS-JOINT-1 (M4b): the totals these formulas read, as any derive
    // reads them; without them a total beside a block's value reads as absent.
    const totals = storedTotalsOf(derived);
    if (totals.length)
        Object.assign(image, await readStoredTotals(client, storage, entity, totals, prior, input.editCompany ?? writerCompany(entity, input)));
    // CALCULATIONS-JOINT-1 (M4a): a posted or issued document's stored amounts
    // are never recalculated, from a block's value either.
    const postedRules = postedRulesFor(view, entity.entityId);
    const frozenBy = await postedRuleOf(client, storage, entity, input, prior, postedRules);
    const frozen = frozenBy !== undefined;
    const patch = { ...input.patch };
    const changed = new Set(setFieldIds);
    const classifications = new Map();
    let overflow = null;
    let zoneMismatch = null;
    for (const field of derived) {
        if (!derivedOperandsChanged(field, changed))
            continue;
        if (input.totalsOnly)
            refuseLinkReadOnRefresh(storage, entity, field);
        let outcome;
        try {
            outcome = evaluateDerivedField(field, image);
        }
        catch {
            throw failure('MODULE_FIELD_VALUE_INVALID', 'a derived value reads an operand that is not a decimal', field.fieldId);
        }
        // CALCULATIONS-JOINT-1: a percent off or an amount off a calculation set
        // that gives no price is refused as a typed one is, never stored blank.
        const unpriced = outcome.kind === 'pricingInvalid' ? outcome.reason : null;
        if (unpriced !== null)
            throw pricingRefusal(unpriced, field.fieldId);
        if (outcome.kind === 'overflow')
            overflow ??= field.fieldId;
        if (outcome.kind === 'zoneMismatch')
            zoneMismatch ??= field.fieldId;
        const value = outcome.kind === 'value' ? outcome.value : null;
        if (!sameDerivedValue(field, image[field.fieldId] ?? null, value))
            changed.add(field.fieldId);
        image[field.fieldId] = value;
        if (prior &&
            sameDerivedValue(field, prior.values[field.fieldId] ?? null, value)) {
            delete patch[field.fieldId];
            continue;
        }
        if (frozenBy?.postingRule)
            throw failure('MODULE_POSTING_RULE_REFUSED', POSTING_RULE_FORMULA_SENTENCE, field.fieldId);
        if (frozen)
            throw failure('MODULE_POSTED_AMOUNT_FROZEN', "a calculation cannot recalculate a posted or issued document's amounts", field.fieldId);
        patch[field.fieldId] = value;
        if (!own?.length)
            classifications.set(field.fieldId, field.classification);
    }
    return {
        input: Object.freeze({ ...input, patch: Object.freeze(patch) }),
        overflow,
        zoneMismatch,
        classifications,
    };
}
/** BILLING-RULES-REDO-1: a priced line whose inputs give no price. */
function pricingRefusal(reason, fieldId) {
    return failure('MODULE_DERIVED_PRICING_INVALID', `The line cannot be priced: ${reason}`, fieldId);
}
function refuseDerivedOverflow(fieldId, zoneMismatch = null) {
    if (fieldId !== null)
        throw failure('MODULE_DERIVED_VALUE_OVERFLOW', 'the derived value does not fit its field', fieldId);
    if (zoneMismatch !== null)
        throw failure('MODULE_DERIVED_VALUE_ZONE_MISMATCH', 'a duration in civil days reads date-times captured in two different zones', zoneMismatch);
}
/** G16-LINKED-READS-S2: the header fields derived values read, by relation. */
function derivedHeaderReads(derived) {
    const out = new Map();
    for (const field of derived ?? [])
        for (const read of termHeaderReads(field.expression))
            out.set(read.relationId, (out.get(read.relationId) ?? new Set()).add(read.fieldId));
    return out;
}
/**
 * G16-LINKED-READS-S2: the header values a line's stored derived values read.
 * The header row is read FOR NO KEY UPDATE (amendment 1), so a header write
 * and a line write are serialized: a line created or edited while the header
 * changes reads the committed new value, never the old one. ADR-0094
 * obligation 9's order holds: an update has already locked its own line row
 * (the prior read), then takes the header. The header is looked up in the
 * line's own company -- the writer's on a create, where the header id is
 * caller input (amendment 7), the stored row's otherwise -- so another
 * company's header is never read or locked; it refuses by name. A line with
 * no header leaves the value absent, and its required link refuses it.
 */
async function readHeaderOperands(client, storage, entity, input, update, reads) {
    const out = {};
    for (const [relationId, fieldIds] of reads) {
        // UNIVERSAL-CALCULATIONS-2 (a): or a reference link of the record, read
        // the same way (in the record's company, the link fixed once created).
        const relation = storage.relations.find((candidate) => candidate.relationId === relationId &&
            candidate.sourceEntityId === entity.entityId &&
            (candidate.ownership === 'parentScopedChild' ||
                candidate.ownership === 'reference'));
        if (!relation)
            throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'a header read names no parent relation of its line', relationId);
        const linked = relation.ownership === 'reference';
        const notFound = linked ? LINK_NOT_FOUND : HEADER_NOT_FOUND;
        const notFoundMessage = linked
            ? 'the record this formula reads through its link was not found in its company'
            : 'the record this line belongs to was not found in its company';
        const header = requiredEntity(storage, relation.targetEntityId);
        const parentColumn = quoted(relation.relationColumn.physicalName);
        let parentId;
        let company;
        if (!update) {
            parentId = input.relations[relationId] ?? null;
            company = input.editCompany ?? writerCompany(entity, input);
        }
        else {
            // Fix round 3 (2a): the stored row in the write's own company only.
            const rowValues = [input.recordId];
            const row = await client.query(`SELECT ${parentColumn} AS parent_record_id${entity.legalEntity
                ? `, ${quoted(entity.legalEntity.column)} AS owner`
                : ''}
           FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(entity.recordIdentity.column)} = $1
            ${editCompanyClause(entity, rowValues, input.editCompany)}`, rowValues);
            const started = input.startedLinks?.[relationId];
            const value = started ? started.target : row.rows[0]?.parent_record_id;
            parentId = typeof value === 'string' ? value : null;
            const owner = row.rows[0]?.owner;
            company = typeof owner === 'string' ? owner : null;
        }
        if (parentId === null)
            continue;
        if (header.legalEntity && company === null)
            throw failure(notFound, notFoundMessage, relationId);
        const values = [parentId];
        const predicates = [
            'tenant_id = north_star_internal.trusted_tenant_id()',
            'environment_id = north_star_internal.trusted_environment_id()',
            `${quoted(header.recordIdentity.column)} = $1`,
        ];
        if (header.legalEntity)
            predicates.push(`${quoted(header.legalEntity.column)} = $${String(values.push(company))}::uuid`);
        const found = await client.query(selectSql(header, predicates, 
        // A linked record is read, not written: a key-share lock keeps it
        // from being removed under this write without blocking its edits.
        linked ? 'LIMIT 1 FOR KEY SHARE' : 'LIMIT 1 FOR NO KEY UPDATE'), values);
        if (!found.rows[0])
            throw failure(notFound, notFoundMessage, relationId);
        const record = rawRecord(header, found.rows[0]);
        // UNIVERSAL-CALCULATIONS-2 fix (S1): keyed by this link and the field,
        // so two links to one record type (or a link to the record's own type)
        // never read each other's value, nor overwrite the record's own field.
        for (const fieldId of fieldIds)
            out[pathOperandKey(relationId, fieldId)] = record.values[fieldId] ?? null;
    }
    return out;
}
const HEADER_NOT_FOUND = 'MODULE_DERIVED_HEADER_NOT_FOUND';
/** UNIVERSAL-CALCULATIONS-2 (a): a formula's linked record is missing. */
const LINK_NOT_FOUND = 'MODULE_DERIVED_LINK_NOT_FOUND';
/** G16-LINKED-READS-S2 (amendment 2): a named, retryable refusal. */
export const HEADER_LINES_BUSY = 'MODULE_HEADER_LINES_BUSY';
/**
 * G16-LINKED-READS-S2: after a header write, every live line whose stored
 * value reads a header field the write changed is re-derived in the same
 * transaction, through its own edit action's checks (I2: one line refusing
 * refuses the header write whole), with its row version bumped and its
 * change carried on the header's change document (amendment 10).
 *
 * Lock order (amendment 2, ADR-0094 obligation 9 kept): the header row is
 * already held by this write; the lines are then taken FOR UPDATE NOWAIT,
 * so this writer never waits on a line while holding the header. A line
 * another writer holds refuses the header write by name
 * (`MODULE_HEADER_LINES_BUSY`, retryable); there is no wait, so no deadlock.
 * Archived lines are records and are not touched (I3); a restore re-derives
 * the one line it brings back (`rederiveRestoredLine`). The bound is the
 * relation's line maximum, held on every line create under the header lock.
 */
/**
 * G16-LINKED-READS-S2 fix round (finding 4): a progress edit refuses only
 * when its patch holds a header field a line reads (the same test the
 * re-derive applies), never for an edit of anything else.
 */
export function progressEditTouchesHeaderRead(dependents, patch) {
    return (dependents ?? []).some((dependent) => dependent.fieldIds.some((fieldId) => Object.hasOwn(patch, fieldId)));
}
async function rederiveHeaderLines(client, storage, request, prepare, header, headerRecordId, patch, verifying, writeInvariants) {
    // Review N1: a move without arguments carries no header dependents; when a
    // calculation set header fields on it, the lines re-derive as the record
    // type's edit would have them.
    const dependents = request.definition.inputContract?.headerDependents ??
        (request.definition.effect.kind === 'transitionStateEffect' &&
            Object.keys(patch).length
            ? parsePinnedOperationCatalog(request.view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
                op.effect.kind === 'updateRecordEffect' &&
                op.effect.entity.targetId === header.entityId &&
                'inputContract' in op &&
                !!op.inputContract?.headerDependents?.length)?.inputContract?.headerDependents
            : undefined);
    if (!dependents?.length)
        return [];
    const changes = [];
    for (const dependent of dependents) {
        const written = [];
        const changedFields = new Set(dependent.fieldIds.filter((fieldId) => Object.hasOwn(patch, fieldId)));
        if (!changedFields.size)
            continue;
        const line = requiredEntity(storage, dependent.lineEntityId);
        const relation = storage.relations.find((candidate) => candidate.relationId === dependent.relationId &&
            candidate.sourceEntityId === line.entityId &&
            candidate.targetEntityId === header.entityId &&
            candidate.ownership === 'parentScopedChild');
        if (!relation)
            throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'a header dependent names no parent relation of its line', dependent.relationId);
        const lineUpdate = lineUpdateFor(request, line.entityId);
        const company = header.legalEntity
            ? await readRecordCompany(client, header, headerRecordId)
            : null;
        const ids = await heldLines(client, line, relation, headerRecordId, company);
        for (const id of ids)
            changes.push(...(await rederiveLine(client, storage, request, prepare, line, lineUpdate, id, company, new Set([...changedFields].map((fieldId) => pathOperandKey(dependent.relationId, fieldId))), verifying, writeInvariants, true, written)));
        await settleHeldLines(client, storage, line, request, written);
    }
    return changes;
}
/**
 * G16-LINKED-READS-S2 (I1, I3): an archived line kept its value while the
 * header changed; restoring it makes it live, so it re-reads its header now.
 */
async function rederiveRestoredLine(client, storage, request, prepare, line, input, verifying, writeInvariants) {
    const update = parsePinnedOperationCatalog(request.view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
        op.effect.kind === 'updateRecordEffect' &&
        op.effect.entity.targetId === line.entityId &&
        'inputContract' in op &&
        derivedHeaderReads(op.inputContract?.derivedFields).size > 0);
    if (!update || !('inputContract' in update))
        return [];
    const lineUpdate = update;
    const reads = derivedHeaderReads(lineUpdate.inputContract?.derivedFields);
    const company = input.editCompany ??
        (line.legalEntity
            ? await readRecordCompany(client, line, input.recordId)
            : null);
    return rederiveLine(client, storage, request, prepare, line, lineUpdate, input.recordId, company, new Set([...reads].flatMap(([relationId, ids]) => [...ids].map((fieldId) => pathOperandKey(relationId, fieldId)))), verifying, writeInvariants, false);
}
/** G16-LINKED-READS-S2: the line type's edit action, from the pinned catalog. */
function lineUpdateFor(request, lineEntityId) {
    const update = parsePinnedOperationCatalog(request.view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
        op.effect.kind === 'updateRecordEffect' &&
        op.effect.entity.targetId === lineEntityId &&
        'inputContract' in op &&
        derivedHeaderReads(op.inputContract?.derivedFields).size > 0);
    if (!update || !('inputContract' in update))
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'The line edit that re-derives a header read is unavailable.', lineEntityId);
    return update;
}
/**
 * One line, re-derived as its own edit would derive it, under its row lock:
 * the values reading a changed header field are recomputed; a line whose
 * values are unchanged is not written. Its edit's checks run on the new
 * values (precondition, write invariants, rules, period lock), an overflow
 * refuses by name, and its change rides on the header's change document.
 */
async function rederiveLine(client, storage, request, prepare, line, lineUpdate, recordId, company, headerChanged, verifying, writeInvariants, onHeader = true, 
/** Takes the written line; its caller settles its stock with the others'. */
written) {
    const prior = await loadRawRecord(client, line, recordId, false, [], true, company);
    if (!prior)
        return [];
    const input = {
        recordId,
        expectedRevision: prior.revision,
        patch: {},
        relations: {},
        systemInput: null,
        rederived: true,
        ...(company ? { editCompany: company } : {}),
    };
    const derived = await deriveStoredDecimals(client, storage, line, lineUpdate, request.view, input, prior, headerChanged);
    if (!Object.keys(derived.input.patch).length)
        return [];
    const prepared = await prepare(client, { ...request, definition: lineUpdate, input: { recordId, patch: {} } }, storage, line, await withSinceSaid(client, storage, line, lineUpdate, derived.input, prior, { view: request.view, verifying }), verifying, ASK_RULE_READS, writeInvariants);
    const keepPartsOut = await partsOutKept(client, storage, line, request, input, verifying);
    refuseDerivedOverflow(derived.overflow, derived.zoneMismatch);
    await updateRecord(client, { view: request.view, storage }, line, expandDateTimeInputs(line, prepared.input));
    await keepPartsOut();
    await settleReturnedLine(client, storage, line, request, input);
    if (written)
        written.push(input);
    else
        await settleHeldLine(client, storage, line, request, input);
    return onHeader
        ? prepared.changes.map((change) => Object.freeze({
            ...change,
            fieldId: auditFieldId(`line.${recordId}.${change.fieldId}`),
        }))
        : prepared.changes;
}
/**
 * ADR-0094 obligation 9. A write of a line on a totalled relation takes the
 * header row FOR NO KEY UPDATE once, before any path read, so later FOR SHARE
 * requests in this transaction are granted by the lock already held. The
 * global order is: existing line row, company master row (already taken by
 * the caller), header row, new line rows. An update, archive or restore locks
 * its own row first, so no writer holds the header and waits on an existing
 * line. Create and restore then count the header's LIVE lines under the lock
 * and refuse line N+1 by name (obligation 1).
 */
async function lockTotalledParents(client, storage, entity, definition, input) {
    const totalled = definition.inputContract?.totalledRelations;
    if (!totalled?.length)
        return;
    const kind = definition.effect.kind;
    for (const { relationId, maximumLines } of totalled) {
        // G13: the records of a link aggregated by their target lock it too, so
        // a rule reading the aggregate and a child write are serialized.
        const relation = storage.relations.find((candidate) => candidate.relationId === relationId &&
            candidate.sourceEntityId === entity.entityId &&
            (candidate.ownership === 'parentScopedChild' ||
                candidate.ownership === 'reference'));
        if (!relation)
            throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'a totalled relation is not a parent-scoped relation or a link of its lines', relationId);
        const header = requiredEntity(storage, relation.targetEntityId);
        const parentColumn = quoted(relation.relationColumn.physicalName);
        let parentId;
        if (kind === 'createRecordEffect') {
            parentId = input.relations[relationId] ?? null;
        }
        else {
            // The existing line row first.
            const values = [input.recordId];
            const row = await client.query(`SELECT ${parentColumn} AS parent_record_id
           FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(entity.recordIdentity.column)} = $1
            ${editCompanyClause(entity, values, input.editCompany)}
          FOR NO KEY UPDATE`, values);
            // A missing row is refused by name when the change is prepared.
            if (!row.rows[0])
                return;
            const value = row.rows[0].parent_record_id;
            parentId = typeof value === 'string' ? value : null;
        }
        if (parentId === null)
            continue;
        // G16 N1: the header is looked up in the writer's company BEFORE it is
        // locked or counted, so another company's header id is neither locked
        // nor counted and refuses later exactly as an unknown id does.
        const company = input.editCompany ?? writerCompany(entity, input);
        const headerScope = (input.editCompany && header.legalEntity?.column) ||
            companyScopedTargetColumn(header, relation, company);
        const locked = await client.query(`SELECT 1
         FROM north_star_module.${quoted(header.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(header.recordIdentity.column)} = $1${headerScope ? ` AND ${quoted(headerScope)} = $2::uuid` : ''}
        FOR NO KEY UPDATE`, headerScope ? [parentId, company] : [parentId]);
        // No header here: the link check refuses it by name (an unknown id has
        // no lines to count either).
        if (!locked.rowCount)
            continue;
        if (kind !== 'createRecordEffect' && kind !== 'restoreRecordEffect')
            continue;
        const values = [parentId];
        const live = await client.query(`SELECT count(*)::text AS lines
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${parentColumn} = $1${approvalCompanyPredicate(entity, company, values)}
          AND ${quoted(entity.archive.archivedAtColumn)} IS NULL`, values);
        if (Number(live.rows[0]?.lines ?? 0) >= maximumLines)
            throw failure('MODULE_LINE_MAXIMUM_EXCEEDED', `a record holds at most ${String(maximumLines)} lines`, relationId);
    }
}
/** The writer's company when the input names the entity's own company column. */
function writerCompany(entity, input) {
    return entity.legalEntity &&
        input.systemInput?.contract.physicalColumn === entity.legalEntity.column &&
        typeof input.systemInput.value === 'string'
        ? input.systemInput.value
        : null;
}
/**
 * G16 A3: the target's company column when a link's foreign key carries it
 * and the writer's company is known, so another company's id is looked up in
 * the writer's company and refuses exactly as an unknown id does.
 */
function companyScopedTargetColumn(target, relation, sourceCompany) {
    const scope = legalEntityReadScopeRequirement(target);
    return sourceCompany !== null &&
        scope &&
        relation.foreignKey.sourceColumns.includes(scope.column) &&
        relation.foreignKey.targetColumns.includes(scope.column)
        ? scope.column
        : null;
}
/**
 * Hold the ownership row through policy, idempotency replay and the write.
 * One query reads and locks every row with this record ID in the tenant and
 * environment; the owner is selected in code (X30 merge ruling 1.2(a)):
 *  1. a pinned company (the stored approval's company, or the digested
 *     recordCompanyId) selects that company's row only, never falling back;
 *  2. an unpinned update (otherOwners given) takes the unique live row when
 *     the ID is reused, otherwise the sole row, and reports every other owner
 *     so a replay is authorized for each of them;
 *  3. any other unpinned write needs exactly one row.
 * The pin is a selector among stored rows, never authority: the caller still
 * authorizes the actor for the returned owner.
 */
async function readRecordCompany(client, entity, recordId, options = {}) {
    const { pinnedCompany, otherOwners, unlocked } = options;
    const result = await client.query(`SELECT ${quoted(entity.legalEntity.column)} AS owner,
            ${quoted(entity.archive.archivedAtColumn)} IS NULL AS live
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(entity.recordIdentity.column)} = $1
      ${unlocked ? '' : 'FOR NO KEY UPDATE'}`, [recordId]);
    if (pinnedCompany != null) {
        const pinned = result.rows.filter((row) => row.owner === pinnedCompany);
        if (pinned.length !== 1)
            throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
        return requiredUuid(pinned[0].owner, 'stored company');
    }
    // Update takes only a record ID. Across companies only a unique live row
    // can be its target. A sole archived row still owns its earlier receipts.
    const candidates = otherOwners && result.rows.length > 1
        ? result.rows.filter((row) => row.live)
        : result.rows;
    if (!candidates[0] ||
        (otherOwners && candidates.length !== 1) ||
        (!otherOwners && candidates.length !== 1))
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    const owner = requiredUuid(candidates[0].owner, 'stored company');
    if (otherOwners)
        otherOwners.push(...result.rows
            .filter((row) => row.owner !== owner)
            .map((row) => row.owner));
    return owner;
}
export const NOT_OWN_LINE = 'MODULE_NOT_OWN_LINE';
async function requireOwnLine(grant, ...asked) {
    if (!(await grant.mayTouchLine(...asked)))
        throw failure(NOT_OWN_LINE, 'Another person made this line, and your role changes only the lines it made itself. Nothing was changed. Ask somebody who may change every line.', asked[1].operationId);
}
/**
 * The shared mutation preparation: every field write of a record prepares
 * here before it is written (the press's create, update, move, set link,
 * archive and restore; line fill; template and raised lines; progress source
 * writes; the lines a header edit re-derives). POSTING-RULES-1 (orchestrator
 * rulings, third round): the posted-record lock is enforced here, on the
 * prepared input (the row as it will be written), so no writer can pass a
 * posted record without meeting it. Release verification arranges records
 * only.
 */
async function prepareMutationOnClient(grant, client, request, storage, entity, input, verifying, authorizedValidationReads, writeInvariants, authorizeAggregate) {
    let kept = null;
    let billed = null;
    let dropped = null;
    // LINES-FOLLOW-1: a role held to its own lines, whichever door the write
    // came through. What a change of the record works out again is not one.
    const { ownRoleKeys } = request.definition;
    if (ownRoleKeys && !verifying && input.rederived !== true)
        await requireOwnLine(grant, client, { ...request.definition, ownRoleKeys }, { entityId: entity.entityId, recordId: input.recordId }, input.editCompany ??
            (await readRecordCompany(client, entity, input.recordId)));
    let prepared = await prepareMutationBody(grant, client, request, storage, entity, input, verifying, authorizedValidationReads, writeInvariants, authorizeAggregate);
    // LINK-START-1: a link that starts is told in the history as a chosen one.
    const started = Object.entries(prepared.input.startedLinks ?? {});
    if (started.length)
        prepared = {
            ...prepared,
            changes: [
                ...prepared.changes,
                ...started.sort(compareEntry).map(([relationId, link]) => Object.freeze({
                    classification: 'INTERNAL',
                    fieldId: auditFieldId(relationId),
                    newState: valueState(link.target),
                    oldState: valueState(link.before),
                })),
            ],
        };
    if (!verifying && entity.legalEntity) {
        const { effect } = request.definition;
        // SERVICE-DUE-1: an automation waits as the button does: while one
        // follow-up is open it makes no second one.
        if (request.channel === 'WORKFLOW' &&
            effect.kind === 'createRecordEffect') {
            const open = await openFollowUpOfNew(client, storage, request.view.projections.surface.payload, entity.entityId, prepared.input.relations, writerCompany(entity, prepared.input));
            if (open)
                throw failure(FOLLOW_UP_OPEN, `already open: ${open.title || open.id}`, open.id);
        }
        // BILLED-CHARGE-1: what an issued invoice was made from stays as billed.
        await requireCollectedUnchanged(client, storage, {
            surface: request.view.projections.surface.payload,
            operation: request.view.projections.operation.payload,
            query: request.view.projections.query.payload,
        }, {
            effectKind: effect.kind,
            entityId: entity.entityId,
            recordId: prepared.input.recordId,
            company: async () => prepared.input.editCompany ??
                (await readRecordCompany(client, entity, prepared.input.recordId)),
            columns: () => {
                const { patch } = expandDateTimeInputs(entity, expandAddressInputs(entity, prepared.input));
                return Object.fromEntries(entity.columns
                    .filter((column) => Object.hasOwn(patch, column.canonicalFieldId))
                    .map((column) => [
                    column.physicalName,
                    patch[column.canonicalFieldId],
                ]));
            },
            relations: prepared.input.relations,
            linkSet: prepared.input.linkSet?.relationId,
            stage: effect.kind === 'transitionStateEffect' ? effect : undefined,
            label: (id) => storage.fieldLabels?.get(id),
            mayOpen: (queryId, company) => grant(client, queryId, company),
        }, (code, message) => failure(code, message, request.definition.operationId));
        // LINES-FOLLOW-1: where stock follows its line, no line goes below what is
        // billed of it, whatever billed it.
        const belowBilled = await lineBelowBilled(client, storage, request.view, {
            operationId: request.definition.operationId,
            effectKind: effect.kind,
            entityId: entity.entityId,
            recordId: prepared.input.recordId,
            patch: prepared.input.patch,
            link: prepared.input.linkSet?.relationId,
        }, {
            company: async () => prepared.input.editCompany ??
                (await readRecordCompany(client, entity, prepared.input.recordId)),
            mayOpen: (queryId, company) => grant(client, queryId, company),
        });
        if (belowBilled)
            throw failure('DOCGEN_LINE_INVOICED', `${belowBilled} Nothing was changed.`, request.definition.operationId);
        // STAGE-BILLS-1: one agreed total for one record.
        await requireOneTotal(client, request.view, storage, {
            effectKind: effect.kind,
            entityId: entity.entityId,
            recordId: prepared.input.recordId,
            values: prepared.input.patch,
            relations: prepared.input.relations,
            movedTo: activeLineMoving({
                entityId: entity.entityId,
                recordId: prepared.input.recordId,
                effectKind: effect.kind,
            })?.to,
        }, (code, message) => failure(code, message, request.definition.operationId));
        // BILLED-STANDS-1: nor is work that is billed cancelled, turned back or
        // closed half billed, or what its bill rests on taken away.
        if (effect.kind !== 'createRecordEffect' &&
            effect.kind !== 'restoreRecordEffect') {
            const company = prepared.input.editCompany ??
                (await readRecordCompany(client, entity, prepared.input.recordId));
            const stands = await refuseBilledMove({ client, storage, view: request.view, company }, {
                effectKind: effect.kind,
                entityId: entity.entityId,
                recordId: prepared.input.recordId,
                label: request.definition.label ?? 'This change',
                move: effect.kind === 'transitionStateEffect'
                    ? {
                        from: effect.fromStateId,
                        to: effect.toStateId,
                        cancels: effect.cancels === true,
                    }
                    : undefined,
                // Only a page shows the figures a yes is given to.
                rest: request.channel === 'UI' && isRecord(request.input)
                    ? billedRestYes(request.input[BILLED_REST])
                    : null,
                links: {
                    ...prepared.input.relations,
                    ...(prepared.input.linkSet && {
                        [prepared.input.linkSet.relationId]: prepared.input.linkSet.target,
                    }),
                },
            }, {
                company: () => Promise.resolve(company),
                mayOpen: (queryId, of) => grant(client, queryId, of),
            });
            if (stands && 'busy' in stands)
                throw failure('DOCGEN_LINE_INVOICED', stands.busy, request.definition.operationId);
            if (stands && 'refused' in stands)
                billed = () => Promise.reject(failure('DOCGEN_LINE_INVOICED', stands.refused, request.definition.operationId));
            // Who gave the yes, and when, is the change document's own.
            else if (stands)
                dropped = Object.freeze({
                    classification: 'INTERNAL',
                    fieldId: BILLED_REST_KEPT,
                    newState: valueState(stands.kept),
                    oldState: valueState(null),
                });
            // The owner's own rules on an action answer first: they name each record
            // that is open. They are asked with the write, so this waits for it.
            if (billed && effect.kind !== 'transitionStateEffect')
                await billed();
        }
        // SERVICE-DUE-1: a meter reading never goes backwards without a word.
        await requireMeterReading(client, storage, request.view.projections.surface.payload, {
            effectKind: effect.kind,
            entityId: entity.entityId,
            recordId: prepared.input.recordId,
            patch: prepared.input.patch,
            relations: prepared.input.relations,
            linkSet: prepared.input.linkSet,
            company: async () => prepared.input.editCompany ??
                writerCompany(entity, prepared.input) ??
                (effect.kind === 'createRecordEffect'
                    ? null
                    : await readRecordCompany(client, entity, prepared.input.recordId)),
            mayOpen: (queryId, company) => grant(client, queryId, company),
        }, (message) => failure(METER_READING_REFUSED, message, request.definition.operationId, { sentence: message }));
        // JOB-RIGHT-1: what was agreed is not taken away, brought back, moved to
        // another record or emptied, whoever writes it.
        const move = activeLineMoving({
            entityId: entity.entityId,
            recordId: prepared.input.recordId,
            effectKind: effect.kind,
        });
        // LINES-MOVE-1: a line that goes to another record is asked twice by the
        // same rules: as the line it is, of the record it leaves, and as a new
        // line of the record it comes into.
        const asNew = move
            ? {
                effectKind: 'createRecordEffect',
                relations: { [move.relationId]: move.to },
            }
            : null;
        const keptBy = (as) => requireNotKept(client, storage, request.view.projections.operation.payload, storage.guardLabels, {
            effectKind: as?.effectKind ?? effect.kind,
            entityId: entity.entityId,
            recordId: prepared.input.recordId,
            relations: as?.relations ?? prepared.input.relations,
            linkSet: prepared.input.linkSet,
            company: async () => prepared.input.editCompany ??
                writerCompany(entity, prepared.input) ??
                (effect.kind === 'createRecordEffect'
                    ? null
                    : await readRecordCompany(client, entity, prepared.input.recordId)),
            ...(effect.kind === 'transitionStateEffect'
                ? {
                    move: {
                        transitionId: effect.transition.targetId,
                        from: effect.fromStateId,
                        to: effect.toStateId,
                    },
                }
                : {}),
            follows: prepared.input.totalsOnly === true ||
                prepared.input.rederived === true,
        }, {
            figures: (kept) => keptFigures(client, storage, request.view, kept),
            mayOpen: async (linked, company) => {
                const { entityId } = linked;
                // Whoever may open one of them holds the right of its plain list.
                const own = request.view.projections.query.payload.queries.filter((query) => query.lifecycle === 'active' &&
                    query.sourceEntityId === entityId &&
                    !query.readModel);
                const list = own.find((query) => query.queryType === 'list' &&
                    own.some((get) => get.queryType === 'get' &&
                        get.permissionId === query.permissionId));
                return (list !== undefined &&
                    (await grant(client, list.queryId, company)) &&
                    (await grant.isTheirs(client, storage, linked, company)));
            },
        }, (message) => failure(RECORD_KEPT, message, request.definition.operationId));
        kept = await keptBy(null);
        const keptThere = asNew && (await keptBy(asNew));
        if (keptThere) {
            const here = kept;
            kept = async () => {
                await here?.();
                await keptThere();
            };
        }
        // CREDIT-LIMIT-2: agreed work that begins to count for more, or for another
        // customer, is asked for the credit limit again, whoever writes it.
        const writtenIn = async () => prepared.input.editCompany ??
            writerCompany(entity, prepared.input) ??
            (effect.kind === 'createRecordEffect'
                ? null
                : await readRecordCompany(client, entity, prepared.input.recordId));
        // LINK-SET-LATER S3: what follows a link is asked once, at its end.
        if (!followingLinkChange())
            await requireAgreedWithinLimit(client, storage, request.view.projections.operation.payload, {
                effectKind: effect.kind,
                entityId: entity.entityId,
                recordId: prepared.input.recordId,
                patch: prepared.input.patch,
                relations: prepared.input.relations,
                ...(move && { moved: { from: move.from, to: move.to } }),
                linkSet: prepared.input.linkSet,
                company: writtenIn,
                ...(effect.kind === 'transitionStateEffect'
                    ? {
                        move: {
                            from: effect.fromStateId,
                            to: effect.toStateId,
                            asks: rowsOfConditions(effect).some((one) => one.kind === 'creditLimit'),
                        },
                    }
                    : {}),
            }, askedLimit(client, storage, request, authorizedValidationReads, writtenIn));
        for (const as of [null, ...(asNew ? [asNew] : [])])
            await requirePostingRuleUnlocked(client, request.view.projections.query.payload, storage, entity, {
                effectKind: as?.effectKind ?? effect.kind,
                transitionId: effect.kind === 'transitionStateEffect'
                    ? effect.transition.targetId
                    : null,
                recordId: prepared.input.recordId,
                patch: prepared.input.patch,
                relations: as?.relations ?? prepared.input.relations,
                linkSet: prepared.input.linkSet,
            }).catch((error) => {
                throw error instanceof PostingRuleRefusal
                    ? failure('MODULE_POSTING_RULE_REFUSED', error.message, request.definition.operationId, { reason: error.reason })
                    : error;
            });
        if (move) {
            await requireNothingWaiting(client, storage, request.view.projections.operation.payload, {
                operationId: request.definition.operationId,
                effectKind: asNew.effectKind,
                entityId: entity.entityId,
                recordId: prepared.input.recordId,
                relations: asNew.relations,
                company: writtenIn,
            }, (code, message) => failure(code, message, request.definition.operationId));
            const here = kept;
            kept = async () => {
                await here?.();
                await requireLineFits(client, request, storage, entity, prepared.input, move, authorizedValidationReads, authorizeAggregate);
            };
        }
    }
    if (!kept && !billed && !dropped)
        return prepared;
    return {
        ...prepared,
        ...(dropped && { changes: [...prepared.changes, dropped] }),
        kept: async () => {
            await billed?.();
            await kept?.();
        },
    };
}
/**
 * LINES-MOVE-1: asked once the line stands on the record it went to, and that
 * record's totals are written; a refusal undoes the whole move. What an edit
 * of the line would be asked there: whether changes wait for an approval, the
 * owner's rules, the most lines a total reads. And the line is worked out
 * again from that record: an amount that would read otherwise is refused with
 * both amounts, never left as the old record gave it.
 */
async function requireLineFits(client, request, storage, entity, { recordId, editCompany }, move, authorizedValidationReads, authorizeAggregate) {
    const { operationId } = request.definition;
    const definition = request.definition;
    const own = parsePinnedOperationCatalog(request.view.projections.operation.payload).filter((op) => op.lifecycle === 'active' &&
        (op.effect.kind === 'createRecordEffect' ||
            op.effect.kind === 'updateRecordEffect') &&
        op.effect.entity.targetId === entity.entityId);
    for (const one of own) {
        const gate = await gateChangeApproval(client, storage, entity, { view: request.view, definition: one, input: request.input }, recordId, editCompany ?? null);
        if (gate.outcome !== 'direct')
            throw failure(CHANGE_APPROVAL_CODES.required, 'Changes to the lines of the record they go to need an approval, so lines cannot be moved there now. Nothing was moved.', operationId);
    }
    const stands = await loadRawRecord(client, entity, recordId, false, [], true, editCompany);
    if (!stands)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    const maximum = own
        .flatMap((one) => one.inputContract?.totalledRelations ?? [])
        .find((one) => one.relationId === move.relationId)?.maximumLines;
    if (maximum !== undefined) {
        const parent = storage.relations.find((one) => one.relationId === move.relationId).relationColumn.physicalName;
        const values = [move.to];
        const { rows } = await client.query(`SELECT count(*)::text AS lines
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(parent)} = $1${approvalCompanyPredicate(entity, editCompany ?? null, values)}
          AND ${quoted(entity.archive.archivedAtColumn)} IS NULL`, values);
        if (Number(rows[0].lines) > maximum)
            throw failure('MODULE_LINE_MAXIMUM_EXCEEDED', `a record holds at most ${String(maximum)} lines`, move.relationId);
    }
    const bindings = request.view.projections.formulaRule
        ? linkSetBindings(request, move.relationId)
        : [];
    if (bindings.length)
        await requireFormulaValidation(client, request, storage, entity, {
            recordId,
            expectedRevision: stands.revision,
            patch: {},
            relations: {},
            systemInput: null,
            ...(editCompany ? { editCompany } : {}),
        }, bindings, null, authorizedValidationReads, stands, authorizeAggregate);
    const read = (definition.inputContract?.derivedFields ?? []).flatMap((field) => termHeaderReads(field.expression).map((one) => pathOperandKey(one.relationId, one.fieldId)));
    if (!read.length)
        return;
    const again = await deriveStoredDecimals(client, storage, entity, definition, request.view, {
        recordId,
        expectedRevision: stands.revision,
        patch: {},
        relations: {},
        systemInput: null,
        ...(editCompany ? { editCompany } : {}),
    }, stands, new Set(read));
    for (const [fieldId, value] of Object.entries(again.input.patch)) {
        const was = stands.values[fieldId] ?? null;
        if (!sameStoredOperand(was, value))
            throw failure('MODULE_LINK_SET_CHANGED', `${frozenFieldLabel(storage, fieldId)} of a line would read ${typeof value === 'string' ? value : 'nothing'} on the record it goes to, and reads ${typeof was === 'string' ? was : 'nothing'} here. Make both records alike first. Nothing was moved.`, operationId);
    }
}
async function prepareMutationBody(grant, client, request, storage, entity, input, verifying, authorizedValidationReads, writeInvariants, authorizeAggregate) {
    const kind = request.definition.effect.kind;
    // MERGE-RECORDS-1: both records are locked in id order and what names the
    // duplicate is judged before this write locks or changes anything.
    const merge = kind === 'archiveRecordEffect'
        ? activeMerge(entity.entityId, input.recordId)
        : undefined;
    if (merge) {
        merge.checked = false;
        await merge.prepare(client, storage);
        merge.checked = true;
    }
    // MERGE-RECORDS-1: a record named by its id in a text field (the built-in
    // documents) is held against a merge of it, and must not be merged away.
    if (!verifying) {
        const merged = await holdNamedRecords(client, storage, namedRecordIds(entity.columns
            .filter((c) => c.fieldContract.fieldKind === 'textFieldType')
            .map((c) => input.patch[c.canonicalFieldId])), (read) => asTrustedRuntimeLogin(client, read));
        if (merged !== null) {
            // A line that undoes a stock movement must name the item it moved: the
            // record that stayed is no way out there.
            const undoes = entity.columns.some((c) => c.canonicalFieldId.endsWith('_reversal_of_movement_id') &&
                !!input.patch[c.canonicalFieldId]);
            const company = undoes ? writerCompany(entity, input) : null;
            throw failure('MODULE_NAMED_RECORD_MERGED', undoes
                ? itemMergedSentence(!company || (await stockInBooks(client, company)))
                : NAMED_RECORD_MERGED, merged);
        }
    }
    if (kind === 'restoreRecordEffect' && !verifying)
        await requireNoMergedStock(client, entity, input.recordId);
    // BOM-3a: a list never contains itself. Every edge write (a line created
    // or restored with its Sub-list set, a Sub-list set later, a list
    // restored) is checked here, in this write's transaction, under the
    // structure type's advisory key, before anything is written.
    await requireAcyclicStructure(client, storage, request.view.projections.operation.payload, {
        effectKind: kind,
        entityId: entity.entityId,
        recordId: input.recordId,
        relations: input.relations,
        linkSet: input.linkSet,
        company: async () => input.editCompany ??
            writerCompany(entity, input) ??
            (entity.legalEntity && kind !== 'createRecordEffect'
                ? await readRecordCompany(client, entity, input.recordId)
                : null),
    }, (code, message) => failure(code, message, request.definition.operationId));
    if (kind === 'setRelationEffect')
        return prepareLinkSet(client, request, storage, entity, input, verifying, authorizedValidationReads, authorizeAggregate);
    const entries = request.definition.inputContract?.quantityEntries;
    let quantityOverflow = null;
    let quantityZoneMismatch = null;
    if (kind === 'restoreRecordEffect')
        await lockLifecycleRecord(client, entity, input.recordId);
    // PARTS-FROM-STOCK: while a slip of the record waits, its lines cannot be
    // written and it cannot move back to its initial state. Decided inside
    // this write's transaction under the record's row lock, before anything
    // is written; a refusal rolls back.
    await requireNothingWaiting(client, storage, request.view.projections.operation.payload, {
        operationId: request.definition.operationId,
        effectKind: kind,
        entityId: entity.entityId,
        recordId: input.recordId,
        relations: input.relations,
        company: async () => input.editCompany ??
            writerCompany(entity, input) ??
            (entity.legalEntity && kind !== 'createRecordEffect'
                ? await readRecordCompany(client, entity, input.recordId)
                : null),
    }, (code, message) => failure(code, message, request.definition.operationId));
    // CUSTOM-RESERVATION-SOURCE-1: a declared hold move holds the record's
    // open lines (or refuses), a release or reopen move releases them, and a
    // line or archive write waits for the hold's release. Same transaction.
    // LINES-MOVE-1: a line that goes to another record changes nothing its hold
    // stands for; the hold goes with it (`holdsFollowLine`).
    const lineMove = activeLineMoving({
        entityId: entity.entityId,
        recordId: input.recordId,
        effectKind: kind,
    });
    const letGo = lineMove
        ? []
        : await applyLineStockHold(client, storage, request.view.projections.operation.payload, {
            operationId: request.definition.operationId,
            effectKind: kind,
            entityId: entity.entityId,
            recordId: input.recordId,
            relations: input.relations,
            company: async () => input.editCompany ??
                writerCompany(entity, input) ??
                (entity.legalEntity && kind !== 'createRecordEffect'
                    ? await readRecordCompany(client, entity, input.recordId)
                    : null),
        }, request.context, (code, message) => failure(code, message, request.definition.operationId));
    // WAITING-STOCK-1: what this move let go is held for the next in line.
    for (const one of letGo)
        await passOn({ client, target: storage, view: request.view, scope: request.context }, one);
    // X5-DOCGEN slice 2 (A7): a billed line with a declared lock cannot be
    // updated or archived while it is on an invoice (or an issued one).
    await requireNotInvoiced(client, storage, request.view.projections.surface.payload, request.view.projections.operation.payload, {
        effectKind: kind,
        entityId: entity.entityId,
        recordId: input.recordId,
    }, (code, message) => failure(code, message, request.definition.operationId));
    let lockedPrior = null;
    // Review N1: what the write submitted before the platform prepared its
    // quantities, re-prepared with a block's values when a block sets one.
    const submitted = input;
    if (entries?.length) {
        lockedPrior =
            kind === 'createRecordEffect'
                ? null
                : await loadRawRecord(client, entity, input.recordId, true, [], true, input.editCompany);
        if (kind !== 'createRecordEffect' && !lockedPrior)
            throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
        const company = input.editCompany ??
            input.systemInput?.value ??
            (entity.legalEntity
                ? await readRecordCompany(client, entity, input.recordId)
                : null);
        const patch = await prepareQuantities({
            client,
            storage,
            entity,
            company,
            recordId: input.recordId,
            relations: input.relations,
            patch: input.patch,
            prior: lockedPrior?.values ?? null,
            restore: kind === 'restoreRecordEffect',
            grant,
            refuse: failure,
        }, entries, (id) => request.definition.inputContract?.fields.find((f) => f.fieldId === id)
            ?.bounds);
        const derived = await deriveStoredDecimals(client, storage, entity, request.definition, request.view, { ...input, patch }, lockedPrior, new Set(), 
        // CALCULATIONS-JOINT-1 (M6): this is the second derive of a header's
        // re-derive of its line and of a totals refresh. A value the first one
        // computed stays the working value (never the stored one it replaces),
        // and a totals refresh stays one.
        { keepPatched: true, totalsOnly: input.totalsOnly === true });
        input = derived.input;
        quantityOverflow = derived.overflow;
        quantityZoneMismatch = derived.zoneMismatch;
    }
    // SANDBOXED-LOGIC-2 (review S1): approved logic blocks, here and only
    // here, so every writer runs them and every check below sees their values.
    const logic = await applyLogicBlocksToWrite(client, request, storage, entity, input, verifying, lockedPrior);
    input = logic.input;
    lockedPrior = logic.prior;
    let classifications = logic.classifications;
    if (kind === 'transitionStateEffect' ||
        (kind === 'updateRecordEffect' && request.view.formerStarts)) {
        const evidence = await evidenceOfMoved(client, request, entity, input, lockedPrior);
        const ids = Object.keys(evidence);
        if (ids.length) {
            input = { ...input, patch: { ...input.patch, ...evidence } };
            classifications = new Map([
                ...classifications,
                ...ids.map((id) => [id, 'INTERNAL']),
            ]);
        }
    }
    // Review N1 (orchestrator ruling): the platform's own derivations that
    // read a field a block set run again, once, before any check below.
    if (logic.setFieldIds.length) {
        const blockValues = Object.fromEntries(logic.setFieldIds.map((id) => [id, input.patch[id]]));
        const own = entries?.filter((entry) => entry.entityId === entity.entityId);
        if (own?.some((entry) => [
            entry.enteredFieldId,
            entry.enteredCodeId,
            entry.fieldId,
            // CALCULATIONS-JOINT-1: the price per entered unit, from which the
            // stock cost (and nothing else) is converted.
            ...(entry.price ? [entry.price.enteredFieldId] : []),
        ].some((id) => logic.setFieldIds.includes(id)))) {
            // A block set an entered quantity, its unit, its price or the base
            // quantity: the
            // quantity entry is prepared again from what was submitted plus the
            // block's values (its own completeness rules apply), then every
            // formula is derived from that, as on any write.
            // Fourth review: a block that changes the entered amount and gives
            // the unit the row already stores sets only the amount (a stored
            // value is not part of the change), so the entry is prepared as the
            // whole pair: the half the write leaves alone is the stored one. It
            // is taken out again afterwards (no change, no audit, no lock).
            const paired = {
                ...submitted.patch,
                ...blockValues,
            };
            const completed = [];
            for (const entry of lockedPrior ? (own ?? []) : [])
                for (const [id, other] of [
                    [entry.enteredFieldId, entry.enteredCodeId],
                    [entry.enteredCodeId, entry.enteredFieldId],
                ])
                    if (logic.setFieldIds.includes(other) && !Object.hasOwn(paired, id)) {
                        paired[id] = lockedPrior.values[id] ?? null;
                        completed.push(id);
                    }
            const prepared = await prepareQuantities({
                client,
                storage,
                entity,
                company: input.editCompany ??
                    input.systemInput?.value ??
                    (entity.legalEntity
                        ? await readRecordCompany(client, entity, input.recordId)
                        : null),
                recordId: input.recordId,
                relations: input.relations,
                patch: paired,
                prior: lockedPrior?.values ?? null,
                restore: false,
                grant,
                refuse: failure,
            }, entries, (id) => request.definition.inputContract?.fields.find((f) => f.fieldId === id)
                ?.bounds);
            const patch = Object.fromEntries(Object.entries(prepared).filter(([id]) => !completed.includes(id)));
            // Review L-A: the values this write already derived (a header's
            // re-derive of its line carries them) stay the working values of the
            // formulas whose own operands did not change, so a formula reading one
            // and the block's quantity is computed from the new value.
            const derived = await deriveStoredDecimals(client, storage, entity, request.definition, request.view, { ...input, patch: { ...patch, ...blockValues } }, lockedPrior, new Set(), { keepPatched: true, totalsOnly: input.totalsOnly === true });
            input = derived.input;
            quantityOverflow = derived.overflow;
            quantityZoneMismatch = derived.zoneMismatch;
        }
        else if (request.definition.effect.kind !== 'setRelationEffect' &&
            request.definition.effect.kind !== 'archiveRecordEffect' &&
            request.definition.effect.kind !== 'restoreRecordEffect') {
            const rederived = await rederiveAfterLogicBlocks(client, storage, entity, request.definition, request.view, logic.operations, input, lockedPrior, logic.setFieldIds);
            input = rederived.input;
            quantityOverflow ??= rederived.overflow;
            quantityZoneMismatch ??= rederived.zoneMismatch;
            if (rederived.classifications.size)
                classifications = new Map([
                    ...classifications,
                    ...rederived.classifications,
                ]);
        }
    }
    const formula = request.view.projections.formulaRule;
    const bindings = validationBindingsFor(request, input);
    const guards = kind === 'transitionStateEffect'
        ? bindings.filter((binding) => binding.rule.boundOperationIds.includes(request.definition.operationId))
        : [];
    const pinnedBusinessDate = formula && verifying && bindings.length > 0
        ? formulaVerificationBusinessDate(formula.payload)
        : null;
    if (kind === 'createRecordEffect') {
        // Candidate image. A create that would forge a terminal state must refuse
        // on the record it is about to write, not on one that does not exist yet.
        requirePrecondition(request.definition.precondition, input.patch, 'candidate');
        await requireHistoryWriteInvariants(writeInvariants, client, entity, input.recordId, null, input.patch);
        if (bindings.length)
            await requireFormulaValidation(client, request, storage, entity, input, bindings, pinnedBusinessDate, authorizedValidationReads, undefined, authorizeAggregate);
        refuseDerivedOverflow(quantityOverflow, quantityZoneMismatch);
        // POSTED-FREEZE-1: a line created under a posted or issued document.
        await refuseFrozenValueWrite(client, request, storage, entity, input, null);
        return {
            changes: createChanges(request.definition.inputContract, input, classifications),
            expectedRevision: null,
            input,
            projectedRevision: 1,
            recordId: input.recordId,
        };
    }
    const prior = lockedPrior ??
        (await loadRawRecord(client, entity, input.recordId, true, [], 
        // HIRE-RIGHT-1: a date that is also a booking's is judged under the
        // record's own row lock, which a Hold and a hand-over take too: also
        // when it is cleared, and by a move that writes it.
        bindings.length > 0 ||
            givesABookingItsHours(request.view, entity.entityId, input.patch), input.editCompany));
    if (!prior) {
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    }
    if (kind === 'archiveRecordEffect') {
        // HIRE-RIGHT-1: read first, since the refusal ends the transaction.
        const own = verifying
            ? []
            : await recordHours(client, entity.entityId, input.recordId, null);
        await client
            .query('SELECT north_star_internal.require_record_archivable($1,$2)', [
            entity.entityId,
            input.recordId,
        ])
            .catch((error) => {
            // KIND-COUNT-1: a kind and its things belong together until they are parted.
            const ofKind = error instanceof Error &&
                {
                    'booking.kindHasThings': 'Things are still counted under this one. Take them out on its page first, then archive it. Nothing was changed.',
                    'stockFinish.stillWaits': 'Some of its cost waits on an account while it is being made. Take that back on its page first, then archive it. Nothing was changed.',
                    'booking.classMemberActive': 'This one is still counted under its kind. Take it out on the page of the kind first, then archive it. Nothing was changed.',
                }[error.message];
            if (ofKind)
                throw failure('MODULE_ARCHIVE_BOOKED', ofKind, entity.entityId);
            if (!(error instanceof Error) ||
                error.message !== 'booking.activeAllocation')
                throw error;
            throw failure('MODULE_ARCHIVE_BOOKED', `${own.some(({ state }) => state === 'inUse')
                ? 'What this record booked is still out. Return it first.'
                : own.length
                    ? 'This record still has a booking. Cancel the booking first, then archive the record.'
                    : 'This record is booked, or it is out on a booking. Cancel or return that booking first.'} Nothing was changed.`, entity.entityId);
        });
    }
    if (prior.revision !== input.expectedRevision) {
        throw failure('MODULE_REVISION_CONFLICT', 'module record revision does not match expectedRevision');
    }
    // X30-APPROVAL-BLOCK: a move that declares approval runs only with a
    // decision on the current revision image, consumed in this transaction,
    // BEFORE the move's own precondition, so release verification can witness
    // the refusal on any fresh record (X5: there is no verification skip). The
    // owner read and the prior read above hold the header row; lines are read
    // under it without a lock (X4). Every writer of a generic move reaches this
    // branch: UI, agent, workflow and import effects all enter through the
    // operation gateway.
    if (kind === 'transitionStateEffect' &&
        request.definition.effect.kind === 'transitionStateEffect' &&
        request.definition.effect.approval &&
        !rehearsedForApproval(request.definition) &&
        !(await consumeMoveApproval(client, storage, entity, {
            view: request.view,
            definition: request.definition,
            input: request.input,
            resolvedDateTimes: moveDateTimeArguments(entity, input.patch),
            amountNow: () => readApprovalAmount(client, storage, request.view, request.definition, input.recordId, input.editCompany ?? null, true),
            asksEverybody: verifying,
        }, input.recordId, input.editCompany)))
        throw failure(MOVE_APPROVAL_REQUIRED, 'This action needs an approval of the current version of the record.', request.definition.operationId);
    // X30-APPROVAL-BLOCK (X6): a change under approval in one of its header
    // states runs only as the application of its one staged, decided change.
    // POSTED-FREEZE-1 (ruling 3, review F1): a totals refresh is the platform
    // keeping a stored total current after a line write the line's own guard
    // (and its own approval) already admitted, not a person's edit of the
    // header: it obeys neither the header's edit state nor its change
    // approval. It obeys the freeze (`refuseFrozenValueWrite` below).
    const refresh = input.totalsOnly === true;
    if (!refresh &&
        kind === 'updateRecordEffect' &&
        'changeApproval' in request.definition &&
        request.definition.changeApproval) {
        const gate = await gateChangeApproval(client, storage, entity, {
            view: request.view,
            definition: request.definition,
            input: request.input,
            resolvedDateTimes: moveDateTimeArguments(entity, input.patch),
        }, input.recordId, input.editCompany ?? null);
        if (gate.outcome !== 'direct' && gate.outcome !== 'applied')
            throw failure(CHANGE_APPROVAL_CODES[gate.outcome], CHANGE_APPROVAL_MESSAGES[gate.outcome], request.definition.operationId);
        // In the declared header states the decided change IS the edit
        // authority: the header's editable-state guard yields to it (X9's
        // released-state authority, in its general form), for this write only.
        if (gate.outcome === 'applied')
            appliedChangeHeaders.set(request, request.definition.changeApproval.header.entityId);
    }
    // Prior image, for every effect that consumes an existing record. This is
    // what stops a mutation of already-terminal evidence.
    if (!refresh)
        requirePrecondition(request.definition.precondition, prior.values, 'prior');
    // POSTED-FREEZE-1 (ruling 1): every route reaches this point after its
    // own values are final (a calculation's included), before anything is
    // written.
    await refuseFrozenValueWrite(client, request, storage, entity, input, prior);
    if (kind === 'restoreRecordEffect' && prior.archivedAt !== null) {
        await assertRestorableLineFill(client, storage, entity, input.recordId);
        // X5-DOCGEN-3 (I1, fix round finding 7): a raised record takes its line
        // back on restore, refused while the line has a live re-raise.
        const raised = await client.query('SELECT north_star_internal.docgen_restore_raised($1,$2) AS restored', [entity.entityId, input.recordId]);
        if (raised.rows[0]?.restored !== true)
            throw failure('MODULE_OPERATION_PRECONDITION_REFUSED', 'This record was raised again from the same source line; archive the one raised since before restoring it.', input.recordId);
        // INTERCO-BILL-1: nor beside the bill that replaced it.
        const back = await client.query('SELECT north_star_internal.intercompany_bill_back($1,$2) AS back', [entity.entityId, input.recordId]);
        if (back.rows[0]?.back !== true)
            throw failure('MODULE_OPERATION_PRECONDITION_REFUSED', 'Another bill was made in its place since, so it cannot come back.', input.recordId);
    }
    // X3: a transition guard reads the STORED row, locked FOR UPDATE above
    // (bindings present), and its links in the row's own company, inside this
    // move's transaction and before the UPDATE; a refusal writes nothing.
    if (guards.length)
        await requireFormulaValidation(client, request, storage, entity, { ...input, patch: {} }, guards, pinnedBusinessDate, authorizedValidationReads, prior, undefined, undefined, true);
    const writesArguments = kind === 'transitionStateEffect' && Object.keys(input.patch).length > 0;
    if (kind === 'updateRecordEffect' && !refresh) {
        // Projected image, a SEPARATE obligation. Without it an update could move
        // a record INTO the guarded state -- the prior image passes, and the row
        // lands terminal by press rather than by the sanctioned writer.
        requirePrecondition(request.definition.precondition, { ...prior.values, ...input.patch }, 'projected');
    }
    if (kind === 'updateRecordEffect' || writesArguments) {
        requireStateWriteInvariants(writeInvariants, entity, prior.values, input.patch);
        await requireHistoryWriteInvariants(writeInvariants, client, entity, input.recordId, prior.values, input.patch);
        const rules = kind === 'updateRecordEffect'
            ? bindings
            : bindings.filter((binding) => !guards.includes(binding));
        if (rules.length)
            await requireFormulaValidation(client, request, storage, entity, input, rules, pinnedBusinessDate, authorizedValidationReads, prior, authorizeAggregate);
        if (entity.periodLock)
            requirePeriodLockDirection(entity, request.definition.operationId, prior.values, input.patch);
        if (!verifying) {
            const booked = await bookedDateRefusal(client, request.view, entity.entityId, input.recordId, prior.values, input.patch, (fieldId) => frozenFieldLabel(storage, fieldId));
            if (booked)
                throw failure('MODULE_BOOKED_DATE_KEPT', booked.sentence, booked.fieldId);
        }
    }
    if (kind === 'transitionStateEffect') {
        const catalog = request.view.projections.operation.payload;
        // HOLD-WRITERS-1 (review M2, owner ruling 2): a hold move may not set
        // a value its lines' quantities read; the hold reads the lines first.
        if (lineStockHoldMoveFeedsLines(catalog, {
            operationId: request.definition.operationId,
            entityId: entity.entityId,
        }, input.patch, prior.values))
            throw failure(LINE_STOCK_HOLD_REFUSED, LINE_STOCK_HOLD_MOVE_FEEDS_LINES, request.definition.operationId);
        // HOLD-WRITERS-1 (review M3): a line's own move that writes what the
        // stock binding holds by (its arguments, a calculation's values and the
        // formulas reading them, all in this patch) is a line edit to the hold:
        // a waiting slip and a live hold refuse it with the line edit's words.
        if (lineStockLineFieldsWritten(catalog, entity.entityId, input.patch)) {
            const write = {
                operationId: request.definition.operationId,
                effectKind: 'updateRecordEffect',
                entityId: entity.entityId,
                recordId: input.recordId,
                relations: input.relations,
                company: async () => input.editCompany ??
                    (entity.legalEntity
                        ? await readRecordCompany(client, entity, input.recordId)
                        : null),
            };
            const refuse = (code, message) => failure(code, message, request.definition.operationId);
            await requireNothingWaiting(client, storage, catalog, write, refuse);
            await applyLineStockHold(client, storage, catalog, write, request.context, refuse);
        }
    }
    refuseDerivedOverflow(quantityOverflow, quantityZoneMismatch);
    const changes = kind === 'updateRecordEffect'
        ? [
            ...(lineMove && !Object.keys(input.patch).length
                ? []
                : updateChanges(request.definition.inputContract, prior, input.patch, classifications)),
            ...(lineMove
                ? [
                    Object.freeze({
                        classification: 'INTERNAL',
                        fieldId: auditFieldId(lineMove.relationId),
                        newState: valueState(lineMove.to),
                        oldState: valueState(lineMove.from),
                    }),
                ]
                : []),
        ]
        : // A transition's change document records the state move, not an
            // archive flip. The old and new states are both compiled, so the
            // document cannot disagree with what the UPDATE pinned.
            kind === 'transitionStateEffect' &&
                request.definition.effect.kind === 'transitionStateEffect'
                ? [
                    ...(Object.keys(input.patch).length
                        ? updateChanges(request.definition.inputContract, prior, input.patch, classifications)
                        : []),
                    Object.freeze({
                        classification: 'INTERNAL',
                        fieldId: auditFieldId(request.definition.effect.stateFieldId),
                        newState: valueState(request.definition.effect.toStateId),
                        oldState: valueState(request.definition.effect.fromStateId),
                    }),
                ]
                : [
                    Object.freeze({
                        classification: 'INTERNAL',
                        fieldId: 'archiveStatus',
                        newState: valueState(kind === 'archiveRecordEffect'),
                        oldState: valueState(kind !== 'archiveRecordEffect'),
                    }),
                    ...(merge
                        ? [
                            Object.freeze({
                                classification: 'INTERNAL',
                                fieldId: MERGED_INTO,
                                newState: valueState(merge.into),
                                oldState: valueState(null),
                            }),
                        ]
                        : []),
                    ...(merge?.stockTransactionId
                        ? [
                            Object.freeze({
                                classification: 'INTERNAL',
                                fieldId: MERGED_STOCK,
                                newState: valueState(merge.stockTransactionId),
                                oldState: valueState(null),
                            }),
                        ]
                        : []),
                ];
    // Releases already exercised before this rule may have archived empty
    // strings. Clear them in the same statement that makes the row live.
    const restored = kind === 'restoreRecordEffect' && prior.archivedAt !== null
        ? emptyScopedUniqueTextPatch(entity.columns.map((column) => column.fieldContract), prior.values, request.view.projections.surface.payload)
        : {};
    return {
        changes: [
            ...changes,
            ...Object.keys(restored)
                .sort()
                .map((fieldId) => ({
                classification: 'INTERNAL',
                fieldId: auditFieldId(fieldId),
                newState: valueState(null),
                oldState: valueState(''),
            })),
        ],
        expectedRevision: input.expectedRevision,
        input: kind === 'restoreRecordEffect' ? { ...input, patch: restored } : input,
        projectedRevision: prior.revision + 1,
        recordId: input.recordId,
    };
}
/**
 * ROLE-LINE-1: every field a rule of this write may read through a link. The
 * reads are asked for before an approved calculation of the record runs, and
 * what it sets can bring in one more rule of the record type's edit.
 */
function rulePathsOf(request, input) {
    const { formulaRule, operation } = request.view.projections;
    const { effect, operationId } = request.definition;
    const edits = new Set([operationId]);
    if (formulaRule && effect.kind === 'transitionStateEffect')
        for (const op of parsePinnedOperationCatalog(operation.payload))
            if (op.lifecycle === 'active' &&
                op.effect.kind === 'updateRecordEffect' &&
                op.effect.entity.targetId === effect.entity.targetId)
                edits.add(op.operationId);
    const paths = new Map();
    for (const binding of [
        ...validationBindingsFor(request, input),
        ...(formulaRule
            ? parseFormulaValidationBindings(formulaRule.payload).filter(({ rule }) => rule.boundOperationIds.some((id) => edits.has(id)))
            : []),
    ])
        for (const path of binding.paths ?? [])
            paths.set(`${path.relationId} ${ruleField(path)}`, path);
    return [...paths.values()];
}
function validationBindingsFor(request, input) {
    const projection = request.view.projections.formulaRule;
    if (!projection)
        return [];
    const { effect, operationId } = request.definition;
    if (effect.kind === 'setRelationEffect')
        return linkSetBindings(request, effect.relationId ?? '');
    // Declared move arguments write the same fields as a header update. Include
    // the target's update rules when authorizing related reads and evaluating the candidate.
    const updateIds = new Set();
    if (effect.kind === 'transitionStateEffect' &&
        Object.keys(input.patch).length) {
        for (const op of parsePinnedOperationCatalog(request.view.projections.operation.payload))
            if (op.lifecycle === 'active' &&
                op.effect.kind === 'updateRecordEffect' &&
                op.effect.entity.targetId === effect.entity.targetId)
                updateIds.add(op.operationId);
    }
    return parseFormulaValidationBindings(projection.payload).filter((binding) => {
        const direct = binding.rule.boundOperationIds.includes(operationId);
        if (direct && effect.kind !== 'updateRecordEffect')
            return true;
        return ((direct ||
            binding.rule.boundOperationIds.some((id) => updateIds.has(id))) &&
            (Object.keys(binding.watchedFields).some((field) => Object.hasOwn(input.patch, field)) ||
                (binding.watchedRelationIds ?? []).some((id) => Object.hasOwn(input.relations, id) ||
                    Object.hasOwn(input.startedLinks ?? {}, id))));
    });
}
async function requireFormulaValidation(client, request, storage, entity, input, bindings, pinnedBusinessDate, authorizedValidationReads, prior, authorizeAggregate, 
// B2: a create evaluated again over its inserted lines reads its totals
// from this stored row, while every other operand stays the create's own.
aggregateRecord, transitionGuard = false) {
    // X3 A1: every binding decided on a move is TRUE-only, whatever an older
    // payload says (the compiler emits the policy; the runtime enforces it).
    if (transitionGuard)
        bindings = bindings.map((binding) => ({
            ...binding,
            resultPolicy: 'trueOnly',
        }));
    const watched = new Map(bindings.flatMap(({ watchedFields }) => Object.entries(watchedFields)));
    const columns = entity.columns.filter(({ canonicalFieldId }) => watched.has(canonicalFieldId));
    const dateColumns = columns.filter(({ canonicalFieldId }) => watched.get(canonicalFieldId)?.kind === 'date');
    let priorDates = {};
    if (prior && dateColumns.length) {
        // Cast calendar dates in PostgreSQL. The driver's local Date conversion
        // would let the host time zone change the day on the locked record.
        const values = [prior.recordId];
        const dates = await client.query(`SELECT ${dateColumns.map(({ physicalName }) => `to_char(${quoted(physicalName)}, 'YYYY-MM-DD') AS ${quoted(physicalName)}`).join(', ')}
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE ${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, input.editCompany, values)}`, values);
        priorDates = dates.rows[0] ?? {};
    }
    const inputValue = (fieldId, value) => watched.get(fieldId)?.kind === 'integer' &&
        typeof value === 'number' &&
        Number.isSafeInteger(value)
        ? String(value)
        : value;
    const previousValues = prior
        ? Object.fromEntries(columns.map(({ canonicalFieldId, physicalName }) => [
            canonicalFieldId,
            inputValue(canonicalFieldId, Object.hasOwn(priorDates, physicalName)
                ? priorDates[physicalName]
                : prior.values[canonicalFieldId]),
        ]))
        : undefined;
    const values = Object.fromEntries(columns.map(({ canonicalFieldId, defaultSemantics, defaultValue }) => {
        const declared = defaultSemantics === 'declaredDefault' ? defaultValue : null;
        const value = Object.hasOwn(input.patch, canonicalFieldId)
            ? input.patch[canonicalFieldId]
            : previousValues
                ? previousValues[canonicalFieldId]
                : isRecord(declared)
                    ? declared.value
                    : declared;
        return [canonicalFieldId, inputValue(canonicalFieldId, value)];
    }));
    const businessDate = bindings.some(({ contextDependencies }) => contextDependencies.includes(BUSINESS_DATE_FIELD_ID))
        ? (pinnedBusinessDate ??
            (await client.query(`SELECT to_char(north_star_internal.inventory_business_period($1, transaction_timestamp()), 'YYYY-MM-DD') AS business_date`, [request.context.tenantId])).rows[0]?.business_date ??
            null)
        : null;
    // X3 A9, SIGNED-MOVE-1: governed file or signature evidence, read for the stored (locked) record in
    // its own company scope; a staged upload or another record's file never
    // counts. Only a guard on a stored row reads it.
    const evidence = {};
    const evidenceFields = bindings.flatMap((binding) => binding.evidence ?? []);
    if (transitionGuard && prior && evidenceFields.length) {
        const scope = entity.legalEntity
            ? await readRecordCompany(client, entity, prior.recordId, {
                pinnedCompany: input.editCompany,
            })
            : 'shared';
        for (const item of evidenceFields) {
            if (Object.hasOwn(evidence, item.fieldId))
                continue;
            const present = 'kind' in item
                ? await client.query('SELECT north_star_internal.transition_guard_signature($1,$2,$3,$4) AS present', [entity.entityId, scope, prior.recordId, item.fieldId])
                : await client.query('SELECT north_star_internal.transition_guard_evidence($1,$2,$3,$4,$5::jsonb) AS present', [
                    entity.entityId,
                    scope,
                    prior.recordId,
                    item.fieldId,
                    JSON.stringify(item.definition),
                ]);
            evidence[item.fieldId] = present.rows[0]?.present === true;
        }
    }
    // The selected header rules apply to the write through the move as well.
    const applicable = bindings.map((binding) => binding.rule.boundOperationIds.includes(request.definition.operationId)
        ? binding
        : {
            ...binding,
            rule: {
                ...binding.rule,
                boundOperationIds: [
                    ...binding.rule.boundOperationIds,
                    request.definition.operationId,
                ],
            },
        });
    const { unseen, ...linked } = await loadFormulaPaths(client, storage, entity, input, bindings, authorizedValidationReads, keptAfterArchive(request.view.projections.operation.payload), prior);
    const first = observeValidationRefusals(applicable, {
        operationId: request.definition.operationId,
        businessDate,
        values,
        evidence,
        ...linked,
        // X3: a guard is decided on the stored row every time, never skipped as
        // "nothing watched changed".
        ...(previousValues && !transitionGuard
            ? { previousValues, updatedFieldIds: Object.keys(input.patch) }
            : {}),
        aggregateValues: await loadValidationAggregates(client, storage, entity, input, bindings, authorizeAggregate, prior ?? aggregateRecord),
    })[0];
    if (first) {
        // CROSS-RECORD-RULES S1 (note §2.5): a guard guardMove wrote names the
        // blocking record, only to a person who may read it (A8); otherwise the
        // sentence names no record and no count. The code stays one (X3).
        const named = transitionGuard && prior
            ? await guardMoveRefusal(client, request, storage, entity, input, bindings.find(({ rule }) => rule.ruleId === first.ruleId), prior, authorizedValidationReads)
            : null;
        // ROLE-LINE-1: what this person may not see is no fault of what they typed.
        // A move that waits for a record of one company keeps the owner's words (X3).
        const kept = first.code === 'MODULE_VALIDATION_OPERAND_UNREADABLE'
            ? bindings
                .find(({ rule }) => rule.ruleId === first.ruleId)
                ?.paths?.find((path) => unseen.has(ruleField(path)) &&
                !(transitionGuard &&
                    legalEntityReadScopeRequirement(requiredEntity(storage, path.targetEntityId))))
            : undefined;
        const notSeen = kept &&
            (authorizedValidationReads.has(RULE_READS_UNSURE)
                ? RULE_READ_UNSURE
                : ruleReadNotSeen(frozenFieldLabel(storage, kept.fieldId), linkLabel(request.view, entity.entityId, kept.relationId)));
        throw failure(
        // X3: false, unknown, unreadable and malformed all refuse the move
        // with one code, so an unreadable linked operand never passes and the
        // refusal tells nothing about another company's row.
        transitionGuard ? 'MODULE_TRANSITION_GUARD_REFUSED' : first.code, named?.message ?? notSeen ?? first.message, first.ruleId, {
            fieldAnchors: JSON.stringify(first.fieldAnchors),
            ...(notSeen ? { [RULE_READ_REFUSED]: 'true' } : {}),
            ...(named?.blocking
                ? { blocking: JSON.stringify(named.blocking) }
                : {}),
        });
    }
}
/**
 * CROSS-RECORD-RULES S1 (note §2.5, A8, A9): the refusal sentence of a guard
 * guardMove wrote. The blocking record is read only when the person may read
 * it: the target's get is authorized for them in the row's company (the same
 * decision the guard's own read used), and readability is part of the naming
 * query itself (company, archive), never a filter on its result. Anything
 * else (no grant, other company, archived, dangling, empty link) gives the
 * sentence that names no record and no count. Null keeps the rule's message.
 */
async function guardMoveRefusal(client, request, storage, source, input, binding, prior, authorizedQueries) {
    const shape = binding ? linkedInGuardShape(binding.rule) : null;
    if (!binding || !shape)
        return null;
    const path = (binding.paths ?? []).find((candidate) => candidate.relationId === shape.relationId &&
        candidate.fieldId === shape.fieldId);
    const relation = storage.relations.find((r) => r.relationId === shape.relationId && r.sourceEntityId === source.entityId);
    if (!path || !relation)
        return null;
    const target = requiredEntity(storage, relation.targetEntityId);
    const definition = storage.guardLabels;
    if (!definition)
        return null;
    const rows = (name) => definition[name];
    const ref = (value) => isRecord(value) ? String(value.targetId) : '';
    const typeLabel = (entityId) => String(rows('entities').find((e) => e.entityId === entityId)?.label ?? '');
    const machineOf = (entityId) => rows('stateMachines').find((m) => m.lifecycle !== 'retired' && ref(m.entity) === entityId);
    const ownMachine = machineOf(source.entityId);
    const targetMachine = machineOf(target.entityId);
    if (!ownMachine || !targetMachine)
        return null;
    const transitionLabel = (operationId) => {
        const operation = rows('operations').find((o) => o.operationId === operationId);
        const effect = operation?.effect;
        const transition = (ownMachine.transitions ?? []).find((t) => isRecord(effect) && t.transitionId === ref(effect.transition));
        return transition ? String(transition.label) : null;
    };
    const stateLabel = (stateId) => String((targetMachine.states ?? []).find((state) => state.stateId === stateId)?.label ?? '');
    const action = transitionLabel(request.definition.operationId);
    const ownType = typeLabel(source.entityId);
    const targetType = typeLabel(target.entityId);
    const wanted = shape.stateIds.map(stateLabel);
    if (!action || !ownType || !targetType || wanted.some((label) => !label))
        return null;
    // The owner's sentence replaces the default; the default is the one apply
    // wrote for any action bound to the rule (the name may differ by alias).
    const isDefault = binding.rule.boundOperationIds.some((operationId) => {
        const label = transitionLabel(operationId);
        return (label !== null &&
            binding.rule.message ===
                guardMoveDefaultMessage(ownType, label, targetType, wanted));
    });
    const titleColumn = (entity, readQueryId) => listTitleColumn(definition, entity, readQueryId);
    const ownTitleColumn = titleColumn(source);
    const ownTitle = ownTitleColumn
        ? ((await client.query(`SELECT ${quoted(ownTitleColumn.physicalName)}::text AS title
             FROM north_star_module.${quoted(source.physicalTableName)}
            WHERE ${quoted(source.recordIdentity.column)} = $1`, [prior.recordId])).rows[0]?.title ?? '')
        : '';
    const subject = ownTitle.trim() || ownType;
    const verb = actionInWords(action);
    const unnamed = {
        message: isDefault
            ? `${subject} cannot ${verb} yet: it needs the linked ${targetType} to be ${stagesInWords(wanted)}.`
            : binding.rule.message,
    };
    // A8: the person's grant on the target's get (the guard's own decision).
    if (!authorizedQueries.has(path.readQueryId))
        return unnamed;
    const stateColumn = target.columns.find((column) => column.canonicalFieldId === shape.fieldId);
    if (!stateColumn)
        return unnamed;
    // G16: a company-owned target is read in the source record's company,
    // over a link whose foreign key carries the company; otherwise unnamed.
    const targetScope = legalEntityReadScopeRequirement(target);
    const values = [prior.recordId];
    let company = null;
    if (targetScope) {
        if (!source.legalEntity ||
            !relation.foreignKey.sourceColumns.includes(targetScope.column) ||
            !relation.foreignKey.targetColumns.includes(targetScope.column))
            return unnamed;
        company = await readRecordCompany(client, source, prior.recordId, {
            pinnedCompany: input.editCompany,
        });
    }
    // C-a2: the naming read's own company predicate (the record's company).
    const guardNamingCompanyTest = '=';
    const sameCompany = targetScope
        ? ` AND (${qualified('t', targetScope.column)} ${guardNamingCompanyTest} $${String(values.push(company))}::uuid)`
        : '';
    const blocker = await client.query(`SELECT ${qualified('t', target.recordIdentity.column)}::text AS id,
            ${qualified('t', stateColumn.physicalName)}::text AS state
       FROM north_star_module.${quoted(target.physicalTableName)} AS t
      WHERE ${qualified('t', target.recordIdentity.column)} = (
              SELECT ${qualified('s', relation.relationColumn.physicalName)}
                FROM north_star_module.${quoted(source.physicalTableName)} AS s
               WHERE ${qualified('s', source.recordIdentity.column)} = $1)
        AND ${qualified('t', target.archive.archivedAtColumn)} IS NULL${sameCompany}
      LIMIT 2`, values);
    const row = blocker.rows[0];
    if (!row || shape.stateIds.includes(row.state))
        return unnamed;
    const title = await recordNames(client, storage, new Map([[target.entityId, path.readQueryId]]), authorizedQueries, company).title(target.entityId, row.id);
    if (!title)
        return unnamed;
    const stage = stateLabel(row.state);
    if (!stage)
        return unnamed;
    return {
        message: isDefault
            ? `${subject} cannot ${verb} yet: ${targetType} ${title} is ${stage}, not ${stagesInWords(wanted)}.`
            : `${binding.rule.message} (${targetType} ${title} is ${stage}.)`,
        blocking: { title, stage, more: false },
    };
}
/**
 * A record's title is its list's title column, a text field its get selects
 * (A8: never a field the reader's get does not show).
 */
function listTitleColumn(definition, entity, readQueryId) {
    const rows = (name) => definition[name];
    const ref = (value) => isRecord(value) ? String(value.targetId) : '';
    // READ-RIGHT-1: with none named, the type's own read, never another of its.
    const getQuery = readQueryId
        ? rows('queries').find((q) => q.queryId === readQueryId && ref(q.sourceEntity) === entity.entityId)
        : recordReadQuery(definition, entity.entityId);
    const selected = new Set((getQuery?.selections ?? []).map((s) => ref(s.field)));
    const listed = rows('surfaces').flatMap((surface) => {
        const list = surface.list;
        const query = rows('queries').find((q) => q.queryId === ref(surface.dataSource));
        return surface.lifecycle !== 'retired' &&
            isRecord(list) &&
            Array.isArray(list.columns) &&
            query &&
            ref(query.sourceEntity) === entity.entityId
            ? list.columns.flatMap((column) => column.role === 'title' ? [String(column.field)] : [])
            : [];
    });
    const fieldId = listed.find((id) => selected.has(id));
    return entity.columns.find((column) => column.canonicalFieldId === fieldId &&
        column.fieldContract.fieldKind === 'textFieldType');
}
/**
 * G13 fix round (B2): a create that inserts lines in the same write (a
 * record template's members, the lines entered with it) evaluates the rules
 * that read its totals AGAIN once every line is inserted, before commit, so
 * a rule never passes on the no-children value of a record that has lines.
 */
async function requireCreatedTotalsValidation(client, request, storage, entity, input, verifying, authorizedValidationReads, authorizeAggregate) {
    const bindings = validationBindingsFor(request, input).filter((binding) => binding.aggregates?.length);
    if (!bindings.length)
        return;
    const formula = request.view.projections.formulaRule;
    const record = await loadRawRecord(client, entity, input.recordId, false, [], true);
    if (!record)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    await requireFormulaValidation(client, request, storage, entity, input, bindings, formula && verifying
        ? formulaVerificationBusinessDate(formula.payload)
        : null, authorizedValidationReads, undefined, authorizeAggregate, record);
}
/**
 * G13: each total a rule reads, computed in the write. A create has no
 * children yet, so a count or sum is zero and a min or max absent (absent
 * too when a window end is absent). An update reads the LIVE children of
 * the locked record, in its company, with the window's ends as the write
 * would leave them. A total the writer may not read in the record's company
 * is left out, so the rule refuses as unreadable.
 */
async function loadValidationAggregates(client, storage, entity, input, bindings, authorize, prior) {
    const aggregates = new Map();
    for (const binding of bindings)
        for (const aggregate of binding.aggregates ?? [])
            aggregates.set(aggregate.fieldId, aggregate);
    if (!aggregates.size || !authorize)
        return {};
    const company = !legalEntityReadScopeRequirement(entity)
        ? null
        : prior
            ? await readRecordCompany(client, entity, prior.recordId, {
                pinnedCompany: input.editCompany,
            })
            : typeof input.systemInput?.value === 'string'
                ? input.systemInput.value
                : null;
    const out = {};
    for (const aggregate of aggregates.values()) {
        if (!(await authorize(client, aggregate.readQueryId, aggregate.readPermissionId, company)))
            continue;
        const plan = resolveAggregatePlan(storage, entity, {
            fieldId: aggregate.fieldId,
            lineEntityId: aggregate.childEntityId,
            relationId: aggregate.relationId,
            source: aggregate.source,
            operator: aggregate.operator,
            ...(aggregate.aggregandFieldId !== undefined
                ? { aggregandFieldId: aggregate.aggregandFieldId }
                : {}),
            precision: aggregate.precision,
            scale: aggregate.scale,
            ...(aggregate.filter ? { filter: aggregate.filter } : {}),
            ...(aggregate.window ? { window: aggregate.window } : {}),
        });
        if (!prior) {
            const ends = [plan.window?.from, plan.window?.to].filter((end) => end !== undefined);
            const absentEnd = ends.some((end) => {
                const value = input.patch[end.fieldId];
                return value === null || value === undefined;
            });
            out[aggregate.fieldId] =
                absentEnd ||
                    aggregate.operator === 'min' ||
                    aggregate.operator === 'max'
                    ? null
                    : '0';
            continue;
        }
        const values = [];
        // A window end the write changes is read as the write leaves it.
        const anchorSql = (end) => Object.hasOwn(input.patch, end.fieldId)
            ? `${parameter(values, input.patch[end.fieldId] ?? null)}::date`
            : qualified(ROLLUP_RECORD_ALIAS, end.column);
        const expression = rollupExpression(entity, plan, 0, undefined, values, anchorSql);
        const result = await client.query(`SELECT ${expression}
         FROM north_star_module.${quoted(entity.physicalTableName)} AS ${quoted(ROLLUP_RECORD_ALIAS)}
        WHERE ${qualified(ROLLUP_RECORD_ALIAS, 'tenant_id')} = north_star_internal.trusted_tenant_id()
          AND ${qualified(ROLLUP_RECORD_ALIAS, 'environment_id')} = north_star_internal.trusted_environment_id()
          AND ${qualified(ROLLUP_RECORD_ALIAS, entity.recordIdentity.column)} = ${parameter(values, prior.recordId)}${approvalCompanyPredicate(entity, company, values, `${quoted(ROLLUP_RECORD_ALIAS)}.`)}`, values);
        const row = result.rows[0];
        if (!row)
            throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
        // B5: a malformed child makes the operand malformed, never a count.
        if (row.rollup_total_0 === MALFORMED_AGGREGATE_TEXT) {
            out[aggregate.fieldId] = MALFORMED_AGGREGATE_VALUE;
            continue;
        }
        // A total that does not fit its precision is refused by name.
        out[aggregate.fieldId] =
            withRollupValues(prior, [plan], row).rollupValues?.[aggregate.fieldId] ??
                null;
    }
    return out;
}
async function loadFormulaPaths(client, storage, source, input, bindings, authorizedQueries, staysLinked, prior) {
    const pathsByRelation = new Map();
    for (const path of bindings.flatMap(({ paths }) => paths ?? [])) {
        const priorPaths = pathsByRelation.get(path.relationId) ?? [];
        priorPaths.push(path);
        pathsByRelation.set(path.relationId, priorPaths);
    }
    // FACTS-OF-DATES-1: links asked only whether they are filled in: read from
    // the record itself, so the right to read what they lead to is not asked.
    const asked = new Set(bindings.flatMap(({ linkRelationIds }) => linkRelationIds ?? []));
    /** The fields this person may not read, whatever the link holds. */
    const unseen = new Set();
    if (!pathsByRelation.size && !asked.size)
        return { unseen };
    const relations = storage.relations.filter(({ relationId, sourceEntityId }) => sourceEntityId === source.entityId &&
        (pathsByRelation.has(relationId) || asked.has(relationId)));
    const previousRelationKeys = {};
    const relationKeys = {};
    const pathValues = {};
    for (const relation of relations) {
        const relationId = relation.relationId;
        const sourceValues = [prior?.recordId];
        const stored = prior
            ? (await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)} AS target
             FROM north_star_module.${quoted(source.physicalTableName)}
            WHERE ${quoted(source.recordIdentity.column)} = $1${approvalCompanyPredicate(source, input.editCompany, sourceValues)}`, sourceValues)).rows[0]?.target
            : (input.relations[relationId] ?? null);
        if (stored === undefined)
            continue;
        if (prior)
            previousRelationKeys[relationId] = stored;
        // LINK-SET-LATER S1 (P4): a set is checked against its NEW target, read
        // in the record's own company exactly as the stored one would be.
        const recordId = prior && input.linkSet?.relationId === relationId
            ? input.linkSet.target
            : prior && input.startedLinks?.[relationId]
                ? input.startedLinks[relationId].target
                : stored;
        relationKeys[relationId] = recordId;
        if (!pathsByRelation.has(relationId))
            continue;
        const target = requiredEntity(storage, relation.targetEntityId);
        // G16: RLS fences only the tenant and environment, so a company-owned
        // target is read here in the source record's own company, and only over
        // a link whose foreign key carries the company. Anything else stays
        // unread, which the rule reports as an unreadable operand (fail closed).
        const targetScope = legalEntityReadScopeRequirement(target);
        let company = null;
        if (targetScope) {
            if (!source.legalEntity ||
                !relation.foreignKey.sourceColumns.includes(targetScope.column) ||
                !relation.foreignKey.targetColumns.includes(targetScope.column))
                continue;
            company = prior
                ? await readRecordCompany(client, source, prior.recordId, {
                    pinnedCompany: input.editCompany,
                })
                : typeof input.systemInput?.value === 'string'
                    ? input.systemInput.value
                    : null;
            if (company === null)
                continue;
        }
        // X3 A5: authority is decided BEFORE absence. An empty link reads as
        // absent only when every operand through it is readable; otherwise it
        // is unreadable exactly as a populated unreadable link, so an empty link
        // tells a denied writer nothing.
        const relationPaths = pathsByRelation.get(relationId) ?? [];
        for (const path of relationPaths)
            if (!mayReadForRule(authorizedQueries, path))
                unseen.add(ruleField(path));
        if (relationPaths.some((path) => path.targetEntityId !== target.entityId ||
            unseen.has(ruleField(path)) ||
            !target.columns.some(({ canonicalFieldId }) => canonicalFieldId === path.fieldId)))
            continue;
        if (recordId === null) {
            pathValues[relationId] = null;
            continue;
        }
        const selected = new Map();
        for (const path of pathsByRelation.get(relationId) ?? []) {
            if (path.targetEntityId !== target.entityId ||
                unseen.has(ruleField(path)))
                continue;
            const column = target.columns.find(({ canonicalFieldId }) => canonicalFieldId === path.fieldId);
            if (!column)
                continue;
            const physical = quoted(column.physicalName);
            const value = path.fieldType.kind === 'date'
                ? `to_char(${physical}, 'YYYY-MM-DD')`
                : path.fieldType.kind === 'integer' ||
                    path.fieldType.kind === 'decimal'
                    ? `${physical}::text`
                    : physical;
            selected.set(path.fieldId, `${value} AS ${physical}`);
        }
        if (!selected.size)
            continue;
        // JOB-RIGHT-1: a record that is no longer offered still answers for the
        // old records that keep it.
        const archived = archivePredicate(target, stored === recordId && prior !== undefined && staysLinked.has(relationId));
        const values = await client.query(`SELECT ${[...selected.values()].join(', ')}
         FROM north_star_module.${quoted(target.physicalTableName)}
        WHERE ${quoted(target.recordIdentity.column)} = $1${archived.map((term) => ` AND ${term}`).join('')}${targetScope ? ` AND ${quoted(targetScope.column)} = $2::uuid` : ''}
        FOR SHARE`, targetScope ? [recordId, company] : [recordId]);
        const row = values.rows[0];
        if (row)
            pathValues[relationId] = Object.fromEntries(target.columns.flatMap((column) => selected.has(column.canonicalFieldId)
                ? [[column.canonicalFieldId, row[column.physicalName]]]
                : []));
    }
    noteRuleReads(() => [
        source.entityId,
        input.recordId,
        relationKeys,
        pathValues,
    ]);
    return { pathValues, previousRelationKeys, relationKeys, unseen };
}
/**
 * Evaluates a compiled operation precondition against one record image.
 *
 * The kernel owns Boolean composition and absence; this resolver supplies only
 * present-value truth, so the provider cannot fork F1. A comparison this
 * resolver cannot decide is an ERROR, never `absent` -- absence is a real
 * semantic answer (`false` under the position profile), and quietly reporting
 * it for an unreadable value would turn `not(equals)` into a pass. That is the
 * fail-open direction for exactly the guard this exists to enforce.
 */
function requirePrecondition(precondition, image, imageLabel) {
    const evaluation = evaluateRegisteredOperationPrecondition(precondition, image);
    if (evaluation.outcome === 'unsupported') {
        throw failure('MODULE_OPERATION_PRECONDITION_UNSUPPORTED', `operation precondition is not executable on the ${imageLabel} image`);
    }
    if (evaluation.outcome === 'refused') {
        throw failure('MODULE_OPERATION_PRECONDITION_REFUSED', `operation precondition does not hold on the ${imageLabel} image`);
    }
}
/**
 * A period lock moves one way per operation (WAREHOUSE-MODE). Its advance and
 * its reopen are both updates of the one closed-through instant, told apart
 * only by their permissions, so without this an advance to an earlier instant
 * would reopen a closed period without the reopen permission or its human
 * confirmation. The compiled period-lock target names both operations; the
 * revision compare-and-increment keeps the prior image read here the one the
 * update replaces.
 *
 * An advance closes through a later instant than the lock holds, or through
 * any instant when nothing is closed yet. A reopen moves a closed lock to an
 * earlier instant, or opens it entirely.
 */
function requirePeriodLockDirection(entity, operationId, prior, patch) {
    const lock = entity.periodLock;
    if (!lock)
        return;
    const fieldId = entity.columns.find((column) => column.physicalName === lock.closedThroughColumn)?.canonicalFieldId;
    if (!fieldId ||
        (operationId !== lock.advanceOperationId &&
            operationId !== lock.reopenOperationId))
        return;
    const instant = (value) => typeof value === 'string' ? Date.parse(value) : null;
    const before = instant(prior[fieldId]);
    const after = Object.hasOwn(patch, fieldId)
        ? instant(patch[fieldId])
        : before;
    const moves = operationId === lock.advanceOperationId
        ? after !== null && (before === null || after > before)
        : before !== null && (after === null || after < before);
    if (!moves)
        throw failure('MODULE_PERIOD_LOCK_DIRECTION_INVALID', operationId === lock.advanceOperationId
            ? 'a period lock advances only to a later closed-through instant'
            : 'a period lock reopens only a closed period, to an earlier closed-through instant', entity.entityId);
}
/**
 * GENERALIZE-1: the capability-declared state-dependent write invariants on
 * this entity. The writer enforces whatever was declared and names no
 * module, entity or field of its own.
 */
function requireStateWriteInvariants(invariants, entity, prior, patch) {
    const refusal = stateWriteInvariantRefusal(invariants.get(entity.entityId) ?? [], prior, patch);
    if (refusal !== null)
        throw failure(MODULE_WRITE_INVARIANT_REFUSAL_CODE, refusal, entity.entityId);
}
/**
 * LOT-SERIAL-1: the capability-declared history-dependent write invariants on
 * this entity, run in the write's transaction before anything is written.
 */
async function requireHistoryWriteInvariants(invariants, client, entity, recordId, prior, patch) {
    const declared = invariants.history.get(entity.entityId);
    if (!declared)
        return;
    const refusal = await historyWriteInvariantRefusal(declared, client, recordId, prior, patch);
    if (refusal !== null)
        throw failure(MODULE_WRITE_INVARIANT_REFUSAL_CODE, refusal, entity.entityId);
}
/**
 * LINKED-STEP S1 (note §7): A's change document gains one entry per step --
 * the linked record, the outcome, the booking request key, and who handed
 * over and when -- beside the move's own state change.
 */
function withLinkedStepChanges(command, runs) {
    if (runs.length === 0)
        return command;
    return Object.freeze({
        ...command,
        change: Object.freeze({
            ...command.change,
            changes: Object.freeze([
                ...command.change.changes,
                ...runs.map((run) => Object.freeze({
                    classification: 'INTERNAL',
                    fieldId: auditFieldId(run.stepId),
                    newState: valueState({
                        targetRecordId: run.targetRecordId,
                        outcome: run.outcome,
                        bookingRequestKey: run.bookingRequestKey,
                        handedOverBy: run.handedOverBy,
                        handedOverAt: run.handedOverAt,
                    }),
                    oldState: Object.freeze({ state: 'ABSENT' }),
                })),
            ]),
        }),
    });
}
/**
 * LINKED-STEP-MOVE (note §7): A's change document lists each move step
 * (linked record, outcome, B's change document), beside any hand-over.
 */
function withLinkedMoveChanges(command, moves) {
    if (moves.length === 0)
        return command;
    return Object.freeze({
        ...command,
        change: Object.freeze({
            ...command.change,
            changes: Object.freeze([
                ...command.change.changes,
                ...moves.map((run) => Object.freeze({
                    classification: 'INTERNAL',
                    fieldId: auditFieldId(run.stepId),
                    newState: valueState({
                        targetRecordId: run.targetRecordId,
                        outcome: run.outcome,
                        bChangeDocumentId: run.command?.change.changeDocumentId ?? null,
                        // STEPS-1 (d): what did not happen, and why.
                        ...undoneStepValue(run),
                    }),
                    oldState: Object.freeze({ state: 'ABSENT' }),
                })),
            ]),
        }),
    });
}
/**
 * STEPS-1 (c): A's change document names each engine action it also started
 * and the record it acted on; the action's own receipt says what it drafted.
 */
function withActionStepChanges(command, plan) {
    const actions = plan.steps.filter(({ reviewed }) => isReviewedLinkedAction(reviewed));
    if (actions.length === 0)
        return command;
    return Object.freeze({
        ...command,
        change: Object.freeze({
            ...command.change,
            changes: Object.freeze([
                ...command.change.changes,
                ...actions.map(({ compiled, reviewed }) => Object.freeze({
                    classification: 'INTERNAL',
                    fieldId: auditFieldId(compiled.stepId),
                    newState: valueState({
                        ...(compiled.madeBy
                            ? { madeBy: compiled.madeBy }
                            : { targetRecordId: reviewed.targetRecordId }),
                        outcome: 'started',
                        operationId: compiled.operationId,
                    }),
                    oldState: Object.freeze({ state: 'ABSENT' }),
                })),
            ]),
        }),
    });
}
/**
 * COMPANY-RULES-1: A's change document says of each rule's step that was not
 * done why: the rule did not ask for it, it could not be worked out and the
 * person went on without it, or the record made earlier still stands.
 */
function withRuleChanges(command, plan) {
    const { left } = plan;
    if (!left?.length)
        return command;
    return Object.freeze({
        ...command,
        change: Object.freeze({
            ...command.change,
            changes: Object.freeze([
                ...command.change.changes,
                ...left.map(({ compiled, told }) => Object.freeze({
                    classification: 'INTERNAL',
                    fieldId: auditFieldId(compiled.stepId),
                    newState: valueState({
                        outcome: told.expect === 'notProposed' && told.failed
                            ? 'ruleFailed'
                            : told.expect,
                        rule: compiled.rule.logicBlockId,
                        ...(told.expect === 'raisedBefore'
                            ? { raisedRecordId: told.raisedRecordId }
                            : {}),
                    }),
                    oldState: Object.freeze({ state: 'ABSENT' }),
                })),
            ]),
        }),
    });
}
function acceptedCommand(request, preparation, ids, causationId, requestKind = 'generic-o0') {
    const metadata = Object.freeze({
        operationId: classified('INTERNAL', request.definition.operationId),
        requestKind: classified('INTERNAL', requestKind),
    });
    // SCHED-3A: with nobody present the audit row names the company written to,
    // so the database can hold it to the authority's own (0245). The owner is
    // the record's: stored and locked, or the one a create is bound to.
    const owner = preparation.input.editCompany ?? preparation.input.systemInput?.value;
    // ROLE-SHARED-1: a tick's press on a record no company owns keeps the company
    // it was made for; another company's role leaves such a contact alone.
    const pressedFor = request.rolePress?.()?.companyId;
    const decidedOn = pressedFor || (owner && standingAuthorityOf(request.context))
        ? Object.freeze({
            ...metadata,
            legalEntityId: classified('INTERNAL', pressedFor ?? owner),
        })
        : metadata;
    return Object.freeze({
        actionId: request.definition.operationId,
        causationId,
        change: Object.freeze({
            changeDocumentId: ids.changeDocumentId,
            changes: preparation.changes,
            recordId: preparation.recordId,
            recordType: request.definition.effect.entity.targetId,
            revision: preparation.projectedRevision,
        }),
        channel: request.channel,
        correlationId: ids.correlationId,
        event: Object.freeze({
            eventId: ids.eventId,
            eventSchemaVersion: 'northstar.generic-module-event/v1',
            eventType: eventTypeFor(request.definition.operationId),
            payload: metadata,
        }),
        invocationId: ids.invocationId,
        metadata,
        outbox: Object.freeze({
            deduplicationKey: [
                request.context.principalId,
                request.view.release.contentHash,
                request.view.release.releaseId,
                request.definition.operationId,
                request.idempotencyKey,
            ].join(':'),
            outboxId: ids.outboxId,
        }),
        policy: Object.freeze({
            decision: 'ALLOW',
            evaluatorVersion: 'northstar.semantic-gateway-policy-evaluator/v1',
            policyVersion: request.policyVersion,
            relevantInputs: decidedOn,
            schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
        }),
        releaseContentHash: request.view.release.contentHash,
        releaseId: request.view.release.releaseId,
    });
}
/** The decision was consumed by prepareMutation on this client. Resolve the
 * declared operation again from the pinned catalog and check its own scoped
 * authority before letting its governed writer perform the prepared edit. */
async function applyDeclaredChangeWriter(client, storage, entity, request, input, writer, factories) {
    const operation = parsePinnedOperationCatalog(request.view.projections.operation.payload).find((entry) => entry.operationId === writer.operationId && entry.lifecycle === 'active');
    if (!operation || operation.effect.kind !== 'registeredCapabilityEffect')
        throw failure('MODULE_CHANGE_APPROVAL_WRITER_UNAVAILABLE', 'The declared amendment operation is unavailable.', writer.operationId);
    const capability = operation.effect.capability.targetId;
    const execute = factories.find((factory) => factory.capabilityId === capability)?.applyStagedChange;
    if (!execute || input.expectedRevision === null)
        throw failure('MODULE_CHANGE_APPROVAL_WRITER_UNAVAILABLE', 'The declared capability cannot apply the proposed change.', writer.operationId);
    const company = entity.legalEntity
        ? await readRecordCompany(client, entity, input.recordId, {
            pinnedCompany: input.editCompany,
        })
        : null;
    const narrowing = requesterNarrowing(request.view, operation);
    if (narrowing.deny ||
        !(await client.query('SELECT north_star_internal.move_approval_caller_holds($1,$2,$3::uuid,$4::text[]) AS holds', [operation.permissionId, entity.entityId, company, narrowing.excluded])).rows[0]?.holds)
        throw failure('MODULE_CHANGE_APPROVAL_NOT_DECIDABLE', 'This proposed change was not found.', writer.operationId);
    const { patch: submitted } = request.input;
    // Review L1: the capability (which may post the amendment) sees the values
    // the write stores for every field it declares -- a calculation's value
    // included. A calculation may set a field on such a type only when the
    // writer declares it (`logicBlockTargetProblem`, at drafting, approval and
    // in the write hook).
    const patch = {
        ...submitted,
        ...Object.fromEntries(Object.entries(input.patch).filter(([id]) => writer.fieldIds.includes(id))),
    };
    if (!Object.keys(submitted).length ||
        Object.keys(patch).some((id) => !writer.fieldIds.includes(id)))
        throw failure('MODULE_CHANGE_APPROVAL_INPUT_INVALID', 'The proposed change contains a field the amendment operation does not write.', writer.operationId);
    let written = false;
    await execute({
        client,
        storage,
        view: request.view,
        context: request.context,
        definition: operation,
        updateOperationId: request.definition.operationId,
        entityId: entity.entityId,
        company,
        recordId: input.recordId,
        expectedRevision: input.expectedRevision,
        patch,
        write: async () => {
            if (written)
                throw failure('MODULE_CHANGE_APPROVAL_WRITER_INVALID', 'The amendment operation attempted to write twice.', writer.operationId);
            await updateRecord(client, { view: request.view, storage }, entity, input);
            written = true;
        },
    });
    if (!written)
        throw failure('MODULE_CHANGE_APPROVAL_WRITER_INVALID', 'The amendment operation did not write the proposed change.', writer.operationId);
}
// Resolve every parent before taking a source-line lock (including the
// prior-row lock taken by validation or derived quantities).
async function lockProgressSourceParents(client, storage, entity, input, relationIds) {
    const parents = [];
    for (const relationId of new Set(relationIds)) {
        const relation = storage.relations.find((r) => r.relationId === relationId && r.sourceEntityId === entity.entityId);
        if (!relation)
            throw failure('PROGRESS_ENDPOINT_UNAVAILABLE', 'Progress endpoint unavailable.');
        const values = [input.recordId];
        const row = (await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)} AS id,legal_entity_id AS company FROM north_star_module.${quoted(entity.physicalTableName)} WHERE record_id=$1 ${editCompanyClause(entity, values, input.editCompany)}`, values)).rows[0];
        if (row)
            parents.push({ ...row, type: relation.targetEntityId });
    }
    for (const parent of parents.sort((a, b) => compareCodeUnits(a.type, b.type) || compareCodeUnits(a.id, b.id))) {
        const table = requiredEntity(storage, parent.type);
        const result = await client.query(`SELECT 1 FROM north_star_module.${quoted(table.physicalTableName)} WHERE record_id=$1 AND legal_entity_id=$2 AND archived_at IS NULL FOR NO KEY UPDATE`, [parent.id, parent.company]);
        if (!result.rowCount)
            throw failure('PROGRESS_ENDPOINT_UNAVAILABLE', 'Progress endpoint unavailable.');
    }
}
async function projectProgressSourceEdit(client, entity, input, archive, selections) {
    const patch = {
        [entity.optimisticRevision.column]: input.expectedRevision + 1,
    };
    if (archive)
        patch[entity.archive.archivedAtColumn] = 'epoch';
    for (const [fieldId, value] of Object.entries(input.patch)) {
        const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
        if (!column)
            throw failure('MODULE_FIELD_UNSUPPORTED', `unknown field ${fieldId}`);
        patch[column.physicalName] = databaseValue(value);
    }
    const table = quoted(entity.physicalTableName);
    const values = [
        input.recordId,
        input.expectedRevision,
        JSON.stringify(patch),
    ];
    const from = `(SELECT (jsonb_populate_record(r,$3::jsonb)).* FROM north_star_module.${table} r WHERE record_id=$1 AND revision=$2 AND archived_at IS NULL ${editCompanyClause(entity, values, input.editCompany)} FOR NO KEY UPDATE OF r) projected`;
    const result = await client.query(selectSql(entity, [], '', [], [], from), values);
    requireMutation(result.rowCount);
    return toDto(entity, rawRecord(entity, result.rows[0]), selections);
}
/** RETURN-PART-2: a changed order line gives up what its returns had closed
 * beyond what it still orders; the stored line decides, after the write. */
async function settleReturnedLine(client, storage, entity, request, input) {
    const catalog = request.view.projections.operation.payload;
    if (!closesLinesOf(catalog, entity.entityId))
        return;
    const company = input.editCompany ??
        writerCompany(entity, input) ??
        (await readRecordCompany(client, entity, input.recordId));
    await settleEditedLine(client, storage, catalog, entity.entityId, input.recordId, company);
}
/** TAKEN-LINE-1: before a line is written, what is out for it; the answer
 * refuses the write once it is made, when it left the line below that. */
async function partsOutKept(client, storage, entity, request, input, verifying) {
    const { definition, view } = request;
    const company = async () => input.editCompany ??
        writerCompany(entity, input) ??
        (await readRecordCompany(client, entity, input.recordId));
    const before = await linePartsOut(client, storage, view.projections.operation.payload, {
        effectKind: definition.effect.kind,
        entityId: entity.entityId,
        recordId: input.recordId,
        company,
    });
    // PARTS-BY-SECTION-1: what the line's parts are for, wherever it is written.
    // Verification arranges records that belong to nothing and archives them.
    const costFor = verifying || definition.effect.kind === 'archiveRecordEffect'
        ? null
        : await costForKept(client, view, storage, {
            entityId: entity.entityId,
            recordId: input.recordId,
            creates: definition.effect.kind === 'createRecordEffect',
        });
    const move = activeLineMoving({
        entityId: entity.entityId,
        recordId: input.recordId,
        effectKind: definition.effect.kind,
    });
    return async () => {
        let other = move ? null : await costFor?.();
        for (const one of move?.all ?? [])
            other ??= await (await costForKept(client, view, storage, { ...one, creates: false }))();
        if (other)
            throw failure(LINE_COST_OTHER_RECORD, other, definition.operationId);
        if (!before.length)
            return;
        const refused = await linePartsOutRefusal(client, storage, view, before, company);
        if (refused)
            throw failure(LINE_STOCK_PARTS_OUT, refused, definition.operationId);
    };
}
/** PARTS-BY-SECTION-1: a line written beside its record's own press (copied,
 * filled in, raised with it) says what its parts are for as a typed one does. */
async function keepCostFor(client, storage, view, line, recordId, operationId) {
    const other = await (await costForKept(client, view, storage, {
        entityId: line.entityId,
        recordId,
        creates: true,
    }))();
    if (other)
        throw failure(LINE_COST_OTHER_RECORD, other, operationId);
}
/** The links of a new line, with what its parts are for. */
async function withCostFor(client, view, entity, definition, input, copied = false) {
    if (definition.effect.kind !== 'createRecordEffect')
        return input;
    const relations = await newLineCostFor(client, view, {
        entityId: entity.entityId,
        relations: input.relations,
        company: writerCompany(entity, input),
        writes: (definition.inputContract?.relationInputs ?? []).map((relation) => relation.relationId),
        copied,
    });
    return relations === input.relations
        ? input
        : Object.freeze({ ...input, relations: Object.freeze({ ...relations }) });
}
/** PART-FOR-JOB-1: a line that was changed or removed lets go what arrived for
 * it beyond what it still needs, as the stored line says after the write.
 * TAKEN-LINE-1: and while its record holds, it holds what it still needs. */
const settleHeldLine = (client, storage, entity, request, input) => settleHeldLines(client, storage, entity, request, [input]);
/** The lines one write changed, together: what one of them gives up serves the
 * record's own others first, in whatever order they were written, and only the
 * rest goes to the line that waits longest (WAITING-STOCK-1). */
async function settleHeldLines(client, storage, entity, request, inputs) {
    const lines = request.view.projections.operation.payload;
    const [first] = inputs;
    if (!first || !holdsArrivalsFor(lines, entity.entityId))
        return;
    const company = first.editCompany ??
        writerCompany(entity, first) ??
        (await readRecordCompany(client, entity, first.recordId));
    const { kind } = request.definition.effect;
    const givenUp = [];
    if (kind !== 'createRecordEffect')
        for (const { recordId } of inputs)
            givenUp.push({
                company,
                freed: await settleArrivedHolds(client, storage, lines, entity.entityId, recordId, request.context, company),
                by: { lineId: recordId },
            });
    if (kind !== 'archiveRecordEffect')
        for (const { recordId } of inputs)
            await holdSavedLine(client, storage, lines, entity.entityId, recordId, request.context, company);
    // LINES-FOLLOW-1: the record's other lines first, where the company said so.
    await helpOwnLines(client, storage, lines, entity.entityId, inputs.map(({ recordId }) => recordId), givenUp.flatMap(({ freed }) => freed), request.context, company);
    for (const freed of givenUp)
        await passOn({ client, target: storage, view: request.view, scope: request.context }, freed);
}
async function executeMutationOnClient(client, storage, entity, request, input, readBackSelections, factories, mode) {
    const definition = request.definition;
    // PART-FOR-JOB-1: an order's line that is for a line of a record. Nobody
    // can be asked when a workflow writes it; the pages say what is over.
    const ordering = request.channel !== 'WORKFLOW' &&
        (definition.effect.kind === 'createRecordEffect' ||
            definition.effect.kind === 'updateRecordEffect')
        ? {
            view: request.view,
            entityId: entity.entityId,
            recordId: input.recordId,
            creating: definition.effect.kind === 'createRecordEffect',
            patch: input.patch,
            relations: input.relations,
            company: async () => input.editCompany ??
                writerCompany(entity, input) ??
                (entity.legalEntity &&
                    definition.effect.kind !== 'createRecordEffect'
                    ? await readRecordCompany(client, entity, input.recordId)
                    : null),
        }
        : null;
    const orderedFor = ordering && (await lockOrderedForLine(client, storage, ordering));
    // DROP-SHIP-1: an order that delivers to the customer keeps one address.
    const delivering = {
        view: request.view,
        entityId: entity.entityId,
        recordId: input.recordId,
        patch: input.patch,
    };
    const kept = definition.effect.kind === 'createRecordEffect'
        ? null
        : await markKept(client, storage, delivering);
    if (kept)
        throw failure(DIRECT_ORDER_REFUSED, kept, definition.operationId);
    await lockDirectOrder(client, storage, {
        ...delivering,
        relations: input.relations,
    });
    // EVERY-LINKED-1: what was open on a finished record already is not trapped.
    const outside = definition.effect.kind === 'createRecordEffect'
        ? []
        : await outsideBefore(client, storage, parsePinnedOperationCatalog(request.view.projections.operation.payload), { entityId: entity.entityId, recordId: input.recordId });
    // SMALL-GAPS-275: two links that differ already do not lock the record.
    const differing = !linksJudged(mode)
        ? null
        : definition.effect.kind === 'createRecordEffect'
            ? []
            : await linksDiffering(client, storage, parsePinnedOperationCatalog(request.view.projections.operation.payload), { entityId: entity.entityId, recordId: input.recordId });
    const keepPartsOut = await partsOutKept(client, storage, entity, request, input, mode === 'verificationSentinel');
    const actionOwner = actionLineOwner(input.recordId);
    const lineGuards = actionOwner
        ? request.parentGuards.filter(({ parentEntityId }) => parentEntityId !== actionOwner)
        : request.parentGuards;
    switch (definition.effect.kind) {
        case 'createRecordEffect':
            await insertRecord(client, storage, entity, input, lineGuards, request.view, mode);
            break;
        case 'updateRecordEffect':
            await requireExistingParentGuards(client, storage, entity, input.recordId, appliedChangeHeaders.has(request)
                ? request.parentGuards.filter((guard) => guard.parentEntityId !== appliedChangeHeaders.get(request))
                : request.parentGuards, input.editCompany);
            if (appliedChangeHeaders.has(request) &&
                'changeApproval' in definition &&
                definition.changeApproval?.writer) {
                await applyDeclaredChangeWriter(client, storage, entity, request, input, definition.changeApproval.writer, factories);
            }
            else {
                const move = activeLineMoving({
                    entityId: entity.entityId,
                    recordId: input.recordId,
                    effectKind: definition.effect.kind,
                });
                if (move)
                    await moveLine(client, storage, entity, request, input, move);
                else
                    await updateRecord(client, { view: request.view, storage }, entity, input);
            }
            break;
        case 'archiveRecordEffect':
            await requireExistingParentGuards(client, storage, entity, input.recordId, lineGuards, input.editCompany);
            await setArchiveState(client, request.view, storage, entity, input, true, new Set([
                ...keptAfterArchive(request.view.projections.operation.payload),
                ...followersLetGo(request.view.projections.surface.payload, entity.entityId),
            ]));
            await writeOwnMove(client, request.view, parsePinnedOperationCatalog(request.view.projections.operation.payload), { entityId: entity.entityId, recordId: input.recordId }, definition.operationId, true);
            break;
        case 'setRelationEffect':
            await requireExistingParentGuards(client, storage, entity, input.recordId, request.parentGuards, input.editCompany);
            await setRecordLink(client, request.view, storage, entity, input);
            break;
        case 'restoreRecordEffect':
            await requireExistingParentGuards(client, storage, entity, input.recordId, request.parentGuards, input.editCompany);
            await setArchiveState(client, request.view, storage, entity, input, false, keptAfterArchive(request.view.projections.operation.payload));
            break;
        case 'transitionStateEffect':
            // LINE-ROWS-1 (G6): a line's own move is guarded by the header states
            // its compiled catalog entry names, not by the header's editable state
            // (which guards the line's edits). The header row is still read under
            // FOR SHARE and must be active.
            if (definition.effect.kind === 'transitionStateEffect' &&
                'parentStates' in definition &&
                definition.parentStates)
                await requireParentStates(client, storage, entity, input.recordId, definition.parentStates, input.editCompany);
            else
                await requireExistingParentGuards(client, storage, entity, input.recordId, request.parentGuards, input.editCompany);
            movedCompanies.set(request, await transitionRecordState(client, storage, entity, request, input));
            break;
    }
    await keepPartsOut();
    if (definition.effect.kind === 'updateRecordEffect' ||
        definition.effect.kind === 'transitionStateEffect' ||
        definition.effect.kind === 'setRelationEffect')
        await settleReturnedLine(client, storage, entity, request, input);
    // EVERY-LINKED-1: a created one was asked by `insertRecord`.
    if (definition.effect.kind !== 'createRecordEffect' &&
        definition.effect.kind !== 'archiveRecordEffect')
        await requireStays(client, storage, request.view.projections.operation.payload, entity.entityId, input.recordId, definition.operationId, outside, differing);
    // LINES-MOVE-1: what is held for a line that moved went with it (`moveLine`).
    if (!activeLineMoving({
        entityId: entity.entityId,
        recordId: input.recordId,
        effectKind: definition.effect.kind,
    }))
        await settleHeldLine(client, storage, entity, request, input);
    const mixed = await directOrderMixed(client, storage, delivering);
    if (mixed)
        throw failure(DIRECT_ORDER_REFUSED, mixed, definition.operationId);
    if (orderedFor &&
        (await asksOrderedBeyond(client, storage, ordering, orderedFor, request.context)))
        throw failure(ORDERED_FOR_EXTRA, ORDERED_FOR_EXTRA_SENTENCE, definition.operationId);
    const record = await loadRawRecord(client, entity, input.recordId, true, [], false, input.editCompany ?? writerCompany(entity, input));
    if (!record) {
        throw failure('MODULE_MUTATION_READ_BACK_MISSING', 'successful module mutation had no read-back record');
    }
    return toDto(entity, record, readBackSelections);
}
/**
 * The number a numbered field takes in `verificationSentinel` mode: the
 * sentinel prefix, a hyphen and the hexadecimal SHA-256 of the record id and
 * the field, cut to the column's length. It depends on nothing the create
 * decides, so release verification knows the number of a record it arranged
 * even when no read of that record selects the field.
 */
export function verificationSentinelNumber(recordId, fieldId, maximumLength) {
    const sentinel = `${VERIFICATION_SENTINEL_PREFIX}-${createHash('sha256')
        .update(recordId, 'utf8')
        .update(Uint8Array.of(0))
        .update(fieldId, 'utf8')
        .digest('hex')}`;
    return maximumLength === null ? sentinel : sentinel.slice(0, maximumLength);
}
/**
 * A create's server-assigned document numbers (canonical field `numbering`):
 * the next value of each named sequence per tenant and environment. One
 * allocator runs at a time per sequence -- the transaction-scoped lock is held
 * to commit, so concurrent creates serialize and a rolled-back create gives
 * its number back. The next value follows the highest existing number of that
 * prefix among ALL of the tenant's records, archived and in every company,
 * whatever its digit count (leading zeros included), so a number is never
 * reused. Stored values are read through the business key's own fold -- its
 * stored folded companion, the column its unique index covers -- so a value
 * the key equates with the next number (`ſO-000016` and `SO-000016`) is
 * counted without folding every row again; the key's unique index, over live
 * records of its scope, remains the backstop. A next number that no longer fits
 * its field refuses by name. A replay of the same idempotency key never reaches
 * this, so a retry keeps its number.
 */
async function assignDocumentNumbers(client, entity, definition, input, mode) {
    if (definition.effect.kind === 'updateRecordEffect')
        return numberEarlierRecord(client, entity, definition, input);
    // SMALL-GAPS-275: a move gives the numbers that name it, each time it is made.
    const moves = definition.effect.kind === 'transitionStateEffect';
    const assigned = moves || definition.effect.kind === 'createRecordEffect'
        ? (definition.inputContract?.assignedFields ?? [])
        : [];
    if (assigned.length === 0)
        return input;
    const company = moves
        ? entity.legalEntity
            ? await readRecordCompany(client, entity, input.recordId, {
                pinnedCompany: input.editCompany,
                // The series before the row, as every list of steps takes them.
                unlocked: true,
            })
            : null
        : input.systemInput?.value;
    const patch = { ...input.patch };
    for (const field of assigned) {
        if (Object.hasOwn(patch, field.fieldId))
            throw failure('MODULE_FIELD_UNSUPPORTED', 'an assigned document number is not an operation input', field.fieldId);
        const column = entity.columns.find((candidate) => candidate.canonicalFieldId === field.fieldId);
        if (!column || column.fieldContract.fieldKind !== 'textFieldType')
            throw failure('MODULE_FIELD_UNSUPPORTED', 'an assigned document number has no compiled text column', field.fieldId);
        if (mode === 'verificationSentinel') {
            // Release verification arranges records to exercise a release; it asks
            // no business question and must not consume a tenant's document numbers.
            // Its number is a `V-` sentinel hashed from the record id and field, at
            // least 64 bits of it (the numbering contract's width floor), so
            // arranged records collide only with negligible probability. No sequence
            // may use the prefix (the contract reserves it), so a sentinel is never a
            // business number.
            patch[field.fieldId] = verificationSentinelNumber(input.recordId, field.fieldId, column.fieldContract.bounds.maximumLength);
            continue;
        }
        patch[field.fieldId] = await nextNumber(client, entity, column, field, numberedCompany(entity, field, company));
    }
    return Object.freeze({ ...input, patch: Object.freeze(patch) });
}
/** NUMBER-OWN-1: the update of "Give numbers" assigns the field its type's
 * create assigns, so its change document names the field as that one's does. */
function withNumberAsked(request) {
    const { definition } = request;
    const contract = definition.inputContract;
    if (definition.effect.kind !== 'updateRecordEffect' || !contract)
        return request;
    const { recordId } = (request.input ?? {});
    const asked = activeNumbering(definition.effect.entity.targetId, String(recordId));
    return asked
        ? Object.freeze({
            ...request,
            definition: Object.freeze({
                ...definition,
                inputContract: Object.freeze({
                    ...contract,
                    assignedFields: Object.freeze([asked.field]),
                }),
            }),
        })
        : request;
}
/**
 * NUMBER-OWN-1: "Give numbers" saves an earlier record through its ordinary
 * update, and only that press asks for a number here. The row is locked and
 * must still be without one; a number that is there is never written over.
 */
async function numberEarlierRecord(client, entity, definition, input) {
    const asked = activeNumbering(entity.entityId, input.recordId);
    if (!asked)
        return input;
    const field = definition.inputContract?.assignedFields?.find(({ fieldId }) => fieldId === asked.field.fieldId);
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === asked.field.fieldId);
    if (!field || !column)
        throw failure('MODULE_FIELD_UNSUPPORTED', 'an assigned document number has no compiled text column', asked.field.fieldId);
    const { rows } = await client.query(`SELECT 1
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(entity.recordIdentity.column)} = $1
        AND archived_at IS NULL
        AND (${quoted(column.physicalName)} IS NULL OR btrim(${quoted(column.physicalName)}) = '')
        FOR NO KEY UPDATE`, [input.recordId]);
    if (!rows[0])
        throw failure('MODULE_REVISION_CONFLICT', 'the record has a number already, or is archived', input.recordId);
    return Object.freeze({
        ...input,
        patch: Object.freeze({
            ...input.patch,
            [field.fieldId]: fittingNumber(column, field, asked.number),
        }),
    });
}
/** The next number of one series, under the series' lock (held to commit). */
async function nextNumber(client, entity, column, field, company) {
    await lockSeries(client, field);
    return fittingNumber(column, field, await nextNumberNow(client, entity, field, company));
}
/** Held to the end of the transaction: whoever gives the next number waits. */
export async function lockSeries(client, field) {
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended(
         north_star_internal.trusted_tenant_id()::text || ':' ||
         north_star_internal.trusted_environment_id()::text || ':' || $1, 0))`, [field.sequenceId]);
}
function fittingNumber(column, field, value) {
    const number = numberText(field, value);
    const maximumLength = column.fieldContract.bounds.maximumLength;
    if (maximumLength !== null && number.length > maximumLength)
        throw failure('MODULE_DOCUMENT_SEQUENCE_EXHAUSTED', 'the next document number no longer fits its field', field.fieldId);
    return number;
}
export const numberText = (field, value) => `${field.prefix}-${value.toString().padStart(field.minimumDigits, '0')}`;
/** The white space a typed or imported text can begin or end with. */
const BLANK = '[[:space:]\\u00a0\\u2007\\u202f\\u200b\\ufeff]*';
/**
 * A number with these letters as somebody may have typed it: in either case,
 * with the two signs that fold to a letter (the long s, the Kelvin sign), and
 * with white space around it, which a file brings along and no page shows.
 */
export const typedNumberPattern = (prefix) => `^${BLANK}${[...prefix]
    .map((sign) => {
    const lower = sign.toLowerCase();
    const more = sign === 'S' ? '\u017f' : sign === 'K' ? '\u212a' : '';
    return lower === sign ? sign : `[${sign}${lower}${more}]`;
})
    .join('')}-([0-9]+)${BLANK}$`;
/** A number as a series of any letters writes it. */
const SERIES_NUMBER = '^[A-Z][A-Z0-9]*-[0-9]+$';
/**
 * SMALL-GAPS-275: the highest number with these letters, by company, that an
 * action wrote over with a number of other letters. No record shows it any
 * more, and somebody's paper does: the letters changed, the record was agreed
 * again, and the letters went back. Each such record carries the other number
 * now, so only those are looked up, in what their moves wrote; what a person
 * typed and corrected was never given.
 */
async function writtenOver(client, entity, column, prefix, company) {
    const stage = entity.columns.find(({ canonicalFieldId }) => canonicalFieldId.includes(':derived_state_field.'));
    if (!stage)
        return new Map();
    const owner = entity.legalEntity && quoted(entity.legalEntity.column);
    const { rows: others } = await client.query(`SELECT ${quoted(entity.recordIdentity.column)}::text AS id,
            ${owner ? `${owner}::text` : 'NULL::text'} AS company,
            tenant_id::text AS tenant, environment_id::text AS environment
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(column.physicalName)} ~ $1
        AND NOT starts_with(${quoted(column.physicalName)}, $2)
        ${company === null ? '' : `AND ${owner} = $3::uuid`}`, [SERIES_NUMBER, `${prefix}-`, ...(company === null ? [] : [company])]);
    const [any] = others;
    if (!any)
        return new Map();
    const { rows } = await asRuntime(client, () => client.query(`SELECT r.company, max(n.digits::numeric)::text AS highest
         FROM unnest($1::text[], $2::text[]) r(id, company)
         JOIN platform.trust_business_change_documents d
           ON d.tenant_id = $7::uuid
          AND d.environment_id = $8::uuid
          AND d.record_type = $3 AND d.record_id = r.id
        CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
        CROSS JOIN LATERAL (VALUES (c#>>'{oldState,value}'), (c#>>'{newState,value}')) v(text)
        CROSS JOIN LATERAL (SELECT (regexp_match(v.text, $4))[1] AS digits) n
        WHERE d.invocation_outcome = 'SUCCEEDED' AND c->>'fieldId' = $5
          AND n.digits IS NOT NULL
          AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) m
                       WHERE m->>'fieldId' = $6)
        GROUP BY r.company`, [
        others.map(({ id }) => id),
        others.map((one) => one.company),
        entity.entityId,
        typedNumberPattern(prefix),
        auditFieldId(column.canonicalFieldId),
        auditFieldId(stage.canonicalFieldId),
        any.tenant,
        any.environment,
    ]));
    return new Map(rows.map((row) => [row.company, BigInt(row.highest)]));
}
/**
 * What the next number of a series is at this moment: one above the highest
 * that is there, archived records too, and never below the start.
 * SMALL-GAPS-275: an owner's series counts what was written over as well.
 * NUMBER-OWN-1: a series of a company reads that company's records only. It is
 * given to a record only under the series' lock (`nextNumber`).
 */
export async function nextNumberNow(client, entity, field, company) {
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === field.fieldId);
    // An owner's own series reads the text people typed, by a pattern that takes
    // what the fold takes and the white space around it; the first-party series
    // read the stored fold, as they always did.
    const [text, pattern] = field.scope
        ? [quoted(column.physicalName), typedNumberPattern(field.prefix)]
        : [
            foldedColumnSql(entity, column),
            `^${unicodeCaseFold(field.prefix)}-([0-9]+)$`,
        ];
    const matched = `((regexp_match(${text}, $1))[1])::numeric`;
    // Nearly every number of an owner's series is written as the server writes
    // it. Those are read without the pattern, in a third of the time.
    const digits = field.prefix.length + 2;
    const value = field.scope
        ? `CASE WHEN length(${text}) BETWEEN ${String(digits)} AND ${String(digits + 17)}
                      AND left(${text}, ${String(digits - 1)}) = '${field.prefix}-'
                      AND ltrim(substr(${text}, ${String(digits)}), '0123456789') = ''
                    THEN substr(${text}, ${String(digits)})::bigint
                    ELSE ${matched} END`
        : matched;
    const highest = await client.query(`SELECT max(${value})::text AS highest
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()${company === null
        ? ''
        : ` AND ${quoted(entity.legalEntity.column)} = $2::uuid`}`, [pattern, ...(company === null ? [] : [company])]);
    const observed = highest.rows[0]?.highest ?? null;
    const before = field.scope
        ? await writtenOver(client, entity, column, field.prefix, company)
        : new Map();
    return [observed === null ? null : BigInt(observed), ...before.values()]
        .flatMap((given) => (given === null ? [] : [given + 1n]))
        .reduce((a, b) => (b > a ? b : a), BigInt(field.start));
}
/**
 * NUMBER-OWN-1: the numbers with a prefix that stand in a field, archived
 * records too. The field may be one no live release has: without its column
 * there is no number.
 */
export async function numbersThere(client, storage, entityId, fieldId, prefix) {
    const none = {
        highest: [],
        writtenOver: [],
        severalCompanies: false,
        notCounted: 0,
    };
    const entity = storage.entities.find((one) => one.entityId === entityId);
    const column = entity?.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!entity || !column)
        return none;
    const { rows: standing } = await client.query(`SELECT 1
       FROM pg_catalog.pg_attribute a
       JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'north_star_module' AND c.relname = $1
        AND a.attname = $2 AND NOT a.attisdropped`, [entity.physicalTableName, column.physicalName]);
    if (standing.length === 0)
        return none;
    const mine = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;
    const companies = storage.entities.find((one) => one.legalEntityMaster);
    return withModuleRuntimeRole(client, async () => {
        const { rows } = await client.query(`SELECT ${entity.legalEntity ? `${quoted(entity.legalEntity.column)}::text` : 'NULL::text'} AS company,
              max(n.digits::numeric)::text AS highest,
              count(*) FILTER (WHERE n.digits IS NULL AND archived_at IS NULL
                AND btrim(${quoted(column.physicalName)}) <> '')::text AS others
         FROM north_star_module.${quoted(entity.physicalTableName)}
        CROSS JOIN LATERAL (SELECT (regexp_match(${quoted(column.physicalName)}, $1))[1] AS digits) n
        WHERE ${mine}
        ${entity.legalEntity ? `GROUP BY ${quoted(entity.legalEntity.column)}` : ''}`, [typedNumberPattern(prefix)]);
        const { rows: live } = entity.legalEntity && companies
            ? await client.query(`SELECT ${quoted(companies.recordIdentity.column)}::text AS company
               FROM north_star_module.${quoted(companies.physicalTableName)}
              WHERE ${mine} AND archived_at IS NULL LIMIT 2`)
            : { rows: [] };
        const before = await writtenOver(client, entity, column, prefix, null);
        const known = new Set([
            ...live.map(({ company }) => company),
            ...before.keys(),
            ...rows.flatMap((row) => (row.highest === null ? [] : [row.company])),
        ]);
        return {
            highest: rows.flatMap(({ highest }) => highest === null ? [] : [BigInt(highest)]),
            writtenOver: [...before.values()],
            severalCompanies: known.size > 1,
            notCounted: rows.reduce((sum, { others }) => sum + Number(others), 0),
        };
    });
}
/**
 * NUMBER-OWN-1: the company whose series a number counts in, or null for a
 * series of the whole tenant. The company is the created record's own, set and
 * authorized by the server; a series per company without one is refused.
 */
function numberedCompany(entity, field, id) {
    if (field.scope !== 'legalEntity')
        return null;
    if (!entity.legalEntity || typeof id !== 'string')
        throw failure('MODULE_FIELD_UNSUPPORTED', 'a number counted per company needs the company of the record', field.fieldId);
    return id;
}
function expandDateTimeInputs(entity, input) {
    if (dateTimeChecks(entity).length === 0)
        return input;
    return {
        ...input,
        patch: Object.freeze(expandDateTimePatch(entity, input.patch)),
    };
}
export async function readBusinessCalendar(client) {
    const result = await client.query(`SELECT tenant_id::text AS calendar_id,
            time_zone,
            to_char(business_day_boundary, 'HH24:MI:SS.MS') AS day_boundary
       FROM platform.inventory_tenant_calendars
      WHERE tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid`);
    const row = result.rows[0];
    const zone = row && canonicalZone(row.time_zone);
    return row && zone
        ? { calendarId: row.calendar_id, zone, dayBoundary: row.day_boundary }
        : null;
}
/** A logical dateTime value is written only to a field that declares one. */
function rejectStrayDateTimeValues(entity, input) {
    for (const [fieldId, value] of Object.entries(input.patch)) {
        if (isRecord(value) &&
            !dateTimeCheck(entity, fieldId) &&
            !hasAddress(entity, fieldId))
            throw failure('MODULE_FIELD_VALUE_INVALID', 'operation input field violates its compiled value contract', fieldId);
    }
    return input;
}
export function moveDateTimeArguments(entity, args) {
    return Object.fromEntries(Object.entries(args ?? {}).filter(([fieldId, value]) => value !== null && dateTimeCheck(entity, fieldId)));
}
export async function resolveDateTimeInput(client, entity, storage, effect, input, calendar, workingCompany, recordCompany) {
    rejectStrayDateTimeValues(entity, input);
    const update = effect === 'updateRecordEffect' || effect === 'transitionStateEffect';
    // The stored owner the caller resolved and locked for this write.
    const owner = recordCompany ?? input.editCompany ?? null;
    const prior = update
        ? await loadRawRecord(client, entity, input.recordId, false, [], true, owner)
        : null;
    // The owning company: the stored one on update, the created one on create.
    // A shared record uses the writer's working company, which the gateway
    // authorized under this operation's policy (ADR-0087 ruling 2026-11-21).
    const companyId = entity.legalEntity
        ? update
            ? owner
            : input.systemInput && typeof input.systemInput.value === 'string'
                ? input.systemInput.value
                : null
        : workingCompany &&
            (await lockActiveCompany(client, storage, workingCompany))
            ? workingCompany
            : null;
    try {
        return {
            ...input,
            patch: Object.freeze(resolveDateTimePatch(entity, input.patch, {
                calendar,
                companyId,
                prior: prior?.values ?? null,
            })),
        };
    }
    catch (error) {
        if (!(error instanceof DateTimeEntryError))
            throw error;
        throw failure('MODULE_FIELD_VALUE_INVALID', error.message, error.fieldId, {
            ...error.details,
            reason: error.code,
        });
    }
}
/** Whole moments and addresses, as the columns that hold them. */
const expandedInput = (entity, input) => expandDateTimeInputs(entity, expandAddressInputs(entity, input));
function expandAddressInputs(entity, input) {
    const patch = { ...input.patch };
    for (const [id, value] of Object.entries(input.patch)) {
        if (!hasAddress(entity, id))
            continue;
        const parts = addressScalars(value === null ? null : SavedAddressSchema.parse(value));
        for (const component of addressComponents)
            patch[addressColumnId(id, component)] = parts[component];
    }
    return { ...input, patch };
}
async function insertRecord(client, storage, entity, input, parentGuards, view, mode) {
    const catalog = view.projections.operation.payload;
    const columns = ['tenant_id', 'environment_id', entity.recordIdentity.column];
    const values = [];
    const parameters = [
        'north_star_internal.trusted_tenant_id()',
        'north_star_internal.trusted_environment_id()',
        parameter(values, input.recordId),
    ];
    if (input.systemInput) {
        columns.push(input.systemInput.contract.physicalColumn);
        parameters.push(parameter(values, input.systemInput.value));
    }
    const knownFields = new Map(entity.columns.map((column) => [column.canonicalFieldId, column]));
    for (const [fieldId, value] of Object.entries(input.patch).sort(compareEntry)) {
        const column = knownFields.get(fieldId);
        if (!column) {
            throw failure('MODULE_FIELD_UNSUPPORTED', `unknown field ${fieldId}`);
        }
        columns.push(column.physicalName);
        parameters.push(parameter(values, databaseValue(value)));
    }
    for (const column of entity.columns) {
        if (!column.nullable &&
            column.defaultSemantics !== 'declaredDefault' &&
            !Object.hasOwn(input.patch, column.canonicalFieldId)) {
            throw failure('MODULE_REQUIRED_FIELD_MISSING', `required field ${column.canonicalFieldId} is missing`);
        }
    }
    const relations = storage.relations.filter((relation) => relation.sourceEntityId === entity.entityId &&
        relation.relationColumn.origin !== 'field');
    const relationById = new Map(relations.map((relation) => [relation.relationId, relation]));
    const progressRelations = new Set();
    if (input.systemInput && Object.keys(input.relations).length) {
        for (const { progress } of parsePinnedOperationCatalog(catalog)) {
            if (progress?.action !== 'apply')
                continue;
            for (const { link, measure } of progress.links) {
                if (link.targetLineType === entity.entityId) {
                    progressRelations.add(link.sourceRelation);
                    progressRelations.add(link.lineParentRelation);
                }
                if (measure.sourceLineType === entity.entityId)
                    progressRelations.add(measure.sourceParentRelation);
            }
        }
    }
    for (const [relationId, recordId] of Object.entries(input.relations).sort(compareEntry)) {
        const relation = relationById.get(relationId);
        if (!relation) {
            throw failure('MODULE_RELATION_UNSUPPORTED', `unknown relation ${relationId}`);
        }
        const scopedParentOrProgress = relation.ownership === 'parentScopedChild' ||
            progressRelations.has(relationId);
        await requireRelationTarget(client, storage, relation, recordId, parentGuards, scopedParentOrProgress
            ? input.systemInput?.value
            : writerCompany(entity, input), scopedParentOrProgress);
        columns.push(relation.relationColumn.physicalName);
        parameters.push(parameter(values, recordId));
    }
    for (const relation of relations) {
        if (!relation.relationColumn.nullable &&
            !Object.hasOwn(input.relations, relation.relationId)) {
            throw failure('MODULE_REQUIRED_RELATION_MISSING', `required relation ${relation.relationId} is missing`);
        }
    }
    if (new Set(columns).size !== columns.length) {
        throw failure('MODULE_STORAGE_COLUMN_AUTHORITY_CONFLICT', 'module create input produced more than one authority for a storage column', entity.entityId);
    }
    // APPROVED-AMOUNT-1: a line written into a record that was approved.
    const amountKept = await keepApprovedAmount(client, { view, storage }, entity, {
        recordId: input.recordId,
        company: writerCompany(entity, input),
        into: relations.flatMap(({ ownership, relationId }) => ownership === 'parentScopedChild'
            ? (input.relations[relationId] ?? [])
            : [])[0],
        creating: true,
    });
    await client.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)}
       (${columns.map(quoted).join(', ')})
     VALUES (${parameters.join(', ')})`, values);
    await amountKept();
    await requireStays(client, storage, catalog, entity.entityId, input.recordId, undefined, undefined, linksJudged(mode) ? [] : null);
    if (entity.legalEntity) {
        // The company the row was written with, as stored by this insert.
        const slot = parameters[columns.indexOf(entity.legalEntity.column)];
        const company = slot?.match(/^\$(\d+)$/u)
            ? values[Number(slot.slice(1)) - 1]
            : undefined;
        if (typeof company !== 'string')
            throw failure('MODULE_STORAGE_COLUMN_AUTHORITY_CONFLICT', 'a company-owned create names no company', entity.entityId);
        await recordCreations(client, entity, company, [input.recordId]);
    }
}
/** SMALL-GAPS-275: release verification fills every link of its made-up records
 * with a record of its own, so two of them never agree. As with a company's
 * calculations, its rule is for real records and is not asked of these. */
const linksJudged = (mode) => mode !== 'verificationSentinel';
/** EVERY-LINKED-1: what hangs on a finished record stays as it was asked for,
 * whichever writer comes; the refusal rolls the write back. */
async function requireStays(client, storage, catalog, entityId, recordId, operationId, before, differing = []) {
    const operations = parsePinnedOperationCatalog(catalog);
    const names = recordNames(client, storage, new Map(), new Set(), null);
    const sentence = (await notWhileFinished(client, storage, operations, { entityId, recordId, operationId }, names, before)) ??
        // SMALL-GAPS-275: whichever writer comes, two links lead to one record.
        (differing &&
            (await linksBrought(client, storage, operations, { entityId, recordId }, differing)));
    if (sentence)
        throw failure('MODULE_TRANSITION_GUARD_REFUSED', sentence, operationId);
}
async function requireExistingParentGuards(client, storage, entity, recordId, parentGuards, editCompany) {
    const relations = storage.relations.filter((relation) => relation.sourceEntityId === entity.entityId &&
        relation.ownership === 'parentScopedChild');
    for (const relation of relations) {
        const values = [recordId];
        const result = await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)} AS parent_record_id
              ${entity.legalEntity ? ', ' + quoted(entity.legalEntity.column) + ' AS company' : ''}
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(entity.recordIdentity.column)} = $1
          ${editCompanyClause(entity, values, editCompany)}`, values);
        if (result.rowCount !== 1) {
            throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found while resolving its parent guard');
        }
        const parentRecordId = result.rows[0]?.parent_record_id;
        if (parentRecordId === null && relation.relationColumn.nullable)
            continue;
        await requireRelationTarget(client, storage, relation, requiredUuid(parentRecordId, 'parentRecordId'), parentGuards, result.rows[0]?.company);
    }
}
/**
 * LINE-ROWS-1 (G6): the header of a line row is active and in one of the
 * compiled states, read FOR SHARE before the line moves. A guard naming a
 * relation the entity does not own refuses the whole move.
 */
async function requireParentStates(client, storage, entity, recordId, guard, company) {
    const relation = storage.relations.find((candidate) => candidate.relationId === guard.relationId &&
        candidate.sourceEntityId === entity.entityId &&
        candidate.ownership === 'parentScopedChild');
    if (!relation)
        throw failure('MODULE_RELATION_UNSUPPORTED', 'a line transition names a relation its entity does not own', guard.relationId);
    const lineValues = [recordId];
    const found = await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)} AS parent_record_id
            ${entity.legalEntity ? ', ' + quoted(entity.legalEntity.column) + ' AS company' : ''}
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, lineValues)}
      LIMIT 1`, lineValues);
    if (found.rowCount !== 1)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found while resolving its header');
    const header = requiredEntity(storage, relation.targetEntityId);
    const values = [];
    const result = await client.query(selectSql(header, [
        `${quoted(header.recordIdentity.column)} = ${parameter(values, requiredUuid(found.rows[0].parent_record_id, 'parentRecordId'))}`,
        ...(header.legalEntity && entity.legalEntity
            ? [
                `${quoted(header.legalEntity.column)} = ${parameter(values, found.rows[0].company)}`,
            ]
            : []),
    ], 'LIMIT 1 FOR SHARE'), values);
    const parent = result.rows[0] ? rawRecord(header, result.rows[0]) : null;
    if (!parent)
        throw failure('MODULE_RELATION_TARGET_NOT_FOUND', 'relation target was not found');
    const state = parent.values[guard.stateFieldId];
    if (parent.archivedAt !== null ||
        typeof state !== 'string' ||
        !guard.stateIds.includes(state))
        throw failure('MODULE_OPERATION_PRECONDITION_REFUSED', 'the header is not in a state in which its lines move', guard.relationId, 
        // SMALL-CURES-1: whose stage it is, so that the page names that one.
        {
            headerEntityId: header.entityId,
            ...(parent.archivedAt === null
                ? { headerStateFieldId: guard.stateFieldId }
                : { headerArchived: 'yes' }),
        });
}
async function requireRelationTarget(client, storage, relation, recordId, parentGuards, sourceCompany = null, scopedParentOrProgress = false) {
    const target = requiredEntity(storage, relation.targetEntityId);
    const values = [];
    const predicates = [
        `${quoted(target.recordIdentity.column)} = ${parameter(values, recordId)}`,
    ];
    // G16 A3: over a link whose foreign key carries the company, another
    // company's id is looked up in the writer's company, so it refuses exactly
    // as an unknown id does (no existence oracle across companies).
    const targetScope = companyScopedTargetColumn(target, relation, sourceCompany) ??
        (scopedParentOrProgress && sourceCompany
            ? target.legalEntity?.column
            : null);
    if (targetScope)
        predicates.push(`${quoted(targetScope)} = ${parameter(values, sourceCompany)}::uuid`);
    const result = await client.query(selectSql(target, predicates, 
    // Confirmed facts cannot be updated, archived or removed. A plain read
    // verifies the reference under the select policy. FOR SHARE would also
    // require a write policy, which these tables intentionally do not have.
    target.confirmedFact ? 'LIMIT 1' : 'LIMIT 1 FOR SHARE'), values);
    const parent = result.rows[0] ? rawRecord(target, result.rows[0]) : null;
    if (!parent) {
        // G16 A3 fix round: the failure names the writer's own link (schema, not
        // the target's existence), and is the same failure for another company's
        // id and an unknown id: same code, same subject, same message.
        throw failure('MODULE_RELATION_TARGET_NOT_FOUND', 'relation target was not found', relation.relationId);
    }
    if (relation.archiveBehavior === 'restrict' && parent.archivedAt !== null) {
        throw failure('MODULE_RELATION_VIOLATION', 'relation target cannot accept active dependents', relation.relationId);
    }
    if (relation.ownership === 'parentScopedChild') {
        for (const guard of parentGuards.filter((candidate) => candidate.parentEntityId === target.entityId)) {
            try {
                requirePrecondition(guard.precondition, parent.values, 'parent');
            }
            catch (error) {
                // SMALL-CURES-1: whose rule it is, so that the page names that stage.
                if (!(error instanceof ModuleRuntimeInterpreterError) ||
                    error.code !== 'MODULE_OPERATION_PRECONDITION_REFUSED')
                    throw error;
                throw failure(error.code, error.message, relation.relationId, {
                    headerEntityId: target.entityId,
                    headerOperationId: guard.operationId,
                });
            }
        }
    }
    return parent;
}
/** One implementation of the stored-owner predicate (X30 merge ruling 1.2(c)). */
function editCompanyClause(entity, values, company) {
    return approvalCompanyPredicate(entity, company, values);
}
function columnAssignments(entity, input, values) {
    const knownFields = new Map(entity.columns.map((column) => [column.canonicalFieldId, column]));
    return Object.entries(input.patch)
        .sort(compareEntry)
        .map(([fieldId, value]) => {
        const column = knownFields.get(fieldId);
        if (!column) {
            throw failure('MODULE_FIELD_UNSUPPORTED', `unknown field ${fieldId}`);
        }
        if (value === null && !column.nullable) {
            throw failure('MODULE_REQUIRED_FIELD_CLEAR_FORBIDDEN', `required field ${fieldId} cannot be cleared`);
        }
        return `${quoted(column.physicalName)} = ${parameter(values, databaseValue(value))}`;
    });
}
/**
 * LINES-MOVE-1: the one write that gives a line another record, inside the
 * move a person confirmed. Both records are held already, after the line
 * (ADR-0094 point 9). The new one is asked what a new line of it would be
 * asked: its company, that it is live, and that its lines may be edited in the
 * stage it stands in. What is held for the line goes with it.
 */
async function moveLine(client, storage, entity, request, input, move) {
    const relation = storage.relations.find((one) => one.relationId === move.relationId &&
        one.sourceEntityId === entity.entityId &&
        one.ownership === 'parentScopedChild');
    const company = input.editCompany ??
        (await readRecordCompany(client, entity, input.recordId));
    if (!relation || !company)
        throw failure('MODULE_RELATION_UNSUPPORTED', 'a line goes to a record of the type it belongs to', move.relationId);
    await requireRelationTarget(client, storage, relation, move.to, request.parentGuards, company, true);
    await updateRecord(client, { view: request.view, storage }, entity, input, {
        column: relation.relationColumn.physicalName,
        from: move.from,
        to: move.to,
    });
    const freed = await holdsFollowLine(client, storage, request.view.projections.operation.payload, request.context, company, { entityId: entity.entityId, recordId: input.recordId }, move);
    // Where the new record holds what its lines need, it holds for this one too,
    // as for a line that is saved there.
    await holdSavedLine(client, storage, request.view.projections.operation.payload, entity.entityId, input.recordId, request.context, company);
    // What the way back let go is held for the next in line.
    await passOn({ client, target: storage, view: request.view, scope: request.context }, { company, freed, by: { lineId: input.recordId } });
}
async function updateRecord(client, scope, entity, input, parent) {
    if (Object.keys(input.patch).length === 0 && !parent) {
        throw failure('MODULE_PATCH_EMPTY', 'update patch must not be empty');
    }
    // APPROVED-AMOUNT-1: every writer of a stored value asks this here.
    // A line that goes to another record changes both of them.
    const amountKept = await keepApprovedAmount(client, scope, entity, {
        recordId: input.recordId,
        company: input.editCompany,
        into: parent?.to,
    });
    const values = [];
    const assignments = columnAssignments(entity, input, values);
    for (const { column, target } of Object.values(input.startedLinks ?? {}))
        assignments.push(`${quoted(column)} = ${parameter(values, target)}::uuid`);
    if (parent)
        assignments.push(`${quoted(parent.column)} = ${parameter(values, parent.to)}::uuid`);
    assignments.push(`${quoted(entity.optimisticRevision.column)} = ${quoted(entity.optimisticRevision.column)} + 1`);
    const recordParameter = parameter(values, input.recordId);
    const revisionParameter = parameter(values, input.expectedRevision);
    const result = await client.query(`UPDATE north_star_module.${quoted(entity.physicalTableName)}
        SET ${assignments.join(', ')}
      WHERE ${quoted(entity.recordIdentity.column)} = ${recordParameter}
        AND ${quoted(entity.optimisticRevision.column)} = ${revisionParameter}
        AND ${quoted(entity.archive.archivedAtColumn)} IS NULL
        ${parent ? `AND ${quoted(parent.column)} = ${parameter(values, parent.from)}::uuid` : ''}
        ${editCompanyClause(entity, values, input.editCompany)}`, values);
    requireMutation(result.rowCount);
    await amountKept();
}
/**
 * LINK-SET-LATER S1 refusals (`docs/design-notes/LINK-SET-LATER.md` §3.5).
 * Plain sentences without type names: the record page (S4) names the type.
 */
export const LINK_SET_REFUSALS = Object.freeze({
    unavailable: {
        code: 'MODULE_LINK_SET_TARGET_UNAVAILABLE',
        message: "That record isn't available for this link.",
    },
    required: {
        code: 'MODULE_LINK_SET_REQUIRED',
        message: "This link is required, so it can't be cleared or changed here.",
    },
    archived: {
        code: 'MODULE_LINK_SET_RECORD_ARCHIVED',
        message: 'This record is archived. Restore it before changing its links, or ask someone who can restore it.',
    },
    state: {
        code: 'MODULE_LINK_SET_STATE',
        message: "This record can't be changed in its current state.",
    },
    self: {
        code: 'MODULE_LINK_SET_SELF',
        message: "A record can't be linked to itself.",
    },
    approval: {
        code: 'MODULE_LINK_SET_APPROVAL',
        message: "Changes to this record need approval right now, and links can't be sent for approval yet.",
    },
    noEdit: {
        code: 'MODULE_LINK_SET_NO_EDIT',
        message: "This record can't be edited, so its links can't be changed either.",
    },
    // LINK-SET-LATER S2, review N1: a set to the value the link already has
    // writes nothing and does not bump the revision (which would stop an open
    // customer decide link and make a drafted invoice need re-drafting).
    unchanged: {
        code: 'MODULE_LINK_SET_UNCHANGED',
        message: 'This link already points there, so nothing was changed.',
    },
    // PARTS-BY-SECTION-1 (A9): a link of a saved line, from any door but the
    // page of its record.
    line: {
        code: 'MODULE_LINK_SET_LINE',
        message: 'A saved line goes to another record only from the page of its record, where a person reads what moves and says yes. Nothing was changed.',
    },
    // LINES-FOLLOW-1: the item of a saved line.
    lineItem: {
        code: 'MODULE_LINK_SET_LINE',
        message: 'A person chooses the item of a saved line on the page of its record. Nothing was changed.',
    },
    lineItemEmpty: {
        code: 'MODULE_LINK_SET_LINE',
        message: 'Choose an item for this line, or leave it as it is. Nothing was changed.',
    },
    changed: {
        code: 'MODULE_LINK_SET_CHANGED',
        message: 'Something changed since you looked. Nothing was moved. Check it again.',
    },
    // Review N3: on a company-owned type the entry must name the record's
    // company; a set is never addressed as "whichever row has the id".
    company: {
        code: 'MODULE_LINK_SET_COMPANY_REQUIRED',
        message: 'Open this record from its company before changing its links.',
    },
    // LINK-SET-LATER S3: from any door but the page of the record.
    door: {
        code: 'MODULE_LINK_SET_DOOR',
        message: 'A link of a saved record is changed only on the page of the record, where a person reads what changes with it and says yes. Nothing was changed.',
    },
    // S3: what stands there is told with its way out by that page.
    rests: {
        code: 'MODULE_LINK_SET_RESTS',
        message: 'Something was done for this record already that goes by this link. Nothing was changed.',
    },
    moved: {
        code: 'MODULE_LINK_SET_MOVED',
        message: 'Something changed since you looked. Nothing was changed. Look at it again.',
    },
    // MOVE-IN-BOOKS-1: what rests on the place a booked record names.
    placeOut: {
        code: 'MODULE_LINK_SET_PLACE_OUT',
        message: 'This is out on a booking, so its place cannot change now. Nothing was changed. Take it back first, then change the place.',
    },
    placeBooked: {
        code: 'MODULE_LINK_SET_PLACE_BOOKED',
        message: 'This is booked, and it would be handed over from the place it names. Nothing was changed. Cancel the booking first, or move its stock back and leave the place as it is.',
    },
    placeStockHere: {
        code: 'MODULE_LINK_SET_PLACE_STOCK_HERE',
        message: 'Its stock still stands at the old place. Nothing was changed. Move one to the new place first with a stock transfer, then change the place. If it was moved already, other pieces of the same item lie at the old place and cannot be told apart from it: follow the item by number, or move the piece back.',
    },
    placeOwnOut: {
        code: 'MODULE_LINK_SET_PLACE_OWN_OUT',
        message: 'That is where this is when it is out, so it cannot also be kept there. Nothing was changed. Choose another place.',
    },
    placeStockNotThere: {
        code: 'MODULE_LINK_SET_PLACE_STOCK_NOT_THERE',
        message: 'No stock of it stands free at the new place. Nothing was changed. Move one there first with a stock transfer, then change the place.',
    },
    placeNumber: {
        code: 'MODULE_LINK_SET_PLACE_NUMBER',
        message: 'Its item is followed by number, and this record has none, so its stock cannot be found. Nothing was changed. Fill in its number first.',
    },
    placeMoved: {
        code: 'MODULE_LINK_SET_PLACE_MOVED',
        message: 'Its stock is being moved at this moment. Nothing was changed. Try again in a moment.',
    },
});
const STOCK_PLACE_REASONS = {
    booked: 'placeBooked',
    moved: 'placeMoved',
    number: 'placeNumber',
    out: 'placeOut',
    ownOut: 'placeOwnOut',
    stockHere: 'placeStockHere',
    stockNotThere: 'placeStockNotThere',
};
/**
 * LINK-SET-LATER S1 (P4, A6): the validation rules a set is checked by --
 * those of the record type's ACTIVE update operations in the pinned release
 * (and any bound to the set operation itself) that read through its link.
 * One list for the read authorization and for the evaluation.
 */
function linkSetBindings(request, relationId) {
    const projection = request.view.projections.formulaRule;
    if (!projection)
        return [];
    const { definition } = request;
    const entityId = 'entity' in definition.effect ? definition.effect.entity.targetId : null;
    const ids = new Set([definition.operationId]);
    for (const op of parsePinnedOperationCatalog(request.view.projections.operation.payload))
        if (op.lifecycle === 'active' &&
            op.effect.kind === 'updateRecordEffect' &&
            op.effect.entity.targetId === entityId)
            ids.add(op.operationId);
    return parseFormulaValidationBindings(projection.payload).filter((binding) => binding.rule.boundOperationIds.some((id) => ids.has(id)) &&
        ((binding.watchedRelationIds ?? []).includes(relationId) ||
            (binding.paths ?? []).some((path) => path.relationId === relationId)));
}
function linkSetRefusal(reason, subject) {
    const refusal = LINK_SET_REFUSALS[reason];
    return failure(refusal.code, refusal.message, subject);
}
/**
 * LINK-SET-LATER S1, writer steps 1-4 and 6 (note §2; ADR-0052 §4 amended):
 * everything a set must check, in this write's transaction, under the
 * record's row lock, before the one UPDATE (`setRecordLink`, step 5).
 */
async function prepareLinkSet(client, request, storage, entity, input, verifying, authorizedValidationReads, authorizeAggregate) {
    const { definition } = request;
    const linkSet = input.linkSet;
    const relation = storage.relations.find((candidate) => candidate.relationId === linkSet?.relationId &&
        candidate.sourceEntityId === entity.entityId);
    if (!linkSet || !relation)
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'a link change names a link of its own record type', definition.operationId);
    // Review N3: on a company-owned type the entry must name the company. (The
    // authorization stage has already read the owner by id; without a pin its
    // result is never used for a set, because the set is refused here.)
    if (entity.legalEntity && !request.recordCompanyId)
        throw linkSetRefusal('company', relation.relationId);
    // Step 1: the record, locked, in the company the write was authorized for
    // (pinned; `editCompany` comes from the locked owner read, never the body).
    const prior = await loadRawRecord(client, entity, input.recordId, true, [], true, input.editCompany);
    if (!prior)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    if (prior.archivedAt !== null)
        throw linkSetRefusal('archived', relation.relationId);
    if (prior.revision !== input.expectedRevision)
        throw failure('MODULE_REVISION_CONFLICT', 'module record revision does not match expectedRevision');
    // A required link is create-only (note §3.4): never cleared, never moved.
    // MOVE-IN-BOOKS-1: but for the place a booked record sits at, which may be
    // put right and never left empty.
    const operations = request.view.projections.operation.payload;
    const stockPlace = isStockPlace(operations, relation.relationId);
    // LINK-SET-LATER S3: nor for a link the owner lets change later; it goes to
    // another record and is never left empty.
    const later = definition.effect.kind === 'setRelationEffect' && definition.effect.later
        ? { asks: definition.effect.asks ?? [] }
        : null;
    if (!relation.relationColumn.nullable &&
        ((!stockPlace && !later) || linkSet.target === null))
        throw linkSetRefusal('required', relation.relationId);
    const change = activeLinkChange({
        operationId: definition.operationId,
        recordId: input.recordId,
        target: linkSet.target,
    });
    if (later && !change && !verifying)
        throw linkSetRefusal('door', relation.relationId);
    // A look is never written: it runs only where no commit can follow.
    if (change?.look && !rehearsingRecordWrite())
        throw linkSetRefusal('door', relation.relationId);
    await requireLineMoveAgreed(client, request, storage, entity, input);
    // Step 2 (P1, A6) and step 4 (A4, B1): the record type's ACTIVE update
    // operations in the pinned release, read now, not a copy made when the set
    // operation was emitted. None means no edit, so no link change either.
    const catalog = parsePinnedOperationCatalog(request.view.projections.operation.payload);
    const updates = catalog.filter((op) => op.lifecycle === 'active' &&
        op.effect.kind === 'updateRecordEffect' &&
        op.effect.entity.targetId === entity.entityId);
    if (!updates.length)
        throw linkSetRefusal('noEdit', relation.relationId);
    for (const update of updates) {
        if (!update.changeApproval)
            continue;
        const gate = await gateChangeApproval(client, storage, entity, { view: request.view, definition: update, input: request.input }, input.recordId, input.editCompany ?? null);
        if (gate.outcome !== 'direct')
            throw linkSetRefusal('approval', relation.relationId);
    }
    try {
        for (const update of updates)
            requirePrecondition(update.precondition, prior.values, 'prior');
        requirePrecondition(definition.precondition, prior.values, 'prior');
    }
    catch (error) {
        // Review N2: only a precondition that does not hold is "can't be changed
        // in its current state"; an unexecutable one keeps its own name.
        if (error.code !==
            'MODULE_OPERATION_PRECONDITION_REFUSED')
            throw error;
        throw linkSetRefusal('state', relation.relationId);
    }
    // The prior link value, for the audit row and the "nothing changed" case.
    const priorValues = [input.recordId];
    const priorLink = (await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)}::text AS target
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE ${quoted(entity.recordIdentity.column)} = $1${editCompanyClause(entity, priorValues, input.editCompany)}`, priorValues)).rows[0]?.target;
    if (priorLink === undefined)
        throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found');
    // Step 3 (P3, A5, B4, P7): one failure, one code, subject and message, for
    // an unknown, another company's, an archived or an unreadable target.
    const target = linkSet.target;
    if (target !== null) {
        if (target === input.recordId &&
            relation.targetEntityId === entity.entityId)
            throw linkSetRefusal('self', relation.relationId);
        if (linkSet.targetReadable !== true)
            throw linkSetRefusal('unavailable', relation.relationId);
        const sourceCompany = input.editCompany ??
            (entity.legalEntity
                ? await readRecordCompany(client, entity, input.recordId, {
                    pinnedCompany: input.editCompany,
                })
                : null);
        let found;
        try {
            found = await requireRelationTarget(client, storage, relation, target, [], sourceCompany);
        }
        catch (error) {
            // Review N2: only "not found" and "archived" become the one plain
            // refusal; a deadlock or a lost connection keeps its own name.
            const code = error.code;
            if (code !== 'MODULE_RELATION_TARGET_NOT_FOUND' &&
                code !== 'MODULE_RELATION_VIOLATION')
                throw error;
            throw linkSetRefusal('unavailable', relation.relationId);
        }
        // B4 (i): an archived target is refused for EVERY link, stricter than
        // create (which refuses it only for a restrict link).
        if (found.archivedAt !== null)
            throw linkSetRefusal('unavailable', relation.relationId);
    }
    // Review N1: after the target checks (so an unreadable target still reads
    // as unavailable), a set to the stored value writes nothing.
    if ((priorLink?.toLowerCase() ?? null) === (target?.toLowerCase() ?? null))
        throw linkSetRefusal('unchanged', relation.relationId);
    // LINK-SET-LATER S3: does something really stand on it? Asked with the
    // record's row held, so nothing is made, billed, shipped or booked beside it.
    if (later && change) {
        const { rests, waits, agreed } = await linkRestsNow(client, storage, request.view, request.context, {
            entityId: entity.entityId,
            recordId: input.recordId,
            company: input.editCompany ?? null,
            values: prior.values,
        }, later.asks, {
            relationId: relation.relationId,
            targetEntityId: relation.targetEntityId,
            now: priorLink?.toLowerCase() ?? null,
        });
        change.rests = rests;
        if (rests.length)
            throw linkSetRefusal('rests', relation.relationId);
        // Another customer: his predecessor's papers and links stop with it.
        const stop = later.asks.includes('sent');
        const [stops, papers] = input.editCompany
            ? await asTrustedRuntimeLogin(client, async () => {
                const { rows } = await client.query(stop
                    ? 'SELECT links, papers FROM platform.contact_change_stops($1,$2,$3)'
                    : 'SELECT platform.contact_open_link_count($1,$2,$3,$4) AS links, 0 AS papers', [
                    input.editCompany,
                    entity.entityId,
                    input.recordId,
                    ...(stop ? [] : [relation.relationId]),
                ]);
                return [rows[0]?.links ?? 0, rows[0]?.papers ?? 0];
            })
            : [0, 0];
        change.found = {
            from: priorLink?.toLowerCase() ?? null,
            waits,
            agreed,
            stops: stops,
            papers: papers,
        };
        change.counted = await countedWork(client, storage, operations, {
            entityId: entity.entityId,
            recordId: input.recordId,
            company: input.editCompany ?? null,
        });
        change.following = true;
    }
    // MOVE-IN-BOOKS-1: the place and the stock never disagree.
    if (stockPlace) {
        const rests = await stockPlaceRest(client, storage, operations, {
            relationId: relation.relationId,
            recordId: input.recordId,
            // Such a record belongs to one company, which the entry named (N3).
            company: input.editCompany ?? request.recordCompanyId,
            target,
        }, request.context);
        if (rests && typeof rests === 'object')
            throw failure('MODULE_LINK_SET_PLACE_LOST', `This was reported lost on ${companyDayWords(rests.lostOn, 'UTC')}, so it lies nowhere and its place cannot change. Nothing was changed. Take that report back where it was made; its place can then be changed again.`, relation.relationId);
        if (rests)
            throw linkSetRefusal(STOCK_PLACE_REASONS[rests], relation.relationId);
    }
    // Step 4 (P4, A6): every validation rule of the type's active update
    // operations that reads through this link, against the NEW target.
    const projection = request.view.projections.formulaRule;
    const bindings = linkSetBindings(request, relation.relationId);
    if (bindings.length)
        await requireFormulaValidation(client, request, storage, entity, input, bindings, verifying && projection
            ? formulaVerificationBusinessDate(projection.payload)
            : null, authorizedValidationReads, prior, authorizeAggregate);
    // Step 6: one audit row, as a created link is recorded (INTERNAL).
    return {
        changes: [
            Object.freeze({
                classification: 'INTERNAL',
                fieldId: auditFieldId(relation.relationId),
                newState: valueState(target),
                oldState: valueState(priorLink),
            }),
            // B5: a paper made before this names the one it named then.
            ...(later && later.asks.includes('sent')
                ? [
                    Object.freeze({
                        classification: 'INTERNAL',
                        fieldId: PAPERS_ENDED,
                        newState: valueState(true),
                        oldState: valueState(null),
                    }),
                ]
                : []),
        ],
        expectedRevision: input.expectedRevision,
        input,
        projectedRevision: prior.revision + 1,
        recordId: input.recordId,
    };
}
/**
 * PARTS-BY-SECTION-1, A9's header guard: a line that is held is followed by
 * its record (ADR-0094 point 9: line, then header), and only then is what the
 * person agreed to read again, the revision of that record with it. A line
 * goes where an edit of it is allowed: not while a slip waits, nor once it is
 * billed. The record's own states are asked with the write itself.
 */
async function requireLineMoveAgreed(client, request, storage, entity, input) {
    const parent = storage.relations.find((relation) => relation.sourceEntityId === entity.entityId &&
        relation.ownership === 'parentScopedChild');
    if (!parent)
        return;
    const { linkSet, recordId, editCompany } = input;
    const { operationId } = request.definition;
    const catalog = request.view.projections.operation.payload;
    const asEdit = {
        operationId,
        effectKind: 'updateRecordEffect',
        entityId: entity.entityId,
        recordId,
        relations: {},
        company: () => Promise.resolve(editCompany),
    };
    const refuse = (code, message) => failure(code, message, operationId);
    // LINES-FOLLOW-1: the item of a line, chosen on the page of its record. It
    // asks what an edit of the line asks: no slip waits, no hold stands in the
    // way, and it is on no invoice.
    if (lineItemSetters(catalog).get(operationId) === linkSet.relationId) {
        if (request.channel !== 'UI' || !editCompany)
            throw linkSetRefusal('lineItem', linkSet.relationId);
        if (linkSet.target === null)
            throw linkSetRefusal('lineItemEmpty', linkSet.relationId);
        await requireNothingWaiting(client, storage, catalog, asEdit, refuse);
        await applyLineStockHold(client, storage, catalog, asEdit, request.context, refuse);
        await requireNotInvoiced(client, storage, request.view.projections.surface.payload, catalog, asEdit, refuse);
        return;
    }
    const move = activeLineCostMove({
        entityId: entity.entityId,
        recordId,
        operationId,
        target: linkSet.target,
    });
    if (!move || !editCompany)
        throw linkSetRefusal('line', linkSet.relationId);
    const header = requiredEntity(storage, parent.targetEntityId);
    const held = await client.query(`SELECT FROM north_star_module.${quoted(header.physicalTableName)} h
      WHERE h.${quoted(header.legalEntity.column)} = $2::uuid
        AND h.${quoted(header.recordIdentity.column)} =
          (SELECT l.${quoted(parent.relationColumn.physicalName)}
             FROM north_star_module.${quoted(entity.physicalTableName)} l
            WHERE l.${quoted(entity.recordIdentity.column)} = $1
              AND l.${quoted(entity.legalEntity.column)} = $2::uuid)
      FOR SHARE`, [recordId, editCompany]);
    if (held.rowCount !== 1 || !(await move.agreed(client)))
        throw linkSetRefusal('changed', linkSet.relationId);
    await requireNothingWaiting(client, storage, catalog, asEdit, refuse);
    await requireNotInvoiced(client, storage, request.view.projections.surface.payload, catalog, asEdit, refuse);
}
/**
 * LINK-SET-LATER S1, writer step 5: one UPDATE of the link column, pinned to
 * the expected revision, the live row and the stored owner's company.
 */
async function setRecordLink(client, view, storage, entity, input) {
    const relation = storage.relations.find((candidate) => candidate.relationId === input.linkSet?.relationId &&
        candidate.sourceEntityId === entity.entityId);
    if (!input.linkSet || !relation)
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'a link change names a link of its own record type');
    await requireAmountLinkKept(client, { view, storage }, entity, { recordId: input.recordId, company: input.editCompany }, relation.relationId);
    // APPROVED-AMOUNT-1: a line that goes to another record changes both.
    const amountKept = await keepApprovedAmount(client, { view, storage }, entity, {
        recordId: input.recordId,
        company: input.editCompany,
        into: relation.ownership === 'parentScopedChild'
            ? input.linkSet.target
            : null,
        ownValuesStay: true,
    });
    const values = [];
    const result = await client.query(`UPDATE north_star_module.${quoted(entity.physicalTableName)}
        SET ${quoted(relation.relationColumn.physicalName)} = ${parameter(values, input.linkSet.target)}::uuid,
            ${quoted(entity.optimisticRevision.column)} = ${quoted(entity.optimisticRevision.column)} + 1
      WHERE ${quoted(entity.recordIdentity.column)} = ${parameter(values, input.recordId)}
        AND ${quoted(entity.optimisticRevision.column)} = ${parameter(values, input.expectedRevision)}
        AND ${quoted(entity.archive.archivedAtColumn)} IS NULL ${editCompanyClause(entity, values, input.editCompany)}`, values);
    requireMutation(result.rowCount);
    await amountKept();
}
/**
 * The transition writer. Everything a named document transition needs is
 * already here in the generic press and none of it is new:
 *
 *  - the target is `effect.toStateId`, a COMPILED constant. The caller's input
 *    is `['expectedRevision','recordId']` and carries no patch at all, so there
 *    is no argument through which a target could be supplied.
 *  - `expectedRevision` pins the row, exactly as `updateRecord` does.
 *  - `fromStateId` pins the prior state IN THE SAME `WHERE`, so a concurrent
 *    winner leaves this statement matching zero rows.
 *  - one `UPDATE`, `requireMutation` on the row count: written exactly once.
 */
async function transitionRecordState(client, storage, entity, request, input) {
    const { view, definition } = request;
    if (definition.effect.kind !== 'transitionStateEffect') {
        throw failure('MODULE_FIELD_UNSUPPORTED', 'effect is not a transition');
    }
    const effect = definition.effect;
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === effect.stateFieldId);
    if (!column) {
        throw failure('MODULE_FIELD_UNSUPPORTED', `state field ${effect.stateFieldId} has no column`);
    }
    // APPROVED-AMOUNT-1: a move that writes values, also the approved one itself.
    const amountKept = await keepApprovedAmount(client, { view, storage }, entity, {
        recordId: input.recordId,
        company: input.editCompany,
        pressing: definition.operationId,
        ownValuesStay: Object.keys(input.patch).length === 0,
    });
    const values = [];
    const result = await client.query(`UPDATE north_star_module.${quoted(entity.physicalTableName)}
        SET ${[...columnAssignments(entity, input, values), `${quoted(column.physicalName)} = ${parameter(values, effect.toStateId)}`].join(', ')},
            ${quoted(entity.optimisticRevision.column)} = ${quoted(entity.optimisticRevision.column)} + 1
      WHERE ${quoted(entity.recordIdentity.column)} = ${parameter(values, input.recordId)}
        AND ${quoted(entity.optimisticRevision.column)} = ${parameter(values, input.expectedRevision)}
        AND ${quoted(column.physicalName)} = ${parameter(values, effect.fromStateId)}
        AND ${quoted(entity.archive.archivedAtColumn)} IS NULL${approvalCompanyPredicate(entity, input.editCompany, values)}
      ${entity.legalEntity ? `RETURNING ${quoted(entity.legalEntity.column)} AS company` : ''}`, values);
    requireMutation(result.rowCount);
    // X30 (X15): the single state writer's check, in this transaction (a
    // refusal rolls the UPDATE back): an approved edge moves only with a
    // decision this transaction consumed.
    const stored = entity.legalEntity
        ? result.rows[0]?.company
        : null;
    await assertRecordStateMove(client, view, definition, {
        entityId: entity.entityId,
        stateFieldId: effect.stateFieldId,
        fromStateId: effect.fromStateId,
        toStateId: effect.toStateId,
        recordId: input.recordId,
        legalEntityId: typeof stored === 'string' ? stored : null,
    });
    await requireConditionsMet(client, storage, request, input.recordId, typeof stored === 'string' ? stored : null);
    await requireNotHeld(client, storage, entity, request, input.recordId, typeof stored === 'string' ? stored : null);
    if (entity.legalEntity) {
        // ADR-0073 A1 (O1): name this move with the company the row was written in.
        const company = result.rows[0]
            ?.company;
        if (typeof company !== 'string')
            throw failure('MODULE_STORAGE_COLUMN_AUTHORITY_CONFLICT', 'a company-owned transition names no company', entity.entityId);
        await recordTransitions(client, entity, column.physicalName, company, input.recordId, effect.fromStateId, effect.toStateId);
        // BOOKING-EDGES-1: what it has it still has, unless this cancels it. A
        // step of its own is written once the linked record moved.
        await writeOwnMove(client, view, parsePinnedOperationCatalog(view.projections.operation.payload), { entityId: entity.entityId, recordId: input.recordId }, definition.operationId, effect.cancels === true &&
            !effect.linkedSteps?.some((step) => step.operationKind === 'move'));
        await amountKept();
        // LINKED-STEP S1 (A3): the company this UPDATE returned.
        return company;
    }
    await amountKept();
    return null;
}
const rowsOfConditions = (effect) => effect.conditions ?? [];
/** BOOKING-EDGES-1 (N8): a move's compiled conditions of one kind. */
const conditionsOf = (definition, otherwise) => definition.effect.kind === 'transitionStateEffect'
    ? (definition.effect.conditions ?? []).filter((condition) => condition.otherwise === otherwise)
    : [];
/** SELL-HOME-1: this move waits until nothing has its record. */
const asksNobodyHas = (definition) => [
    ...conditionsOf(definition, 'refuse'),
    ...conditionsOf(definition, 'warn'),
].some((one) => one.kind === 'notBooked' && one.nobodyHas === true);
/** HIRE-RIGHT-1: a move into a status that lets later bookings stand warns of
 * them, as if the owner had asked for it on the action. */
const saysWhoWaits = (operations, definition) => sendsWhereLaterIsBooked(operations, definition.effect)
    ? {
        ...definition,
        effect: {
            ...definition.effect,
            conditions: [
                ...(definition.effect
                    .conditions ?? []),
                { kind: 'notBooked', otherwise: 'warn' },
            ],
        },
    }
    : definition;
/**
 * BOOKING-EDGES-1: the get that decides, for each other record type a move's
 * sentence may name, whether this person may be told the name.
 */
function namingReads(view, definition) {
    const reads = new Map();
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    for (const link of linksThatHold(catalog, definition.effect))
        reads.set(link.entityId, link.readQueryId);
    // SELL-HOME-1: who may have it, and its stock, also for the way back.
    const beside = stockBesideMove(catalog, definition.effect);
    if (beside || asksNobodyHas(definition)) {
        const { targetId } = definition.effect.entity;
        for (const read of recordFactReads({ kind: 'notBooked', nobodyHas: true, otherwise: 'warn' }, targetId, factCatalogs(view)))
            reads.set(read.of, read.queryId);
    }
    if (definition.effect.kind !== 'transitionStateEffect')
        return reads;
    const entityId = definition.effect.entity.targetId;
    for (const condition of [
        ...conditionsOf(definition, 'refuse'),
        ...conditionsOf(definition, 'warn'),
    ])
        // FACTS-1: each fact names the reads its sentence rests on.
        for (const read of recordFactReads(condition, entityId, factCatalogs(view)))
            reads.set(read.of, read.queryId);
    return reads;
}
/** Records in words: a type's label always, a title only where `readable`
 * holds the type's own get. `own` is the record the person is acting on. */
function recordNames(client, storage, reads, readable, 
/** The company `readable` was decided in; another company's record has no
 * name here, as row security knows only the tenant (SELL-HOME-1). */
company) {
    const labels = storage.guardLabels;
    const kept = ownAmong.get(readable);
    /** One question for each record type, whatever number of records. */
    const told = async (ones) => {
        const ids = new Map();
        for (const { entityId, recordId } of ones)
            ids.set(entityId, (ids.get(entityId) ?? new Set()).add(recordId));
        const found = new Map();
        for (const [entityId, records] of kept ? ids : []) {
            const queryId = reads.get(entityId);
            if (!queryId || !readable.has(queryId))
                continue;
            const of = requiredEntity(storage, entityId);
            if (of.legalEntity && company === null)
                continue;
            const column = labels && listTitleColumn(labels, of, queryId);
            const values = [[...records]];
            const theirs = [];
            appendQueryFilterPredicates(of, (kept.get(entityId) ?? []).map((plan) => resolveOwnRecords(storage, plan)), values, theirs);
            const { rows } = await client.query(`SELECT ${quoted(of.recordIdentity.column)}::text AS id,
                ${column ? `${quoted(column.physicalName)}::text` : 'NULL::text'} AS title
           FROM north_star_module.${quoted(of.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(of.recordIdentity.column)} = ANY($1::uuid[])
            ${theirs.map((one) => `AND ${one}`).join(' ')}${approvalCompanyPredicate(of, company, values)}`, values);
            for (const { id, title } of rows)
                found.set(`${entityId} ${id}`, { title: title?.trim() || null });
        }
        return (entityId, recordId) => found.get(`${entityId} ${recordId.toLowerCase()}`) ?? null;
    };
    const one = async (entityId, recordId) => (await told([{ entityId, recordId }]))(entityId, recordId);
    return {
        // The record the person acts on: they were let in to it before.
        own: async (entityId, recordId) => {
            const of = requiredEntity(storage, entityId);
            const column = labels && listTitleColumn(labels, of);
            if (!column)
                return '';
            const { rows } = await client.query(`SELECT ${quoted(column.physicalName)}::text AS title
           FROM north_star_module.${quoted(of.physicalTableName)}
          WHERE ${quoted(of.recordIdentity.column)} = $1`, [recordId]);
            return rows[0]?.title?.trim() ?? '';
        },
        mayRead: (queryId) => readable.has(queryId),
        onlyTheirs: (entityId) => kept?.has(entityId) ?? true,
        told,
        isTheirs: async (entityId, recordId) => (await one(entityId, recordId)) !== null,
        type: (entityId) => String(labels?.entities.find((e) => e.entityId === entityId)?.label ??
            'record'),
        title: async (entityId, recordId) => (await one(entityId, recordId))?.title ?? null,
        state: (entityId, stateId) => String(labels?.stateMachines
            .filter((m) => m.lifecycle !== 'retired' &&
            isRecord(m.entity) &&
            m.entity.targetId === entityId)
            .flatMap((m) => (m.states ?? []))
            .find((state) => state.stateId === stateId)?.label ?? 'another state'),
    };
}
/** CREDIT-LIMIT-2: refuses a write with which agreed work goes above a limit,
 * in the words this person may read. */
const askedLimit = (client, storage, request, authorizedValidationReads, writtenIn) => async (rule, entityId, recordId, after) => {
    const company = await writtenIn();
    const reads = new Map(recordFactReads(rule, entityId, factCatalogs(request.view)).map((read) => [read.of, read.queryId]));
    const names = recordNames(client, storage, reads, authorizedValidationReads, company);
    const answer = await creditLimitAnswer({
        client,
        storage,
        given: {
            view: request.view,
            releaseId: request.view.release.releaseId,
            principalId: request.view.principalId,
            entityId,
            recordId,
            company,
            subject: (await names.own(entityId, recordId)) || names.type(entityId),
        },
        condition: { ...rule, otherwise: 'refuse' },
        names,
    }, false, after);
    if (answer?.over)
        throw failure(RECORD_KEPT, MOVE_CONDITION_SENTENCES.refused(request.definition.label ?? 'This change', answer.fact.sentence), request.definition.operationId);
};
/** LINK-SET-LATER S3: the limit, once prices and totals have followed. */
const requireLimitOfLinked = (client, storage, request, entity, recordId, before, company, authorizedValidationReads) => withModuleRuntimeRole(client, () => requireCountedWithinLimit(client, storage, request.view.projections.operation.payload, { entityId: entity.entityId, recordId, company }, before, askedLimit(client, storage, request, authorizedValidationReads, () => Promise.resolve(company))));
/** CREDIT-LIMIT-2: the reads that decide whether whoever writes a record that
 * may count as agreed work, or a line of one, may be told the figures. */
const creditReadsOfWrite = (view, { effect }) => {
    const written = 'entity' in effect
        ? effect.entity?.targetId
        : undefined;
    return creditLimitRules(view.projections.operation.payload).flatMap((rule) => rule.works.some((work) => work.entityId === written || work.amount.lineEntityId === written)
        ? recordFactReads(rule, written, factCatalogs(view)).map(({ queryId }) => queryId)
        : []);
};
/** CREDIT-LIMIT-2: a move's credit limits, looked at without holding anything;
 * GOING-OUT-1: and whether its bills are paid. */
const creditLimitsOf = (definition) => [
    ...conditionsOf(definition, 'refuse'),
    ...conditionsOf(definition, 'warn'),
].flatMap((condition) => condition.kind === 'creditLimit' || condition.kind === 'billsPaid'
    ? [
        {
            stops: condition.otherwise === 'refuse',
            rule: { ...condition, otherwise: 'warn' },
        },
    ]
    : []);
async function creditFiguresOf(client, storage, view, definition, recordId, company, conditions, readable) {
    const said = [];
    for (const { stops, rule } of conditions) {
        const { given, names } = await conditionSubject(client, storage, view, definition, recordId, company, readable);
        const answer = await figuresOf({ client, storage, given, condition: rule, names }, false);
        said.push({
            // One that will be stopped is no warning a person may confirm: the
            // review says it as the refusal it is (`previewMoveStop`).
            sentence: stops && answer?.over ? null : (answer?.fact.sentence ?? null),
            seen: figuresSeen(answer),
        });
    }
    return said;
}
async function unmetConditionsOf(client, storage, view, definition, recordId, company, conditions, readable, pressing) {
    if (definition.effect.kind !== 'transitionStateEffect')
        return [];
    const { given, names } = await conditionSubject(client, storage, view, definition, recordId, company, readable);
    return unmetConditions(client, storage, pressing ? { ...given, pressing } : given, conditions, names);
}
/** What the conditions of a move are asked of, and how records are named. */
async function conditionSubject(client, storage, view, definition, recordId, company, readable) {
    const entityId = definition.effect.entity.targetId;
    const names = recordNames(client, storage, namingReads(view, definition), readable, company);
    return {
        names,
        given: {
            view,
            releaseId: view.release.releaseId,
            principalId: view.principalId,
            entityId,
            recordId,
            company,
            subject: (await names.own(entityId, recordId)) || names.type(entityId),
            stops: ownClockOuts(parsePinnedOperationCatalog(view.projections.operation.payload), definition),
        },
    };
}
/** BOOKING-EDGES-1 (N8): under the row lock this move's UPDATE took, for
 * every route; the refusal rolls the move back. */
async function requireConditionsMet(client, storage, request, recordId, company) {
    const conditions = conditionsOf(request.definition, 'refuse');
    // CREDIT-LIMIT-2: the yes that lets a record through holds for the figures
    // it was given to (design read, D3).
    // Where an action lets it through two of them, each has its own name.
    const given_ = isRecord(request.input) ? request.input[FIGURES_SEEN] : null;
    const seen = typeof given_ === 'string' ? given_.split('.') : [];
    for (const condition of conditionsOf(request.definition, 'warn'))
        if (condition.kind === 'creditLimit' || condition.kind === 'billsPaid') {
            const { given, names } = await conditionSubject(client, storage, request.view, request.definition, recordId, company, holderReads.get(request) ?? new Set());
            const wrong = await throughRefusal({ client, storage, given, condition, names }, seen.shift());
            if (wrong)
                throw failure('MODULE_TRANSITION_GUARD_REFUSED', MOVE_CONDITION_SENTENCES.refused(request.definition.label ?? 'This move', wrong), request.definition.operationId);
        }
    if (!conditions.length)
        return;
    const [fact] = await unmetConditionsOf(client, storage, request.view, request.definition, recordId, company, conditions, holderReads.get(request) ?? new Set(), pressedOn.get(request));
    if (fact)
        throw failure('MODULE_TRANSITION_GUARD_REFUSED', MOVE_CONDITION_SENTENCES.refused(request.definition.label ?? 'This move', fact), request.definition.operationId);
}
/**
 * BOOKING-EDGES-1: a record others hold out of service goes back only when all
 * let go. Asked under the row lock this move's UPDATE took, for a press by
 * hand, a linked step, an approved request and a workflow alike.
 */
async function requireNotHeld(client, storage, entity, request, recordId, company) {
    const { view, definition } = request;
    const links = linksThatHold(parsePinnedOperationCatalog(view.projections.operation.payload), definition.effect);
    const { holders } = await readHolds(client, view.release.releaseId, links, recordId, null);
    if (!holders.length)
        return;
    const names = recordNames(client, storage, namingReads(view, definition), holderReads.get(request) ?? new Set(), company);
    const subject = (await names.own(entity.entityId, recordId)) || names.type(entity.entityId);
    throw failure(RECORD_STILL_HELD, `${subject} stays as it is: ${stillHeldBy(await holderTitles(names, holders))}. Finish that first, or archive it if nothing on it is left to do. Nothing was changed.`, definition.operationId);
}
/** The links whose holds this write ends, with the held type's own get. A
 * step of the move itself says in its own line what becomes of its record. */
function endedLinks(view, { effect }) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const steps = effect.kind === 'transitionStateEffect' && effect.cancels === true
        ? (effect.linkedSteps ?? [])
        : effect.kind === 'archiveRecordEffect'
            ? []
            : null;
    const ended = steps ? holdLinks(catalog) : finishedLinks(catalog, effect);
    return ended.flatMap((link) => {
        const held = catalog.find(({ effect: of }) => of.kind === 'transitionStateEffect' &&
            of.entity.targetId === link.heldEntityId);
        return held &&
            link.entityId === effect.entity.targetId &&
            !steps?.some((step) => step.relationId === link.relationId)
            ? [{ ...link, heldReadQueryId: held.readBackQueryId }]
            : [];
    });
}
/** Where a record is left that `recordId` has and is about to let go. */
async function leftWhere(client, storage, releaseId, link, recordId, reads, granted, company) {
    const entity = requiredEntity(storage, link.entityId);
    const column = storage.relations.find((relation) => relation.relationId === link.relationId)?.relationColumn;
    const state = requiredEntity(storage, link.heldEntityId).columns.find((candidate) => candidate.canonicalFieldId === link.heldStateFieldId);
    if (!column || !state)
        return [];
    const held = requiredEntity(storage, link.heldEntityId);
    const linked = await withModuleRuntimeRole(client, () => client.query(`SELECT ${quoted(column.physicalName)}::text AS id
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE ${quoted(entity.recordIdentity.column)} = $1`, [recordId]));
    if (!linked.rows[0]?.id)
        return [];
    // The one it has now, where its booking exchanged the one the link names.
    const heldId = await unitNow(client, releaseId, { entityId: link.entityId, recordId }, link.relationId, link.heldEntityId, linked.rows[0].id, false);
    const found = await withModuleRuntimeRole(client, () => client.query(`SELECT held.${quoted(held.recordIdentity.column)}::text AS id, held.${quoted(state.physicalName)}::text AS state
         FROM north_star_module.${quoted(held.physicalTableName)} AS held
        WHERE held.${quoted(held.recordIdentity.column)} = $1`, [heldId]));
    const [at] = found.rows;
    if (!at)
        return [];
    const { holders } = await readHolds(client, releaseId, [link], at.id, null);
    if (!holders.some((one) => one.recordId === recordId))
        return [];
    return withModuleRuntimeRole(client, async () => {
        const names = recordNames(client, storage, reads, granted, company);
        const title = await names.title(link.heldEntityId, at.id);
        return [
            MOVE_CONDITION_SENTENCES.left(names.type(link.heldEntityId), title, title ? names.state(link.heldEntityId, at.state) : null),
        ];
    });
}
/**
 * GREEN-TAG-1: before the yes to a step that opens a record: that the new
 * record then has what this one had, and who else has it, named only to a
 * person who may read them. `passed`: the types of what is taken over.
 */
async function openingAhead(client, storage, request, readable) {
    const { opens } = request.definition;
    const sentences = [];
    const passed = new Set();
    if (!opens)
        return { sentences, passed };
    const catalog = parsePinnedOperationCatalog(request.view.projections.operation.payload);
    const { ahead, already } = await aheadOfOpening(client, storage, request);
    if (already) {
        const get = catalog.find(({ lifecycle, effect }) => lifecycle !== 'retired' &&
            effect.kind === 'createRecordEffect' &&
            effect.entity.targetId === opens.entityId);
        const reads = new Map(get ? [[opens.entityId, get.readBackQueryId]] : []);
        const granted = await readable(reads);
        sentences.push(await withModuleRuntimeRole(client, async () => {
            const names = recordNames(client, storage, reads, granted, request.company);
            return MOVE_CONDITION_SENTENCES.openAlready(names.type(opens.entityId), await names.title(opens.entityId, already));
        }));
    }
    for (const one of ahead) {
        // Said here either way: what becomes of it is not left out, nor said twice.
        if (one.passes || already)
            passed.add(one.heldEntityId);
        const reads = new Map(holdLinks(catalog)
            .filter((link) => link.heldEntityId === one.heldEntityId)
            .map((link) => [link.entityId, link.readQueryId]));
        const held = catalog.find(({ effect }) => effect.kind === 'transitionStateEffect' &&
            effect.entity.targetId === one.heldEntityId);
        if (held)
            reads.set(one.heldEntityId, held.readBackQueryId);
        const granted = await readable(reads);
        sentences.push(await withModuleRuntimeRole(client, async () => {
            const names = recordNames(client, storage, reads, granted, request.company);
            const type = names.type(one.heldEntityId);
            const title = await names.title(one.heldEntityId, one.heldId);
            const say = one.passes
                ? already
                    ? MOVE_CONDITION_SENTENCES.openTakes
                    : MOVE_CONDITION_SENTENCES.passesOn
                : already
                    ? one.keeps
                        ? MOVE_CONDITION_SENTENCES.openKeeps
                        : MOVE_CONDITION_SENTENCES.openLeaves
                    : MOVE_CONDITION_SENTENCES.sharedWith;
            return say(names.type(opens.entityId), title ? `${type} ${title}` : `the linked ${type}`, one.others.length
                ? stillHeldBy(await holderTitles(names, one.others))
                : null);
        }));
    }
    return { sentences, passed };
}
/** Each holder's type and title, null where this person may not read it. */
async function holderTitles(names, holders) {
    const told = await names.told(holders);
    return holders.map(({ entityId, recordId }) => {
        const title = told(entityId, recordId)?.title;
        return title ? `${names.type(entityId)} ${title}` : null;
    });
}
async function setArchiveState(client, view, storage, entity, input, archive, 
/** JOB-RIGHT-1: links that stay when the record they name is archived. */
staysLinked) {
    if (archive) {
        await lockLifecycleRecord(client, entity, input.recordId);
        // MERGE-RECORDS-1: a merge has judged every record that names this one
        // (finished history stays, anything open refused) in this transaction.
        if (!activeMerge(entity.entityId, input.recordId)?.checked)
            await assertNoActiveDependents(client, storage, entity, input.recordId, staysLinked);
    }
    else {
        await assertRestorableRelations(client, storage, entity, input.recordId, staysLinked);
    }
    const values = [];
    const recordParameter = parameter(values, input.recordId);
    const revisionParameter = parameter(values, input.expectedRevision);
    // APPROVED-AMOUNT-1: a line taken off, or put back.
    const amountKept = await keepApprovedAmount(client, { view, storage }, entity, {
        recordId: input.recordId,
        company: input.editCompany,
        ownValuesStay: Object.keys(input.patch).length === 0,
    });
    const clears = entity.columns
        .filter((column) => Object.hasOwn(input.patch, column.canonicalFieldId))
        .map((column) => `, ${quoted(column.physicalName)} = NULL`)
        .join('');
    const result = await client.query(`UPDATE north_star_module.${quoted(entity.physicalTableName)}
        SET ${quoted(entity.archive.archivedAtColumn)} = ${archive ? 'clock_timestamp()' : 'NULL'},
            ${quoted(entity.optimisticRevision.column)} = ${quoted(entity.optimisticRevision.column)} + 1${clears}
      WHERE ${quoted(entity.recordIdentity.column)} = ${recordParameter}
        AND ${quoted(entity.optimisticRevision.column)} = ${revisionParameter}
        AND ${quoted(entity.archive.archivedAtColumn)} IS ${archive ? 'NULL' : 'NOT NULL'}${approvalCompanyPredicate(entity, input.editCompany, values)}`, values);
    requireMutation(result.rowCount);
    await amountKept();
}
/** Names no record: the person sees the old name on the page they pressed. */
const NAMED_RECORD_MERGED = 'This names a record that was merged into another one. Nothing was saved. Choose the record that stayed: a search for the old name or code finds it.';
/** A merge that moved stock cannot be taken back by restoring the record. */
async function requireNoMergedStock(client, entity, recordId) {
    const documents = await asTrustedRuntimeLogin(client, () => readMergeDocuments(client, entity.entityId, recordId));
    const [merged] = await standingMerges(client, entity, documents);
    if (merged &&
        (merged.stockTransactionId !== null ||
            // Goods that came back since went on to the record that stayed.
            (await asTrustedRuntimeLogin(client, () => carriedOn(client, entity.entityId, recordId, merged.revision)))))
        throw failure('MODULE_MERGE_STOCK_MOVED', 'This record was merged and its stock moved to the record that stayed, so it cannot be restored.', recordId);
}
async function lockLifecycleRecord(client, entity, recordId) {
    await client.query(`SELECT 1
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE ${quoted(entity.recordIdentity.column)} = $1
      FOR NO KEY UPDATE`, [recordId]);
}
async function assertNoActiveDependents(client, storage, entity, recordId, staysLinked) {
    const restricting = storage.relations.filter((entry) => entry.targetEntityId === entity.entityId &&
        !staysLinked.has(entry.relationId) &&
        entry.archiveBehavior === 'restrict');
    // PUBLISH-SPEED-1: every restricting relation is asked in ONE statement (one
    // EXISTS per relation, in declaration order) instead of one round trip per
    // relation; the first relation with a live dependent is refused by name, as
    // before. The checks stop at a relation whose source entity is missing, and
    // that error is raised after the relations before it were asked, as before.
    // A relation column that is not a uuid keeps the one-query-per-relation path.
    const checks = [];
    let missing;
    for (const relation of restricting) {
        try {
            checks.push({
                relation,
                source: requiredEntity(storage, relation.sourceEntityId),
            });
        }
        catch (error) {
            missing = error;
            break;
        }
    }
    const dependentSql = ({ relation, source }) => `SELECT 1
         FROM north_star_module.${quoted(source.physicalTableName)}
        WHERE ${quoted(relation.relationColumn.physicalName)} = $1
          AND ${quoted(source.archive.archivedAtColumn)} IS NULL
        LIMIT 1`;
    // HIRE-RIGHT-1: which type still names it; the page says it in words.
    // CLOSED-WORDS-1: and every other link by which something still does.
    const restricted = (relations) => failure('MODULE_ARCHIVE_RESTRICTED', 'record has active dependent records', relations[0].relationId, {
        dependentEntityId: relations[0].sourceEntityId,
        dependentKind: relations[0].ownership === 'parentScopedChild' ? 'line' : 'record',
        dependents: JSON.stringify(relations.map(({ relationId, sourceEntityId, ownership }) => ({
            entityId: sourceEntityId,
            relationId,
            line: ownership === 'parentScopedChild',
        }))),
    });
    if (checks.length > 1 &&
        checks.every(({ relation }) => relation.relationColumn.postgresqlType === 'uuid')) {
        const result = await client.query(`SELECT ARRAY[${checks
            .map((check) => `EXISTS (${dependentSql(check)})`)
            .join(',\n')}]::boolean[] AS active`, [recordId]);
        const active = result.rows[0]?.active;
        if (!Array.isArray(active) || active.length !== checks.length)
            throw failure('MODULE_ARCHIVE_RESTRICTED', 'the dependent-record check did not answer for every relation');
        const still = checks.filter((_, at) => active[at] !== false);
        if (still.length)
            throw restricted(still.map(({ relation }) => relation));
    }
    else {
        const still = [];
        for (const check of checks) {
            const result = await client.query(dependentSql(check), [recordId]);
            if (result.rowCount === 1)
                still.push(check.relation);
        }
        if (still.length)
            throw restricted(still);
    }
    if (missing !== undefined)
        throw missing;
}
async function assertRestorableRelations(client, storage, entity, recordId, staysLinked) {
    for (const relation of storage.relations.filter((entry) => entry.sourceEntityId === entity.entityId &&
        entry.archiveBehavior === 'restrict')) {
        const result = await client.query(`SELECT ${quoted(relation.relationColumn.physicalName)} AS target_record_id
              ${entity.legalEntity ? ', ' + quoted(entity.legalEntity.column) + ' AS company' : ''}
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE ${quoted(entity.recordIdentity.column)} = $1
        LIMIT 1`, [recordId]);
        if (result.rowCount !== 1) {
            throw failure('MODULE_RECORD_NOT_FOUND', 'module record was not found while resolving its restore relations');
        }
        const targetRecordId = result.rows[0]?.target_record_id;
        if (targetRecordId === null)
            continue;
        await requireRelationTarget(client, storage, 
        // It comes back with the record it always named, also an archived one.
        staysLinked.has(relation.relationId)
            ? { ...relation, archiveBehavior: 'retainReference' }
            : relation, requiredUuid(targetRecordId, 'targetRecordId'), [], relation.ownership === 'parentScopedChild'
            ? result.rows[0]?.company
            : undefined);
    }
}
/**
 * Fresh workflow effects must commit under the exact fence and policy that
 * admitted them. The trust service holds the exact fence (WRITE-FENCE-1; its
 * refusal is translated to WORKFLOW_STALE_FENCE above) and returns an existing
 * receipt before this callback, so receipt recovery needs no fresh write
 * authority.
 */
async function assertWorkflowWriteFence(client, request, runId) {
    if ((await lockedPolicyVersion(client, request)) !== request.policyVersion)
        throw failure('WORKFLOW_POLICY_CHANGED', 'Workflow policy changed before commit', request.definition.operationId);
    const runnable = runId &&
        (await client
            .query('SELECT platform.workflow_lock_runnable_effect($1, $2, $3, $4, $5) AS runnable', [
            runId,
            request.view.pointer.pointerId,
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.idempotencyKey,
        ])
            .catch((error) => {
            // SIGNIN-YES-1: the step's signed yes is asked again there.
            if (error.code !== 'PZ002')
                throw error;
            throw failure('WORKFLOW_APPROVAL_LAPSED', 'The approval of this workflow step no longer stands', request.definition.operationId);
        })).rows[0]?.runnable;
    if (!runnable)
        throw failure('WORKFLOW_RUN_NOT_RUNNABLE', 'Workflow run changed before commit', request.definition.operationId);
}
/**
 * ROLE-SHARED-1: a press only a tick allows. The database asks the tick again
 * for the company the press names, what it writes, handed over whole, and that
 * no other company uses the record it changes; all before anything is written.
 */
async function askRolePress(client, request, input) {
    const press = request.rolePress?.();
    if (!press)
        return;
    await client
        .query('SELECT platform.role_shared_press($1,$2,$3,$4,$5)', [
        press.companyId,
        request.definition.operationId,
        input.recordId,
        JSON.stringify(input.patch),
        JSON.stringify(input.relations),
    ])
        .catch((error) => {
        const code = /^rolePress\.\w+$/u.exec(error instanceof Error ? error.message : '')?.[0];
        throw code
            ? failure('MODULE_ROLE_PRESS_REFUSED', code, request.definition.operationId)
            : error;
    });
}
async function lockedPolicyVersion(client, request) {
    const { tenantId, environmentId } = request.context;
    const policy = await client.query('SELECT platform.lock_current_policy_epoch($1, $2) AS policy_version', [tenantId, environmentId]);
    return currentPolicyVersionOf(policy.rows[0]?.policy_version);
}
/**
 * A company-scoped read's issued scope carries the policy version it was
 * authorized under; refuse when the live epoch has moved since.
 */
export async function assertScopePolicyCurrent(client, request) {
    const scope = ('companyListScope' in request && request.companyListScope) ||
        request.legalEntityReadScope;
    // Only a scope this provider's live policy issued names its epoch; one
    // issued by another policy gateway (a test double) has no epoch here.
    if (!scope || !isCurrentPolicyVersion(scope.policyVersion))
        return;
    // FOR SHARE on the scope's epoch row, held to this transaction's commit:
    // a concurrent policy change waits behind the anchor (fix read 2).
    const result = await client.query(`SELECT platform.lock_current_policy_epoch($1, $2) AS policy_version`, [request.context.tenantId, request.context.environmentId]);
    const live = currentPolicyVersionOf(result.rows[0]?.policy_version);
    if (live !== scope.policyVersion)
        throw failure('MODULE_READ_SCOPE_POLICY_CHANGED', 'the policy changed after this read was authorized', request.definition.queryId);
}
/**
 * Everything an executed read depends on besides the snapshot itself, or null
 * when some part does not serialize (then the read is never shared).
 */
/**
 * A page snapshot's client whose identical read statements run once
 * (SPEED-1): two queries that compile to the same statement -- a List's tab
 * count and a sidebar queue's, say, read through different registered
 * queries over one table -- send it once. The key is the statement's text,
 * its parameters and the module role the snapshot holds; within one READ
 * ONLY REPEATABLE READ snapshot those determine its rows. A locking read and
 * anything but a plain SELECT or WITH is sent as it is. Each caller gets its
 * own copy of the rows.
 */
/**
 * TIME-TOTALS-1: the snapshot client under a statement memo. A role switch
 * and its verification (`roleFacts`, a parameterless SELECT) must reach the
 * server every time, or a memoised "current role" answers the check.
 */
const UNMEMOISED_CLIENT = Symbol('unmemoisedClient');
function unmemoised(client) {
    return (client[UNMEMOISED_CLIENT] ?? client);
}
function statementMemoClient(client, snapshot) {
    const send = client.query.bind(client);
    const query = (text, values) => {
        if (typeof text !== 'string' ||
            !/^\s*(?:SELECT|WITH)\b/iu.test(text) ||
            /\bFOR\s+(?:NO\s+KEY\s+)?(?:UPDATE|SHARE|KEY\s+SHARE)\b/iu.test(text))
            return client.query(text, values);
        let key;
        try {
            key = `module-statement:${MODULE_RUNTIME_READ_ROLE}\u0000${text}\u0000${JSON.stringify(values ?? null)}`;
        }
        catch {
            return send(text, values);
        }
        return snapshot
            .memo(key, () => send(text, values))
            .then((result) => Object.freeze({
            ...result,
            rows: result.rows.map((row) => ({ ...row })),
        }));
    };
    return new Proxy(client, {
        get(target, property, receiver) {
            if (property === 'query')
                return query;
            // TIME-TOTALS-1: a role switch is never answered from the memo.
            if (property === UNMEMOISED_CLIENT)
                return target;
            const value = Reflect.get(target, property, receiver);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
}
export function identicalReadKey(request) {
    try {
        return `module-read:${JSON.stringify([
            request.view.release.releaseId,
            request.view.release.contentHash,
            request.definition.queryId,
            request.arguments,
            request.parameterValues,
            request.filterPlans,
            request.list,
            request.legalEntityReadScope?.legalEntityIds ?? null,
            'companyListScope' in request ? (request.companyListScope ?? null) : null,
        ])}`;
    }
    catch {
        return null;
    }
}
async function executeQueryOnClient(client, storage, request, observeAggregateCache, snapshot = null, recordFactReader) {
    // READ-SCOPE-1: an own-records condition is put to this release's columns
    // once, before any statement is made of it.
    if (request.filterPlans.some(({ kind }) => kind === 'ownRecordsPlan'))
        request = Object.freeze({
            ...request,
            filterPlans: Object.freeze(request.filterPlans.map((plan) => plan.kind === 'ownRecordsPlan'
                ? resolveOwnRecords(storage, plan)
                : plan)),
        });
    const { arguments: argumentValue, definition, filterPlans, list } = request;
    const entity = requiredEntity(storage, definition.sourceEntityId);
    const relationPlans = definition.queryType === 'list' && list
        ? [
            ...list.relationLabels.map((authorization, index) => listRelationPlan(storage, entity, authorization, index)),
            ...(list.referenceLabels ?? []).map((reference, index) => listReferencePlan(storage, entity, reference, list.relationLabels.length + index)),
        ].map((plan) => withNameColumn(request.view.projections.query.payload, plan))
        : [];
    const progressPlan = definition.queryType === 'list' && list
        ? listProgressPlan(storage, entity, list)
        : null;
    const figuresPlan = definition.queryType === 'list' && list
        ? listFiguresPlan(storage, entity, list, request.view)
        : null;
    const searchChildPlans = definition.queryType === 'list' && list
        ? searchChildrenPlan(storage, entity, list)
        : null;
    // ADR-0094: a get's authorized on-read totals; their lines join the
    // verified read entities, so the totals read under the request's scope.
    const rollupPlans = definition.queryType === 'get' && 'rollups' in request
        ? rollupReadPlans(storage, entity, definition, request.rollups, request.view.release.releaseId, request.view)
        : [];
    let readScope = await verifyLegalEntityReadScope(client, snapshot, storage, request.legalEntityReadScope, [
        entity,
        ...relationPlans.map((plan) => plan.target),
        ...(progressPlan ? [progressPlan.lines, progressPlan.done] : []),
        ...(progressPlan?.supply?.entities ?? []),
        ...(figuresPlan?.entities ?? []),
        ...(searchChildPlans ?? []).map((plan) => plan.child),
        ...rollupPlans.map((plan) => plan.lines),
    ]);
    const companyListScope = 'companyListScope' in request ? request.companyListScope : undefined;
    if (companyListScope) {
        if (!isCompanyListQuery(definition) ||
            !entity.legalEntityMaster ||
            readScope)
            throw failure('MODULE_QUERY_CONTRACT_INVALID', 'Company list scope requires the registered company master list.', definition.queryId);
        readScope = {
            companyListOnly: true,
            legalEntityIds: companyListScope.legalEntityIds,
        };
    }
    if (definition.queryType === 'aggregate') {
        return executeAggregateQuery(client, entity, request, readScope, observeAggregateCache);
    }
    if (!definition.infrastructure) {
        return queryResult(definition.queryId, 'unsupported', [], 'query-contract-unsupported');
    }
    const args = requireRecord(argumentValue, 'query arguments');
    const includeArchived = optionalBoolean(args.includeArchived, false);
    let records;
    switch (definition.queryType) {
        case 'get': {
            const recordId = requiredUuid(args.recordId, 'recordId');
            const targets = relationTargetPlans(storage, entity, args.relationTargets);
            const record = await loadScopedRawRecord(client, entity, recordId, includeArchived, filterPlans, readScope, targets, rollupPlans);
            const others = new Set();
            const own = 'ownRecords' in request ? request.ownRecords : undefined;
            for (const { relationId, targetEntityId } of own ? targets : []) {
                const linked = record?.relationTargets?.[relationId];
                const plans = own.get(targetEntityId);
                if (linked &&
                    plans &&
                    !(await isOwnRecord(client, storage, linked, plans)))
                    others.add(relationId);
            }
            const dto = record &&
                withRollups(withRelationTargets(toDto(entity, record, definition.selections), record, targets, others), record, 'rollups' in request ? request.rollups : undefined, definition.derivedTotals);
            const company = request.legalEntityReadScope?.legalEntityIds;
            const visible = dto && recordFactReader && company?.length === 1
                ? await recordFactReader(client, storage, definition.queryId, dto, company[0], request.view.release.releaseId, request.view.projections.query.payload)
                : dto;
            return queryResult(definition.queryId, visible ? 'exact' : 'not-found', visible ? [visible] : [], null);
        }
        case 'list': {
            if (args.boardPage !== undefined) {
                if (list || definition.readModel || includeArchived)
                    throw failure('MODULE_LIST_FIELD_INVALID', 'Invalid Board query.');
                return readBoardPage(client, entity, request, definition, readScope, args.boardPage);
            }
            if (list) {
                const result = await listSharedRecords(client, entity, definition, list, filterPlans, relationPlans, readScope, parentScopePlan(storage, entity, list), relatedFilterPlan(storage, entity, list), progressPlan, figuresPlan, searchChildPlans, storage, list.query.search.trim() === ''
                    ? undefined
                    : await mergedRecords(client, entity), await engineFigurePlan(client, request.view, storage, list));
                // Workspace entry reads the company list before the editor asks for
                // its scoped records and calendar. Each returned master row already
                // proves that company's existence in this read snapshot.
                if (entity.legalEntityMaster && snapshot) {
                    for (const { recordId } of result.records)
                        await snapshot.memo(masterExistenceKey(entity, [recordId]), async () => [recordId]);
                }
                return result;
            }
            const limit = boundedLimit(args.limit, definition.maximumResultCount);
            const afterRecordId = optionalUuid(args.afterRecordId, 'afterRecordId');
            records = await listRecords(client, entity, includeArchived, limit, afterRecordId, filterPlans, readScope);
            return queryResult(definition.queryId, 'exact', records.map((entry) => toDto(entity, entry, definition.selections)), null);
        }
        case 'search': {
            const text = requiredSearchText(args.text);
            const matchMode = optionalSearchMatchMode(args.matchMode);
            const limit = boundedLimit(args.limit, definition.maximumResultCount);
            records = await matchRecords(client, entity, definition, text, matchMode, includeArchived, limit, filterPlans, readScope);
            return queryResult(definition.queryId, 'exact', records.map((entry) => toDto(entity, entry, definition.selections)), null);
        }
        case 'resolve': {
            const text = requiredSearchText(args.text);
            const matches = await matchResolveRecords(client, entity, definition, text, includeArchived, Math.max(2, definition.maximumResultCount), filterPlans, readScope);
            const outcome = matches.records.length === 0
                ? 'not-found'
                : matches.advisoryMatchCount === 0 &&
                    matches.identifierMatchCount === 1
                    ? 'exact'
                    : 'ambiguous';
            return queryResult(definition.queryId, outcome, matches.records.map((entry) => toDto(entity, entry, definition.selections)), null);
        }
    }
}
async function executeAggregateQuery(client, entity, request, readScope, observeAggregateCache) {
    const { definition, filterPlans, parameterValues } = request;
    const aggregate = definition.aggregate;
    if (!aggregate ||
        aggregate.operator !== 'sum' ||
        !definition.aggregatePlan ||
        definition.aggregatePlan.costClass !== 'tenantBoundedScan') {
        throw failure('MODULE_AGGREGATE_CONTRACT_INVALID', 'aggregate query does not carry the required sum lowering contract', definition.queryId);
    }
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === aggregate.fieldId);
    const scale = Number(aggregate.resultType.scale);
    const sourceFieldType = definition.aggregatePlan.sourceFieldType;
    const quantitySource = sourceFieldType.kind === 'quantityFieldType';
    const quantityResult = aggregate.resultType.kind === 'quantityAggregateResultType';
    if (!column ||
        (column.fieldContract.fieldKind !== 'exactDecimalFieldType' &&
            column.fieldContract.fieldKind !== 'quantityFieldType') ||
        !fieldTypeMatchesPhysicalContract(sourceFieldType, column.fieldContract) ||
        quantitySource !== quantityResult ||
        column.nullable ||
        column.fieldContract.bounds.scale !== scale ||
        !Number.isInteger(scale) ||
        scale < 0 ||
        scale > 18) {
        throw failure('MODULE_AGGREGATE_CONTRACT_INVALID', 'aggregate source does not match the compiled required exact-numeric contract', aggregate.fieldId);
    }
    // The anchor contract is scoped by an issued business dimension. Existing
    // tenant-shared aggregates retain their uncached behavior.
    if (!readScope) {
        return executeAggregateLedgerQuery(client, entity, definition, filterPlans, parameterValues, readScope);
    }
    await client.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))', [
        aggregateGenerationLockKey(request.context.tenantId, request.context.environmentId),
    ]);
    const movementGeneration = await loadAggregateMovementGeneration(client, request.context.tenantId, request.context.environmentId);
    const identity = aggregateCacheIdentity(request, readScope, movementGeneration);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        identity.cacheKey,
    ]);
    const anchor = await loadAggregateAnchor(client, identity);
    if (anchor) {
        const cached = aggregateResultFromAnchor(definition.queryId, anchor);
        const expectedAnchorDigest = aggregateAnchorDigest(identity, cached);
        const anchorIntegrityMatches = aggregateAnchorMatchesIdentity(anchor, identity) &&
            anchor.anchor_digest === expectedAnchorDigest;
        if (anchorIntegrityMatches) {
            observeAggregateCacheSafely(observeAggregateCache, {
                cacheKey: identity.cacheKey,
                kind: 'cache-hit',
                queryId: definition.queryId,
            });
            // Victim for the cache-hit control: deleting this return makes every
            // consistent anchor fall through to a ledger recomputation.
            return cached;
        }
        const recomputed = await executeAggregateLedgerQuery(client, entity, definition, filterPlans, parameterValues, readScope);
        observeAggregateCacheSafely(observeAggregateCache, {
            cacheKey: identity.cacheKey,
            kind: 'ledger-recomputation',
            queryId: definition.queryId,
        });
        await recordAggregateAnchorDiscrepancy(client, identity, anchor, expectedAnchorDigest, recomputed);
        observeAggregateCacheSafely(observeAggregateCache, {
            cacheKey: identity.cacheKey,
            kind: 'anchor-discrepancy',
            queryId: definition.queryId,
        });
        if (!anchorIntegrityMatches) {
            // Victim for the no-stale-answer control: deleting this line falls
            // through to the preserved (and deliberately bad) cached value.
            return recomputed;
        }
        return cached;
    }
    const recomputed = await executeAggregateLedgerQuery(client, entity, definition, filterPlans, parameterValues, readScope);
    observeAggregateCacheSafely(observeAggregateCache, {
        cacheKey: identity.cacheKey,
        kind: 'ledger-recomputation',
        queryId: definition.queryId,
    });
    await insertAggregateAnchor(client, identity, recomputed);
    return recomputed;
}
async function executeAggregateLedgerQuery(client, entity, definition, filterPlans, parameterValues, readScope) {
    const aggregate = definition.aggregate;
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === aggregate.fieldId);
    const scale = Number(aggregate.resultType.scale);
    if (!column) {
        throw failure('MODULE_AGGREGATE_CONTRACT_INVALID', 'aggregate source has no compiled storage column', aggregate.fieldId);
    }
    const values = [];
    const predicates = archivePredicate(entity, false);
    appendLegalEntityReadScopePredicate(entity, readScope, values, predicates);
    appendQueryFilterPredicates(entity, filterPlans, values, predicates, undefined, parameterValues);
    let result;
    try {
        result = await client.query(`SELECT COALESCE(SUM(${quoted(column.physicalName)}), 0)::numeric(38,${String(scale)})::text AS aggregate_value
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE ${predicates.join(' AND ')}`, values);
    }
    catch (error) {
        if (providerErrorProperty(error, 'code') === '22003') {
            throw failure('MODULE_AGGREGATE_NUMERIC_OVERFLOW', 'aggregate sum exceeds precision 38', aggregate.selectionId);
        }
        throw error;
    }
    const value = result.rows[0]?.aggregate_value;
    if (result.rowCount !== 1 || typeof value !== 'string') {
        throw failure('MODULE_AGGREGATE_RESULT_INVALID', 'aggregate query did not return exactly one scalar value', aggregate.selectionId);
    }
    const common = Object.freeze({
        precision: 38,
        scale,
        selectionId: aggregate.selectionId,
        value: canonicalAggregateDecimal(value),
    });
    const quantity = aggregate.resultType.kind === 'quantityAggregateResultType';
    if (quantity && !isRecord(aggregate.resultType.baseUnit)) {
        throw failure('MODULE_AGGREGATE_CONTRACT_INVALID', 'quantity aggregate result has no base-unit identity', aggregate.selectionId);
    }
    return Object.freeze({
        kind: 'semanticAggregateResult',
        outcome: 'exact',
        queryId: definition.queryId,
        schemaVersion: SEMANTIC_AGGREGATE_RESULT_VERSION,
        value: quantity
            ? Object.freeze({
                ...common,
                baseUnitId: String(aggregate.resultType.baseUnit.targetId),
                kind: 'quantityResult',
            })
            : Object.freeze({
                ...common,
                kind: 'exactDecimalResult',
            }),
    });
}
function aggregateCacheIdentity(request, readScope, movementGeneration) {
    const environmentId = canonicalAggregateUuid(request.context.environmentId, 'environmentId');
    const legalEntityIds = Object.freeze(readScope.legalEntityIds.map((legalEntityId) => canonicalAggregateUuid(legalEntityId, 'legalEntityId')));
    const principalId = canonicalAggregateUuid(request.context.principalId, 'principalId');
    const tenantId = canonicalAggregateUuid(request.context.tenantId, 'tenantId');
    const temporalHorizons = Object.fromEntries(request.definition.parameters
        .filter((parameter) => parameter.parameterType.kind === 'dateTimeFieldType')
        .map((parameter) => [
        parameter.parameterId,
        request.parameterValues[parameter.parameterId],
    ]));
    const filterPlanDigest = aggregateCacheDigest('northstar.semantic-aggregate-filter-plans/v1', request.filterPlans);
    const keyInput = Object.freeze({
        environmentId,
        filterPlanDigest,
        legalEntityIds,
        movementGeneration,
        parameterValues: request.parameterValues,
        principalId,
        queryId: request.definition.queryId,
        releaseContentHash: request.view.release.contentHash,
        schemaVersion: 'northstar.semantic-aggregate-anchor-key/v2',
        tenantId,
        temporalHorizons,
    });
    return Object.freeze({
        cacheKey: aggregateCacheDigest('northstar.semantic-aggregate-anchor-key/v2', keyInput),
        environmentId,
        filterPlanDigest,
        legalEntityIds,
        movementGeneration,
        parameterValues: request.parameterValues,
        principalId,
        queryId: request.definition.queryId,
        releaseContentHash: request.view.release.contentHash,
        temporalHorizons: Object.freeze(temporalHorizons),
        tenantId,
    });
}
function aggregateCacheDigest(domain, value) {
    return createHash('sha256')
        .update(domain, 'utf8')
        .update(Uint8Array.of(0))
        .update(canonicalize(value), 'utf8')
        .digest('hex');
}
/**
 * Exported so the reconciliation sweep guards its snapshot with the same key
 * this read path and `advance_semantic_aggregate_generation` already use. A
 * second derivation of this string would drift and silently stop conflicting.
 */
export function aggregateGenerationLockKey(tenantId, environmentId) {
    return `northstar.semantic-aggregate-generation/v1:${canonicalAggregateUuid(tenantId, 'tenantId')}:${canonicalAggregateUuid(environmentId, 'environmentId')}`;
}
function canonicalAggregateUuid(value, field) {
    if (!uuidPattern.test(value)) {
        throw failure('MODULE_AGGREGATE_IDENTITY_INVALID', `aggregate ${field} must be a UUID`);
    }
    return value.toLowerCase();
}
function aggregateAnchorDigest(identity, result) {
    return aggregateCacheDigest('northstar.semantic-aggregate-anchor-integrity/v2', Object.freeze({
        cacheKey: identity.cacheKey,
        environmentId: identity.environmentId,
        filterPlanDigest: identity.filterPlanDigest,
        legalEntityIds: identity.legalEntityIds,
        movementGeneration: identity.movementGeneration,
        parameterValues: identity.parameterValues,
        principalId: identity.principalId,
        queryId: identity.queryId,
        releaseContentHash: identity.releaseContentHash,
        result,
        schemaVersion: 'northstar.semantic-aggregate-anchor-integrity/v2',
        tenantId: identity.tenantId,
        temporalHorizons: identity.temporalHorizons,
    }));
}
/**
 * The identity and integrity digests a stored anchor's own persisted content
 * implies.
 *
 * Exported so the reconciliation sweep verifies anchors through THIS
 * derivation. A sweep carrying a second copy of the digest rule would drift
 * from the read path and then verify nothing — which is the failure the sweep
 * exists to catch, reproduced inside the thing catching it.
 *
 * The cache key is itself a digest over the identity, so recomputing both
 * detects a rewritten identity as well as a rewritten result.
 */
export function expectedAggregateAnchorIntegrity(anchor) {
    const row = {
        anchor_digest: anchor.anchorDigest,
        balance_value: anchor.balanceValue,
        base_unit_id: anchor.baseUnitId,
        cache_key: anchor.cacheKey,
        environment_id: anchor.environmentId,
        filter_plan_digest: anchor.filterPlanDigest,
        legal_entity_ids: [...anchor.legalEntityIds],
        movement_generation: anchor.movementGeneration,
        parameter_values: anchor.parameterValues,
        principal_id: anchor.principalId,
        query_id: anchor.queryId,
        release_content_hash: anchor.releaseContentHash,
        result_kind: anchor.resultKind,
        result_precision: anchor.resultPrecision,
        result_scale: anchor.resultScale,
        selection_id: anchor.selectionId,
        temporal_horizons: anchor.temporalHorizons,
        tenant_id: anchor.tenantId,
    };
    const keyInput = Object.freeze({
        environmentId: anchor.environmentId,
        filterPlanDigest: anchor.filterPlanDigest,
        legalEntityIds: Object.freeze([...anchor.legalEntityIds]),
        movementGeneration: anchor.movementGeneration,
        parameterValues: anchor.parameterValues,
        principalId: anchor.principalId,
        queryId: anchor.queryId,
        releaseContentHash: anchor.releaseContentHash,
        schemaVersion: 'northstar.semantic-aggregate-anchor-key/v2',
        tenantId: anchor.tenantId,
        temporalHorizons: anchor.temporalHorizons,
    });
    const cacheKey = aggregateCacheDigest('northstar.semantic-aggregate-anchor-key/v2', keyInput);
    const identity = {
        cacheKey: anchor.cacheKey,
        environmentId: anchor.environmentId,
        filterPlanDigest: anchor.filterPlanDigest,
        legalEntityIds: Object.freeze([...anchor.legalEntityIds]),
        movementGeneration: anchor.movementGeneration,
        parameterValues: anchor.parameterValues,
        principalId: anchor.principalId,
        queryId: anchor.queryId,
        releaseContentHash: anchor.releaseContentHash,
        temporalHorizons: anchor.temporalHorizons,
        tenantId: anchor.tenantId,
    };
    return Object.freeze({
        anchorDigest: aggregateAnchorDigest(identity, aggregateResultFromAnchor(anchor.queryId, row)),
        cacheKey,
    });
}
async function loadAggregateMovementGeneration(client, tenantId, environmentId) {
    const result = await client.query(`SELECT movement_generation::text AS movement_generation
       FROM north_star_internal.semantic_aggregate_generations
      WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId]);
    if (result.rowCount === 0)
        return '0';
    const movementGeneration = result.rows[0]?.movement_generation;
    if (result.rowCount !== 1 ||
        typeof movementGeneration !== 'string' ||
        !/^[1-9][0-9]*$/u.test(movementGeneration)) {
        throw failure('MODULE_AGGREGATE_GENERATION_INVALID', 'aggregate movement generation is not one positive integer');
    }
    return movementGeneration;
}
async function loadAggregateAnchor(client, identity) {
    const result = await client.query(`SELECT tenant_id::text AS tenant_id,
            environment_id::text AS environment_id,
            cache_key,
            movement_generation::text AS movement_generation,
            query_id,
            principal_id::text AS principal_id,
            release_content_hash,
            legal_entity_ids::text[] AS legal_entity_ids,
            parameter_values,
            temporal_horizons,
            filter_plan_digest,
            result_kind,
            selection_id,
            balance_value,
            result_precision,
            result_scale,
            base_unit_id,
            anchor_digest
       FROM north_star_internal.semantic_aggregate_anchors AS anchor
      WHERE anchor.tenant_id = $1
        AND anchor.environment_id = $2
        AND anchor.cache_key = $3`, [identity.tenantId, identity.environmentId, identity.cacheKey]);
    if (result.rowCount === 0)
        return null;
    if (result.rowCount !== 1 || !result.rows[0]) {
        throw failure('MODULE_AGGREGATE_ANCHOR_INVALID', 'aggregate cache key resolved more than one anchor', identity.queryId);
    }
    return result.rows[0];
}
function aggregateAnchorMatchesIdentity(anchor, identity) {
    return (anchor.tenant_id === identity.tenantId &&
        anchor.environment_id === identity.environmentId &&
        anchor.cache_key === identity.cacheKey &&
        anchor.movement_generation === identity.movementGeneration &&
        anchor.query_id === identity.queryId &&
        anchor.principal_id === identity.principalId &&
        anchor.release_content_hash === identity.releaseContentHash &&
        canonicalize(anchor.legal_entity_ids) ===
            canonicalize(identity.legalEntityIds) &&
        canonicalize(anchor.parameter_values) ===
            canonicalize(identity.parameterValues) &&
        canonicalize(anchor.temporal_horizons) ===
            canonicalize(identity.temporalHorizons) &&
        anchor.filter_plan_digest === identity.filterPlanDigest);
}
function aggregateResultFromAnchor(queryId, anchor) {
    const common = Object.freeze({
        precision: anchor.result_precision,
        scale: anchor.result_scale,
        selectionId: anchor.selection_id,
        value: canonicalAggregateDecimal(anchor.balance_value),
    });
    return Object.freeze({
        kind: 'semanticAggregateResult',
        outcome: 'exact',
        queryId,
        schemaVersion: SEMANTIC_AGGREGATE_RESULT_VERSION,
        value: anchor.result_kind === 'quantityResult'
            ? Object.freeze({
                ...common,
                baseUnitId: String(anchor.base_unit_id),
                kind: 'quantityResult',
            })
            : Object.freeze({
                ...common,
                kind: 'exactDecimalResult',
            }),
    });
}
async function insertAggregateAnchor(client, identity, result) {
    const inserted = await client.query(`INSERT INTO north_star_internal.semantic_aggregate_anchors (
       tenant_id,
       environment_id,
       cache_key,
       movement_generation,
       query_id,
       principal_id,
       release_content_hash,
       legal_entity_ids,
       parameter_values,
       temporal_horizons,
       filter_plan_digest,
       result_kind,
       selection_id,
       balance_value,
       result_precision,
       result_scale,
       base_unit_id,
       anchor_digest
     ) SELECT
       $1, $2, $3, $4, $5, $6, $7, $8::uuid[], $9::jsonb, $10::jsonb,
       $11, $12, $13, $14, $15, $16, $17, $18
      WHERE COALESCE(
        (
          SELECT generation.movement_generation
            FROM north_star_internal.semantic_aggregate_generations AS generation
           WHERE generation.tenant_id = $1
             AND generation.environment_id = $2
        ),
        0
      ) = $4::bigint`, [
        identity.tenantId,
        identity.environmentId,
        identity.cacheKey,
        identity.movementGeneration,
        identity.queryId,
        identity.principalId,
        identity.releaseContentHash,
        [...identity.legalEntityIds],
        JSON.stringify(identity.parameterValues),
        JSON.stringify(identity.temporalHorizons),
        identity.filterPlanDigest,
        result.value.kind,
        result.value.selectionId,
        result.value.value,
        result.value.precision,
        result.value.scale,
        result.value.kind === 'quantityResult' ? result.value.baseUnitId : null,
        aggregateAnchorDigest(identity, result),
    ]);
    if (inserted.rowCount !== 1) {
        throw failure('MODULE_AGGREGATE_GENERATION_CHANGED', 'aggregate generation changed before the anchor could be persisted', identity.queryId);
    }
}
async function recordAggregateAnchorDiscrepancy(client, identity, anchor, expectedAnchorDigest, recomputed) {
    await client.query(`INSERT INTO north_star_internal.semantic_aggregate_anchor_discrepancies (
       tenant_id,
       environment_id,
       discrepancy_id,
       cache_key,
       stored_anchor_digest,
       expected_anchor_digest,
       cached_balance_value,
       recomputed_balance_value
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [
        identity.tenantId,
        identity.environmentId,
        randomUUID(),
        identity.cacheKey,
        anchor.anchor_digest,
        expectedAnchorDigest,
        anchor.balance_value,
        recomputed.value.value,
    ]);
}
function observeAggregateCacheSafely(observer, observation) {
    try {
        observer?.(Object.freeze(observation));
    }
    catch {
        // Instrumentation is evidence, never query authority.
    }
}
function canonicalAggregateDecimal(value) {
    if (!/^-?\d+(?:\.\d+)?$/u.test(value)) {
        throw failure('MODULE_AGGREGATE_RESULT_INVALID', 'aggregate result is not an exact decimal');
    }
    const negative = value.startsWith('-');
    const unsigned = negative ? value.slice(1) : value;
    const [integer = '', fraction = ''] = unsigned.split('.');
    const canonicalInteger = integer.replace(/^0+(?=\d)/u, '');
    const canonicalFraction = fraction.replace(/0+$/u, '');
    if (/^0+$/u.test(canonicalInteger) && canonicalFraction === '')
        return '0';
    return `${negative ? '-' : ''}${canonicalInteger}${canonicalFraction === '' ? '' : `.${canonicalFraction}`}`;
}
async function listRecords(client, entity, includeArchived, limit, afterRecordId, filterPlans, readScope) {
    const values = [];
    const predicates = archivePredicate(entity, includeArchived);
    const [company, ...others] = readScope?.legalEntityIds ?? [];
    const owned = legalEntityReadScopeRequirement(entity)?.column;
    if (company !== undefined && others.length === 0 && owned)
        // ENTRY-SPEED-1: said as one value and not as a list of one, the company's
        // index gives its records in their order, and the read ends at the last one
        // asked for; else all of them are read and sorted first.
        predicates.push(`${quoted(owned)} = ${parameter(values, company)}::uuid`);
    else
        appendLegalEntityReadScopePredicate(entity, readScope, values, predicates);
    if (afterRecordId) {
        predicates.push(`${quoted(entity.recordIdentity.column)} > ${parameter(values, afterRecordId)}`);
    }
    appendQueryFilterPredicates(entity, filterPlans, values, predicates);
    const rows = await client.query(selectSql(entity, predicates, `ORDER BY ${quoted(entity.recordIdentity.column)} LIMIT ${parameter(values, limit)}`), values);
    return rows.rows.map((row) => rawRecord(entity, row));
}
/** Resources without work are listed up to this many rows in all. */
const LISTED_RESOURCES = 40;
/** Days off read for one plan, at most; more is refused, never cut. */
const TIME_OFF_ROWS = 20_000;
/** Records outside the plan are counted up to this many, then "more than". */
const COUNTED_OUTSIDE = 10_000;
/** Records that belong to planned work and are asked for time, at most. */
const TIMED_BELOW = 20_000;
/**
 * OPENED-FILLS-1: which of these records have time, stopped or running, on what
 * belongs to them. Where the reader may not see that time, or there is too much
 * to ask, the record is given too: nothing is said of what is not known. What
 * was archived counts, for somebody worked on it.
 */
async function begunBelow(client, storage, req, entityId, recordIds) {
    const clocks = parsePinnedOperationCatalog(req.view.projections.operation.payload).flatMap((operation) => operation.lifecycle === 'active' &&
        'timeClock' in operation &&
        operation.timeClock?.operation === 'clockIn' &&
        operation.timeClock.day !== true
        ? [operation.timeClock]
        : []);
    const asked = clocks.find((one) => one.entityId === entityId)?.openWork;
    const links = storage.relations.filter((link) => link.targetEntityId === entityId &&
        (link.relationId === asked?.relationId ||
            (link.ownership === 'parentScopedChild' &&
                clocks.some((one) => one.entityId === link.sourceEntityId))));
    const { queries } = req.view.projections.query.payload;
    const begun = new Set();
    for (const link of links) {
        const below = requiredEntity(storage, link.sourceEntityId);
        const company = below.legalEntity?.column;
        const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT ${quoted(link.relationColumn.physicalName)}::text AS parent,
                ${quoted(below.recordIdentity.column)}::text AS id,
                ${company ? `${quoted(company)}::text` : 'NULL::text'} AS company
           FROM north_star_module.${quoted(below.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(link.relationColumn.physicalName)} = ANY($1::uuid[])
          LIMIT ${String(TIMED_BELOW + 1)}`, [recordIds]));
        if (rows.length > TIMED_BELOW)
            return new Set(recordIds);
        if (!rows.length)
            continue;
        const time = queries?.find((q) => q.lifecycle === 'active' &&
            q.queryType === 'get' &&
            q.sourceEntityId === below.entityId &&
            q.readModel
                ?.capability?.targetId === TIME_ENTRIES_READ_CAPABILITY);
        const these = [
            req.view.release.releaseId,
            time?.permissionId ?? null,
            below.entityId,
            rows.map((row) => row.id),
            rows.map((row) => row.company),
            rows.map(() => true),
        ];
        const none = await unmemoised(client).query(`SELECT record::text
         FROM platform.time_seconds_for_records($1::uuid, $2::text, $3::text, $4::uuid[], $5::uuid[], $6::boolean[])
        WHERE entries = 0`, these);
        const open = await unmemoised(client).query(`SELECT record::text
         FROM platform.time_running_for_records($1::uuid, $2::text, $3::text, $4::uuid[], $5::uuid[], $6::boolean[])
        WHERE clocks > 0`, these);
        const idle = new Set(none.rows.map((row) => row.record));
        for (const row of open.rows)
            idle.delete(row.record);
        for (const row of rows)
            if (!idle.has(row.id))
                begun.add(row.parent);
    }
    return begun;
}
/** SHOP-PLAN-2: how many one plan chooses from, of each kind, at most. */
const CHOSEN_FROM = 500;
const saysKey = ({ fieldId, optionId }) => optionId === undefined ? fieldId : fieldId + ' ' + optionId;
/** Whether a record says it: its yes/no is yes, or its choice is this one. */
function saysSql(entity, { fieldId, optionId }, values) {
    const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!column)
        throw new Error('Work plan field unavailable: ' + fieldId);
    return `(${quoted(column.physicalName)}::text = ${parameter(values, optionId ?? 'true')}::text) IS TRUE`;
}
/**
 * SHOP-PLAN-1: the open work of every type planned on this resource type,
 * placed day by day, all under one snapshot. One statement for each record
 * type reads the work, one the resources, one their days off; one call asks
 * the clock for the hours done, under the reader's own Time permission; and
 * the released booking diary says what is booked and what is down.
 *
 * Every open record on a resource takes its hours, also one of another
 * company, outside the List's filter or of another type: `visible` marks the
 * reader's own, and only those leave this read by name (workPlanPage).
 */
async function readWorkPlan(client, storage, req, snapshot, ask, timeline, cal) {
    const source = timeline.body.sources[0];
    if (source?.kind !== 'plannedWork' || req.list || req.companyListScope)
        throw new Error('Invalid work plan view.');
    const manifest = req.view.projections.surface.payload;
    const catalog = req.view.projections.operation.payload;
    // SHOP-PLAN-2: every plan that shares a kind of machine or person with this
    // one, or with one that does, so that nobody is planned twice.
    const everyPlan = workPlansOf(manifest.surfaces);
    const kinds = new Set(planPlaces(source).map((p) => p.resourceEntityId));
    /** Those this page shows, and its reader was asked for. */
    const shown = new Set(kinds);
    const shares = (plan) => planPlaces(plan).some((p) => kinds.has(p.resourceEntityId));
    for (let known = 0; known !== kinds.size;) {
        known = kinds.size;
        for (const p of everyPlan)
            if (shares(p.source))
                for (const place of planPlaces(p.source))
                    kinds.add(place.resourceEntityId);
    }
    const plans = everyPlan.filter((p) => shares(p.source));
    const byTime = plans.some((p) => plansByTime(p.source));
    const capacities = new Map([...kinds].map((kind) => {
        const capacity = resourcePlanOf(catalog.operations, kind);
        if (!capacity?.calendar)
            throw new Error('Work plan hours unavailable.');
        return [kind, { ...capacity, calendar: capacity.calendar }];
    }));
    /** Its own places first, so that a kind is read as this page names it. */
    const everyPlace = [
        ...planPlaces(source),
        ...plans.flatMap((p) => planPlaces(p.source)),
    ];
    const now = Date.now();
    const quotedLeftOut = ask.withoutQuoted === true;
    const columnOf = (entity, fieldId) => {
        const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
        if (!column)
            throw new Error('Work plan field unavailable: ' + fieldId);
        return quoted(column.physicalName);
    };
    const text = (entity, fieldId) => fieldId ? columnOf(entity, fieldId) + '::text' : 'NULL::text';
    const linkOf = (entity, relationId) => relationId
        ? quoted(relationTargetPlans(storage, entity, [relationId])[0].column) +
            '::text'
        : 'NULL::text';
    const read = await withModuleRuntimeRole(client, async () => {
        const own = requiredEntity(storage, timeline.body.entityId);
        const scope = await verifyLegalEntityReadScope(client, snapshot, storage, req.legalEntityReadScope, [own, ...[...kinds].map((kind) => requiredEntity(storage, kind))]);
        const work = [];
        const finished = new Set();
        const quotes = new Set();
        let outside = 0;
        for (const { body, source: plan } of plans) {
            const entity = requiredEntity(storage, body.entityId);
            const mine = body.entityId === timeline.body.entityId;
            // Two types may hold one record ID: another type's work is told apart.
            const key = (id) => (mine ? id : body.entityId + ' ' + id);
            const phases = new Map([
                ...(quotedLeftOut
                    ? []
                    : plan.stages.quoted.map((s) => [s, 'quoted'])),
                ...plan.stages.agreed.map((s) => [s, 'agreed']),
                ...plan.stages.started.map((s) => [s, 'started']),
            ]);
            const state = columnOf(entity, derivedStateFieldId(plan.stages.machineId));
            const pk = quoted(entity.recordIdentity.column);
            const values = [];
            const visible = mine ? ['true'] : ['false'];
            if (mine) {
                appendLegalEntityReadScopePredicate(entity, scope, values, visible);
                appendQueryFilterPredicates(entity, req.filterPlans, values, visible, undefined, req.parameterValues);
            }
            const company = legalEntityReadScopeRequirement(entity);
            const editable = stagesOpenForEdit(manifest.surfaces, body.entityId);
            const found = await client.query(`SELECT ${pk}::text AS id, ${state}::text AS state,
                ${linkOf(entity, plan.relationId)} AS resource,
                ${linkOf(entity, plan.afterRelationId)} AS after,
                ${linkOf(entity, plan.withRelationId)} AS with,
                ${text(entity, plan.neededFieldId)} AS needed,
                ${text(entity, plan.earliestFieldId)} AS earliest,
                ${text(entity, plan.fixedFieldId)} AS fixed,
                ${text(entity, plan.dueFieldId)} AS due,
                ${text(entity, plan.priorityFieldId)} AS priority,
                ${text(entity, plan.sinceFieldId)} AS since,
                ${text(entity, body.title.fieldId)} AS label,
                ${company ? quoted(company.column) + '::text' : 'NULL::text'} AS company,
                (${visible.join(' AND ')}) AS visible,
                ${plan.also
                ? `ARRAY[${plan.also
                    .flatMap((p) => [
                    linkOf(entity, p.relationId),
                    text(entity, p.hoursFieldId),
                ])
                    .join(', ')}]`
                : 'NULL::text[]'} AS places,
                ${typeof plan.whole === 'object'
                ? saysSql(entity, plan.whole, values)
                : 'false'} AS whole,
                ${mine && (plan.startFieldId ?? plan.endFieldId)
                ? `ARRAY[${text(entity, plan.startFieldId)}, ${text(entity, plan.endFieldId)}, revision::text]`
                : 'NULL::text[]'} AS written
           FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE ${archivePredicate(entity, false).join(' AND ')}
            AND ${state}::text = ANY(${parameter(values, [...phases.keys()])}::text[])
          ORDER BY ${pk} LIMIT ${parameter(values, WORK_PLAN_MAXIMUM + 1 - work.length)}`, values);
            for (const r of found.rows)
                work.push({
                    recordId: key(r.id),
                    storedId: r.id,
                    entityId: entity.entityId,
                    company: r.company,
                    phase: phases.get(r.state),
                    resourceId: r.resource,
                    needed: r.needed,
                    afterId: r.after === null ? null : key(r.after),
                    withId: r.with === null ? null : key(r.with),
                    earliest: r.earliest,
                    fixed: r.fixed,
                    due: r.due,
                    priority: r.priority === null ? null : Number(r.priority),
                    since: r.since,
                    label: r.label ?? r.id,
                    visible: r.visible === true,
                    plan,
                    places: (plan.also ?? []).map((_, n) => ({
                        resourceId: r.places?.[2 * n] ?? null,
                        needed: r.places?.[2 * n + 1] ?? null,
                    })),
                    whole: plan.whole === 'all' || r.whole === true,
                    ...(r.written && {
                        written: {
                            ...(plan.startFieldId && { start: r.written[0] ?? null }),
                            ...(plan.endFieldId && { end: r.written[1] ?? null }),
                            revision: Number(r.written[2]),
                            ...(editable &&
                                !editable.includes(r.state) && { closed: true }),
                        },
                    }),
                });
            if (work.length > WORK_PLAN_MAXIMUM)
                return null;
            if (mine) {
                // Records in a stage nobody gave a meaning, also one added later.
                const params = [];
                const readable = archivePredicate(entity, false);
                appendLegalEntityReadScopePredicate(entity, scope, params, readable);
                appendQueryFilterPredicates(entity, req.filterPlans, params, readable, undefined, req.parameterValues);
                const known = parameter(params, Object.values(plan.stages).flat());
                outside = Number((await client.query(`SELECT count(*)::text AS n FROM (
                 SELECT 1 FROM north_star_module.${quoted(entity.physicalTableName)}
                  WHERE ${readable.join(' AND ')}
                    AND (${state}::text = ANY(${known}::text[])) IS NOT TRUE
                  LIMIT ${String(COUNTED_OUTSIDE + 1)}) x`, params)).rows[0].n);
            }
            // Linked work that is not open: done lets the work on this side go on.
            const open = new Set(found.rows.map((r) => r.id));
            const linked = [
                ...new Set(found.rows.flatMap((r) => [r.after, r.with].filter((id) => id !== null && !open.has(id)))),
            ];
            if (linked.length)
                for (const r of (await client.query(`SELECT ${pk}::text AS id, ${state}::text = ANY($2::text[]) AS done
               FROM north_star_module.${quoted(entity.physicalTableName)}
              WHERE ${pk} = ANY($1::uuid[])
                AND (${state}::text = ANY($2::text[])
                  OR ${state}::text = ANY($3::text[]) AND ${archivePredicate(entity, false).join(' AND ')})`, [
                    linked,
                    plan.stages.done,
                    // A quote that is left out holds no agreed work that starts with it.
                    quotedLeftOut ? plan.stages.quoted : [],
                ])).rows)
                    if (r.done)
                        finished.add(key(r.id));
                    else
                        quotes.add(key(r.id));
        }
        // Only resources the reader may read: work on any other is not planned.
        const resources = [];
        const timeOff = [];
        let unlisted = 0;
        for (const [kind, capacity] of capacities) {
            const resource = requiredEntity(storage, kind);
            const named = everyPlace.filter((p) => p.resourceEntityId === kind);
            const [place] = named;
            const params = [];
            const seen = archivePredicate(resource, false);
            appendLegalEntityReadScopePredicate(resource, scope, params, seen);
            const rpk = quoted(resource.recordIdentity.column);
            const used = [
                ...new Set(work.flatMap((w) => planPlaces(w.plan).flatMap((p, n) => {
                    const id = n ? w.places[n - 1].resourceId : w.resourceId;
                    return p.resourceEntityId === kind && id ? [id] : [];
                }))),
            ];
            const isUsed = `${rpk} = ANY(${parameter(params, used)}::uuid[])`;
            // SHOP-PLAN-2: who says that it can do what a place asks for.
            const asked = new Map(named.flatMap((p) => p.anyOf ? [[saysKey(p.anyOf), p.anyOf]] : []));
            const can = [...asked].map(([key, says]) => `CASE WHEN ${saysSql(resource, says, params)} THEN ${parameter(params, key)}::text END`);
            const canAny = can.length
                ? `coalesce(${can.join(', ')}) IS NOT NULL`
                : 'false';
            const listed = Math.max(shown.has(kind) ? LISTED_RESOURCES : 0, used.length);
            const { rows } = await client.query(`SELECT ${rpk}::text AS id,
                ${text(resource, place.resourceTitle.fieldId)} AS label,
                ${text(resource, capacity.capacityFieldId)} AS at_once,
                ${text(resource, named.find((p) => p.resourceHoursFieldId)?.resourceHoursFieldId)} AS hours,
                (${isUsed} OR ${canAny}) AS used,
                ARRAY[${can.join(', ')}]::text[] AS can,
                count(*) OVER ()::text AS n
           FROM north_star_module.${quoted(resource.physicalTableName)}
          WHERE ${seen.join(' AND ')}
          ORDER BY used DESC, label, id LIMIT ${parameter(params, listed + (can.length ? CHOSEN_FROM + 1 : 0))}`, params);
            const those = rows.filter((r, n) => r.used || n < listed);
            // More to choose from than are read: a part is never taken for all.
            if (those.length > listed + CHOSEN_FROM)
                return 'tooManyChoices';
            if (shown.has(kind))
                unlisted += Number(rows[0]?.n ?? 0) - those.length;
            for (const r of those)
                resources.push({
                    recordId: r.id,
                    label: r.label ?? r.id,
                    atOnce: r.at_once,
                    hours: r.hours,
                    kind,
                    can: r.can.filter((key) => key !== null),
                });
            if (capacity.timeOff && those.length) {
                const spec = capacity.timeOff;
                const entity = requiredEntity(storage, spec.entityId);
                const link = quoted(relationTargetPlans(storage, entity, [spec.relationId])[0].column);
                const [a, b] = [spec.fromFieldId, spec.toFieldId].map((f) => columnOf(entity, f));
                const { rows: away } = await client.query(`SELECT ${link}::text AS id, ${a}::text AS from, ${b}::text AS to
             FROM north_star_module.${quoted(entity.physicalTableName)}
            WHERE ${archivePredicate(entity, false).join(' AND ')}
              AND ${link} = ANY($1::uuid[]) AND ${a} IS NOT NULL
              AND greatest(${a}::date, ${b}::date) >= $2::date
            LIMIT ${String(TIME_OFF_ROWS + 1)}`, [those.map((r) => r.id), planToday(cal.zone, now)]);
                if (away.length > TIME_OFF_ROWS)
                    return null;
                for (const r of away)
                    timeOff.push({ resourceId: r.id, from: r.from, to: r.to });
            }
        }
        return {
            work: work.map((w) => w.withId != null && quotes.has(w.withId) ? { ...w, withId: null } : w),
            finished,
            timeOff,
            outside: {
                count: Math.min(outside, COUNTED_OUTSIDE),
                more: outside > COUNTED_OUTSIDE,
            },
            unlisted,
            resources,
        };
    });
    const answer = (plan) => {
        const days = Math.max(1, plan.days.length);
        const date = plan.days[0] ?? plan.today;
        const at = (day) => new Date(calendarWindow('day', day, cal.zone, '00:00:00', now).startInstant).toISOString();
        return {
            ...queryResult(req.definition.queryId, 'exact', [], null),
            timelinePage: {
                rows: [],
                cursor: null,
                restart: false,
                partial: false,
                continuation: false,
                zone: cal.zone,
                boundary: '00:00:00',
                date,
                start: at(date),
                end: at(workDayAfter(date, days)),
                previous: workDayAfter(date, -days),
                nextDate: workDayAfter(date, days),
                calendarId: cal.id,
                calendarVersion: cal.version,
                readInstant: new Date(now).toISOString(),
                plan,
            },
        };
    };
    const without = (reason) => answer(withoutPlan(cal.zone, now, quotedLeftOut, reason));
    if (!read)
        return without('tooMuchWork');
    if (read === 'tooManyChoices')
        return without(read);
    // The hours done, one call per type, each record in its own company. A
    // record whose time the reader may not see is not answered for.
    const clocked = new Map();
    const running = new Set();
    /** Those of them whose own clock runs. */
    const clocking = new Set();
    const timed = new Set();
    const queries = req.view.projections.query.payload;
    for (const { body } of plans) {
        const time = queries.queries?.find((q) => q.lifecycle === 'active' &&
            q.queryType === 'get' &&
            q.sourceEntityId === body.entityId &&
            q.readModel
                ?.capability?.targetId === TIME_ENTRIES_READ_CAPABILITY);
        if (!time)
            continue;
        timed.add(body.entityId);
        const asked = read.work.filter((w) => w.entityId === body.entityId && w.company !== null);
        if (!asked.length)
            continue;
        const these = [
            req.view.release.releaseId,
            time.permissionId,
            body.entityId,
            asked.map((w) => w.storedId),
            asked.map((w) => w.company),
            asked.map(() => true),
        ];
        const { rows } = await unmemoised(client).query(`SELECT record::text, seconds::text
         FROM platform.time_seconds_for_records($1::uuid, $2::text, $3::text, $4::uuid[], $5::uuid[], $6::boolean[])`, these);
        // OPENED-FILLS-1: a clock that still runs says the work has begun; CLOCKS-1:
        // its time until now is time worked, unless it seems forgotten.
        const open = await unmemoised(client).query(`SELECT record::text, seconds::text
         FROM platform.time_running_for_records($1::uuid, $2::text, $3::text, $4::uuid[], $5::uuid[], $6::boolean[])
        WHERE clocks > 0`, these);
        const runs = new Map(open.rows.map((row) => [row.record, row.seconds]));
        // Also one that seems forgotten: it adds no time, but the work has begun.
        for (const id of runs.keys()) {
            running.add(body.entityId + ' ' + id);
            clocking.add(body.entityId + ' ' + id);
        }
        for (const row of rows)
            clocked.set(body.entityId + ' ' + row.record, Math.floor(Number(row.seconds) + Number(runs.get(row.record) ?? 0)));
    }
    // OPENED-FILLS-1: time on what belongs to it (its lines, or the open work its
    // clock sends to) says that it began too, only for the mark of a day gone by.
    const today = planToday(cal.zone, now);
    for (const { body } of plans) {
        const late = read.work.filter((w) => w.entityId === body.entityId &&
            w.phase !== 'started' &&
            w.fixed === null &&
            w.earliest !== null &&
            w.earliest < today);
        if (!late.length)
            continue;
        for (const recordId of await begunBelow(client, storage, req, body.entityId, late.map((w) => w.storedId)))
            running.add(body.entityId + ' ' + recordId);
    }
    // SHOP-PLAN-2: whether work with dates to write has begun, by its stage, its
    // own clock (stopped or running), or time on what belongs to it. Where this
    // reader may not see its time, that is said and never guessed.
    const begunOf = new Map();
    const dated = read.work.filter((w) => w.written);
    for (const w of dated) {
        const key = w.entityId + ' ' + w.storedId;
        const seconds = clocked.get(key);
        // Asked first: without its hours the end is not known, in whatever stage.
        if (timed.has(w.entityId) && seconds === undefined)
            begunOf.set(w.recordId, 'unseen');
        else if (w.phase === 'started' || (seconds ?? 0) > 0 || clocking.has(key))
            begunOf.set(w.recordId, 'yes');
    }
    const waiting = dated.filter((w) => !begunOf.has(w.recordId));
    if (waiting.length) {
        const below = await begunBelow(client, storage, req, timeline.body.entityId, waiting.map((w) => w.storedId));
        for (const w of waiting)
            if (below.has(w.storedId))
                begunOf.set(w.recordId, 'below');
    }
    // Each plan's own diary names the bookings its own records made; the first
    // is this page's, and its joined stretches say when anything else is booked.
    const ownerOf = (queryId) => {
        const named = (id) => queries.queries?.find((q) => q.queryId === id);
        const model = named(queryId)?.readModel;
        return named(model?.queries?.owner?.targetId)?.sourceEntityId;
    };
    const diaries = [
        ...new Map(everyPlace.map((p) => [p.windowQueryId, p.resourceEntityId])),
    ].map(([windowQueryId, kind]) => {
        const ownerEntity = ownerOf(windowQueryId);
        return {
            windowQueryId,
            ownerEntity,
            kind,
            slotIds: bookingRolesOf(catalog.operations, kind)
                .filter((r) => r.ownerEntity === ownerEntity)
                .map((r) => r.slotId)
                .slice(0, 20),
        };
    });
    const diaryNamed = (windowQueryId) => diaries.findIndex((d) => d.windowQueryId === windowQueryId);
    /** The first of each kind holds every booking of it. */
    const firstOfKind = (kind) => diaries.findIndex((d) => d.kind === kind);
    const works = new Set(read.work.map((w) => w.recordId));
    /** Of whom the plan chooses: those who say that they can, by name. */
    const chosenFrom = (place) => place.anyOf
        ? read.resources
            .filter((r) => r.kind === place.resourceEntityId &&
            r.can.includes(saysKey(place.anyOf)))
            .map((r) => r.recordId)
        : null;
    const choices = new Map(plans.flatMap((p) => planPlaces(p.source).map((place) => [place, chosenFrom(place)])));
    const result = await planAroundDiary({
        zone: cal.zone,
        now,
        from: ask.date,
        shown: ask.days ?? 14,
        calendar: capacities.get(source.resourceEntityId).calendar,
        timed: byTime,
        work: read.work.map(({ plan, places, ...w }) => ({
            ...w,
            of: choices.get(plan) ?? null,
            also: (plan.also ?? []).map((place, n) => ({
                ...places[n],
                of: choices.get(place) ?? null,
                diary: diaryNamed(place.windowQueryId),
            })),
            ...(plan.clockedBy && { clockedBy: plan.clockedBy }),
            ...(w.written &&
                begunOf.has(w.recordId) && {
                written: { ...w.written, begun: begunOf.get(w.recordId) },
            }),
            clocked: clocked.get(w.entityId + ' ' + w.storedId) ??
                (timed.has(w.entityId) ? null : 0),
            running: running.has(w.entityId + ' ' + w.storedId),
            diary: diaryNamed(plan.windowQueryId),
            inCompany: w.company === ask.company,
        })),
        finished: read.finished,
        resources: read.resources.map(({ kind, recordId, label, atOnce, hours }) => ({
            recordId,
            label,
            atOnce,
            hours,
            calendar: capacities.get(kind).calendar,
            diary: firstOfKind(kind),
            ...(!shown.has(kind) && { elsewhere: true }),
        })),
        timeOff: read.timeOff,
        clocked: timed.has(timeline.body.entityId),
        quotedLeftOut,
        unlisted: read.unlisted,
        outside: read.outside,
    }, async ({ diary, resourceIds, date, days, cursor }) => {
        const { windowQueryId, ownerEntity, kind, slotIds } = diaries[diary];
        if (!slotIds.length || !req.readDiary)
            return 'hidden';
        // A refusal is an SQL error: without the savepoint it would end the
        // snapshot this page and the next part of the diary are read in.
        const direct = unmemoised(client);
        await direct.query('SAVEPOINT work_plan_diary');
        let answer = null;
        try {
            answer = await req.readDiary({
                windowQueryId,
                company: ask.company,
                resourceIds,
                slotIds,
                date,
                days,
                cursor,
            });
        }
        finally {
            if (!answer)
                await direct.query('ROLLBACK TO SAVEPOINT work_plan_diary');
            await direct.query('RELEASE SAVEPOINT work_plan_diary');
        }
        if (!answer)
            return 'hidden';
        const { page, named } = answer;
        if (page.partial)
            return 'cut';
        if (page.restart)
            return 'changed';
        if (page.resources.length !== resourceIds.length)
            return 'hidden';
        return {
            named,
            cursor: page.cursor,
            down: page.resources.flatMap((r) => r.capacity === 'blocked' ? [r.recordId] : []),
            spans: page.segments.flatMap((s) => {
                if (s.kind === 'interval')
                    return [];
                const own = s.kind !== 'booking'
                    ? null
                    : ownerEntity === timeline.body.entityId
                        ? s.ownerId
                        : String(ownerEntity) + ' ' + s.ownerId;
                const work = own !== null && works.has(own) ? own : null;
                const [from, until] = s.kind === 'booking'
                    ? [s.occupiedStart, s.occupiedEnd]
                    : [s.start, s.end];
                if (from === null)
                    return [];
                return [
                    {
                        resourceId: s.recordId,
                        from: Date.parse(from),
                        until: until === null ? null : Date.parse(until),
                        whole: s.kind === 'busy',
                        work,
                        diary,
                        owner: diary === firstOfKind(kind) ? own : null,
                    },
                ];
            }),
        };
    }, (recordIds) => withModuleRuntimeRole(client, async () => {
        const entity = requiredEntity(storage, timeline.body.entityId);
        const pk = quoted(entity.recordIdentity.column);
        const values = [];
        const readable = archivePredicate(entity, false);
        appendLegalEntityReadScopePredicate(entity, await verifyLegalEntityReadScope(client, snapshot, storage, req.legalEntityReadScope, [entity]), values, readable);
        appendQueryFilterPredicates(entity, req.filterPlans, values, readable, undefined, req.parameterValues);
        const { rows } = await client.query(`SELECT ${pk}::text AS id,
                  coalesce(${text(entity, timeline.body.title.fieldId)}, ${pk}::text) AS label
             FROM north_star_module.${quoted(entity.physicalTableName)}
            WHERE ${readable.join(' AND ')}
              AND ${pk} = ANY(${parameter(values, [...recordIds])}::uuid[])`, values);
        return new Map(rows.map((r) => [r.id, r.label]));
    }));
    return typeof result === 'string' ? without(result) : answer(result);
}
async function readRelatedTimeline(client, storage, req, snapshot, ask, timeline, zone, boundary, calendarId, calendarVersion) {
    const source = timeline.body.sources[0];
    if (source?.kind !== 'relatedInterval' || req.list || req.companyListScope)
        throw new Error('Invalid related interval view.');
    const resource = requiredEntity(storage, source.resourceEntityId), owner = requiredEntity(storage, timeline.body.entityId);
    const scope = await verifyLegalEntityReadScope(client, snapshot, storage, req.legalEntityReadScope, [owner, resource]);
    const instant = Date.now(), day = calendarWindow('day', ask.date, zone, boundary, instant);
    const days = ask.days ?? 7, shift = (n) => civilDay(Date.parse(day.date + 'T00:00:00Z') + n * 86400000);
    const finish = calendarWindow('day', shift(days), zone, boundary, instant);
    const window = { ...day, end: finish.start, endInstant: finish.startInstant };
    const binding = traversalHash([
        timelineTraversal(req.view, { ...ask, date: day.date }),
        calendarId,
        calendarVersion,
        day.date,
    ]);
    const anchor = ask.cursor
        ? relatedAnchor.safeParse(timelinePayload(ask.cursor))
        : null;
    const previous = anchor?.success && anchor.data.binding === binding ? anchor.data : null;
    const page = {
        rows: [],
        cursor: null,
        restart: false,
        partial: false,
        continuation: !!ask.cursor,
        zone,
        boundary,
        date: day.date,
        start: new Date(day.startInstant).toISOString(),
        end: new Date(finish.startInstant).toISOString(),
        previous: shift(-days),
        nextDate: shift(days),
        calendarId,
        calendarVersion,
        readInstant: new Date(instant).toISOString(),
    };
    const result = () => ({
        ...queryResult(req.definition.queryId, 'exact', [], null),
        timelinePage: page,
    });
    if (ask.cursor && !previous) {
        page.restart = true;
        return result();
    }
    const resourceQuery = registeredQueryFromPinnedView(req.view, source.resourceListQueryId);
    const size = Math.min(20, resourceQuery.maximumResultCount);
    const jobsLimit = Math.min(100, req.definition.maximumResultCount);
    const relation = relationTargetPlans(storage, owner, [source.relationId])[0];
    // SCREENS-UPGRADE-1: the records the shown bars wait for, read under the
    // same company scope and the same read of the type; one that is archived is
    // said to be, and one that is not readable stays unnamed.
    const waits = source.afterRelationId && !req.awaitedWithheld
        ? relationTargetPlans(storage, owner, [source.afterRelationId])[0]
        : null;
    const readAwaited = async (rows) => {
        const ids = [
            ...new Set(rows.flatMap((r) => typeof r[waits.column] === 'string'
                ? [r[waits.column]]
                : [])),
        ];
        const found = new Map();
        if (!ids.length)
            return found;
        const params = [], terms = archivePredicate(owner, true);
        appendLegalEntityReadScopePredicate(owner, scope, params, terms);
        appendQueryFilterPredicates(owner, req.filterPlans, params, terms, undefined, req.parameterValues);
        terms.push(quoted(owner.recordIdentity.column) +
            '=ANY(' +
            parameter(params, ids) +
            '::uuid[])');
        for (const raw of (await client.query(selectSql(owner, terms, ''), params))
            .rows) {
            const dto = toDto(owner, rawRecord(owner, raw), req.definition.selections);
            const end = dto.values[source.interval.end.fieldId];
            found.set(dto.recordId, {
                ...(raw[owner.archive.archivedAtColumn] !== null && {
                    archived: true,
                }),
                recordId: dto.recordId,
                label: String(dto.values[timeline.body.title.fieldId] ?? dto.recordId),
                end: typeof end === 'string' ? end : null,
            });
        }
        return found;
    };
    const load = async (after) => {
        const values = [], predicates = archivePredicate(resource, false);
        appendLegalEntityReadScopePredicate(resource, scope, values, predicates);
        const pk = quoted(resource.recordIdentity.column);
        const table = `north_star_module.${quoted(resource.physicalTableName)}`;
        // The rows stand as in their own list; the record ID ends every tie.
        const order = [
            ...(req.resourceOrder ?? []).flatMap(({ fieldId, descending }) => {
                const column = resource.columns.find((c) => c.canonicalFieldId === fieldId);
                return column
                    ? [
                        `${listSortExpression(column, 'listed')} ${descending ? 'DESC' : 'ASC'} NULLS LAST`,
                    ]
                    : [];
            }),
            `listed.${pk} ASC`,
        ].join(', ');
        const placed = `(SELECT listed.${pk} AS nsm_row, row_number() OVER (ORDER BY ${order}) AS nsm_place FROM ${table} listed WHERE ${predicates.join(' AND ') || 'true'})`;
        if (ask.resource)
            predicates.push(pk + '=' + parameter(values, ask.resource.recordId));
        if (after)
            predicates.push(`nsm_place > (SELECT before.nsm_place FROM ${placed} before WHERE before.nsm_row = ${parameter(values, after)})`);
        const resources = (await client.query(selectSql(resource, predicates, `ORDER BY nsm_place LIMIT ${parameter(values, size + 1)}`, [], [], `${table} JOIN ${placed} placed ON placed.nsm_row = ${pk}`), values)).rows;
        const more = resources.length > size;
        const rows = resources
            .slice(0, size)
            .map((r) => toDto(resource, rawRecord(resource, r), [
            { fieldId: source.resourceTitle.fieldId },
        ]));
        const params = [], terms = archivePredicate(owner, false);
        appendLegalEntityReadScopePredicate(owner, scope, params, terms);
        appendQueryFilterPredicates(owner, req.filterPlans, params, terms, undefined, req.parameterValues);
        terms.push(quoted(relation.column) +
            '=ANY(' +
            parameter(params, rows.map((r) => r.recordId)) +
            '::uuid[])');
        for (const [fieldId, value] of Object.entries(ask.filters)) {
            const column = owner.columns.find((c) => c.canonicalFieldId === fieldId);
            if (!column)
                throw new Error('Timeline filter unavailable.');
            terms.push(quoted(column.physicalName) + '::text=' + parameter(params, value));
        }
        const interval = source.interval;
        const endpoint = (id) => quoted(owner.columns.find((c) => c.canonicalFieldId === id).physicalName);
        const start = endpoint(interval.start.fieldId), end = endpoint(interval.end.fieldId);
        const allDay = interval.start.granularity === 'date';
        const inclusive = interval.endConvention === 'inclusiveCivil';
        const low = allDay ? window.start : new Date(window.startInstant);
        const high = allDay ? window.end : new Date(window.endInstant);
        terms.push(start + ' < ' + parameter(params, high), end + (inclusive ? ' >= ' : ' > ') + parameter(params, low), end + (inclusive ? ' >= ' : ' > ') + start);
        const candidates = (await client.query(selectSql(owner, terms, 'ORDER BY ' + quoted(owner.recordIdentity.column) + ' LIMIT 513', [relation.column, ...(waits ? [waits.column] : [])]), params)).rows;
        const awaited = waits ? await readAwaited(candidates) : null;
        const rowAt = new Map(rows.map((r, at) => [r.recordId, at]));
        const entries = candidates
            .slice(0, 512)
            .flatMap((raw) => {
            const dto = toDto(owner, rawRecord(owner, raw), req.definition.selections), entry = calendarEntry(dto, source.interval, window);
            if (!entry.selected || !entry.start || !entry.end)
                return [];
            const facts = Object.fromEntries([
                timeline.body.title,
                ...timeline.body.facts,
                ...(source.progress ? [source.progress] : []),
            ].map((f) => [f.fieldId, String(dto.values[f.fieldId] ?? '')]));
            return [
                {
                    at: entry.effective,
                    revision: dto.revision,
                    segment: {
                        kind: 'interval',
                        ownerId: dto.recordId,
                        recordId: String(raw[relation.column]),
                        allDay: entry.allDay,
                        start: entry.start,
                        end: entry.end,
                        facts,
                        ...(waits && typeof raw[waits.column] === 'string'
                            ? {
                                after: awaited.get(raw[waits.column]) ??
                                    'hidden',
                            }
                            : {}),
                    },
                },
            ];
        })
            .sort((a, b) => rowAt.get(a.segment.recordId) - rowAt.get(b.segment.recordId) ||
            a.at - b.at ||
            a.segment.ownerId.localeCompare(b.segment.ownerId));
        return { rows, more, entries, partial: candidates.length > 512 };
    };
    let after = previous?.after ?? null, data = await load(after);
    const digest = () => traversalHash(data);
    if (previous && digest() !== previous.snapshot) {
        page.restart = true;
        return result();
    }
    if (previous && previous.offset === null) {
        after = data.rows.at(-1)?.recordId ?? null;
        data = await load(after);
    }
    const from = previous?.offset ?? 0, entries = data.entries.slice(from, from + jobsLimit);
    const cut = data.entries[from + jobsLimit];
    const cutAt = data.rows.findIndex((r) => r.recordId === cut?.segment.recordId);
    page.rows = data.rows.map((r, at) => ({
        recordId: r.recordId,
        entityId: r.entityId,
        revision: r.revision,
        label: String(r.values[source.resourceTitle.fieldId] ?? r.recordId),
        capacity: 'unchecked',
        entries: entries
            .filter((e) => e.segment.recordId === r.recordId)
            .map((e) => e.segment),
        incompleteFrom: data.partial
            ? page.start
            : cut && at >= cutAt
                ? at === cutAt
                    ? new Date(cut.at).toISOString()
                    : page.start
                : null,
    }));
    page.partial = data.partial;
    if (!data.partial && (cut || data.more))
        page.cursor = timelineToken({
            binding,
            snapshot: digest(),
            after,
            offset: cut ? from + entries.length : null,
        });
    return result();
}
const relatedAnchor = z.strictObject({
    binding: z.string(),
    snapshot: z.string(),
    after: z.uuid().nullable(),
    offset: z.int().min(0).max(512).nullable(),
});
async function readCalendarPage(client, storage, req, snapshot, input, view, zone, boundary) {
    const now = Date.now(), w = calendarWindow(input.period, input.date, zone, boundary, now);
    const { body } = view, source = body.sources[0], def = req.definition;
    const entity = requiredEntity(storage, body.entityId);
    const scope = await verifyLegalEntityReadScope(client, snapshot, storage, req.legalEntityReadScope, [entity]);
    if (scope &&
        (scope.legalEntityIds.length !== 1 ||
            scope.legalEntityIds[0] !== input.company))
        throw failure('MODULE_LIST_FIELD_INVALID', 'Choose one authorized company.');
    const values = [], predicates = archivePredicate(entity, false);
    appendLegalEntityReadScopePredicate(entity, scope, values, predicates);
    appendQueryFilterPredicates(entity, req.filterPlans, values, predicates, undefined, req.parameterValues);
    const column = (fieldId) => {
        const c = entity.columns.find((c) => c.canonicalFieldId === fieldId);
        if (!c || !def.selections.some((s) => s.fieldId === fieldId))
            throw failure('MODULE_LIST_FIELD_INVALID', 'Calendar needs a selected field.');
        return quoted(c.physicalName);
    };
    for (const f of input.filters)
        predicates.push(column(f.fieldId) + '::text = ' + parameter(values, f.value));
    const field = column(source.kind === 'pair' ? source.start.fieldId : source.fieldId);
    const id = quoted(entity.recordIdentity.column);
    const size = Math.min(100, def.maximumResultCount);
    const binding = reportHash([
        req.view.principalId,
        req.view.tenantId,
        req.view.environmentId,
        req.view.release.contentHash,
        req.view.pointer.fence,
        req.view.entryPolicyVersion,
        input.company,
        input.surfaceId,
        input.revisionId,
        input.period,
        w.start,
        w.end,
        zone,
        boundary,
        input.filters,
    ]);
    const anchor = input.cursor
        ? readCalendarCursor(input.cursor, binding)
        : null;
    const coverage = {
        revisionId: view.revisionId,
        zone,
        boundary,
        date: w.date,
        today: w.today,
        dates: w.dates,
        previous: w.previous,
        next: w.next,
        readInstant: new Date(now).toISOString(),
        partial: false,
        nextPage: null,
        incompleteFrom: null,
        continuation: null,
        restart: false,
    };
    const envelope = (records) => ({
        ...queryResult(def.queryId, 'exact', records, null),
        calendarCoverage: coverage,
    });
    if (input.cursor && !anchor) {
        coverage.restart = true;
        return envelope([]);
    }
    const indexed = source.kind === 'typedPoint';
    let order = id;
    if (indexed) {
        if (!dateTimeCheck(entity, source.fieldId))
            throw failure('MODULE_LIST_FIELD_INVALID', 'Calendar field has no verified capture.');
        if (input.period === 'diagnostics')
            return envelope([]);
        if (input.period === 'unscheduled')
            predicates.push(field + ' IS NULL');
        else {
            predicates.push(field +
                ' >= ' +
                parameter(values, new Date(w.startInstant)) +
                ' AND ' +
                field +
                ' < ' +
                parameter(values, new Date(w.endInstant)));
            order = field + ',' + id;
        }
        if (anchor)
            predicates.push(input.period === 'unscheduled'
                ? id + ' >= ' + parameter(values, anchor.id)
                : '(' +
                    field +
                    ',' +
                    id +
                    ') >= (' +
                    parameter(values, new Date(anchor.effective)) +
                    ',' +
                    parameter(values, anchor.id) +
                    ')');
    }
    // On ordinary fields the bounded PK scan never claims complete coverage past its ceiling.
    // Typed points already own an activation-verified index ordered by instant and identity.
    const limit = indexed ? size + 1 + (anchor ? 1 : 0) : 513;
    await client.query('SAVEPOINT calendar_page_read');
    let rows;
    try {
        await client.query("SELECT set_config('statement_timeout',least(750,coalesce(nullif(setting::integer,0),750))::text,true) FROM pg_catalog.pg_settings WHERE name='statement_timeout'");
        rows = (await client.query(selectSql(entity, predicates, 'ORDER BY ' + order + ' LIMIT ' + parameter(values, limit)), values)).rows;
    }
    catch (err) {
        if (err instanceof Error &&
            'code' in err &&
            err.code === '57014' &&
            err.message.includes('statement timeout')) {
            coverage.partial = true;
            coverage.incompleteFrom = w.start;
            return envelope([]);
        }
        throw err;
    }
    finally {
        await client.query('ROLLBACK TO SAVEPOINT calendar_page_read');
        await client.query('RELEASE SAVEPOINT calendar_page_read');
    }
    coverage.partial = !indexed && rows.length === 513;
    if (coverage.partial)
        rows.pop();
    const entries = rows
        .map((row) => calendarEntry(toDto(entity, rawRecord(entity, row), def.selections), source, w))
        .filter((e) => input.period === 'unscheduled'
        ? e.missing
        : input.period === 'diagnostics'
            ? e.invalid
            : e.selected)
        .sort((a, b) => a.effective - b.effective ||
        (a.record.recordId < b.record.recordId ? -1 : 1));
    const fingerprint = indexed
        ? ''
        : reportHash(entries.map((e) => [e.record.recordId, e.record.revision]));
    const position = anchor
        ? entries.findIndex((e) => e.record.recordId === anchor.id &&
            e.effective === anchor.effective &&
            e.record.revision === anchor.revision)
        : -1;
    if (anchor && (position < 0 || anchor.snapshot !== fingerprint)) {
        coverage.restart = true;
        return envelope([]);
    }
    const page = entries.slice(position + 1, position + 1 + size);
    if (anchor) {
        let throughDay = page[0]?.day || entries[position].day;
        // An interval on an earlier page can span beyond this page's first entry.
        for (const earlier of entries.slice(0, position + 1)) {
            if (earlier.lastDay > throughDay)
                throughDay = earlier.lastDay;
        }
        coverage.continuation = {
            throughDay: throughDay >= w.end ? w.dates.at(-1) : throughDay || null,
        };
    }
    const last = page.at(-1), extra = entries[position + 1 + size];
    if (last && extra) {
        coverage.nextPage = calendarCursor({
            binding,
            effective: last.effective,
            id: last.record.recordId,
            revision: last.record.revision,
            snapshot: fingerprint,
        });
        coverage.incompleteFrom = extra.day || w.start;
    }
    if (coverage.partial)
        coverage.incompleteFrom = w.start;
    return envelope(page.map((e) => e.record));
}
async function readMapCandidates(client, storage, request, snapshot) {
    const { map, input } = mapPageBinding(request), body = map.body, def = request.definition;
    const entity = requiredEntity(storage, body.entityId);
    const link = body.group?.fieldType === 'relation' ? body.group : undefined;
    const relation = link &&
        storage.relations.find((r) => r.relationId === link.fieldId && r.sourceEntityId === body.entityId);
    if (link && !relation)
        throw failure('MODULE_LIST_FIELD_INVALID', 'Unavailable Map field.');
    const groupRead = request.mapGroupRead;
    const target = link &&
        relation &&
        groupRead?.queryId === link.queryId &&
        groupRead.targetEntityId === relation.targetEntityId
        ? requiredEntity(storage, relation.targetEntityId)
        : undefined;
    const title = target?.columns.find((c) => c.canonicalFieldId === link?.titleFieldId &&
        c.fieldContract.fieldKind === 'textFieldType');
    const scope = await verifyLegalEntityReadScope(client, snapshot, storage, request.legalEntityReadScope, target && title ? [entity, target] : [entity]);
    const values = [], predicates = archivePredicate(entity, false);
    appendLegalEntityReadScopePredicate(entity, scope, values, predicates);
    appendQueryFilterPredicates(entity, request.filterPlans, values, predicates, undefined, request.parameterValues);
    const column = (id) => {
        const c = entity.columns.find((c) => c.canonicalFieldId === id);
        if (!c || !def.selections.some((f) => f.fieldId === id))
            throw failure('MODULE_LIST_FIELD_INVALID', 'Unavailable Map field.');
        return quoted(c.physicalName);
    };
    if (input.day && body.defaultScope.kind === 'day')
        predicates.push(column(body.defaultScope.fieldId) +
            ' = ' +
            parameter(values, input.day) +
            '::date');
    const id = quoted(entity.recordIdentity.column);
    const source = 'candidates';
    const order = `${source}.${column(body.order.field.fieldId)}`;
    let group = 'NULL::text';
    let groupTitle = 'NULL::text';
    let join = '';
    if (relation) {
        const linkColumn = qualified(source, relation.relationColumn.physicalName);
        const alias = 'map_target';
        let readableId = 'NULL::uuid';
        let targetRead;
        if (target && title && groupRead) {
            readableId = qualified(alias, target.recordIdentity.column);
            groupTitle = qualified(alias, title.physicalName);
            const on = [
                `${qualified(alias, 'tenant_id')} = ${parameter(values, request.context.tenantId)}`,
                `${qualified(alias, 'environment_id')} = ${parameter(values, request.context.environmentId)}`,
                ...listArchivePredicates(target, alias, false),
            ];
            appendLegalEntityReadScopePredicate(target, scope, values, on, alias);
            if (groupRead.companyListIds)
                on.push(`${readableId} = ANY(${parameter(values, groupRead.companyListIds)}::uuid[])`);
            appendQueryFilterPredicates(target, groupRead.filterPlans, values, on, alias, groupRead.parameterValues);
            const from = `north_star_module.${quoted(target.physicalTableName)} AS ${quoted(alias)}`;
            const onTarget = (id) => `${readableId} = ${id} AND ${on.join(' AND ')}`;
            targetRead = (id) => `EXISTS (SELECT 1 FROM ${from} WHERE ${onTarget(id)})`;
            join = ` LEFT JOIN ${from} ON ${onTarget(linkColumn)}`;
        }
        if (input.route !== undefined)
            predicates.push(linkGroupRoutePredicate(input.route, qualified(entity.physicalTableName, relation.relationColumn.physicalName), targetRead, (id) => parameter(values, id)));
        group = linkGroupKeySql(linkColumn, readableId);
    }
    else if (body.group) {
        const choice = column(body.group.fieldId);
        group = `${source}.${choice}`;
        if (input.route !== undefined)
            predicates.push(choice +
                ' IS NOT DISTINCT FROM ' +
                parameter(values, input.route || null));
    }
    if (body.savedViewId) {
        const payload = request.view.projections.surface.payload;
        const list = payload.surfaces.find((s) => s.surfaceId === body.listSurfaceId)?.list;
        const saved = list?.views.find((v) => v.viewId === body.savedViewId);
        if (!saved)
            throw failure('MODULE_LIST_FIELD_INVALID', 'Saved Map filter is unavailable.');
        // SMALL-GAPS-271: nor does it read the records its rows link to.
        if (readsLinkedRecords(saved) || hasCondition(saved))
            throw failure('MODULE_LIST_FIELD_INVALID', 'Open this saved view on the List.');
        for (const filter of saved.filters ?? []) {
            // A Map reads literal filters only; a viewer-bound view is the List's.
            if (isViewerOperand(filter.value))
                throw failure('MODULE_LIST_FIELD_INVALID', 'Open this saved view on the List.');
            predicates.push(column(filter.field) + '::text = ' + parameter(values, filter.value));
        }
    }
    const direction = body.order.direction === 'asc' ? 'ASC' : 'DESC';
    const result = await client.query(`WITH candidates AS MATERIALIZED (
    ${selectSql(entity, predicates, `ORDER BY ${id} LIMIT 513`, relation ? [relation.relationColumn.physicalName] : [])}
  ), grouped AS (
    SELECT candidates.*, ${group}::text AS map_group, ${groupTitle} AS map_group_title
    FROM candidates${join}
  ) SELECT candidates.*, ${order} IS NOT NULL AS map_ordered,
    row_number() OVER (PARTITION BY map_group ORDER BY ${order} ${direction} NULLS LAST,${source}.${id}) AS map_ordinal
    FROM grouped AS candidates ORDER BY map_group NULLS LAST,map_ordinal`, values);
    return result.rows.map((r) => ({
        record: toDto(entity, rawRecord(entity, r), def.selections),
        group: r.map_group,
        ...(relation && { groupTitle: r.map_group_title }),
        ordinal: Number(r.map_ordinal),
        ordered: r.map_ordered === true,
    }));
}
// The immutable surface projection is shared by warm views of the same release.
const boardBindingsByManifest = new WeakMap();
function admittedBoard(manifest, surfaceId) {
    if (typeof surfaceId !== 'string')
        return undefined;
    let bindings = boardBindingsByManifest.get(manifest);
    if (!bindings) {
        bindings = new Map();
        for (const value of Array.isArray(manifest.surfaces)
            ? manifest.surfaces
            : []) {
            const surface = requireRecord(value, 'surface');
            if (surface.lifecycle === 'active' &&
                surface.archetype === 'board' &&
                typeof surface.surfaceId === 'string') {
                bindings.set(surface.surfaceId, SurfaceBoardSchema.parse(surface.board));
            }
        }
        boardBindingsByManifest.set(manifest, bindings);
    }
    return bindings.get(surfaceId);
}
/** Probe a bounded PK window before grouping. Scope and policy filter the window
 * inside PostgreSQL; only the selected, authorized DTO fields leave the provider. */
async function readBoardPage(client, entity, request, definition, readScope, input) {
    const window = requireRecord(input, 'Board page');
    const manifest = requireRecord(request.view.projections.surface.payload, 'surface manifest');
    const board = admittedBoard(manifest, window.surfaceId);
    if (!board ||
        board.revisionId !== window.revisionId ||
        board.body.listQuery.queryId !== definition.queryId ||
        board.body.entityId !== entity.entityId)
        throw failure('MODULE_LIST_FIELD_INVALID', 'The Board binding changed.');
    const { body } = board;
    const stages = window.stages;
    const perStage = Math.min(10, definition.maximumResultCount - 1);
    const maxStages = Math.min(6, Math.floor(definition.maximumResultCount / (perStage + 1)));
    if (!Array.isArray(stages) ||
        stages.length < 1 ||
        stages.length >
            (window.recordId ? body.grouping.stages.length : maxStages) ||
        new Set(stages).size !== stages.length ||
        stages.some((id) => !body.grouping.stages.some((s) => s.stateId === id)))
        throw failure('MODULE_LIST_FIELD_INVALID', 'Choose stages declared by this Board.');
    const columnFor = (field) => {
        const col = entity.columns.find((c) => c.canonicalFieldId === field);
        if (!col || !definition.selections.some((s) => s.fieldId === field))
            throw failure('MODULE_LIST_FIELD_INVALID', 'The Board filter needs a selected field.');
        return quoted(col.physicalName);
    };
    const values = [];
    const id = quoted(entity.recordIdentity.column);
    const exact = optionalUuid(window.recordId, 'recordId');
    const after = optionalUuid(window.after, 'after');
    const start = exact
        ? id + ' = ' + parameter(values, exact)
        : after
            ? id + ' > ' + parameter(values, after)
            : 'TRUE';
    const predicates = archivePredicate(entity, false);
    appendLegalEntityReadScopePredicate(entity, readScope, values, predicates);
    appendQueryFilterPredicates(entity, request.filterPlans, values, predicates, undefined, request.parameterValues);
    const scopePredicates = [start, ...predicates];
    predicates.length = 0;
    const stageColumn = columnFor(body.grouping.state.fieldId);
    predicates.push(stageColumn + ' = ANY(' + parameter(values, stages) + '::text[])');
    if (!Array.isArray(window.filters) || window.filters.length > 8)
        throw failure('MODULE_LIST_FIELD_INVALID', 'Invalid Board filters.');
    for (const operand of window.filters) {
        const f = requireRecord(operand, 'Board filter');
        if (typeof f.fieldId !== 'string' ||
            typeof f.value !== 'string' ||
            f.value.length > 240)
            throw failure('MODULE_LIST_FIELD_INVALID', 'Invalid Board filter.');
        predicates.push(columnFor(f.fieldId) + '::text = ' + parameter(values, f.value));
    }
    // A civil date, and a date and time, read as every other read of the type
    // reads them: the driver would make a date midnight in the server's zone.
    // The last of two columns of one name is the one the row keeps.
    const dated = entity.columns.flatMap((column) => {
        const reference = 'ranked.' + quoted(column.physicalName);
        const text = dateTimeColumnExpression(entity, column.physicalName, reference);
        return text
            ? [`, ${text} AS ${quoted(column.physicalName)}`]
            : column.fieldContract.fieldKind === 'dateFieldType'
                ? [', ' + rawFieldSelection(column, reference)]
                : [];
    });
    // The row ceiling bounds ranking. The statement deadline also bounds finding
    // sparse authorized rows on an existing table without a covering index.
    await client.query('SAVEPOINT board_page_read');
    let result;
    try {
        await client.query(`/* Board read work ceiling */ SELECT set_config('statement_timeout',
      least(750,coalesce(nullif(setting::integer,0),750))::text,true)
      FROM pg_catalog.pg_settings WHERE name='statement_timeout'`);
        result = await client.query(`WITH candidates AS MATERIALIZED (
      SELECT * FROM north_star_module.${quoted(entity.physicalTableName)} WHERE ${scopePredicates.join(' AND ')} ORDER BY ${id} LIMIT 513
    ), inspected AS MATERIALIZED (SELECT * FROM candidates ORDER BY ${id} LIMIT 512),
    ranked AS (
      SELECT inspected.*,row_number() OVER (PARTITION BY ${stageColumn} ORDER BY ${id}) AS board_rank
        FROM inspected WHERE ${predicates.join(' AND ')}
    ), coverage AS (SELECT EXISTS(SELECT 1 FROM candidates OFFSET 512) AS board_partial)
    SELECT ranked.*${dated.join('')}, coverage.board_partial FROM coverage LEFT JOIN ranked ON ranked.board_rank <= ${parameter(values, perStage + 1)}
    ORDER BY ranked.${id}`, values);
    }
    catch (error) {
        if (error instanceof Error &&
            'code' in error &&
            error.code === '57014' &&
            error.message.includes('statement timeout')) {
            return {
                ...queryResult(definition.queryId, 'exact', [], null),
                boardCoverage: { revisionId: board.revisionId, scanLimitReached: true },
            };
        }
        throw error;
    }
    finally {
        // Restore the caller's deadline, including when PostgreSQL cancelled a read.
        await client.query('ROLLBACK TO SAVEPOINT board_page_read');
        await client.query('RELEASE SAVEPOINT board_page_read');
    }
    const records = result.rows
        .filter((r) => r[entity.recordIdentity.column] !== null)
        .map((r) => toDto(entity, rawRecord(entity, r), definition.selections));
    return {
        ...queryResult(definition.queryId, 'exact', records, null),
        boardCoverage: {
            revisionId: board.revisionId,
            scanLimitReached: result.rows[0]?.board_partial === true,
        },
    };
}
/**
 * Resolves list progress against the PINNED COMPILED storage, never against
 * caller input: the lines must be the queried entity's `parentScopedChild`
 * children, the done rows must point at those lines, both quantities must be
 * compiled exact decimal columns, and the open states a compiled column of the
 * queried entity. Anything else fails closed rather than summing a column a
 * request happened to name.
 */
function listProgressPlan(storage, entity, list) {
    const requested = list.progress;
    if (!list.query.progress)
        return null;
    if (!requested)
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'list progress reached the executor without authorization', list.query.progress.lines.queryId);
    const lines = requiredEntity(storage, requested.linesEntityId);
    const done = requiredEntity(storage, requested.doneEntityId);
    const toLines = storage.relations.find((candidate) => candidate.relationId === requested.lines.relationId &&
        candidate.sourceEntityId === lines.entityId &&
        candidate.targetEntityId === entity.entityId &&
        candidate.ownership === 'parentScopedChild');
    const toDone = storage.relations.find((candidate) => candidate.relationId === requested.done.relationId &&
        candidate.sourceEntityId === done.entityId &&
        candidate.targetEntityId === lines.entityId);
    if (!toLines || !toDone)
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'list progress does not match the compiled storage relations', (toLines ? requested.done : requested.lines).relationId);
    const quantity = (target, fieldId) => {
        const column = target.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
        if (!column || column.fieldContract.fieldKind !== 'exactDecimalFieldType')
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'list progress sums a compiled exact decimal column', fieldId);
        return column.physicalName;
    };
    const states = requested.openIn;
    const stateColumn = states
        ? entity.columns.find((candidate) => candidate.canonicalFieldId === states.fieldId)
        : undefined;
    if (states && !stateColumn)
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'list progress states name a compiled column of the queried entity', states.fieldId);
    return Object.freeze({
        done,
        doneLineColumn: toDone.relationColumn.physicalName,
        doneQuantityColumn: quantity(done, requested.done.fieldId),
        lines,
        linesParentColumn: toLines.relationColumn.physicalName,
        linesQuantityColumn: quantity(lines, requested.lines.fieldId),
        openIn: states && stateColumn
            ? Object.freeze({ column: stateColumn, values: states.values })
            : null,
        openOnly: requested.openOnly === true,
        outputs: requested.outputs,
        supply: listSupplyPlan(storage, entity, lines, requested),
    });
}
/**
 * Resolves a progress supply (SUPPLY-WARNINGS) against the PINNED COMPILED
 * storage, never against caller input: every query it reads was authorized
 * by the gateway on this request; the covering rows point at the progress
 * lines through a compiled relation and hold what their related rows still
 * hold; the item is a compiled text column of the lines; each part of the
 * free stock is a figure sum over rows holding the item's id; the short
 * states are a compiled column of the listed entity. Anything else fails
 * closed rather than adding up a column a request happened to name.
 */
function listSupplyPlan(storage, entity, lines, progress) {
    const supply = progress.supply;
    if (!supply)
        return null;
    const refuse = (subject, message) => {
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', message, subject);
    };
    if (!progress.supplyEntityIds)
        return refuse(supply.coverage.queryId, 'list supply reached the executor without authorization');
    const { entities, entityOf, column, relatedPlan, sumPlan } = figurePartsPlanner(storage, progress.supplyEntityIds, refuse);
    const covering = entityOf(supply.coverage.queryId);
    const toLine = storage.relations.find((candidate) => candidate.relationId === supply.coverage.relationId &&
        candidate.sourceEntityId === covering.entityId &&
        candidate.targetEntityId === lines.entityId);
    if (!toLine)
        return refuse(supply.coverage.relationId, 'list supply coverage does not match the compiled storage relations');
    const related = relatedPlan(supply.coverage.related, {
        entity: covering,
        matchColumn: toLine.relationColumn.physicalName,
        quantityColumn: null,
        floored: false,
    });
    const item = column(lines, supply.itemFieldId, ['textFieldType'], "list supply names a line's item by a compiled text column");
    const part = (sum) => sumPlan(sum, "a supply sum matches a line's item by a compiled text column");
    const states = supply.shortIn;
    const stateColumn = states
        ? entity.columns.find((candidate) => candidate.canonicalFieldId === states.fieldId)
        : undefined;
    if (states && !stateColumn)
        return refuse(states.fieldId, 'list supply short states name a compiled column of the queried entity');
    const free = Object.freeze({
        plus: Object.freeze(supply.free.plus.map(part)),
        minus: Object.freeze(supply.free.minus.map(part)),
    });
    return Object.freeze({
        coverage: Object.freeze({
            entity: covering,
            lineColumn: toLine.relationColumn.physicalName,
            related,
        }),
        itemColumn: item.physicalName,
        free,
        shortIn: states && stateColumn
            ? Object.freeze({ column: stateColumn, values: states.values })
            : null,
        keep: supply.keep ?? null,
        outputs: supply.outputs,
        entities: Object.freeze([...entities.values()]),
    });
}
const PROGRESS_ALIAS = 'table_progress';
/**
 * Per listed row, one lateral answer: the sum of its active lines' quantity,
 * the sum of the active done rows of those same lines, and the open remainder
 * between them -- zero outside the declared open states. It sits in FROM, so
 * the count and the page read the same figures and `openOnly` filters before
 * both. Every joined row is pinned to the listed row's tenant, environment and
 * company, and conjoined with the issued read scope, as a relation label is.
 */
function listProgressFromSql(entity, sourceAlias, plan, readScope, values, 
/** For every record at once, not for the rows of a page: what is worked out
 * ahead of the statement goes in here. */
ahead = null) {
    const line = 'table_progress_line';
    const done = 'table_progress_done';
    const sameCompany = (alias, target, anchorAlias, anchor) => {
        const joined = legalEntityReadScopeRequirement(target);
        const owner = legalEntityReadScopeRequirement(anchor);
        return joined && owner
            ? `
          AND ${qualified(alias, joined.column)} = ${qualified(anchorAlias, owner.column)}`
            : '';
    };
    const activeLines = () => `${qualified(line, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
          AND ${qualified(line, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
          AND ${qualified(line, plan.linesParentColumn)} = ${qualified(sourceAlias, entity.recordIdentity.column)}
          AND ${qualified(line, plan.lines.archive.archivedAtColumn)} IS NULL${sameCompany(line, plan.lines, sourceAlias, entity)}${legalEntityReadScopeJoinConjunction(plan.lines, readScope, values, line)}`;
    const ordered = () => `(SELECT coalesce(sum(${qualified(line, plan.linesQuantityColumn)}), 0)
         FROM north_star_module.${quoted(plan.lines.physicalTableName)} AS ${quoted(line)}
        WHERE ${activeLines()})`;
    // What is done is found line by line, by the index.
    const doneOfLine = () => `
         JOIN LATERAL (SELECT * FROM north_star_module.${quoted(plan.done.physicalTableName)} AS ${quoted(done)}
         WHERE ${qualified(done, 'tenant_id')} = ${qualified(line, 'tenant_id')}
          AND ${qualified(done, 'environment_id')} = ${qualified(line, 'environment_id')}
          AND ${qualified(done, plan.doneLineColumn)} = ${qualified(line, plan.lines.recordIdentity.column)}
          AND ${qualified(done, plan.done.archive.archivedAtColumn)} IS NULL${sameCompany(done, plan.done, line, plan.lines)}${legalEntityReadScopeJoinConjunction(plan.done, readScope, values, done)}
         OFFSET 0) AS ${quoted(done)} ON true`;
    const recorded = () => `(SELECT coalesce(sum(${qualified(done, plan.doneQuantityColumn)}), 0)
         FROM north_star_module.${quoted(plan.lines.physicalTableName)} AS ${quoted(line)}${doneOfLine()}
        WHERE ${activeLines()})`;
    const totals = 'table_progress_totals';
    const remainder = `${qualified(totals, 'ordered_total')} - ${qualified(totals, 'done_total')}`;
    const open = plan.openIn
        ? `CASE WHEN ${qualified(sourceAlias, plan.openIn.column.physicalName)}::text = ANY(${parameter(values, [...plan.openIn.values])}::text[]) THEN ${remainder} ELSE 0 END`
        : remainder;
    // LIST-SPEED-1: a view of what is open reads the lines once for every record,
    // and what is done of them once for every line.
    const allOf = (as, term, before) => totalOfAllSql(as, before, plan.lines, line, qualified(line, plan.linesParentColumn), term, '', '', {
        recordId: qualified(sourceAlias, entity.recordIdentity.column),
        company: companyFor(entity, sourceAlias),
    }, readScope, values);
    const totalsOf = ahead
        ? [
            allOf('table_progress_all_ordered', qualified(line, plan.linesQuantityColumn), ahead),
            allOf('table_progress_all_done', totalOfAllSql('table_progress_done_of_line', ahead, plan.done, done, qualified(done, plan.doneLineColumn), qualified(done, plan.doneQuantityColumn), '', '', {
                recordId: qualified(line, plan.lines.recordIdentity.column),
                company: companyFor(plan.lines, line),
            }, readScope, values), ahead),
        ]
        : [ordered(), recorded()];
    return `CROSS JOIN LATERAL (
    SELECT ${qualified(totals, 'ordered_total')} AS ${quoted('ordered_total')},
           ${qualified(totals, 'done_total')} AS ${quoted('done_total')},
           ${open} AS ${quoted('open_total')}
      FROM (SELECT ${totalsOf[0]} AS ${quoted('ordered_total')},
                   ${totalsOf[1]} AS ${quoted('done_total')}
            OFFSET 0) AS ${quoted(totals)}
  ) AS ${quoted(PROGRESS_ALIAS)}`;
}
const SUPPLY_ALIAS = 'table_supply';
/**
 * Per listed row, one more lateral answer beside its progress (SUPPLY-
 * WARNINGS, owner ruling R1): `covered`, what the covering rows of its active
 * lines still hold through their related rows, each line counted at most for
 * what it has open; and `short`, in the declared states, what the lines leave
 * uncovered beyond their item's free stock now. A line's uncovered quantity
 * is its quantity less its active done rows' less its coverage, never below
 * zero; per item the free stock -- the plus sums less the minus sums over
 * rows holding the item's id, never below zero -- is allocated to the row's
 * uncovered quantity, and what is left is short. Allocated in line order,
 * the lines of one item share the stock exactly so: their total short is
 * what their total uncovered quantity exceeds it by. It sits in FROM, so the
 * count, the page and the export read the same figures and a kept `covered`
 * or `short` filters before all three. Every joined row is pinned to the
 * listed row's tenant, environment and company and to the issued read scope.
 */
function listSupplyFromSql(entity, sourceAlias, progress, supply, readScope, values) {
    const line = 'table_supply_line';
    const done = 'table_supply_done';
    const cover = 'table_supply_cover';
    const held = 'table_supply_held';
    const lines = 'table_supply_lines';
    const items = 'table_supply_items';
    // The listed row's active lines -- exactly the ones its progress sums --
    // each with its item, what it has open and what covers it.
    const lineRows = () => `SELECT ${qualified(line, supply.itemColumn)}::text AS ${quoted('item')},
               ${qualified(line, progress.linesQuantityColumn)} - (SELECT coalesce(sum(${qualified(done, progress.doneQuantityColumn)}), 0)
                  FROM north_star_module.${quoted(progress.done.physicalTableName)} AS ${quoted(done)}
                 WHERE ${qualified(done, 'tenant_id')} = ${qualified(line, 'tenant_id')}
                   AND ${qualified(done, 'environment_id')} = ${qualified(line, 'environment_id')}
                   AND ${qualified(done, progress.doneLineColumn)} = ${qualified(line, progress.lines.recordIdentity.column)}
                   AND ${qualified(done, progress.done.archive.archivedAtColumn)} IS NULL${sameCompanySql(done, progress.done, line, progress.lines)}${legalEntityReadScopeJoinConjunction(progress.done, readScope, values, done)}) AS ${quoted('open')},
               (SELECT coalesce(sum(${figureRelatedTotalSql(supply.coverage.related, {
        entity: supply.coverage.entity,
        matchColumn: supply.coverage.lineColumn,
        quantityColumn: null,
        floored: false,
    }, cover, held, readScope, values)}), 0)
                  FROM north_star_module.${quoted(supply.coverage.entity.physicalTableName)} AS ${quoted(cover)}
                 WHERE ${qualified(cover, 'tenant_id')} = ${qualified(line, 'tenant_id')}
                   AND ${qualified(cover, 'environment_id')} = ${qualified(line, 'environment_id')}
                   AND ${qualified(cover, supply.coverage.lineColumn)} = ${qualified(line, progress.lines.recordIdentity.column)}
                   AND ${qualified(cover, supply.coverage.entity.archive.archivedAtColumn)} IS NULL${sameCompanySql(cover, supply.coverage.entity, line, progress.lines)}${legalEntityReadScopeJoinConjunction(supply.coverage.entity, readScope, values, cover)}) AS ${quoted('covered')}
          FROM north_star_module.${quoted(progress.lines.physicalTableName)} AS ${quoted(line)}
         WHERE ${qualified(line, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
           AND ${qualified(line, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
           AND ${qualified(line, progress.linesParentColumn)} = ${qualified(sourceAlias, entity.recordIdentity.column)}
           AND ${qualified(line, progress.lines.archive.archivedAtColumn)} IS NULL${sameCompanySql(line, progress.lines, sourceAlias, entity)}${legalEntityReadScopeJoinConjunction(progress.lines, readScope, values, line)}`;
    // Free stock of one item now, in the listed row's company: each part a
    // figure sum over the rows holding the item's id.
    const item = qualified(items, 'item');
    const part = (sum, name) => figureSumSql(sum, {
        rows: `table_supply_${name}_rows`,
        parent: `table_supply_${name}_parent`,
        related: `table_supply_${name}_related`,
    }, (alias) => `${qualified(alias, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
          AND ${qualified(alias, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
          AND ${holdsIds(sum.rows.entity, sum.rows.matchColumn)
        ? `${qualified(alias, sum.rows.matchColumn)} = ${beforehand(recordIdOf(item))}`
        : holdsTextSql(sum.rows.entity, alias, sum.rows.matchColumn, item, foldedId(item))}
          AND ${qualified(alias, sum.rows.entity.archive.archivedAtColumn)} IS NULL${sameCompanySql(alias, sum.rows.entity, sourceAlias, entity)}${legalEntityReadScopeJoinConjunction(sum.rows.entity, readScope, values, alias)}`, readScope, values);
    const free = () => [
        '0',
        ...supply.free.plus.map((sum, index) => `+ ${part(sum, `plus_${String(index)}`)}`),
        ...supply.free.minus.map((sum, index) => `- ${part(sum, `minus_${String(index)}`)}`),
    ].join(' ');
    const uncovered = qualified(items, 'uncovered');
    const shortTotal = `(SELECT coalesce(sum(CASE WHEN ${uncovered} > 0 THEN greatest(${uncovered} - greatest((${free()}), 0), 0) ELSE 0 END), 0)
          FROM (SELECT ${qualified(lines, 'item')} AS ${quoted('item')},
                       sum(greatest(${qualified(lines, 'open')} - ${qualified(lines, 'covered')}, 0)) AS ${quoted('uncovered')}
                  FROM (${lineRows()}) AS ${quoted(lines)}
                 GROUP BY ${qualified(lines, 'item')}) AS ${quoted(items)})`;
    const short = supply.shortIn
        ? `CASE WHEN ${qualified(sourceAlias, supply.shortIn.column.physicalName)}::text = ANY(${parameter(values, [...supply.shortIn.values])}::text[]) THEN ${shortTotal} ELSE 0 END`
        : shortTotal;
    return `CROSS JOIN LATERAL (
    SELECT (SELECT coalesce(sum(least(${qualified(lines, 'covered')}, greatest(${qualified(lines, 'open')}, 0))), 0)
              FROM (${lineRows()}) AS ${quoted(lines)}) AS ${quoted('covered_total')},
           ${short} AS ${quoted('short_total')}
  ) AS ${quoted(SUPPLY_ALIAS)}`;
}
/**
 * Before-today filters resolve against the queried entity's selected columns:
 * a calendar date is compared with the instant's UTC date, a UTC instant with
 * the instant itself. A text-stored offset time is refused, never compared.
 */
function appendListBeforePredicates(selectedColumns, sourceAlias, filters, values, predicates) {
    for (const filter of filters) {
        const column = selectedColumns.find((candidate) => candidate.canonicalFieldId === filter.fieldId);
        const contract = column?.fieldContract;
        const instant = contract?.fieldKind === 'dateTimeFieldType' &&
            contract.temporal.timezoneSemantics === 'utcInstant';
        if (!column || !(instant || contract?.fieldKind === 'dateFieldType'))
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a before filter compares a selected date or UTC instant column', filter.fieldId);
        const bound = parameter(values, filter.before);
        predicates.push(instant
            ? `${qualified(sourceAlias, column.physicalName)} < ${bound}::timestamptz`
            : `${qualified(sourceAlias, column.physicalName)} < (${bound}::timestamptz AT TIME ZONE 'UTC')::date`);
    }
}
/**
 * The viewer's own values for the reserved operands, read inside the caller's
 * transaction (a read-only snapshot takes no row locks). `null` states what
 * could not be resolved: its filter then matches nothing. The linked record is
 * resolved only when a filter asks for it.
 */
async function resolveViewerBinding(client, query) {
    const asked = [
        ...(query.viewerFilters ?? []),
        ...(query.viewCounts ?? []).flatMap((view) => view.viewerFilters ?? []),
    ];
    if (asked.length === 0)
        return Object.freeze({ principal: null, record: null, linked: false });
    const principal = (await client.query("SELECT nullif(current_setting('north_star.principal_id',true),'') AS value")).rows[0]?.value ?? null;
    const wantsRecord = asked.some((filter) => filter.operand === CONTEXT_OPERAND_IDS.currentRecord);
    const record = wantsRecord
        ? ((await client.query('SELECT record_id FROM north_star_internal.staff_linked_record_read()')).rows[0]?.record_id ?? null)
        : null;
    return Object.freeze({
        principal,
        record,
        linked: wantsRecord ? record !== null : principal !== null,
    });
}
/** A summed exact decimal as its canonical string: no trailing zeros. */
function canonicalProgressDecimal(value) {
    const text = typeof value === 'string' ? value : String(value);
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text);
    if (!match)
        throw failure('MODULE_LIST_RESULT_INVALID', 'list progress is not an exact decimal');
    const [, sign, whole, fraction = ''] = match;
    const kept = fraction.replace(/0+$/u, '');
    const digits = `${BigInt(whole).toString()}${kept ? `.${kept}` : ''}`;
    return sign && digits !== '0' ? `-${digits}` : digits;
}
/**
 * Resolves the parts of a figure-like sum -- its rows, their parent and the
 * related rows pointing at them -- against the PINNED COMPILED storage, for
 * the queries the gateway authorized on this request, by query id. Shared by
 * the List figures and the progress supply (SUPPLY-WARNINGS): each query names
 * its entity; match, quantity and state columns must be compiled columns of
 * the kind a sum needs; a parent is reached through the rows' compiled
 * relation to it or through a compiled text column holding its record id, and
 * related rows through theirs to the rows. Anything else fails closed.
 */
function figurePartsPlanner(storage, authorizedEntityIds, refuse, 
/** CANCELLED-ASKS-1: a cancelled parent's rows count in no figure. */
view) {
    const entities = new Map();
    const entityOf = (queryId) => {
        const entityId = authorizedEntityIds[queryId];
        if (!entityId)
            return refuse(queryId, 'a figure query reached the executor unauthorized');
        const target = requiredEntity(storage, entityId);
        entities.set(target.entityId, target);
        return target;
    };
    const column = (target, fieldId, kinds, message) => {
        const found = target.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
        if (!found || !kinds.includes(found.fieldContract.fieldKind))
            return refuse(fieldId, message);
        return found;
    };
    const rowsPlan = (queryId, matchFieldId, quantityFieldId, matchMessage = 'a figure matches the listed record by a compiled text column', matchThrough, listedEntityId) => {
        const target = entityOf(queryId);
        // BOM-5: a link of the rows to the listed entity -- its compiled
        // relation column, compared as the listed record's identity.
        const linked = () => {
            const relation = storage.relations.find((candidate) => candidate.relationId === matchFieldId &&
                candidate.sourceEntityId === target.entityId &&
                candidate.targetEntityId === listedEntityId);
            if (!relation)
                return refuse(matchFieldId, 'a figure matches the listed record through a compiled link to it');
            return relation.relationColumn.physicalName;
        };
        return Object.freeze({
            entity: target,
            floored: matchThrough === 'relation',
            matchColumn: matchThrough === 'relation'
                ? linked()
                : column(target, matchFieldId, ['textFieldType'], matchMessage)
                    .physicalName,
            quantityColumn: quantityFieldId === undefined
                ? null
                : column(target, quantityFieldId, matchThrough === 'relation'
                    ? ['exactDecimalFieldType', 'integerFieldType']
                    : ['exactDecimalFieldType'], 'a figure sums a compiled exact decimal column').physicalName,
        });
    };
    const withinPlan = (rows, within) => {
        const parent = entityOf(within.queryId);
        const through = () => {
            if (within.referenceFieldId !== undefined)
                return {
                    relationColumn: column(rows.entity, within.referenceFieldId, ['textFieldType'], "a figure's parent is held by a compiled text column of its rows").physicalName,
                    through: 'reference',
                };
            const relation = storage.relations.find((candidate) => candidate.relationId === within.relationId &&
                candidate.sourceEntityId === rows.entity.entityId &&
                candidate.targetEntityId === parent.entityId);
            if (!relation)
                return refuse(within.relationId, "a figure's parent does not match the compiled storage relations");
            return {
                relationColumn: relation.relationColumn.physicalName,
                through: 'relation',
            };
        };
        const reached = through();
        const stateColumn = parent.columns.find((candidate) => candidate.canonicalFieldId === within.fieldId);
        if (!stateColumn)
            return refuse(within.fieldId, "a figure's parent values name a compiled column of the parent");
        return Object.freeze({
            parent,
            ...reached,
            stateColumn,
            values: view
                ? askingStagesIn(view, storage, parent.entityId, within.values)
                : within.values,
        });
    };
    const relatedPlan = (related, rows) => {
        const pointing = entityOf(related.queryId);
        const relation = storage.relations.find((candidate) => candidate.relationId === related.relationId &&
            candidate.sourceEntityId === pointing.entityId &&
            candidate.targetEntityId === rows.entity.entityId);
        if (!relation)
            return refuse(related.relationId, "a figure's related rows do not match the compiled storage relations");
        return Object.freeze({
            entity: pointing,
            relationColumn: relation.relationColumn.physicalName,
            quantityColumn: column(pointing, related.fieldId, ['exactDecimalFieldType'], 'a figure sums a compiled exact decimal column').physicalName,
        });
    };
    // A line-stock operand comes only from the authorized posting binding.
    // Validate both ends of every link, including the host item's target.
    const stockPlan = (sum, rows, within, listedEntityId, read) => {
        if (sum.settledStockOperationId === undefined && !read)
            return null;
        const invalid = (subject) => refuse(subject, 'stock settlement must match the authorized source line and stock actions');
        if (!read ||
            sum.settledStockOperationId !== read.operationId ||
            sum.sum !== 'remaining' ||
            sum.related ||
            sum.settledFieldId !== undefined ||
            !listedEntityId ||
            sum.rows.matchThrough !== 'relation' ||
            sum.rows.matchFieldId !== read.hostItemRelationId ||
            sum.rows.quantityFieldId !== read.hostQuantityFieldId ||
            sum.within?.relationId !== read.hostParentRelationId ||
            !within ||
            within.through !== 'relation' ||
            within.parent.entityId !== read.hostEntityId ||
            rows.entity.entityId !== read.hostLineEntityId)
            return invalid(sum.rows.queryId);
        const line = entityOf(read.lineQueryId);
        const slip = entityOf(read.slipQueryId);
        if (line.entityId !== read.lineEntityId ||
            slip.entityId !== read.slipEntityId ||
            ![rows.entity, within.parent, line, slip].every(legalEntityReadScopeRequirement))
            return invalid(read.operationId);
        const link = (id, source, target, ownership = 'reference') => {
            const edge = storage.relations.find((r) => r.relationId === id);
            if (!edge ||
                edge.sourceEntityId !== source.entityId ||
                edge.targetEntityId !== target ||
                edge.ownership !== ownership)
                return invalid(id);
            return edge.relationColumn.physicalName;
        };
        const state = (entity, id, value) => {
            const field = column(entity, id, ['enumFieldType'], 'a stock state requires a compiled enumeration');
            if (!field.fieldContract.enumOptionIds.includes(value))
                return invalid(id);
            return field.physicalName;
        };
        link(read.hostItemRelationId, rows.entity, listedEntityId);
        link(read.hostParentRelationId, rows.entity, within.parent.entityId, 'parentScopedChild');
        const movement = {
            line,
            slip,
            item: link(read.lineItemRelationId, line, listedEntityId),
            origin: link(read.lineOriginRelationId, line, rows.entity.entityId),
            parent: link(read.lineParentRelationId, line, slip.entityId, 'parentScopedChild'),
            quantity: column(line, read.lineQuantityFieldId, ['exactDecimalFieldType'], 'a slip quantity requires a compiled exact decimal').physicalName,
            slipHost: link(read.slipHostRelationId, slip, within.parent.entityId),
            slipState: state(slip, read.slipStateFieldId, read.takenState),
            taken: read.takenState,
        };
        if (read.direction === 'supply') {
            let before = line;
            const goodsBack = [read.sentBack, read.takenBack].flatMap((own) => {
                if (!own)
                    return [];
                const header = entityOf(own.queryId);
                const entity = entityOf(own.lineQueryId);
                if (header.entityId !== own.entityId ||
                    entity.entityId !== own.lineEntityId ||
                    ![header, entity].every(legalEntityReadScopeRequirement))
                    return invalid(read.operationId);
                const plan = Object.freeze({
                    header,
                    line: entity,
                    state: state(header, own.stateFieldId, own.postedState),
                    posted: own.postedState,
                    parent: link(own.parentRelationId, entity, header.entityId, 'parentScopedChild'),
                    original: link(own.originalLineRelationId, entity, before.entityId),
                    quantity: column(entity, own.quantityFieldId, ['exactDecimalFieldType'], 'a quantity sent back requires a compiled exact decimal').physicalName,
                });
                before = entity;
                return [plan];
            });
            return Object.freeze({
                ...movement,
                direction: read.direction,
                goodsBack,
            });
        }
        // RETURN-PART-1: the return's own lines, each a line of the slip.
        const backLinePlan = (own, parent, original) => {
            const entity = entityOf(own.queryId);
            if (entity.entityId !== own.entityId ||
                !legalEntityReadScopeRequirement(entity))
                return invalid(read.operationId);
            return Object.freeze({
                entity,
                parent: link(own.parentRelationId, entity, parent.entityId, 'parentScopedChild'),
                original: link(own.originalLineRelationId, entity, original.entityId),
                quantity: column(entity, own.quantityFieldId, ['exactDecimalFieldType'], 'a returned quantity requires a compiled exact decimal').physicalName,
                ...(own.closedFieldId !== undefined && {
                    closed: column(entity, own.closedFieldId, ['exactDecimalFieldType'], 'a quantity that is no longer owed requires a compiled exact decimal').physicalName,
                }),
            });
        };
        const back = entityOf(read.returnQueryId);
        if (back.entityId !== read.returnEntityId ||
            !legalEntityReadScopeRequirement(back))
            return invalid(read.operationId);
        return Object.freeze({
            ...movement,
            direction: read.direction,
            back,
            backHost: link(read.returnHostRelationId, back, within.parent.entityId),
            backSlip: link(read.returnSlipRelationId, back, slip.entityId),
            backState: state(back, read.returnStateFieldId, read.returnedState),
            returned: read.returnedState,
            ...(read.returnLine
                ? { backLine: backLinePlan(read.returnLine, back, line) }
                : {}),
        });
    };
    const sumPlan = (sum, matchMessage, listedEntityId, stockRead) => {
        const rows = rowsPlan(sum.rows.queryId, sum.rows.matchFieldId, sum.rows.quantityFieldId, matchMessage, sum.rows.matchThrough, listedEntityId);
        // Related rows resolve before the parent, as the figures always have.
        const related = sum.related ? relatedPlan(sum.related, rows) : null;
        const within = sum.within ? withinPlan(rows, sum.within) : null;
        return Object.freeze({
            rows,
            within,
            related,
            stock: stockPlan(sum, rows, within, listedEntityId, stockRead),
            settledColumn: sum.settledFieldId === undefined
                ? null
                : column(rows.entity, sum.settledFieldId, ['exactDecimalFieldType', 'integerFieldType'], 'a figure subtracts a compiled number column of its rows').physicalName,
            sum: sum.sum,
        });
    };
    return {
        entities,
        entityOf,
        column,
        rowsPlan,
        withinPlan,
        relatedPlan,
        sumPlan,
    };
}
/**
 * Resolves list figures against the PINNED COMPILED storage, never against
 * caller input: each query the gateway authorized names its entity; the
 * match, quantity, state, date and value columns must be compiled columns of
 * the kind the figure needs; a parent is reached through the rows' compiled
 * relation to it, or through a compiled text column of the rows holding its
 * record id, and related rows through theirs to the rows; a listed row's
 * operand is a compiled exact decimal of the queried entity. Anything else
 * fails closed rather than summing a column a request happened to name.
 */
function listFiguresPlan(storage, entity, list, view) {
    const requested = list.query.figures;
    if (!requested)
        return null;
    const authorized = list.figures;
    const refuse = (subject, message) => {
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', message, subject);
    };
    if (!authorized)
        return refuse(requested.sums[0].rows.queryId, 'list figures reached the executor without authorization');
    const { entities, entityOf, column, rowsPlan, withinPlan, sumPlan } = figurePartsPlanner(storage, authorized.entityIds, refuse, view);
    const listedDecimal = (fieldId) => column(entity, fieldId, ['exactDecimalFieldType'], 'a figure adds or compares a compiled exact decimal of the listed entity').physicalName;
    const operand = (value) => 'figureId' in value
        ? Object.freeze({ figureId: value.figureId })
        : Object.freeze({ column: listedDecimal(value.fieldId) });
    const threshold = (value) => 'fieldId' in value
        ? Object.freeze({ column: listedDecimal(value.fieldId) })
        : 'figureId' in value
            ? Object.freeze({ figureId: value.figureId })
            : Object.freeze({ value: value.value });
    // The listed row's own enumeration a choice or a band case reads.
    const listedEnumeration = (fieldId) => column(entity, fieldId, ['enumFieldType'], 'a figure reads a compiled enumeration column of the listed entity').physicalName;
    // A company value is read from the legal-entity master, the record the
    // issued read scope names, never from any other entity a request names.
    const companyValues = [];
    const choiceValue = (value) => {
        if (value === undefined)
            return null;
        if (!('percent' in value))
            return operand(value);
        const master = entityOf(value.percent.company.queryId);
        if (master.legalEntityMaster === undefined)
            return refuse(value.percent.company.queryId, "a company percentage reads the legal-entity master's own record");
        const companyColumn = column(master, value.percent.company.fieldId, ['exactDecimalFieldType'], 'a company percentage reads a compiled exact decimal column').physicalName;
        let index = companyValues.findIndex((entry) => entry.entity.entityId === master.entityId &&
            entry.column === companyColumn);
        if (index < 0) {
            companyValues.push({ entity: master, column: companyColumn });
            index = companyValues.length - 1;
        }
        return Object.freeze({ of: operand(value.percent.of), company: index });
    };
    const choices = (requested.choices ?? []).map((choice) => Object.freeze({
        figureId: choice.figureId,
        byColumn: listedEnumeration(choice.byFieldId),
        cases: choice.cases.map((entry) => Object.freeze({
            values: entry.values,
            value: choiceValue(entry.value),
        })),
        otherwise: choiceValue(choice.otherwise),
    }));
    const sums = requested.sums.map((sum) => Object.freeze({
        figureId: sum.figureId,
        ...sumPlan(sum, undefined, entity.entityId, authorized.stockByFigure?.[sum.figureId]),
    }));
    const totals = (requested.totals ?? []).map((total) => Object.freeze({
        figureId: total.figureId,
        plus: total.plus.map(operand),
        minus: total.minus.map(operand),
        floor: total.floor === 'zero',
    }));
    const bands = (requested.bands ?? []).map((band) => Object.freeze({
        figureId: band.figureId,
        of: band.of,
        cases: band.cases.map((entry) => entry.when
            ? Object.freeze({
                value: entry.value,
                comparison: 'when',
                column: listedEnumeration(entry.when.fieldId),
                values: entry.when.values,
            })
            : Object.freeze({
                value: entry.value,
                comparison: entry.below
                    ? 'below'
                    : 'atMost',
                threshold: threshold((entry.below ?? entry.atMost)),
            })),
        otherwise: band.otherwise,
    }));
    const latest = (requested.latest ?? []).map((figure) => {
        const rows = rowsPlan(figure.rows.queryId, figure.rows.matchFieldId);
        const within = withinPlan(rows, figure.within);
        const by = column(within.parent, figure.byFieldId, ['dateFieldType', 'dateTimeFieldType'], 'a latest figure orders by a compiled date or UTC instant column');
        if (by.fieldContract.fieldKind === 'dateTimeFieldType' &&
            by.fieldContract.temporal.timezoneSemantics !== 'utcInstant')
            refuse(figure.byFieldId, 'a latest figure orders by a compiled date or UTC instant column');
        const labelEntity = entityOf(figure.label.queryId);
        const labelColumn = labelEntity.columns.find((candidate) => candidate.canonicalFieldId === figure.label.fieldId);
        if (!labelColumn)
            return refuse(figure.label.fieldId, 'a latest label reads a compiled column of its entity');
        return Object.freeze({
            figureId: figure.figureId,
            rows,
            within,
            byColumn: by.physicalName,
            valueColumn: column(within.parent, figure.valueFieldId, ['textFieldType'], 'a latest figure reads a compiled text column').physicalName,
            label: Object.freeze({ entity: labelEntity, column: labelColumn }),
        });
    });
    return Object.freeze({
        sums,
        companyValues: Object.freeze(companyValues),
        choices,
        totals,
        bands,
        latest,
        keep: requested.keep ?? null,
        order: Object.freeze([...sharedListFigureKinds(requested)].map(([figureId, kind]) => Object.freeze({ figureId, kind }))),
        entities: Object.freeze([...entities.values()]),
    });
}
const FIGURE_SUMS_ALIAS = 'table_figure_sums';
const FIGURES_ALIAS = 'table_figures';
/** A text that is a record's ID, as the ID; any other text is no ID. An ID has
 * one spelling as text, so this keeps exactly what comparing the texts kept. */
const recordIdOf = (text) => `(CASE WHEN ${text}::text ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN ${text}::text::uuid END)`;
/**
 * A value of an outer row, worked out before the rows it is compared with are
 * looked for. Company separation is judged before any function that could tell
 * something of a row, and turning an ID into text counts as one: written into
 * the comparison it keeps PostgreSQL from the index, and every row is read.
 */
const beforehand = (sql) => `(SELECT ${sql})`;
/** A text that is a record's ID as a rule, as it is folded. */
const foldedId = (text) => `(CASE WHEN ${recordIdOf(text)} IS NULL THEN north_star_module.${unicodeCaseFoldFunctionName}(${text}) ELSE ${text} END)`;
/**
 * LIST-SPEED-1: the one row with this ID, looked for by its ID and by nothing
 * else, whatever PostgreSQL expects of the rest. Where many companies share a
 * table it expects one row of any condition on a company, and would as soon
 * read all of that company's rows. What else the row must meet is asked of it
 * after, by whoever joins it. ENTRY-SPEED-1: only the company goes with the ID,
 * where the table has one and it is known: the index of such a table holds the
 * ID behind the company, and without it is walked from end to end.
 */
const byIdSql = (from, alias, idSql, id, 
/** That the row is of the same company, as a condition begun with AND. */
sameCompany = '') => `LATERAL (SELECT * FROM ${from}
         WHERE ${idSql} = ${id}${sameCompany}
         OFFSET 0) AS ${quoted(alias)}`;
/** Whether a column holds IDs as IDs: a link's own, or one stored as one. */
const holdsIds = (entity, column) => (entity.columns.find(({ physicalName }) => physicalName === column)
    ?.postgresqlType ?? 'uuid') === 'uuid';
/**
 * LIST-SPEED-1: that a row's text holds this one, found by the index its folded
 * copy has and then compared as it is. `folded` is the text as it is folded.
 */
function holdsTextSql(entity, alias, column, text, folded) {
    // A design stored before folded copies names none.
    const copy = (entity.foldedColumns ?? []).find(({ sourceColumn }) => sourceColumn === column);
    return [
        ...(copy
            ? [
                `${qualified(alias, copy.physicalName)} = ${beforehand(`${folded} COLLATE "C"`)}`,
            ]
            : []),
        `${qualified(alias, column)}::text = ${text}`,
    ].join(`
          AND `);
}
/** That a row's column holds this record's ID: a link by the ID itself, a text
 * by its text, which is its own folded copy. */
const holdsRecordSql = (entity, alias, column, recordId) => holdsIds(entity, column)
    ? `${qualified(alias, column)} = ${recordId}`
    : holdsTextSql(entity, alias, column, `${recordId}::text`, `${recordId}::text`);
/** A joined row keeps its anchor row's company, where both have one. */
function sameCompanySql(alias, target, anchorAlias, anchor) {
    const joined = legalEntityReadScopeRequirement(target);
    const owner = legalEntityReadScopeRequirement(anchor);
    return joined && owner
        ? `
          AND ${qualified(alias, joined.column)} = ${qualified(anchorAlias, owner.column)}`
        : '';
}
/**
 * A figure's parent joined to its rows -- through their relation, or as the
 * record whose id they hold as text -- pinned to tenant, environment, the
 * rows' company and the issued read scope, and holding a kept value.
 */
function figureParentJoinSql(within, rows, rowsAlias, alias, readScope, values) {
    const held = qualified(rowsAlias, within.relationColumn);
    const asText = within.through === 'reference' &&
        !holdsIds(rows.entity, within.relationColumn);
    return `
         JOIN ${byIdSql(`north_star_module.${quoted(within.parent.physicalTableName)} AS ${quoted(alias)}`, alias, qualified(alias, within.parent.recordIdentity.column), asText ? beforehand(recordIdOf(held)) : held, sameCompanySql(alias, within.parent, rowsAlias, rows.entity))}
           ON ${qualified(alias, 'tenant_id')} = ${qualified(rowsAlias, 'tenant_id')}
          AND ${qualified(alias, 'environment_id')} = ${qualified(rowsAlias, 'environment_id')}
          AND ${qualified(alias, within.parent.archive.archivedAtColumn)} IS NULL${sameCompanySql(alias, within.parent, rowsAlias, rows.entity)}${legalEntityReadScopeJoinConjunction(within.parent, readScope, values, alias)}
          AND ${qualified(alias, within.stateColumn.physicalName)}::text = ANY(${parameter(values, [...within.values])}::text[])`;
}
/**
 * LIST-SPEED-1: the same of the rows of every record together: that a row's
 * parent is among those that hold a kept value. These are read once and stand
 * in one map, named `as` ahead of the statement, where each row looks its own
 * up, as the sums do (`totalOfAllSql`). ENTRY-SPEED-1: PostgreSQL looks a list
 * of them up by hash only while it expects it to fit in its working memory; of
 * 200,000 parents it compared every row with every one.
 */
function figureParentAmongSql(as, ahead, within, rows, rowsAlias, alias, readScope, values) {
    const column = qualified(rowsAlias, within.relationColumn);
    const held = holdsIds(rows.entity, within.relationColumn)
        ? column
        : recordIdOf(column);
    const [own, company] = [
        companyFor(rows.entity, rowsAlias),
        companyFor(within.parent, alias),
    ];
    const together = own !== null && company !== null;
    ahead.push(`${quoted(as)} AS MATERIALIZED (
    SELECT jsonb_object_agg(${mapKeySql([
        qualified(alias, within.parent.recordIdentity.column),
        ...(together ? [company] : []),
    ])}, true) AS "map"
      FROM north_star_module.${quoted(within.parent.physicalTableName)} AS ${quoted(alias)}
     WHERE ${ofTheAskerSql(alias)}
       AND ${qualified(alias, within.parent.archive.archivedAtColumn)} IS NULL${legalEntityReadScopeJoinConjunction(within.parent, readScope, values, alias)}
       AND ${qualified(alias, within.stateColumn.physicalName)}::text = ANY(${parameter(values, [...within.values])}::text[])
  )`);
    return `
       AND ((SELECT "map" FROM ${quoted(as)}) ? (${mapKeySql([held, ...(together ? [own] : [])])})) IS TRUE`;
}
/** What the active related rows pointing at one figure row add up. */
function figureRelatedTotalSql(related, rows, rowsAlias, alias, readScope, values) {
    return `(SELECT coalesce(sum(${qualified(alias, related.quantityColumn)}), 0)
           FROM north_star_module.${quoted(related.entity.physicalTableName)} AS ${quoted(alias)}
          WHERE ${qualified(alias, 'tenant_id')} = ${qualified(rowsAlias, 'tenant_id')}
            AND ${qualified(alias, 'environment_id')} = ${qualified(rowsAlias, 'environment_id')}
            AND ${qualified(alias, related.relationColumn)} = ${qualified(rowsAlias, rows.entity.recordIdentity.column)}
            AND ${qualified(alias, related.entity.archive.archivedAtColumn)} IS NULL${sameCompanySql(alias, related.entity, rowsAlias, rows.entity)}${legalEntityReadScopeJoinConjunction(related.entity, readScope, values, alias)})`;
}
/**
 * A posted receipt or issue counts against its own source line and item.
 * A full return cancels that issue; a return with its own lines counts the
 * quantities they state. A hold has no effect on either total.
 */
function figureStockTotalSql(stock, rows, rowsAlias, parentAlias, within, readScope, values) {
    const line = 'figure_stock_line', slip = 'figure_stock_issue', back = 'figure_stock_back';
    const scoped = (alias, entity) => `${qualified(alias, 'tenant_id')} = ${qualified(rowsAlias, 'tenant_id')}
       AND ${qualified(alias, 'environment_id')} = ${qualified(rowsAlias, 'environment_id')}
       AND ${qualified(alias, entity.archive.archivedAtColumn)} IS NULL${sameCompanySql(alias, entity, rowsAlias, rows.entity)}${legalEntityReadScopeJoinConjunction(entity, readScope, values, alias)}`;
    const host = qualified(parentAlias, within.parent.recordIdentity.column);
    const issue = qualified(slip, stock.slip.recordIdentity.column);
    const taken = () => `${scoped(line, stock.line)}
       AND ${scoped(slip, stock.slip)}
       AND ${qualified(line, stock.origin)} = ${qualified(rowsAlias, rows.entity.recordIdentity.column)}
       AND ${qualified(line, stock.item)} = ${qualified(rowsAlias, rows.matchColumn)}
       AND ${qualified(slip, stock.slipHost)} = ${host}
       AND ${qualified(slip, stock.slipState)} = ${parameter(values, stock.taken)}::text`;
    const from = `FROM north_star_module.${quoted(stock.line.physicalTableName)} AS ${quoted(line)}
      JOIN north_star_module.${quoted(stock.slip.physicalTableName)} AS ${quoted(slip)}
        ON ${issue} = ${qualified(line, stock.parent)}`;
    const quantity = qualified(line, stock.quantity);
    const total = `(SELECT coalesce(sum(${quantity}),0)
      ${from}
     WHERE `;
    if (stock.direction === 'supply') {
        // SUPPLIER-CREDIT-1: what stays of a line is its quantity less what went
        // back, less in turn what of that came in again.
        const less = (at, original) => {
            const own = stock.goodsBack[at];
            if (!own)
                return '';
            const header = `figure_goods_back_${String(at)}`, part = `figure_goods_back_line_${String(at)}`;
            const inner = less(at + 1, qualified(part, own.line.recordIdentity.column));
            return ` - (SELECT coalesce(sum(${qualified(part, own.quantity)}${inner}),0)
          FROM north_star_module.${quoted(own.line.physicalTableName)} AS ${quoted(part)}
          JOIN ${byIdSql(`north_star_module.${quoted(own.header.physicalTableName)} AS ${quoted(header)}`, header, qualified(header, own.header.recordIdentity.column), qualified(part, own.parent))} ON true
         WHERE ${scoped(part, own.line)}
           AND ${scoped(header, own.header)}
           AND ${qualified(header, own.state)} = ${parameter(values, own.posted)}::text
           AND ${qualified(part, own.original)} = ${original})`;
        };
        return `(SELECT coalesce(sum(${quantity}${less(0, qualified(line, stock.line.recordIdentity.column))}),0)
      ${from}
     WHERE ${taken()})`;
    }
    const returns = () => `north_star_module.${quoted(stock.back.physicalTableName)} AS ${quoted(back)}
          WHERE ${scoped(back, stock.back)}
            AND ${qualified(back, stock.backSlip)} = ${issue}
            AND ${qualified(back, stock.backHost)} = ${host}
            AND ${qualified(back, stock.backState)} = ${parameter(values, stock.returned)}::text`;
    if (!stock.backLine)
        return `${total}${taken()}
       AND NOT EXISTS (
         SELECT 1 FROM ${returns()}
       ))`;
    // RETURN-PART-1: what is back of this slip line. A return without lines took
    // everything still out, so with it the whole line is back.
    const own = stock.backLine, part = 'figure_stock_back_line';
    const lines = () => `FROM north_star_module.${quoted(own.entity.physicalTableName)} AS ${quoted(part)}
            WHERE ${scoped(part, own.entity)}
              AND ${qualified(part, own.parent)} = ${qualified(back, stock.back.recordIdentity.column)}`;
    // RETURN-PART-2: what is back and no longer owed is not demanded again.
    const open = own.closed
        ? `${qualified(part, own.quantity)} - coalesce(${qualified(part, own.closed)},0)`
        : qualified(part, own.quantity);
    return `(SELECT coalesce(sum(${quantity} - (
         SELECT CASE WHEN bool_or(NOT EXISTS (SELECT 1 ${lines()})) THEN ${quantity}
             ELSE least(coalesce(sum((SELECT coalesce(sum(${open}),0) ${lines()}
              AND ${qualified(part, own.original)} = ${qualified(line, stock.line.recordIdentity.column)})),0), ${quantity}) END
           FROM ${returns()})),0)
      ${from}
     WHERE ${taken()})`;
}
/**
 * One figure-like sum as a scalar subquery over the rows `match` keeps: their
 * quantity, what their related rows add up, or what remains of each -- never
 * below zero per row, so an over-recorded row cannot cancel what another row
 * still has open -- only where their parent holds a kept value.
 */
function figureSumSql(sum, aliases, match, readScope, values) {
    return `(SELECT coalesce(sum(${figureTermSql(sum, aliases, readScope, values)}), 0)
         FROM north_star_module.${quoted(sum.rows.entity.physicalTableName)} AS ${quoted(aliases.rows)}${sum.within ? figureParentJoinSql(sum.within, sum.rows, aliases.rows, aliases.parent, readScope, values) : ''}
        WHERE ${match(aliases.rows)})`;
}
/** What one row adds to its figure. */
function figureTermSql(sum, aliases, readScope, values, 
/** What the related rows of a row add up to, where that is joined already. */
relatedTotal) {
    // BOM-5: a line built in Customize counts never below zero, and what it
    // records as done never adds to what remains.
    const quantity = sum.rows.quantityColumn
        ? sum.rows.floored
            ? `greatest(${qualified(aliases.rows, sum.rows.quantityColumn)}, 0)`
            : qualified(aliases.rows, sum.rows.quantityColumn)
        : null;
    const related = sum.related
        ? (relatedTotal ??
            figureRelatedTotalSql(sum.related, sum.rows, aliases.rows, aliases.related, readScope, values))
        : sum.settledColumn
            ? `greatest(coalesce(${qualified(aliases.rows, sum.settledColumn)}, 0), 0)`
            : sum.stock
                ? figureStockTotalSql(sum.stock, sum.rows, aliases.rows, aliases.parent, sum.within, readScope, values)
                : null;
    return sum.sum === 'rows'
        ? quantity
        : sum.sum === 'related'
            ? related
            : `greatest(${quantity} - ${related}, 0)`;
}
/** The tenant and environment every row of a list is of, for what is read of a
 * table by itself. */
const ofTheAskerSql = (alias) => `${qualified(alias, 'tenant_id')} = north_star_internal.trusted_tenant_id()
            AND ${qualified(alias, 'environment_id')} = north_star_internal.trusted_environment_id()`;
/** Under what a map ahead of a statement keeps a record, and its company. */
const mapKeySql = (parts) => parts.map((part) => `${part}::text`).join(" || ' ' || ");
/**
 * LIST-SPEED-1: a sum of one table's rows for each record a column of theirs
 * holds, and of these the one of `onto`; 0 where no row counts. The rows are
 * read once, whatever record asks: their sums stand in one map, by record (and
 * company), named `as` ahead of the statement (`ahead`), and each record looks
 * its own up. A join would leave the way to
 * PostgreSQL, which expects one row of a company where many share a table, and
 * then compares every record with every sum, one by one.
 */
function totalOfAllSql(as, ahead, entity, rowsAlias, heldId, term, joins, among, onto, readScope, values) {
    const company = onto.company === null ? null : companyFor(entity, rowsAlias);
    const by = [heldId, ...(company === null ? [] : [company])];
    ahead.push(`${quoted(as)} AS MATERIALIZED (
    SELECT jsonb_object_agg("sums"."key", "sums"."total") AS "map"
      FROM (SELECT ${mapKeySql(by)} AS "key", sum(${term}) AS "total"
      FROM north_star_module.${quoted(entity.physicalTableName)} AS ${quoted(rowsAlias)}${joins}
     WHERE ${ofTheAskerSql(rowsAlias)}
       AND ${heldId} IS NOT NULL${among}
       AND ${qualified(rowsAlias, entity.archive.archivedAtColumn)} IS NULL${legalEntityReadScopeJoinConjunction(entity, readScope, values, rowsAlias)}
     GROUP BY ${by.join(', ')}) AS "sums"
  )`);
    return `coalesce(((SELECT "map" FROM ${quoted(as)}) ->> (${mapKeySql([onto.recordId, ...(company === null ? [] : [onto.company])])}))::numeric, 0)`;
}
/** The company of a row, where both it and those joined to it have one. */
const companyFor = (anchor, anchorAlias) => {
    const owner = legalEntityReadScopeRequirement(anchor);
    return owner ? qualified(anchorAlias, owner.column) : null;
};
/**
 * LIST-SPEED-1: the same sum as `figureSumSql`, worked out once for every
 * record together. A view that keeps rows by a figure must know it of all of
 * them; one read of the rows then answers for all, and a page, which shows a
 * hundred, asks for each of its own by the index.
 */
function figureTotalSql(sum, index, entity, sourceAlias, readScope, values, ahead) {
    const aliases = {
        rows: `table_total_${String(index)}_rows`,
        parent: `table_total_${String(index)}_parent`,
        related: `table_total_${String(index)}_related`,
    };
    const { related, within } = sum;
    const held = qualified(aliases.rows, sum.rows.matchColumn);
    // What stock says of a row goes by its parent, which then stands beside it.
    const [joins, among] = !within
        ? ['', '']
        : sum.stock
            ? [
                figureParentJoinSql(within, sum.rows, aliases.rows, aliases.parent, readScope, values),
                '',
            ]
            : [
                '',
                figureParentAmongSql(`table_total_${String(index)}_parents`, ahead, within, sum.rows, aliases.rows, aliases.parent, readScope, values),
            ];
    return totalOfAllSql(`table_total_${String(index)}`, ahead, sum.rows.entity, aliases.rows, holdsIds(sum.rows.entity, sum.rows.matchColumn) ? held : recordIdOf(held), figureTermSql(sum, aliases, readScope, values, related
        ? totalOfAllSql(`table_total_${String(index)}_of_related`, ahead, related.entity, aliases.related, qualified(aliases.related, related.relationColumn), qualified(aliases.related, related.quantityColumn), '', '', {
            recordId: qualified(aliases.rows, sum.rows.entity.recordIdentity.column),
            company: companyFor(sum.rows.entity, aliases.rows),
        }, readScope, values)
        : undefined), joins, among, {
        recordId: qualified(sourceAlias, entity.recordIdentity.column),
        company: null,
    }, readScope, values);
}
/** The figures a kept band is judged by, and no other. */
function figuresToKeep(plan) {
    const wanted = new Set();
    const want = (value) => {
        if (value === null)
            return;
        if ('of' in value)
            want(value.of);
        if (!('figureId' in value) || wanted.has(value.figureId))
            return;
        const id = value.figureId;
        wanted.add(id);
        const total = plan.totals.find(({ figureId }) => figureId === id);
        for (const part of [...(total?.plus ?? []), ...(total?.minus ?? [])])
            want(part);
        const choice = plan.choices.find(({ figureId }) => figureId === id);
        if (choice)
            for (const part of [
                ...choice.cases.map((entry) => entry.value),
                choice.otherwise,
            ])
                want(part);
    };
    const bands = plan.bands.filter(({ figureId }) => figureId === plan.keep?.figureId);
    for (const band of bands) {
        want({ figureId: band.of });
        for (const entry of band.cases)
            if (entry.comparison !== 'when')
                want(entry.threshold);
    }
    const kept = ({ figureId }) => wanted.has(figureId);
    return Object.freeze({
        ...plan,
        sums: plan.sums.filter(kept),
        choices: plan.choices.filter(kept),
        totals: plan.totals.filter(kept),
        bands,
        latest: [],
        order: plan.order.filter(({ figureId }) => wanted.has(figureId) || figureId === plan.keep?.figureId),
    });
}
/**
 * Per listed row, two lateral answers in FROM: every sum and latest value in
 * one, then every total, band and label over them, so the count and the page
 * read the same figures and a kept band filters before both. Every joined row
 * is pinned to the listed row's tenant and environment, to the issued read
 * scope, and -- parent and related rows -- to its own row's company; the rows
 * that hold the listed record's id compare that id as text, as a parent
 * reached through a reference field compares its own.
 */
function listFiguresFromSql(entity, sourceAlias, plan, readScope, values, 
/** For every record at once, not for the rows of a page: what is worked out
 * ahead of the statement goes in here. */
ahead = null) {
    const matching = (rows, alias) => `${qualified(alias, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
          AND ${qualified(alias, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
          AND ${holdsRecordSql(rows.entity, alias, rows.matchColumn, qualified(sourceAlias, entity.recordIdentity.column))}
          AND ${qualified(alias, rows.entity.archive.archivedAtColumn)} IS NULL${legalEntityReadScopeJoinConjunction(rows.entity, readScope, values, alias)}`;
    const parentJoin = (within, rows, rowsAlias, alias) => figureParentJoinSql(within, rows, rowsAlias, alias, readScope, values);
    const sumColumns = plan.sums.map((sum, index) => ahead
        ? `${figureTotalSql(sum, index, entity, sourceAlias, readScope, values, ahead)} AS ${quoted(`sum_${String(index)}`)}`
        : `${figureSumSql(sum, {
            rows: `table_figure_${String(index)}_rows`,
            parent: `table_figure_${String(index)}_parent`,
            related: `table_figure_${String(index)}_related`,
        }, (alias) => matching(sum.rows, alias), readScope, values)} AS ${quoted(`sum_${String(index)}`)}`);
    const latestColumns = plan.latest.map((figure, index) => {
        const rowsAlias = `table_latest_${String(index)}_rows`;
        const parentAlias = `table_latest_${String(index)}_parent`;
        return `(SELECT ${qualified(parentAlias, figure.valueColumn)}::text
         FROM north_star_module.${quoted(figure.rows.entity.physicalTableName)} AS ${quoted(rowsAlias)}${parentJoin(figure.within, figure.rows, rowsAlias, parentAlias)}
        WHERE ${matching(figure.rows, rowsAlias)}
        ORDER BY ${qualified(parentAlias, figure.byColumn)} DESC NULLS LAST,
                 ${qualified(parentAlias, figure.within.parent.recordIdentity.column)} DESC
        LIMIT 1) AS ${quoted(`latest_${String(index)}`)}`;
    });
    // The List's one company -- the single legal entity the issued read scope
    // names -- read from the legal-entity master's own record, once for the list:
    // it asks nothing of a row, whose tenant is the trusted one already.
    const companyColumns = plan.companyValues.map((value, index) => {
        if (readScope?.legalEntityIds.length !== 1)
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', "a company percentage is read in exactly one company's List", value.entity.entityId);
        const alias = `table_company_${String(index)}`;
        return `(SELECT ${qualified(alias, value.column)}
         FROM north_star_module.${quoted(value.entity.physicalTableName)} AS ${quoted(alias)}
        WHERE ${qualified(alias, 'tenant_id')} = north_star_internal.trusted_tenant_id()
          AND ${qualified(alias, 'environment_id')} = north_star_internal.trusted_environment_id()
          AND ${qualified(alias, value.entity.recordIdentity.column)} = ${parameter(values, readScope.legalEntityIds[0])}::uuid) AS ${quoted(`company_${String(index)}`)}`;
    });
    // Totals, bands and labels read the sums by id; a total names only figures
    // declared before it, so each expression is built from finished ones.
    const expressions = new Map();
    plan.sums.forEach((sum, index) => expressions.set(sum.figureId, qualified(FIGURE_SUMS_ALIAS, `sum_${String(index)}`)));
    const operandSql = (value) => {
        if ('column' in value)
            return qualified(sourceAlias, value.column);
        const expression = expressions.get(value.figureId);
        if (!expression)
            throw failure('MODULE_LIST_RESULT_INVALID', 'a list figure names a figure not computed before it', value.figureId);
        return expression;
    };
    const figureColumns = [];
    // CATALOG-EXTRAS: a choice takes, by the row's own enumeration, an
    // operand or a percentage of one by the company's value, rounded to the
    // eighteen places a level is kept at; a missing value stays unstated.
    const choiceValueSql = (value) => value === null
        ? 'NULL::numeric'
        : 'company' in value
            ? `round((${operandSql(value.of)}) * ${qualified(FIGURE_SUMS_ALIAS, `company_${String(value.company)}`)} * 0.01, 18)`
            : `(${operandSql(value)})::numeric`;
    plan.choices.forEach((choice, index) => {
        const cases = choice.cases
            .map((entry) => `WHEN ${qualified(sourceAlias, choice.byColumn)}::text = ANY(${parameter(values, [...entry.values])}::text[]) THEN ${choiceValueSql(entry.value)}`)
            .join(' ');
        const expression = `(CASE ${cases} ELSE ${choiceValueSql(choice.otherwise)} END)`;
        expressions.set(choice.figureId, expression);
        figureColumns.push(`${expression} AS ${quoted(`choice_${String(index)}`)}`);
    });
    plan.totals.forEach((total, index) => {
        const signed = [
            ...total.plus.map((value) => `+ ${operandSql(value)}`),
            ...total.minus.map((value) => `- ${operandSql(value)}`),
        ].join(' ');
        const sum = `(0 ${signed})`;
        // A total over an unstated field stays unstated: never floored to zero.
        const expression = total.floor
            ? `(CASE WHEN ${sum} < 0 THEN 0 ELSE ${sum} END)`
            : sum;
        expressions.set(total.figureId, expression);
        figureColumns.push(`${expression} AS ${quoted(`total_${String(index)}`)}`);
    });
    plan.bands.forEach((band, index) => {
        const of = operandSql({ figureId: band.of });
        const cases = band.cases
            .map((entry) => {
            if (entry.comparison === 'when')
                return `WHEN ${qualified(sourceAlias, entry.column)}::text = ANY(${parameter(values, [...entry.values])}::text[]) THEN ${parameter(values, entry.value)}::text`;
            const threshold = 'column' in entry.threshold
                ? qualified(sourceAlias, entry.threshold.column)
                : 'figureId' in entry.threshold
                    ? operandSql({ figureId: entry.threshold.figureId })
                    : `${parameter(values, entry.threshold.value)}::numeric`;
            return `WHEN ${of} ${entry.comparison === 'below' ? '<' : '<='} ${threshold} THEN ${parameter(values, entry.value)}::text`;
        })
            .join(' ');
        figureColumns.push(`(CASE ${cases} ELSE ${parameter(values, band.otherwise)}::text END) AS ${quoted(`band_${String(index)}`)}`);
    });
    plan.latest.forEach((figure, index) => {
        const alias = `table_latest_${String(index)}_label`;
        figureColumns.push(`(SELECT ${visibleFieldExpression(figure.label.column, alias)}
          FROM north_star_module.${quoted(figure.label.entity.physicalTableName)} AS ${quoted(alias)}
         WHERE ${qualified(alias, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
           AND ${qualified(alias, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
           AND ${qualified(alias, figure.label.entity.recordIdentity.column)} = ${beforehand(recordIdOf(qualified(FIGURE_SUMS_ALIAS, `latest_${String(index)}`)))}${legalEntityReadScopeJoinConjunction(figure.label.entity, readScope, values, alias)}) AS ${quoted(`label_${String(index)}`)}`);
    });
    // Each sum is worked out once for a row, however many figures it goes into:
    // PostgreSQL would otherwise write it out again in every one of them.
    return `
  CROSS JOIN LATERAL (
    SELECT ${['1 AS "sums"', ...sumColumns, ...latestColumns, ...companyColumns].join(',\n           ')}
    OFFSET 0
  ) AS ${quoted(FIGURE_SUMS_ALIAS)}
  CROSS JOIN LATERAL (
    SELECT ${['1 AS "figures"', ...figureColumns].join(',\n           ')}
  ) AS ${quoted(FIGURES_ALIAS)}`;
}
/** Where each figure's value -- and a latest one's label -- is projected. */
function listFigureColumns(plan) {
    const sums = new Map(plan.sums.map((sum, index) => [sum.figureId, index]));
    const choices = new Map(plan.choices.map((choice, index) => [choice.figureId, index]));
    const totals = new Map(plan.totals.map((total, index) => [total.figureId, index]));
    const bands = new Map(plan.bands.map((band, index) => [band.figureId, index]));
    const latest = new Map(plan.latest.map((figure, index) => [figure.figureId, index]));
    return plan.order.map(({ figureId, kind }) => {
        const sum = sums.get(figureId);
        const choice = choices.get(figureId);
        const total = totals.get(figureId);
        const band = bands.get(figureId);
        const last = latest.get(figureId);
        return Object.freeze({
            figureId,
            kind,
            value: sum !== undefined
                ? qualified(FIGURE_SUMS_ALIAS, `sum_${String(sum)}`)
                : choice !== undefined
                    ? qualified(FIGURES_ALIAS, `choice_${String(choice)}`)
                    : total !== undefined
                        ? qualified(FIGURES_ALIAS, `total_${String(total)}`)
                        : band !== undefined
                            ? qualified(FIGURES_ALIAS, `band_${String(band)}`)
                            : qualified(FIGURE_SUMS_ALIAS, `latest_${String(last)}`),
            label: last !== undefined
                ? qualified(FIGURES_ALIAS, `label_${String(last)}`)
                : null,
        });
    });
}
/**
 * Resolves the searched children against the PINNED COMPILED storage: each
 * authorized query names its child entity, whose compiled parentScopedChild
 * relation must point at the listed entity, and whose field must be a
 * compiled text column. Anything else fails closed rather than searching
 * without a child the request named.
 */
function searchChildrenPlan(storage, entity, list) {
    const requested = list.query.searchChildren;
    // Nothing to search, nothing read: the gateway authorizes the children
    // only for a search, and the statement adds them only to one.
    if (!requested || list.query.search.trim() === '')
        return null;
    const refuse = (subject, message) => {
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', message, subject);
    };
    return Object.freeze(requested.map((child) => {
        const authorized = (list.searchChildren ?? []).find((candidate) => candidate.queryId === child.queryId &&
            candidate.relationId === child.relationId &&
            candidate.fieldId === child.fieldId);
        if (!authorized)
            return refuse(child.queryId, 'a searched child reached the executor without authorization');
        const target = requiredEntity(storage, authorized.childEntityId);
        const relation = storage.relations.find((candidate) => candidate.relationId === child.relationId &&
            candidate.sourceEntityId === target.entityId &&
            candidate.targetEntityId === entity.entityId &&
            candidate.ownership === 'parentScopedChild');
        if (!relation)
            return refuse(child.relationId, 'a searched child does not match the compiled storage relations');
        const column = target.columns.find((candidate) => candidate.canonicalFieldId === child.fieldId &&
            candidate.fieldContract.fieldKind === 'textFieldType');
        if (!column)
            return refuse(child.fieldId, 'a searched child matches a compiled text column of its entity');
        safeIdentifier(target.physicalTableName);
        return Object.freeze({
            child: target,
            relationColumn: relation.relationColumn.physicalName,
            column,
        });
    }));
}
/**
 * Resolves a related-record existence filter against the PINNED COMPILED
 * relation: the related entity must be the relation's source and the queried
 * entity its target, and every filter field must be a compiled column of the
 * related entity. Anything else fails closed rather than degrading to an
 * unfiltered list.
 */
function relatedFilterPlan(storage, entity, list) {
    const requested = list.relatedFilter;
    if (!list.query.relatedFilter)
        return null;
    const relation = requested
        ? storage.relations.find((candidate) => candidate.relationId === requested.relationId &&
            candidate.sourceEntityId === requested.relatedEntityId &&
            candidate.targetEntityId === entity.entityId)
        : undefined;
    if (!requested || !relation)
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'related filter does not match the compiled storage relation', list.query.relatedFilter.relationId);
    const related = requiredEntity(storage, requested.relatedEntityId);
    return Object.freeze({
        related,
        relationColumn: relation.relationColumn.physicalName,
        filters: Object.freeze(requested.fieldFilters.map((filter) => {
            const column = related.columns.find((candidate) => candidate.canonicalFieldId === filter.fieldId);
            if (!column)
                throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'related filter field has no compiled column', filter.fieldId);
            return Object.freeze({ column, value: filter.value });
        })),
    });
}
/**
 * Resolves an exact parent restriction against the PINNED COMPILED relation,
 * never against caller input. The request names a relation identity; the
 * physical column is read from the compiled storage target, so a caller cannot
 * turn a supplied string into column or table authority. The relation must
 * belong to this query's source entity and must be the `parentScopedChild`
 * class -- the same class the parent-guard chain uses -- and anything else
 * fails closed rather than degrading to an unfiltered list.
 */
function parentScopePlan(storage, entity, list) {
    const requested = list.query.parentScope ?? list.query.referenceScope;
    if (!requested)
        return null;
    const relation = storage.relations.find((candidate) => candidate.relationId === requested.relationId);
    if (!relation ||
        relation.sourceEntityId !== entity.entityId ||
        relation.ownership !==
            (list.query.referenceScope ? 'reference' : 'parentScopedChild')) {
        throw failure('MODULE_LIST_PARENT_SCOPE_INVALID', 'list parentScope must name a parentScopedChild relation of the queried entity', requested.relationId);
    }
    return Object.freeze({
        column: relation.relationColumn.physicalName,
        recordId: requested.recordId,
    });
}
/**
 * The list search. A plain substring search of three or more characters reads
 * the stored, segmented search key (LIST-SEARCH slice 1) over the segments the
 * list selects; the linked name and a searched child read the target's own key
 * over its one label segment. Everything the key does not cover keeps today's
 * per-row fold, ORed in, so no search that matched before stops matching: a
 * selected column with no readable segment (money, decimal, date, boolean,
 * enum, a record reference, a field the 12-cap cut, a withheld segment), a
 * column whose text can pass the 500-character cut, a one- or two-character
 * search (`42` still finds `SO-000042`), and an entity with no key.
 */
function searchPredicate(entity, selectedColumns, sourceAlias, relationPlans, searchChildren, readScope, text, matchMode, values) {
    const how = matchMode === 'nearly' || matchMode === 'begins' || matchMode === 'exactly'
        ? matchMode
        : 'holds';
    const keyed = how === 'exactly' ||
        how === 'begins' ||
        ((how === 'nearly' || matchMode === 'substring') &&
            searchKeyServesText(text));
    const key = keyed ? entity.searchKey : undefined;
    const terms = [];
    const legacy = [];
    const readable = new Set();
    for (const column of selectedColumns) {
        if (dateTimeCheck(entity, column.canonicalFieldId))
            continue;
        // An amount, a day or a choice is what it is: nothing is nearly it.
        if (how !== 'holds' &&
            column.fieldContract.fieldKind !== 'textFieldType' &&
            !hasAddress(entity, column.canonicalFieldId))
            continue;
        const physical = hasAddress(entity, column.canonicalFieldId)
            ? Object.values(addressColumns(entity, column.canonicalFieldId)).filter((name) => typeof name === 'string')
            : [column.physicalName];
        if (key !== undefined &&
            column.fieldContract.fieldKind !== 'enumFieldType' &&
            physical.every((name) => keyReads(key, name))) {
            for (const name of physical)
                readable.add(name);
            if (!physical.every((name) => withinSearchKeyCut(entity, name)))
                legacy.push(foldedVisibleFieldExpression(entity, column, sourceAlias));
        }
        else {
            legacy.push(foldedVisibleFieldExpression(entity, column, sourceAlias));
        }
    }
    if (key) {
        const own = buildSearchKeyPredicate(qualified(sourceAlias, key.physicalName), key, readable, text, values, how);
        if (own)
            terms.push(own.sql);
    }
    const legacyMatch = (expressions) => {
        if (matchMode === 'nearly' ||
            matchMode === 'begins' ||
            matchMode === 'exactly')
            return plainTextSql(expressions, text, matchMode, values);
        const match = buildFoldedExpressionMatchPredicate(expressions, text, matchMode, values.length);
        values.push(...match.values);
        return match.sql;
    };
    if (legacy.length > 0)
        terms.push(legacyMatch(legacy));
    for (const plan of relationPlans) {
        const targetKey = keyed ? plan.target.searchKey : undefined;
        const label = plan.labelColumn.physicalName;
        if (targetKey && keyReads(targetKey, label)) {
            const linked = buildSearchKeyPredicate(qualified(plan.tableAlias, targetKey.physicalName), targetKey, new Set([label]), text, values, how);
            if (linked)
                terms.push(linked.sql);
        }
        if (!targetKey ||
            !keyReads(targetKey, label) ||
            !withinSearchKeyCut(plan.target, label)) {
            terms.push(legacyMatch([
                foldedVisibleFieldExpression(plan.target, plan.labelColumn, plan.tableAlias),
            ]));
        }
    }
    // CATALOG-EXTRAS: a row also matches through an active child holding the
    // text -- an item through one of its aliases -- judged before the count
    // and the page, like every other search term.
    searchChildren.forEach((plan, index) => {
        const alias = `table_search_child_${String(index)}`;
        const company = legalEntityReadScopeJoinConjunction(plan.child, readScope, values, alias);
        const childKey = keyed ? plan.child.searchKey : undefined;
        const column = plan.column.physicalName;
        const childTerms = [];
        if (childKey && keyReads(childKey, column)) {
            childTerms.push(buildSearchKeyPredicate(qualified(alias, childKey.physicalName), childKey, new Set([column]), text, values, how)?.sql ?? 'false');
        }
        if (!childKey ||
            !keyReads(childKey, column) ||
            !withinSearchKeyCut(plan.child, column)) {
            childTerms.push(legacyMatch([
                foldedVisibleFieldExpression(plan.child, plan.column, alias),
            ]));
        }
        terms.push(`EXISTS (SELECT 1 FROM north_star_module.${quoted(plan.child.physicalTableName)} AS ${quoted(alias)}
        WHERE ${qualified(alias, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
          AND ${qualified(alias, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
          AND ${qualified(alias, plan.relationColumn)} = ${qualified(sourceAlias, entity.recordIdentity.column)}
          AND ${qualified(alias, plan.child.archive.archivedAtColumn)} IS NULL${company}
          AND (${childTerms.join(' OR ')}))`);
    });
    return terms.length === 0 ? 'false' : `(${terms.join(' OR ')})`;
}
/**
 * MERGE-RECORDS-1: words that match a merged duplicate (its old code, name or
 * alias) find the record that stayed. Read once, from the few merged rows.
 */
function mergedSearchPredicate(entity, selectedColumns, sourceAlias, searchChildren, readScope, text, matchMode, merged, values) {
    const alias = 'table_merged';
    const sources = parameter(values, [...merged.keys()]);
    const targets = parameter(values, [...merged.values()]);
    const scope = legalEntityReadScopeJoinConjunction(entity, readScope, values, alias);
    return `${qualified(sourceAlias, entity.recordIdentity.column)} IN (
        SELECT merge_pair.target FROM unnest(${sources}::uuid[], ${targets}::uuid[]) AS merge_pair(source, target)
          JOIN north_star_module.${quoted(entity.physicalTableName)} AS ${quoted(alias)}
            ON ${qualified(alias, entity.recordIdentity.column)} = merge_pair.source
         WHERE ${searchPredicate(entity, selectedColumns, alias, [], searchChildren, readScope, text, matchMode, values)}${scope})`;
}
/** Every merged duplicate of this type with the live record it leads to. */
async function mergedRecords(client, entity) {
    // The role switch must reach the server, never a snapshot's memo.
    const direct = unmemoised(client);
    const documents = await asTrustedRuntimeLogin(direct, () => readMergeDocuments(direct, entity.entityId));
    return finalTargets(await standingMerges(client, entity, documents));
}
function withinSearchKeyCut(entity, physicalName) {
    return columnWithinSearchKeyCut(entity.columns.find((candidate) => candidate.physicalName === physicalName)
        ?.postgresqlType);
}
/** Records of which a view asks the figures one by one. Of more it reads the
 * lines once for all, which costs the same however many they are. */
const FEW_RECORDS = 500;
/** Whether only a few records hold this one by the link a list is narrowed by.
 * It looks at no more of them than it takes to say, and only picks the way. */
async function fewHold(client, entity, scope, readScope) {
    const values = [];
    const held = `${qualified('held', scope.column)} = ${parameter(values, scope.recordId)}::uuid`;
    const { rows } = await client.query(`SELECT count(*) <= ${String(FEW_RECORDS)} AS few FROM (
       SELECT 1 FROM north_star_module.${quoted(entity.physicalTableName)} AS "held"
        WHERE ${held}${legalEntityReadScopeJoinConjunction(entity, readScope, values, 'held')}
        LIMIT ${String(FEW_RECORDS + 1)}) AS "some"`, values);
    return rows[0]?.few === true;
}
async function listSharedRecords(client, entity, definition, list, filterPlans, relationPlans, readScope, parentScope, relatedFilter = null, progress = null, figures = null, searchChildren = null, storage = null, merged = new Map(), 
/** SMART-LIST-1: figures of the catalogue beside each record. */
engine = null) {
    const sourceAlias = 'table_source';
    const selectedColumns = definition.selections.map((selection) => {
        const column = entity.columns.find((candidate) => candidate.canonicalFieldId === selection.fieldId);
        if (!column) {
            throw failure('MODULE_LIST_PROJECTION_INVALID', 'selected list field has no compiled storage column', selection.fieldId);
        }
        return column;
    });
    const values = [];
    // LIST-SPEED-1: which records are kept, and in what order, needs only the
    // figures a view goes by, worked out for all of them together. What is shown
    // is worked out for the rows of the page. A view of a few named records, or
    // of the few that hold one record, asks for each of its own by the index
    // instead: it reads their lines, never those of the whole company.
    const kept = figures?.keep ? figuresToKeep(figures) : null;
    const forAll = (kept !== null || progress?.openOnly === true) &&
        !(list.query.recordIds
            ? list.query.recordIds.length <= FEW_RECORDS
            : parentScope !== null &&
                (await fewHold(client, entity, parentScope, readScope)));
    const byRow = progress !== null || figures !== null || engine !== null;
    /** What every statement over these records works out first. */
    const ahead = [];
    const fromSql = [
        listFromSql(entity, sourceAlias, relationPlans, readScope, values),
        ...(progress?.openOnly
            ? [
                listProgressFromSql(entity, sourceAlias, progress, readScope, values, forAll ? ahead : null),
            ]
            : []),
        ...(progress?.supply?.keep
            ? [
                listSupplyFromSql(entity, sourceAlias, progress, progress.supply, readScope, values),
            ]
            : []),
        ...(kept
            ? [
                listFiguresFromSql(entity, sourceAlias, kept, readScope, values, forAll ? ahead : null),
            ]
            : []),
        ...(engine
            ? [
                engine.from(qualified(sourceAlias, entity.recordIdentity.column), (value) => parameter(values, value)),
            ]
            : []),
    ].join('\n');
    const figureColumns = figures ? listFigureColumns(figures) : [];
    const keptColumns = kept ? listFigureColumns(kept) : [];
    const predicates = listArchivePredicates(entity, sourceAlias, list.query.includeArchived);
    appendLegalEntityReadScopePredicate(entity, readScope, values, predicates, sourceAlias);
    if (list.query.search.trim() !== '') {
        const own = searchPredicate(entity, selectedColumns, sourceAlias, relationPlans, searchChildren ?? [], readScope, list.query.search, list.query.matchMode, values);
        predicates.push(merged.size === 0
            ? own
            : `(${own} OR ${mergedSearchPredicate(entity, selectedColumns, sourceAlias, searchChildren ?? [], readScope, list.query.search, list.query.matchMode, merged, values)})`);
    }
    appendQueryFilterPredicates(entity, filterPlans, values, predicates, sourceAlias);
    if (parentScope) {
        // Ahead of both the count and the page window, so the paged set IS the
        // parent's children rather than a broader set the page happens to land in.
        predicates.push(`${qualified(sourceAlias, parentScope.column)} = ${parameter(values, parentScope.recordId)}::uuid`);
    }
    if (list.query.recordIds)
        predicates.push(`${qualified(sourceAlias, entity.recordIdentity.column)} = ANY(${parameter(values, [...list.query.recordIds])}::uuid[])`);
    if (list.query.afterRecordId)
        predicates.push(`${qualified(sourceAlias, entity.recordIdentity.column)} > ${parameter(values, list.query.afterRecordId)}::uuid`);
    if (relatedFilter) {
        // Ahead of the count and the page window, like the parent scope: a page of
        // customers is a page of the eligible set, never a filtered broader page.
        const alias = 'table_related_filter';
        predicates.push(`EXISTS (SELECT 1 FROM north_star_module.${quoted(relatedFilter.related.physicalTableName)} AS ${quoted(alias)}
        WHERE ${qualified(alias, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
          AND ${qualified(alias, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
          AND ${qualified(alias, relatedFilter.relationColumn)} = ${qualified(sourceAlias, entity.recordIdentity.column)}
          AND ${qualified(alias, relatedFilter.related.archive.archivedAtColumn)} IS NULL${relatedFilter.filters
            .map((filter) => `\n          AND ${qualified(alias, filter.column.physicalName)}::text = ${parameter(values, filter.value)}`)
            .join('')})`);
    }
    const exactFilter = (filter, operands) => {
        const column = selectedColumns.find((column) => column.canonicalFieldId === filter.fieldId);
        if (!column)
            throw failure('MODULE_LIST_FIELD_INVALID', 'Exact filters must name a selected field', filter.fieldId);
        return `${qualified(sourceAlias, column.physicalName)}::text = ${parameter(operands, filter.value)}`;
    };
    for (const filter of list.query.fieldFilters ?? [])
        predicates.push(exactFilter(filter, values));
    // X6 W5: filters the server binds to the viewer. Resolved here, in the read
    // transaction, from the verified principal and the live account link; the
    // request never carried the person, and the answer never echoes them.
    const viewer = await resolveViewerBinding(client, list.query);
    const viewerFilter = (filter, operands) => {
        const column = selectedColumns.find((candidate) => candidate.canonicalFieldId === filter.fieldId);
        if (!column) {
            // LIST-FILTERS: "mine" through a link. Only the linked-record operand,
            // and only a to-one reference link from this entity to the entity that
            // declares the account link: anything else is refused, never ignored.
            const link = filter.operand === CONTEXT_OPERAND_IDS.currentRecord
                ? storage?.relations.find((candidate) => candidate.relationId === filter.fieldId &&
                    candidate.sourceEntityId === entity.entityId &&
                    candidate.targetEntityId ===
                        storage.accountLinkTarget?.entityId)
                : undefined;
            if (!link)
                throw failure('MODULE_LIST_FIELD_INVALID', 'Viewer filters must name a selected field or a link to the account-link entity', filter.fieldId);
            return viewer.record === null
                ? 'false'
                : `${qualified(sourceAlias, link.relationColumn.physicalName)} = ${parameter(operands, viewer.record)}::uuid`;
        }
        const resolved = filter.operand === CONTEXT_OPERAND_IDS.currentUser
            ? viewer.principal
            : viewer.record;
        return resolved === null
            ? 'false'
            : `${qualified(sourceAlias, column.physicalName)}::text = ${parameter(operands, resolved)}`;
    };
    for (const filter of list.query.viewerFilters ?? [])
        predicates.push(viewerFilter(filter, values));
    const linkedFilter = (filter, operands) => linkedFilterPredicate(storage, entity, sourceAlias, filter, list.linkedTargets?.[filter.queryId], readScope, operands);
    for (const filter of list.query.linkedFilters ?? [])
        predicates.push(linkedFilter(filter, values));
    // SMART-LIST-1: each company's day is read once, for the page and its counts.
    const compared = await listConditions(client, list, {
        entity,
        storage,
        selected: selectedColumns,
        column: (physicalName) => qualified(sourceAlias, physicalName),
        companies: readScope?.legalEntityIds ?? [],
        ...(engine && { engine: engine.value }),
        linked: (relationId, target, fieldId, operands) => {
            const linked = linkedRecordSql(storage, entity, sourceAlias, { relationId, fieldId }, target, readScope, operands);
            return {
                entity: linked.target,
                column: linked.column,
                value: (physicalName) => `(SELECT ${qualified(linked.alias, physicalName)} ${linked.from})`,
            };
        },
    });
    const met = list.query.conditions
        ? compared.predicate(list.query.conditions, values)
        : null;
    if (met !== null)
        predicates.push(met);
    // Ahead of the count and the page window, like every filter above: a tab of
    // orders with something still to arrive, or arriving late, counts and pages
    // exactly that set.
    if (progress?.openOnly)
        predicates.push(`${qualified(PROGRESS_ALIAS, 'open_total')} > 0`);
    // A kept supply, like an open view: a "Blocked by supply" or "Reserved" tab
    // counts, pages and exports exactly the rows the statement judged.
    if (progress?.supply?.keep)
        predicates.push(`${qualified(SUPPLY_ALIAS, progress.supply.keep === 'covered' ? 'covered_total' : 'short_total')} > 0`);
    // A kept band, like an open view: the tab counts and pages exactly the rows
    // whose band the statement itself judged.
    if (figures?.keep) {
        const kept = figures.keep;
        const band = keptColumns.find((column) => column.figureId === kept.figureId && column.kind === 'band');
        if (!band)
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a kept figure is a band the statement computes', kept.figureId);
        predicates.push(`${band.value} = ANY(${parameter(values, [...kept.values])}::text[])`);
    }
    appendListBeforePredicates(selectedColumns, sourceAlias, list.query.beforeFilters ?? [], values, predicates);
    const whereSql = predicates.length > 0 ? predicates.join(' AND ') : 'true';
    const viewCounts = list.query.viewCounts;
    const sumField = list.query.sumField;
    const sumColumn = sumField
        ? selectedColumns.find((column) => column.canonicalFieldId === sumField)
        : undefined;
    if (sumField &&
        (!sumColumn ||
            !['exactDecimalFieldType', 'integerFieldType'].includes(sumColumn.fieldContract.fieldKind)))
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a list sum requires a stored exact-decimal or integer field', sumField);
    const viewWheres = (operands) => (viewCounts ?? []).map(({ filters, viewerFilters, linkedFilters, conditions }) => [
        ...filters.map((filter) => exactFilter(filter, operands)),
        ...(viewerFilters ?? []).map((filter) => viewerFilter(filter, operands)),
        ...(linkedFilters ?? []).map((filter) => linkedFilter(filter, operands)),
        ...(conditions ? [compared.predicate(conditions, operands)] : []),
    ].join(' AND ') || 'true');
    const orderBy = listOrderBy(entity, sourceAlias, selectedColumns, relationPlans, list, engine);
    const summed = sumColumn
        ? `${qualified(sourceAlias, sumColumn.physicalName)}::numeric`
        : null;
    const pageValues = [...values];
    const rows = await client.query(byRow
        ? listPageByRowSql({
            entity,
            sourceAlias,
            relations: relationPlans,
            ahead,
            from: fromSql,
            where: whereSql,
            order: orderBy,
            views: viewWheres(pageValues),
            summed,
            engine: engine?.selected ?? [],
            limit: list.query.effectivePageSize + 1,
            offset: list.query.pageOffset,
        }, {
            select: listSelectList(entity, sourceAlias, selectedColumns, relationPlans, progress !== null, figureColumns, Boolean(progress?.supply)),
            figures: () => [
                ...(progress
                    ? [
                        listProgressFromSql(entity, sourceAlias, progress, readScope, pageValues),
                    ]
                    : []),
                ...(progress?.supply
                    ? [
                        listSupplyFromSql(entity, sourceAlias, progress, progress.supply, readScope, pageValues),
                    ]
                    : []),
                ...(figures
                    ? [
                        listFiguresFromSql(entity, sourceAlias, figures, readScope, pageValues),
                    ]
                    : []),
            ].join('\n'),
        }, pageValues)
        : `SELECT ${listSelectList(entity, sourceAlias, selectedColumns, relationPlans)}
       ${fromSql}
      WHERE ${whereSql}
      ORDER BY ${orderBy.map(({ sql, direction }) => `${sql} ${direction}`).join(', ')}
      LIMIT ${parameter(pageValues, list.query.effectivePageSize + 1)} OFFSET ${parameter(pageValues, list.query.pageOffset)}`, pageValues);
    // A page by row brings its count with it, on a row of its own where the page
    // is empty.
    const counted = byRow ? rows.rows[0] : undefined;
    const found = byRow
        ? rows.rows.filter((row) => row[entity.recordIdentity.column] !== null)
        : rows.rows;
    const hasMore = found.length > list.query.effectivePageSize;
    // The first page holding every row (same FROM and WHERE) is its own count;
    // any other page asks the database (SPEED-1: one statement, not two, for
    // every short list on a page).
    const shortFirstPage = list.query.pageOffset === 0 && !hasMore;
    const countValues = [...values];
    const behind = list.query.afterRecordId !== undefined;
    const countRow = counted ??
        (!byRow && ((!shortFirstPage && !behind) || viewCounts || summed)
            ? (await client.query(`SELECT ${[
                'count(*)::text AS total_count',
                ...viewWheres(countValues).map((where, index) => `count(*) FILTER (WHERE ${where})::text AS view_count_${String(index)}`),
                ...(summed
                    ? [`coalesce(sum(${summed}), 0)::text AS list_sum`]
                    : []),
            ].join(', ')} ${fromSql} WHERE ${whereSql}`, countValues)).rows[0]
            : undefined);
    const totalCount = shortFirstPage || (behind && !counted)
        ? found.length
        : Number(countRow?.total_count ?? '0');
    if (!Number.isSafeInteger(totalCount) || totalCount < 0) {
        throw failure('MODULE_LIST_RESULT_INVALID', 'list count is not a non-negative safe integer');
    }
    const pageRows = found.slice(0, list.query.effectivePageSize);
    const records = pageRows.map((row) => {
        const dto = toListDto(entity, row, selectedColumns, relationPlans, progress, figureColumns);
        return engine
            ? Object.freeze({
                ...dto,
                values: Object.freeze({
                    ...dto.values,
                    ...Object.fromEntries(engine.selected.map(({ as, valueId }) => [
                        valueId,
                        row[as] ?? null,
                    ])),
                }),
            })
            : dto;
    });
    const aheadSql = ahead.length ? `WITH ${ahead.join(', ')} ` : '';
    const totals = await engineTotals(client, engine, list.query.totals, {
        ahead: aheadSql,
        from: fromSql,
        where: whereSql,
        values,
    });
    const nextOffset = list.query.pageOffset + records.length;
    const otherCurrency = met === null || !list.query.conditions
        ? null
        : await (async (operands) => {
            const left = compared.notCompared(list.query.conditions, operands);
            if (left === null)
                return null;
            // Every bound value stays in the text, so each keeps its place.
            const others = predicates.map((one) => one === met ? `(${one} OR true)` : one);
            const { rows: counted } = await client.query(`${aheadSql}SELECT count(*)::text AS count ${fromSql} WHERE ${[...others, `NOT ${met}`, left].join(' AND ')}`, operands);
            return Number(counted[0]?.count ?? '0');
        })([...values]);
    const listCoverage = Object.freeze({
        effectivePageSize: list.query.effectivePageSize,
        hasMore,
        includeArchived: list.query.includeArchived,
        matchMode: list.query.matchMode,
        nextCursor: hasMore
            ? encodeSharedListCursor(definition.queryId, list.query, nextOffset, compared.asOf)
            : null,
        pageOffset: list.query.pageOffset,
        parentScope: list.query.parentScope,
        ...(list.query.referenceScope
            ? { referenceScope: list.query.referenceScope }
            : {}),
        ...(list.query.fieldFilters
            ? { fieldFilters: list.query.fieldFilters }
            : {}),
        ...(relatedFilter && list.query.relatedFilter
            ? { relatedFilter: list.query.relatedFilter }
            : {}),
        // Echoed only when applied: the gateway requires both back unchanged.
        ...(progress && list.query.progress
            ? { progress: list.query.progress }
            : {}),
        ...(figures && list.query.figures ? { figures: list.query.figures } : {}),
        // Echoed when applied, and when there was no text to apply them to.
        ...(list.query.searchChildren &&
            (searchChildren !== null || list.query.search.trim() === '')
            ? { searchChildren: list.query.searchChildren }
            : {}),
        ...(list.query.beforeFilters
            ? { beforeFilters: list.query.beforeFilters }
            : {}),
        // Echoed as asked, with only whether the viewer resolved: never who.
        ...(list.query.viewerFilters
            ? {
                viewerFilters: list.query.viewerFilters,
                viewer: Object.freeze({ linked: viewer.linked }),
            }
            : {}),
        ...(list.query.linkedFilters
            ? { linkedFilters: list.query.linkedFilters }
            : {}),
        ...(list.query.conditions ? { conditions: list.query.conditions } : {}),
        ...(otherCurrency ? { notCompared: otherCurrency } : {}),
        ...(list.query.engine ? { engine: list.query.engine } : {}),
        ...(totals ? { totals } : {}),
        ...(viewCounts
            ? {
                viewCounts: Object.freeze(viewCounts.map((view, index) => Object.freeze({
                    ...view,
                    totalCount: Number(countRow?.[`view_count_${index}`]),
                }))),
            }
            : {}),
        ...(list.query.outputMode ? { outputMode: list.query.outputMode } : {}),
        projectedSearchValueCount: list.query.search.trim() === ''
            ? 0
            : selectedColumns.filter((column) => !dateTimeCheck(entity, column.canonicalFieldId)).length +
                relationPlans.length +
                (searchChildren?.length ?? 0),
        requestedPageSize: list.query.requestedPageSize,
        returnedCount: records.length,
        schemaVersion: SHARED_LIST_RESULT_VERSION,
        search: list.query.search,
        sort: list.query.sort,
        totalCount,
        ...(sumField
            ? {
                sum: Object.freeze({
                    fieldId: sumField,
                    value: canonicalProgressDecimal(countRow?.list_sum),
                }),
            }
            : {}),
        truncatedByMaximum: list.query.truncatedByMaximum,
    });
    return Object.freeze({
        kind: 'semanticQueryResult',
        outcome: 'exact',
        queryId: definition.queryId,
        records: Object.freeze(records),
        schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
        listCoverage,
        unsupportedReason: null,
    });
}
function listRelationPlan(storage, source, authorization, index) {
    const relation = storage.relations.find((candidate) => candidate.relationId === authorization.relationId &&
        candidate.sourceEntityId === source.entityId &&
        candidate.targetEntityId === authorization.targetEntityId);
    if (!relation) {
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'authorized relation label does not match the compiled storage relation', authorization.relationId);
    }
    const target = requiredEntity(storage, relation.targetEntityId);
    const labelColumn = target.columns.find((candidate) => candidate.canonicalFieldId === authorization.fieldId);
    if (!labelColumn) {
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'authorized relation label field has no compiled target column', authorization.fieldId);
    }
    return Object.freeze({
        labelAlias: `nsm_table_relation_${String(index)}_label`,
        labelColumn,
        labelId: authorization.relationId,
        recordAlias: `nsm_table_relation_${String(index)}_record`,
        sourceColumn: relation.relationColumn.physicalName,
        sourceIsText: false,
        storedAlias: `nsm_table_relation_${String(index)}_stored`,
        tableAlias: `table_relation_${String(index)}`,
        target,
        ...ownLabel(storage, authorization.own),
    });
}
/**
 * A reference label resolves against the PINNED COMPILED storage: the source
 * field must be a text column of the queried entity and the label a column of
 * the authorized target entity. A request can therefore name only compiled
 * identities; neither a column nor a table comes from caller input.
 */
function listReferencePlan(storage, source, reference, index) {
    const sourceColumn = source.columns.find((candidate) => candidate.canonicalFieldId === reference.sourceFieldId);
    if (!sourceColumn ||
        sourceColumn.fieldContract.fieldKind !== 'textFieldType') {
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a reference label reads a compiled text column of the queried entity', reference.sourceFieldId);
    }
    const target = requiredEntity(storage, reference.targetEntityId);
    const labelColumn = target.columns.find((candidate) => candidate.canonicalFieldId === reference.fieldId);
    if (!labelColumn) {
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'authorized reference label field has no compiled target column', reference.fieldId);
    }
    return Object.freeze({
        labelAlias: `nsm_table_relation_${String(index)}_label`,
        labelColumn,
        labelId: reference.referenceId,
        recordAlias: `nsm_table_relation_${String(index)}_record`,
        sourceColumn: sourceColumn.physicalName,
        // STOCK-COUNTS. A pinned inventory reference -- a count's location, say --
        // is a text field the storage target lowers to a uuid column, so it joins
        // the target's record id as a uuid; any other text field reads that id as
        // text. Comparing a uuid column with text has no operator (42883).
        sourceIsText: sourceColumn.postgresqlType !== 'uuid',
        storedAlias: `nsm_table_relation_${String(index)}_stored`,
        tableAlias: `table_relation_${String(index)}`,
        target,
        ...ownLabel(storage, reference.own),
    });
}
const ownLabel = (storage, own) => (own ? { own: own.map((plan) => resolveOwnRecords(storage, plan)) } : {});
function listFromSql(entity, sourceAlias, relations, readScope, values) {
    return [
        `FROM north_star_module.${quoted(entity.physicalTableName)} AS ${quoted(sourceAlias)}`,
        ...relations.map((plan) => `LEFT JOIN north_star_module.${quoted(plan.target.physicalTableName)} AS ${quoted(plan.tableAlias)}
           ON ${qualified(plan.tableAlias, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
          AND ${qualified(plan.tableAlias, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
          AND ${qualified(plan.tableAlias, plan.target.recordIdentity.column)}${plan.sourceIsText ? '::text' : ''} = ${qualified(sourceAlias, plan.sourceColumn)}${legalEntityReadScopeJoinConjunction(plan.target, readScope, values, plan.tableAlias)}${(plan.own ?? [])
            .map((own) => `\n          AND ${ownRecordsPredicate(plan.target, own, values, plan.tableAlias)}`)
            .join('')}`),
    ].join('\n');
}
/**
 * SMALL-GAPS-271: rows by the stage or a choice of the record one link names.
 * The linked record is found as its name is: in the companies the list reads,
 * and only when it is the reader's own where they see only those. One that is
 * not found has none of the values, whatever it holds.
 */
function linkedFilterPredicate(storage, source, sourceAlias, filter, authorized, readScope, values) {
    const { alias, column, from } = linkedRecordSql(storage, source, sourceAlias, filter, authorized, readScope, values);
    return `${filter.except ? 'NOT ' : ''}EXISTS (SELECT 1 ${from}
          AND ${qualified(alias, column.physicalName)}::text = ANY(${parameter(values, [...filter.values])}::text[]))`;
}
/** The one record a link of the row names, as this person may read it. */
function linkedRecordSql(storage, source, sourceAlias, read, authorized, readScope, values) {
    const relation = storage?.relations.find((candidate) => candidate.relationId === read.relationId &&
        candidate.sourceEntityId === source.entityId &&
        candidate.targetEntityId === authorized?.targetEntityId);
    const target = storage && relation && requiredEntity(storage, relation.targetEntityId);
    const column = target?.columns.find((candidate) => candidate.canonicalFieldId === read.fieldId);
    if (!storage || !relation || !target || !column)
        throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a condition on a linked record does not match the compiled storage', read.fieldId);
    const alias = 'table_linked_filter';
    const own = (authorized?.own ?? []).map((plan) => `\n          AND ${ownRecordsPredicate(target, resolveOwnRecords(storage, plan), values, alias)}`);
    return {
        alias,
        target,
        column,
        from: `FROM north_star_module.${quoted(target.physicalTableName)} AS ${quoted(alias)}
        WHERE ${qualified(alias, 'tenant_id')} = ${qualified(sourceAlias, 'tenant_id')}
          AND ${qualified(alias, 'environment_id')} = ${qualified(sourceAlias, 'environment_id')}
          AND ${qualified(alias, target.recordIdentity.column)} = ${qualified(sourceAlias, relation.relationColumn.physicalName)}${legalEntityReadScopeJoinConjunction(target, readScope, values, alias)}${own.join('')}`,
    };
}
function listArchivePredicates(entity, sourceAlias, includeArchived) {
    return includeArchived
        ? []
        : [qualified(sourceAlias, entity.archive.archivedAtColumn) + ' IS NULL'];
}
function listSelectList(entity, sourceAlias, selectedColumns, relations, progress = false, figures = [], supply = false) {
    const rawColumns = [
        ...[
            entity.recordIdentity.column,
            entity.optimisticRevision.column,
            entity.archive.archivedAtColumn,
        ].map((column) => `${qualified(sourceAlias, column)} AS ${quoted(column)}`),
        ...entity.columns.map((column) => {
            const reference = qualified(sourceAlias, column.physicalName);
            const text = dateTimeColumnExpression(entity, column.physicalName, reference);
            return text
                ? `${text} AS ${quoted(column.physicalName)}`
                : rawFieldSelection(column, reference);
        }),
    ];
    const displays = selectedColumns.map((column, index) => `${visibleFieldExpression(column, sourceAlias)} AS ${quoted(`nsm_table_display_${String(index)}`)}`);
    const relationValues = relations.flatMap((plan) => [
        `${qualified(plan.tableAlias, plan.target.recordIdentity.column)} AS ${quoted(plan.recordAlias)}`,
        `${relationLabelSql(plan)} AS ${quoted(plan.labelAlias)}`,
        ...(plan.own
            ? [
                `(${qualified(sourceAlias, plan.sourceColumn)} IS NOT NULL) AS ${quoted(plan.storedAlias)}`,
            ]
            : []),
    ]);
    const progressValues = progress
        ? ['ordered', 'done', 'open'].map((figure) => `${qualified(PROGRESS_ALIAS, `${figure}_total`)}::text AS ${quoted(`nsm_table_progress_${figure}`)}`)
        : [];
    const supplyValues = supply
        ? ['covered', 'short'].map((figure) => `${qualified(SUPPLY_ALIAS, `${figure}_total`)}::text AS ${quoted(`nsm_table_supply_${figure}`)}`)
        : [];
    const figureValues = figures.flatMap((figure, index) => [
        `${figure.value}::text AS ${quoted(`nsm_table_figure_${String(index)}`)}`,
        ...(figure.label
            ? [
                `${figure.label} AS ${quoted(`nsm_table_figure_label_${String(index)}`)}`,
            ]
            : []),
    ]);
    return [
        ...rawColumns,
        ...displays,
        ...relationValues,
        ...progressValues,
        ...supplyValues,
        ...figureValues,
    ].join(', ');
}
function listOrderBy(entity, sourceAlias, selectedColumns, relations, list, engine = null) {
    const selectedById = new Map(selectedColumns.map((column) => [column.canonicalFieldId, column]));
    const relationsById = new Map(relations.map((plan) => [plan.labelId, plan]));
    const order = list.query.sort.map((sort) => {
        const column = selectedById.get(sort.fieldId);
        const relation = relationsById.get(sort.fieldId);
        const expression = column
            ? listSortExpression(column, sourceAlias)
            : relation
                ? relationLabelSql(relation)
                : (engine?.value(sort.fieldId)?.sql ?? null);
        if (!expression) {
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'list sort field is not present in the authorized projection', sort.fieldId);
        }
        return {
            sql: expression,
            direction: `${sort.direction === 'descending' ? 'DESC' : 'ASC'} NULLS LAST`,
        };
    });
    order.push({
        sql: qualified(sourceAlias, entity.recordIdentity.column),
        direction: 'ASC',
    });
    return order;
}
/**
 * LIST-SPEED-1: a page of a list that works figures out for its rows. First
 * which records are kept, in their order, with all that rights, filters and
 * search ask of them; then the page is cut and counted from those; and only for
 * its rows the figures are worked out. It is one statement, so the page, its
 * count and its figures are of one moment, and nothing is read twice. A row is
 * found again by the whole key of its table, a named record too: the very rows
 * the first step let through.
 */
function listPageByRowSql(read, page, values) {
    const tables = [
        { entity: read.entity, alias: read.sourceAlias },
        ...read.relations.map((plan) => ({
            entity: plan.target,
            alias: plan.tableAlias,
        })),
    ].map(({ entity, alias }, at) => ({
        table: `north_star_module.${quoted(entity.physicalTableName)} AS ${quoted(alias)}`,
        alias,
        recordId: entity.recordIdentity.column,
        company: legalEntityReadScopeRequirement(entity)?.column,
        keys: entity.primaryKey.columns.map((column, index) => ({
            column,
            sql: qualified(alias, column),
            as: `key_${String(at)}_${String(index)}`,
        })),
    }));
    const keep = (sql, as) => `${sql} AS ${quoted(as)}`;
    const order = read.order.map(({ direction }, index) => ({
        as: `order_${String(index)}`,
        direction,
    }));
    const orderOf = (alias) => order
        .map(({ as, direction }) => `${qualified(alias, as)} ${direction}`)
        .join(', ');
    const limit = `LIMIT ${parameter(values, read.limit)} OFFSET ${parameter(values, read.offset)}`;
    return `WITH ${read.ahead.map((one) => `${one}, `).join('')}list_kept AS MATERIALIZED (
    SELECT ${[
        ...tables.flatMap(({ keys }) => keys.map(({ sql, as }) => keep(sql, as))),
        ...read.order.map(({ sql }, index) => keep(sql, order[index].as)),
        ...read.views.map((where, index) => keep(`(${where})`, `view_${String(index)}`)),
        ...(read.summed ? [keep(read.summed, 'summed')] : []),
        ...read.engine.map(({ sql, as }) => keep(sql, as)),
    ].join(', ')}
      ${read.from}
     WHERE ${read.where}
  ), list_counts AS (
    SELECT ${[
        'count(*)::text AS total_count',
        ...read.views.map((_, index) => `count(*) FILTER (WHERE "view_${String(index)}")::text AS view_count_${String(index)}`),
        ...(read.summed ? ['coalesce(sum("summed"), 0)::text AS list_sum'] : []),
    ].join(', ')} FROM list_kept
  ), list_page AS MATERIALIZED (
    SELECT * FROM list_kept ORDER BY ${orderOf('list_kept')} ${limit}
  )
  SELECT ${page.select}, list_counts.*${read.engine
        .map(({ as }) => `, ${qualified('list_page', as)}`)
        .join('')}
    FROM list_counts LEFT JOIN list_page ON true
    ${tables
        .map(({ table, alias, recordId, company, keys }) => `LEFT JOIN ${byIdSql(table, alias, qualified(alias, recordId), qualified('list_page', keys.find(({ column }) => column === recordId).as), keys
        .filter(({ column }) => column === company)
        .map(({ sql, as }) => ` AND ${sql} = ${qualified('list_page', as)}`)
        .join(''))} ON ${keys.map(({ sql, as }) => `${sql} = ${qualified('list_page', as)}`).join(' AND ')}`)
        .join('\n    ')}
    ${page.figures()}
   ORDER BY ${orderOf('list_page')}`;
}
function listSortExpression(column, tableAlias) {
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
        case 'enumFieldType':
        case 'textFieldType':
            return visibleFieldExpression(column, tableAlias);
        default:
            return qualified(tableAlias, column.physicalName);
    }
}
function toListDto(entity, row, selectedColumns, relations, progress = null, figures = []) {
    const projected = toDto(entity, rawRecord(entity, row), selectedColumns.map((column) => ({ fieldId: column.canonicalFieldId })));
    // The summed figures ride the row's values under their declared ids, as
    // canonical exact decimals the List shows and exports unchanged.
    const base = progress
        ? Object.freeze({
            ...projected,
            values: Object.freeze({
                ...projected.values,
                [progress.outputs.ordered]: canonicalProgressDecimal(row.nsm_table_progress_ordered),
                [progress.outputs.done]: canonicalProgressDecimal(row.nsm_table_progress_done),
                [progress.outputs.open]: canonicalProgressDecimal(row.nsm_table_progress_open),
                // The supply rides beside the progress (SUPPLY-WARNINGS).
                ...(progress.supply
                    ? {
                        [progress.supply.outputs.covered]: canonicalProgressDecimal(row.nsm_table_supply_covered),
                        [progress.supply.outputs.short]: canonicalProgressDecimal(row.nsm_table_supply_short),
                    }
                    : {}),
            }),
        })
        : projected;
    // Each figure rides the row's values under its id: a sum or a total as a
    // canonical exact decimal (unstated reads null), a band as its value, a
    // latest record id as it is -- with that record's label beside it.
    const figured = figures.length > 0
        ? Object.freeze({
            ...base,
            values: Object.freeze({
                ...base.values,
                ...Object.fromEntries(figures.map((figure, index) => {
                    const value = row[`nsm_table_figure_${String(index)}`];
                    return [
                        figure.figureId,
                        value === null || value === undefined
                            ? null
                            : figure.kind === 'number'
                                ? canonicalProgressDecimal(value)
                                : nullableDisplayValue(value),
                    ];
                })),
            }),
        })
        : base;
    const displayValues = Object.freeze(Object.fromEntries([
        ...selectedColumns.map((column, index) => {
            // Record-zone display, rendered from the capture: no process or
            // session zone reaches a list cell or an export.
            const dateTime = dateTimeCheck(entity, column.canonicalFieldId);
            const saved = dateTime ? readDateTime(dateTime, row) : null;
            return [
                column.canonicalFieldId,
                dateTime
                    ? saved && formatRecordZone(saved)
                    : nullableDisplayValue(row[`nsm_table_display_${String(index)}`]),
            ];
        }),
        ...figures.flatMap((figure, index) => figure.label
            ? [
                [
                    figure.figureId,
                    nullableDisplayValue(row[`nsm_table_figure_label_${String(index)}`]),
                ],
            ]
            : []),
    ]));
    const relationLabels = Object.freeze(Object.fromEntries(relations.map((plan) => [
        plan.labelId,
        Object.freeze({
            // READ-SCOPE-1: there is a link, and it leads to a record that is
            // not the person's own. Neither its name nor its ID is told.
            label: plan.own &&
                row[plan.storedAlias] === true &&
                row[plan.recordAlias] === null
                ? NOT_VISIBLE_TO_YOU
                : nullableDisplayValue(row[plan.labelAlias]),
            recordId: nullableUuid(row[plan.recordAlias]),
        }),
    ])));
    return Object.freeze({ ...figured, displayValues, relationLabels });
}
/** NUMBER-OWN-1: a linked record without the number its type is called by goes
 * by the name it had, as on its own page. */
function withNameColumn(catalog, plan) {
    const called = calledByNumber(catalog, plan.target.entityId);
    const nameColumn = called?.numberFieldId === plan.labelColumn.canonicalFieldId
        ? plan.target.columns.find((column) => column.canonicalFieldId === called.nameFieldId)
        : undefined;
    return nameColumn ? Object.freeze({ ...plan, nameColumn }) : plan;
}
function relationLabelSql(plan) {
    const label = visibleFieldExpression(plan.labelColumn, plan.tableAlias);
    return plan.nameColumn
        ? `coalesce(nullif(btrim(${label}), ''), ${visibleFieldExpression(plan.nameColumn, plan.tableAlias)})`
        : label;
}
function visibleFieldExpression(column, tableAlias) {
    const value = qualified(tableAlias, column.physicalName);
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
            return `CASE WHEN ${value} IS NULL THEN NULL WHEN ${value} THEN 'Yes' ELSE 'No' END`;
        case 'enumFieldType':
            return `initcap(replace(regexp_replace(${value}::text, '^.*[.:]', ''), '_', ' '))`;
        case 'dateFieldType':
            return civilDateSql(value);
        default:
            return `${value}::text`;
    }
}
function foldedVisibleFieldExpression(entity, column, tableAlias) {
    if (hasAddress(entity, column.canonicalFieldId)) {
        const parts = addressColumns(entity, column.canonicalFieldId);
        const text = [
            parts.text,
            parts.line1,
            parts.line2,
            parts.line3,
            parts.line4,
            parts.city,
            parts.region,
            parts.postalCode,
            parts.country,
        ];
        return `north_star_module.${unicodeCaseFoldFunctionName}(concat_ws(' ', ${text.map((name) => qualified(tableAlias, name)).join(', ')}))`;
    }
    if (column.fieldContract.fieldKind === 'textFieldType' &&
        (entity.foldedColumns ?? []).some((candidate) => candidate.canonicalFieldId === column.canonicalFieldId)) {
        return foldedColumnSql(entity, column, tableAlias);
    }
    // LIST-SPEED-1: in a text of plain letters, one byte each, folding is lower
    // case and nothing else. The fold for every alphabet is a hundred times the
    // work, and this is asked of every record a search goes through. The answer
    // is in the language of the database again: under "C" a letter outside a to z
    // is no letter, and a search by its beginning would throw it away.
    const text = visibleFieldExpression(column, tableAlias);
    return `(CASE WHEN octet_length(${text}) = char_length(${text}) THEN lower(${text} COLLATE "C") COLLATE "default" ELSE north_star_module.${unicodeCaseFoldFunctionName}(${text}) END)`;
}
function nullableDisplayValue(value) {
    if (value === null || value === undefined)
        return null;
    if (typeof value !== 'string') {
        throw failure('MODULE_LIST_RESULT_INVALID', 'formatted list value is not text');
    }
    return value;
}
function nullableUuid(value) {
    return value === null || value === undefined
        ? null
        : requiredUuid(value, 'relation recordId');
}
async function matchRecords(client, entity, definition, text, matchMode, includeArchived, limit, filterPlans, readScope) {
    const selected = new Set(definition.selections.map((item) => item.fieldId));
    const columns = entity.columns.filter((column) => selected.has(column.canonicalFieldId) &&
        column.searchMapping === 'normalizedTextIndex');
    if (columns.length === 0) {
        throw failure('MODULE_SEARCH_CAPABILITY_UNAVAILABLE', `registered search query ${definition.queryId} has no usable lowered search column`, definition.queryId);
    }
    const match = buildFoldedMatchPredicate(entity, columns, text, matchMode);
    const values = [...match.values];
    const predicates = archivePredicate(entity, includeArchived);
    appendLegalEntityReadScopePredicate(entity, readScope, values, predicates);
    predicates.push(match.sql);
    appendQueryFilterPredicates(entity, filterPlans, values, predicates);
    const rows = await client.query(selectSql(entity, predicates, `ORDER BY ${quoted(entity.recordIdentity.column)} LIMIT ${parameter(values, limit)}`), values);
    return rows.rows.map((row) => rawRecord(entity, row));
}
async function matchResolveRecords(client, entity, definition, text, includeArchived, limit, filterPlans, readScope) {
    const keys = definition.resolveMatchKeys ?? [];
    if (keys.length === 0) {
        throw failure('MODULE_RESOLVE_MATCH_AUTHORITY_REQUIRED', `resolve query ${definition.queryId} has no declared match authority`);
    }
    const columnsById = new Map(entity.columns.map((column) => [column.canonicalFieldId, column]));
    const columnsFor = (authority) => keys
        .filter((key) => key.authority === authority)
        .map((key) => {
        const column = columnsById.get(key.fieldId);
        if (!column ||
            !/^(?:text|character varying|varchar)/.test(column.postgresqlType)) {
            throw failure('MODULE_RESOLVE_MATCH_KEY_UNSUPPORTED', `resolve match key ${key.matchKeyId} has no supported text storage column`);
        }
        return column;
    });
    const identifierMatches = await exactFoldedMatches(client, entity, columnsFor('identifier'), text, includeArchived, limit, filterPlans, readScope);
    const advisoryMatches = await exactFoldedMatches(client, entity, columnsFor('advisory'), text, includeArchived, limit, filterPlans, readScope);
    const recordsById = new Map();
    for (const record of [...identifierMatches, ...advisoryMatches]) {
        recordsById.set(record.recordId, record);
    }
    // MERGE-RECORDS-1: a code or name that only a merged duplicate had names the
    // record that stayed, never the archived one.
    if (recordsById.size === 0 && !includeArchived) {
        const merged = await mergedRecords(client, entity);
        if (merged.size > 0) {
            const lead = async (authority) => {
                const found = new Map();
                for (const old of await exactFoldedMatches(client, entity, columnsFor(authority), text, true, merged.size + limit, filterPlans, readScope)) {
                    const target = merged.get(old.recordId);
                    const kept = target === undefined
                        ? null
                        : await loadScopedRawRecord(client, entity, target, false, filterPlans, readScope);
                    if (kept)
                        found.set(kept.recordId, kept);
                }
                return [...found.values()];
            };
            const byCode = await lead('identifier');
            const byName = await lead('advisory');
            for (const record of [...byCode, ...byName])
                recordsById.set(record.recordId, record);
            return {
                advisoryMatchCount: byName.length,
                identifierMatchCount: byCode.length,
                records: [...recordsById.values()].slice(0, limit),
            };
        }
    }
    return {
        advisoryMatchCount: advisoryMatches.length,
        identifierMatchCount: identifierMatches.length,
        records: [...recordsById.values()]
            .sort((left, right) => left.recordId < right.recordId
            ? -1
            : left.recordId > right.recordId
                ? 1
                : 0)
            .slice(0, limit),
    };
}
/**
 * NUMBER-OWN-1: a release is verified before it goes live, and the folded copy
 * of a text field it adds is built only while it goes live. Until then the
 * verifier compares the fold itself, the function that copy is generated by,
 * so a name key on an added field is still proved to find its record. With
 * every copy built, as in every release that serves, nothing changes.
 */
async function withoutUnbuiltFolds(client, storage, entityId) {
    const entity = requiredEntity(storage, entityId);
    const folds = (entity.foldedColumns ?? []).map((c) => c.physicalName);
    const { rows } = await client.query(`SELECT count(*)::int AS built
       FROM pg_catalog.pg_attribute a
       JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'north_star_module' AND c.relname = $1
        AND a.attname = ANY($2::text[]) AND NOT a.attisdropped`, [entity.physicalTableName, folds]);
    if (rows[0].built === folds.length)
        return storage;
    const { foldedColumns: _unbuilt, ...bare } = entity;
    void _unbuilt;
    return {
        ...storage,
        entities: storage.entities.map((one) => one === entity ? bare : one),
    };
}
async function exactFoldedMatches(client, entity, columns, text, includeArchived, limit, filterPlans, readScope) {
    if (columns.length === 0)
        return [];
    const match = buildFoldedMatchPredicate(entity, columns, text, 'exact');
    const values = [...match.values];
    const predicates = archivePredicate(entity, includeArchived);
    appendLegalEntityReadScopePredicate(entity, readScope, values, predicates);
    predicates.push(match.sql);
    appendQueryFilterPredicates(entity, filterPlans, values, predicates);
    const rows = await client.query(selectSql(entity, predicates, `ORDER BY ${quoted(entity.recordIdentity.column)} LIMIT ${parameter(values, limit)}`), values);
    return rows.rows.map((row) => rawRecord(entity, row));
}
export function buildFoldedMatchPredicate(entity, columns, text, mode) {
    if (columns.length === 0) {
        throw failure('MODULE_FOLDED_MATCH_COLUMNS_REQUIRED', 'folded matching requires at least one declared column');
    }
    return buildFoldedExpressionMatchPredicate(columns.map((column) => foldedColumnSql(entity, column)), text, mode);
}
function buildFoldedExpressionMatchPredicate(foldedExpressions, text, mode, parameterOffset = 0) {
    if (foldedExpressions.length === 0) {
        throw failure('MODULE_FOLDED_MATCH_COLUMNS_REQUIRED', 'folded matching requires at least one declared expression');
    }
    const values = [];
    const appendParameter = (value) => {
        values.push(value);
        return `$${String(parameterOffset + values.length)}`;
    };
    const textParameter = appendParameter(text);
    const foldedParameter = `north_star_module.${unicodeCaseFoldFunctionName}(${textParameter}::text)`;
    const escapedSubstringParameter = `replace(replace(replace(${foldedParameter}, '!', '!!'), '%', '!%'), '_', '!_')`;
    const upperBound = mode === 'prefix' ? foldedPrefixUpperBound(text) : undefined;
    const upperParameter = upperBound === null || upperBound === undefined
        ? null
        : appendParameter(upperBound);
    const terms = foldedExpressions.map((foldedColumn) => {
        switch (mode) {
            case 'exact':
                return `${foldedColumn} = ${foldedParameter}`;
            case 'substring':
                return `${foldedColumn} LIKE ('%' || ${escapedSubstringParameter} || '%') ESCAPE '!'`;
            case 'prefix':
                return upperParameter === null
                    ? `${foldedColumn} COLLATE "C" >= ${foldedParameter} COLLATE "C"`
                    : `(${foldedColumn} COLLATE "C" >= ${foldedParameter} COLLATE "C" AND ${foldedColumn} COLLATE "C" < ${upperParameter}::text COLLATE "C")`;
        }
    });
    return Object.freeze({
        sql: `(${terms.join(' OR ')})`,
        values: Object.freeze(values),
    });
}
/** Returns the exclusive C-collation bound for a folded literal prefix. */
export function foldedPrefixUpperBound(value) {
    const codePoints = Array.from(unicodeCaseFold(value), (character) => {
        const codePoint = character.codePointAt(0);
        if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
            throw failure('MODULE_INPUT_MALFORMED', 'text must contain only Unicode scalar values');
        }
        return codePoint;
    });
    for (let index = codePoints.length - 1; index >= 0; index -= 1) {
        const codePoint = codePoints[index];
        if (codePoint === 0x10ffff)
            continue;
        const successor = codePoint + 1 >= 0xd800 && codePoint + 1 <= 0xdfff
            ? 0xe000
            : codePoint + 1;
        return String.fromCodePoint(...codePoints.slice(0, index), successor);
    }
    return null;
}
function foldedColumnSql(entity, column, tableAlias) {
    const foldedColumn = (entity.foldedColumns ?? []).find((candidate) => candidate.canonicalFieldId === column.canonicalFieldId);
    if (foldedColumn) {
        if (foldedColumn.collation !== 'C' ||
            foldedColumn.foldFunction !==
                'north_star_module.nsm_unicode_case_fold_v1' ||
            foldedColumn.sourceColumn !== column.physicalName ||
            foldedColumn.stored !== true) {
            throw failure('MODULE_FOLDED_COLUMN_CONTRACT_INVALID', `stored folded column contract is invalid for ${column.canonicalFieldId}`, column.canonicalFieldId);
        }
        return tableAlias
            ? qualified(tableAlias, foldedColumn.physicalName)
            : quoted(foldedColumn.physicalName);
    }
    if (!Object.hasOwn(entity, 'foldedColumns')) {
        const source = tableAlias
            ? qualified(tableAlias, column.physicalName)
            : quoted(column.physicalName);
        return `north_star_module.${unicodeCaseFoldFunctionName}(${source}::text)`;
    }
    throw failure('MODULE_FOLDED_COLUMN_CONTRACT_MISSING', `stored folded column is missing for ${column.canonicalFieldId}`, column.canonicalFieldId);
}
export function buildQueryFilterPredicate(entity, plans, tableAlias, parameterValues = Object.freeze({})) {
    const values = [];
    const terms = plans.map((plan) => renderQueryFilterPlan(entity, plan, values, tableAlias, parameterValues));
    return Object.freeze({
        sql: terms.length === 0 ? 'TRUE' : `(${terms.join(' AND ')})`,
        values: Object.freeze(values),
    });
}
function appendQueryFilterPredicates(entity, plans, values, predicates, tableAlias, parameterValues = Object.freeze({})) {
    for (const plan of plans) {
        predicates.push(plan.kind === 'ownRecordsPlan'
            ? ownRecordsPredicate(entity, plan, values, tableAlias)
            : renderQueryFilterPlan(entity, plan, values, tableAlias, parameterValues));
    }
}
const UUID_TEXT = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
/**
 * READ-SCOPE-1: whether one record meets the condition every read of its type
 * is put under. One ID can stand in two companies: then both must be theirs.
 */
async function isOwnRecord(client, storage, recordId, plans) {
    if (!UUID_TEXT.test(recordId))
        return false;
    const entity = requiredEntity(storage, plans[0].entityId);
    const values = [recordId.toLowerCase()];
    const own = [];
    appendQueryFilterPredicates(entity, plans.map((plan) => resolveOwnRecords(storage, plan)), values, own);
    const { rows } = await client.query(`SELECT bool_and((${own.join(' AND ')}) IS TRUE) AS own
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(entity.recordIdentity.column)} = $1::uuid`, values);
    return rows[0]?.own === true;
}
const isResolvedOwn = (plan) => 'personColumn' in plan;
/** The plan on the pinned storage; one it cannot be put to is refused. */
function resolveOwnRecords(storage, plan) {
    const parentLink = plan.parentRelationId === undefined
        ? undefined
        : storage.relations.find((relation) => relation.relationId === plan.parentRelationId &&
            relation.sourceEntityId === plan.entityId);
    const owner = plan.parentRelationId === undefined
        ? plan.entityId
        : parentLink?.targetEntityId;
    const person = storage.relations.find((relation) => relation.relationId === plan.relationId &&
        relation.sourceEntityId === owner);
    if (!person ||
        person.targetEntityId !== storage.accountLinkTarget?.entityId ||
        (plan.parentRelationId !== undefined && !parentLink))
        throw failure('MODULE_QUERY_FILTER_PLAN_INVALID', 'own records name a link this release does not store', plan.relationId);
    const parent = parentLink && requiredEntity(storage, owner);
    return Object.freeze({
        ...plan,
        personColumn: person.relationColumn.physicalName,
        personEntityId: person.targetEntityId,
        ...(parent && {
            parent: Object.freeze({
                table: parent.physicalTableName,
                column: parentLink.relationColumn.physicalName,
                identity: parent.recordIdentity.column,
            }),
        }),
    });
}
/**
 * READ-SCOPE-1: the record, or the record a line belongs to, names the person
 * the signed-in account is linked to. Resolved in the statement itself, from
 * the verified principal; a person linked to nobody meets it nowhere (NULL).
 */
function ownRecordsPredicate(entity, plan, values, tableAlias) {
    if (!isResolvedOwn(plan) || plan.entityId !== entity.entityId)
        throw failure('MODULE_QUERY_FILTER_PLAN_INVALID', 'own records were not put to this record type', entity.entityId);
    // Nothing in it reads the outer row but this one column, so it holds in a
    // statement that gives the table a name of its own and in one that does not.
    const at = (column) => tableAlias ? qualified(tableAlias, column) : quoted(column);
    const person = `(SELECT linked.record_id FROM north_star_internal.staff_linked_record_read() AS linked
          WHERE linked.entity_id = ${parameter(values, plan.personEntityId)})`;
    // Unknown is not met, in a WHERE and in a join; no `IS TRUE`, which would
    // keep the link's index from being used.
    if (!plan.parent)
        return `${at(plan.personColumn)} = ${person}`;
    const owner = 'own_record';
    return `${at(plan.parent.column)} IN (SELECT ${qualified(owner, plan.parent.identity)}
         FROM north_star_module.${quoted(plan.parent.table)} AS ${quoted(owner)}
        WHERE ${qualified(owner, 'tenant_id')} = north_star_internal.trusted_tenant_id()
          AND ${qualified(owner, 'environment_id')} = north_star_internal.trusted_environment_id()
          AND ${qualified(owner, plan.personColumn)} = ${person})`;
}
/** FIRST-PAGE-1: the same condition for a read beside this one, by a type's
 * plan as the gateway gives it. */
export const ownRecordsCondition = (storage, plan, values, tableAlias) => ownRecordsPredicate(requiredEntity(storage, plan.entityId), resolveOwnRecords(storage, plan), values, tableAlias);
function renderQueryFilterPlan(entity, plan, values, tableAlias, parameterValues = Object.freeze({})) {
    if (plan.kind !== 'predicateLoweringPlan' ||
        (plan.schemaVersion !== PREDICATE_LOWERING_PLAN_VERSION &&
            plan.schemaVersion !== PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION) ||
        plan.positionProfileVersion !== PREDICATE_POSITION_PROFILE_VERSION) {
        throw failure('MODULE_QUERY_FILTER_PLAN_INVALID', 'query filter plan identity is invalid');
    }
    return renderQueryFilterNode(entity, plan.root, values, tableAlias, parameterValues);
}
function renderQueryFilterNode(entity, node, values, tableAlias, parameterValues = Object.freeze({})) {
    switch (node.kind) {
        case 'booleanPredicate':
            return node.value ? 'TRUE' : 'FALSE';
        case 'notPredicate':
            return `(NOT ${renderQueryFilterNode(entity, node.term, values, tableAlias, parameterValues)})`;
        case 'allPredicate':
        case 'anyPredicate': {
            if (node.terms.length === 0) {
                return node.kind === 'allPredicate' ? 'TRUE' : 'FALSE';
            }
            const joiner = node.kind === 'allPredicate' ? ' AND ' : ' OR ';
            return `(${node.terms
                .map((term) => renderQueryFilterNode(entity, term, values, tableAlias, parameterValues))
                .join(joiner)})`;
        }
        case 'fieldComparisonPredicate': {
            const column = entity.columns.find((candidate) => candidate.canonicalFieldId === node.fieldId);
            const parameterReference = node.value.kind === 'queryParameterReference' ? node.value : null;
            const scalarValue = parameterReference
                ? null
                : node.value;
            const sourceFieldType = 'sourceFieldType' in node ? node.sourceFieldType : null;
            if (!column ||
                (sourceFieldType !== null &&
                    !fieldTypeMatchesPhysicalContract(sourceFieldType, column.fieldContract)) ||
                (scalarValue !== null &&
                    !scalarMatchesField(scalarValue, column.fieldContract))) {
                throw failure('MODULE_QUERY_FILTER_PLAN_INVALID', 'query filter comparison does not match a compiled field', node.fieldId);
            }
            const expectedMode = column.fieldContract.fieldKind === 'textFieldType' &&
                column.collation === 'unicodeCaseInsensitive'
                ? 'unicodeCaseFold'
                : 'binary';
            if (node.comparisonMode !== expectedMode) {
                throw failure('MODULE_QUERY_FILTER_PLAN_INVALID', 'query filter comparison mode does not match the field contract', node.fieldId);
            }
            const indexedFolded = node.loweringRowId ===
                'northstar.predicate-lowering/folded-equality-v1';
            const parameterizedComparison = node.loweringRowId ===
                'northstar.predicate-lowering/parameterized-comparison-v1';
            const remainingComparison = node.loweringRowId ===
                'northstar.predicate-lowering/tenant-scan-comparison-v1';
            if ((indexedFolded !==
                (node.operator === 'equals' &&
                    node.comparisonMode === 'unicodeCaseFold' &&
                    hasQueryFoldedIndex(entity, column)) &&
                !parameterizedComparison) ||
                (!indexedFolded && !parameterizedComparison && !remainingComparison) ||
                (parameterizedComparison &&
                    !parameterReference &&
                    node.operator !== 'greaterThanOrEqual' &&
                    node.operator !== 'lessThanOrEqual') ||
                node.costClass !==
                    (indexedFolded ? 'indexedFoldedEquality' : 'tenantBoundedScan')) {
                throw failure('MODULE_QUERY_FILTER_PLAN_INVALID', 'query filter lowering row does not match physical access', node.fieldId);
            }
            const left = node.comparisonMode === 'unicodeCaseFold'
                ? foldedComparisonExpression(entity, column, tableAlias)
                : tableAlias
                    ? qualified(tableAlias, column.physicalName)
                    : quoted(column.physicalName);
            if (parameterReference &&
                !Object.hasOwn(parameterValues, parameterReference.parameterId)) {
                throw failure('MODULE_QUERY_PARAMETER_MISSING', 'query parameter value was not bound before provider execution', parameterReference.parameterId);
            }
            const comparisonValue = parameterReference
                ? parameterValues[parameterReference.parameterId]
                : scalarDatabaseValue(scalarValue);
            const valueParameter = parameter(values, comparisonValue);
            const right = node.comparisonMode === 'unicodeCaseFold'
                ? `north_star_module.${unicodeCaseFoldFunctionName}(${valueParameter}::text) COLLATE "C"`
                : valueParameter;
            const operator = {
                equals: '=',
                greaterThan: '>',
                greaterThanOrEqual: '>=',
                lessThan: '<',
                lessThanOrEqual: '<=',
                notEquals: '<>',
            }[node.operator];
            return `(${left} IS NOT NULL AND ${left} ${operator} ${right})`;
        }
    }
}
function foldedComparisonExpression(entity, column, tableAlias) {
    const folded = entity.foldedColumns.find((candidate) => candidate.canonicalFieldId === column.canonicalFieldId);
    if (folded) {
        return `${tableAlias
            ? qualified(tableAlias, folded.physicalName)
            : quoted(folded.physicalName)} COLLATE "C"`;
    }
    const value = tableAlias
        ? qualified(tableAlias, column.physicalName)
        : quoted(column.physicalName);
    return `north_star_module.${unicodeCaseFoldFunctionName}(${value}::text) COLLATE "C"`;
}
function hasQueryFoldedIndex(entity, column) {
    const folded = entity.foldedColumns.find((candidate) => candidate.canonicalFieldId === column.canonicalFieldId);
    return (folded !== undefined &&
        entity.indexes.some((index) => (index.indexKind === 'foldedAccess' &&
            index.columnNames.includes(folded.physicalName)) ||
            (index.indexKind === 'caseInsensitiveUnique' &&
                index.columnNames.includes(column.physicalName))));
}
function scalarMatchesField(scalar, field) {
    const expected = {
        booleanFieldType: 'booleanValue',
        dateFieldType: 'dateValue',
        dateTimeFieldType: 'dateTimeValue',
        enumFieldType: 'textValue',
        exactDecimalFieldType: 'exactDecimalValue',
        integerFieldType: 'integerValue',
        moneyFieldType: 'moneyValue',
        quantityFieldType: 'quantityValue',
        textFieldType: 'textValue',
        timeFieldType: 'timeValue',
    };
    return scalar.kind === expected[field.fieldKind];
}
function fieldTypeMatchesPhysicalContract(type, field) {
    if (!isRecord(type) || type.kind !== field.fieldKind)
        return false;
    switch (field.fieldKind) {
        case 'textFieldType':
            return type.maximumLength === field.bounds.maximumLength;
        case 'enumFieldType': {
            if (!Array.isArray(type.options))
                return false;
            const optionIds = type.options
                .map((option) => (isRecord(option) ? option.optionId : null))
                .filter((optionId) => typeof optionId === 'string')
                .sort();
            return (optionIds.length === type.options.length &&
                optionIds.join('\0') === field.enumOptionIds.join('\0'));
        }
        case 'exactDecimalFieldType':
        case 'moneyFieldType':
        case 'quantityFieldType':
            return (type.precision === field.bounds.precision &&
                type.scale === field.bounds.scale);
        case 'dateFieldType':
            return field.temporal.timezoneSemantics === 'calendarDate';
        case 'timeFieldType':
            return (type.precision === field.temporal.precision &&
                field.temporal.timezoneSemantics === 'localWallTime');
        case 'dateTimeFieldType':
            return (type.precision === field.temporal.precision &&
                type.timezoneSemantics === field.temporal.timezoneSemantics);
        case 'booleanFieldType':
        case 'integerFieldType':
            return true;
    }
}
function scalarDatabaseValue(scalar) {
    switch (scalar.kind) {
        case 'booleanValue':
            return scalar.value;
        case 'dateTimeValue':
        case 'dateValue':
        case 'exactDecimalValue':
        case 'integerValue':
        case 'moneyValue':
        case 'quantityValue':
        case 'textValue':
        case 'timeValue':
            return scalar.value;
    }
}
/** FACTS-OF-DATES-1: whether each of these links of a record is filled in. */
async function linkAnswers(client, storage, entity, recordId, relationIds) {
    if (!relationIds.length)
        return {};
    const plans = relationTargetPlans(storage, entity, relationIds);
    const values = [];
    const predicates = archivePredicate(entity, false);
    predicates.push(`${quoted(entity.recordIdentity.column)} = ${parameter(values, recordId)}`);
    const { rows } = await withModuleRuntimeRole(client, () => client.query(selectSql(entity, predicates, 'LIMIT 1', plans.map(({ column }) => column)), values));
    return Object.fromEntries(plans.map(({ relationId, column }) => [
        relationId,
        (rows[0]?.[column] ?? null) !== null,
    ]));
}
async function loadRawRecord(client, entity, recordId, includeArchived, filterPlans, lock = false, editCompany) {
    const values = [];
    const predicates = archivePredicate(entity, includeArchived);
    predicates.push(`${quoted(entity.recordIdentity.column)} = ${parameter(values, recordId)}`);
    const scope = approvalCompanyPredicate(entity, editCompany, values);
    if (scope)
        predicates.push(scope.slice(5));
    appendQueryFilterPredicates(entity, filterPlans, values, predicates);
    const result = await client.query(selectSql(entity, predicates, lock ? 'LIMIT 1 FOR UPDATE' : 'LIMIT 1'), values);
    return result.rows[0] ? rawRecord(entity, result.rows[0]) : null;
}
async function loadScopedRawRecord(client, entity, recordId, includeArchived, filterPlans, readScope, relationTargets = [], rollups = []) {
    const values = [];
    const predicates = archivePredicate(entity, includeArchived);
    appendLegalEntityReadScopePredicate(entity, readScope, values, predicates);
    predicates.push(`${quoted(entity.recordIdentity.column)} = ${parameter(values, recordId)}`);
    appendQueryFilterPredicates(entity, filterPlans, values, predicates);
    // ADR-0094: each total is computed in the same statement as its record,
    // so both read one snapshot.
    const expressions = rollups.map((plan, index) => rollupExpression(entity, plan, index, readScope, values));
    const result = await client.query(selectSql(entity, predicates, 'LIMIT 1', relationTargets.map((target) => target.column), expressions), values);
    const row = result.rows[0];
    if (!row)
        return null;
    // TIME-TOTALS-1: clocked-time totals are read after the record, in the
    // same transaction, under the runtime login.
    const timeValues = rollups.some((plan) => timeTotalPlan(plan))
        ? await resolveTimeTotals(client, rollups, row)
        : undefined;
    const madeValues = rollups.some((plan) => plan.made)
        ? await resolveMadeTotals(client, rollups, row)
        : undefined;
    const bookedValues = rollups.some((plan) => plan.booked)
        ? await resolveBookedTimes(client, rollups, row)
        : undefined;
    const record = withRollupValues(rawRecord(entity, row), rollups, row, timeValues, madeValues, bookedValues);
    // The stated targets are read in the same statement as the record itself.
    return relationTargets.length
        ? Object.freeze({
            ...record,
            relationTargets: Object.freeze(Object.fromEntries(relationTargets.map((target) => [
                target.relationId,
                nullableUuid(row[target.column]),
            ]))),
        })
        : record;
}
/**
 * The relations a get is asked to state (`relationTargets`), resolved against
 * the PINNED COMPILED storage, never against caller input: each must be a
 * relation whose source is the queried entity, and it reads that relation's
 * own compiled column. Anything else is refused by name rather than read, as
 * list progress fails closed. The gateway has already ruled the shape.
 */
export function relationTargetPlans(storage, entity, requested) {
    if (requested === undefined)
        return [];
    if (!Array.isArray(requested) || requested.length === 0)
        throw failure('MODULE_RELATION_TARGET_INVALID', 'relation targets must name at least one relation');
    return Object.freeze(requested.map((relationId) => {
        const relation = storage.relations.find((candidate) => candidate.relationId === relationId &&
            candidate.sourceEntityId === entity.entityId);
        if (!relation)
            throw failure('MODULE_RELATION_TARGET_INVALID', 'a relation target must be a compiled relation of the queried entity', typeof relationId === 'string' ? relationId : null);
        return Object.freeze({
            column: relation.relationColumn.physicalName,
            relationId: relation.relationId,
            targetEntityId: relation.targetEntityId,
        });
    }));
}
/** A get's stated relation targets: the stored target id, never a label. */
function withRelationTargets(dto, record, targets, 
/** READ-SCOPE-1: links to a record that is not the person's own. */
others = new Set()) {
    if (!targets.length)
        return dto;
    return Object.freeze({
        ...dto,
        relationLabels: Object.freeze(Object.fromEntries(targets.map((target) => [
            target.relationId,
            Object.freeze({
                ...(others.has(target.relationId)
                    ? { label: NOT_VISIBLE_TO_YOU, recordId: null }
                    : {
                        label: null,
                        recordId: record.relationTargets?.[target.relationId] ?? null,
                    }),
            }),
        ]))),
    });
}
function selectSql(entity, predicates, suffix, extraColumns = [], 
// ADR-0094: computed columns (a get's on-read totals). They read the
// record through ROLLUP_RECORD_ALIAS; without them the statement is
// unchanged.
extraExpressions = [], from = `north_star_module.${quoted(entity.physicalTableName)}`) {
    const names = new Set([
        entity.recordIdentity.column,
        entity.optimisticRevision.column,
        entity.archive.archivedAtColumn,
    ]);
    const columns = [...names].map(quoted);
    for (const column of entity.columns) {
        names.add(column.physicalName);
        const text = dateTimeColumnExpression(entity, column.physicalName, quoted(column.physicalName));
        columns.push(text
            ? `${text} AS ${quoted(column.physicalName)}`
            : column.fieldContract.fieldKind === 'dateFieldType'
                ? rawFieldSelection(column, quoted(column.physicalName))
                : quoted(column.physicalName));
    }
    for (const column of extraColumns) {
        if (names.has(column))
            continue;
        names.add(column);
        columns.push(quoted(column));
    }
    columns.push(...extraExpressions);
    return `SELECT ${columns.join(', ')}
            FROM ${from}${extraExpressions.length
        ? ` AS ${quoted(ROLLUP_RECORD_ALIAS)}`
        : ''}
           WHERE ${predicates.length > 0 ? predicates.join(' AND ') : 'true'}
           ${suffix}`;
}
const ROLLUP_RECORD_ALIAS = 'rollup_record';
/** The physical column holding one field's comparable value. */
function aggregateColumn(entity, fieldId) {
    const dateTime = dateTimeCheck(entity, fieldId);
    if (dateTime)
        return dateTime.columns.instant;
    return (entity.columns.find((column) => column.canonicalFieldId === fieldId)
        ?.physicalName ?? null);
}
/**
 * One aggregate resolved against the PINNED storage: its children are the
 * lines of a parent-scoped relation of the record, or (G13) the records of a
 * declared link that point at it. Anything else is refused by name rather
 * than read.
 */
function resolveAggregatePlan(storage, entity, spec, releaseId, 
/** MADE-PLAN-1: a get alone reads what a button made. */
view) {
    const malformed = () => failure('MODULE_QUERY_CONTRACT_INVALID', 'a total must read stored fields of the lines of a parent-scoped relation or of the records of a link', spec.fieldId);
    if (spec.source === 'made') {
        if (!spec.made ||
            !view ||
            (spec.operator !== 'sum' && spec.operator !== 'count') ||
            spec.aggregandTotal ||
            spec.filter ||
            spec.window)
            throw malformed();
        const lines = requiredEntity(storage, spec.lineEntityId);
        const plan = madeTotalPlan(storage, entity, lines, spec.made, spec, view);
        if (!plan)
            throw malformed();
        return Object.freeze({
            fieldId: spec.fieldId,
            lines,
            parentColumn: entity.recordIdentity.column,
            aggregandColumn: null,
            made: plan,
            operator: spec.operator,
            precision: spec.precision,
            scale: spec.scale,
        });
    }
    // FACTS-OF-DATES-1: only a get reads the time of a booking, too.
    if (spec.source === 'booking') {
        if (releaseId === undefined ||
            spec.timePermissionId === undefined ||
            spec.booked === undefined ||
            spec.lineEntityId !== entity.entityId ||
            spec.operator !== 'sum' ||
            spec.aggregandFieldId !== undefined ||
            spec.aggregandTotal ||
            spec.filter ||
            spec.window)
            throw malformed();
        return Object.freeze({
            fieldId: spec.fieldId,
            lines: entity,
            parentColumn: entity.recordIdentity.column,
            aggregandColumn: null,
            booked: Object.freeze({
                slotId: spec.relationId,
                count: spec.booked,
                permissionId: spec.timePermissionId,
                entityId: entity.entityId,
            }),
            operator: spec.operator,
            precision: spec.precision,
            scale: spec.scale,
        });
    }
    // TIME-TOTALS-1: the record's own clocked time. Only a get reads it (the
    // compiler refuses it in a rule), with the release that pins its
    // permission; it reads no field, condition, window or inner total.
    if (spec.source === 'timeEntries') {
        if (releaseId === undefined ||
            spec.timePermissionId === undefined ||
            spec.lineEntityId !== entity.entityId ||
            (spec.operator !== 'sum' && spec.operator !== 'count') ||
            spec.aggregandFieldId !== undefined ||
            spec.aggregandTotal ||
            spec.filter ||
            spec.window)
            throw malformed();
        return Object.freeze({
            fieldId: spec.fieldId,
            lines: entity,
            parentColumn: entity.recordIdentity.column,
            aggregandColumn: null,
            time: Object.freeze({
                releaseId,
                permissionId: spec.timePermissionId,
                entityId: entity.entityId,
            }),
            operator: spec.operator,
            precision: spec.precision,
            scale: spec.scale,
        });
    }
    const relation = storage.relations.find((candidate) => candidate.relationId === spec.relationId &&
        candidate.sourceEntityId === spec.lineEntityId &&
        candidate.targetEntityId === entity.entityId &&
        candidate.ownership ===
            (spec.source === 'link' ? 'reference' : 'parentScopedChild'));
    const lines = relation && requiredEntity(storage, spec.lineEntityId);
    if (!relation || !lines)
        throw malformed();
    // ROLLUPS-S1: a total of totals reads the records of a link, and the
    // inner total (never itself nested) is resolved against the child type.
    // LINE-HOST-1: clocked time is the one total a line has, so it alone is
    // added over the record's own lines too.
    if (spec.aggregandTotal &&
        ((spec.source !== 'link' && spec.aggregandTotal.source !== 'timeEntries') ||
            spec.operator === 'count' ||
            spec.aggregandFieldId !== undefined ||
            spec.aggregandTotal.aggregandTotal))
        throw malformed();
    const aggregandTotal = spec.aggregandTotal
        ? resolveAggregatePlan(storage, lines, spec.aggregandTotal, releaseId)
        : undefined;
    // TIME-TOTALS-1: a roll-up of clocked time adds seconds under a bound.
    if (aggregandTotal?.time
        ? spec.operator !== 'sum' || spec.maximumLines === undefined
        : spec.maximumLines !== undefined)
        throw malformed();
    const aggregandColumn = spec.operator === 'count' || aggregandTotal
        ? null
        : spec.aggregandFieldId === undefined
            ? undefined
            : aggregateColumn(lines, spec.aggregandFieldId);
    if (aggregandColumn === undefined ||
        (aggregandColumn === null && spec.operator !== 'count' && !aggregandTotal))
        throw malformed();
    let filter;
    if (spec.filter) {
        const columns = new Map();
        for (const [fieldId, type] of Object.entries(spec.filter.fields)) {
            const column = aggregateColumn(lines, fieldId);
            if (!column)
                throw malformed();
            columns.set(fieldId, { column, kind: type.kind });
        }
        filter = { predicate: spec.filter.predicate, columns };
    }
    let window;
    if (spec.window) {
        const column = aggregateColumn(lines, spec.window.fieldId);
        const end = (bound) => {
            if (!bound)
                return undefined;
            const anchor = aggregateColumn(entity, bound.fieldId);
            if (!anchor)
                throw malformed();
            return {
                fieldId: bound.fieldId,
                column: anchor,
                ...(bound.shift ? { shift: bound.shift } : {}),
                inclusive: bound.inclusive,
            };
        };
        if (!column)
            throw malformed();
        const from = end(spec.window.from);
        const to = end(spec.window.to);
        window = {
            column,
            valueType: spec.window.valueType,
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
        };
    }
    return Object.freeze({
        fieldId: spec.fieldId,
        lines,
        parentColumn: relation.relationColumn.physicalName,
        aggregandColumn,
        ...(aggregandTotal ? { aggregandTotal } : {}),
        ...(spec.maximumLines !== undefined
            ? { maximumLines: spec.maximumLines }
            : {}),
        operator: spec.operator,
        precision: spec.precision,
        scale: spec.scale,
        ...(filter ? { filter } : {}),
        ...(window ? { window } : {}),
    });
}
/**
 * The authorized totals of a get, resolved against the PINNED storage: each
 * reads its children over one parent-scoped relation (or, G13, one link) of
 * the queried record.
 */
function rollupReadPlans(storage, entity, definition, authorized, releaseId, view) {
    if (!definition.rollups?.length || !authorized)
        return [];
    const allowed = new Set(authorized.authorized);
    return definition.rollups
        .filter((rollup) => allowed.has(rollup.fieldId))
        .map((rollup) => resolveAggregatePlan(storage, entity, rollupSpec(rollup), releaseId, view));
}
/** A compiled get total as the spec both read paths resolve. */
function rollupSpec(rollup) {
    return {
        fieldId: rollup.fieldId,
        lineEntityId: rollup.lineEntityId,
        relationId: rollup.relationId,
        source: rollup.source === 'link' ||
            rollup.source === 'timeEntries' ||
            rollup.source === 'made' ||
            rollup.source === 'booking'
            ? rollup.source
            : 'lines',
        ...(rollup.booked !== undefined ? { booked: rollup.booked } : {}),
        ...(rollup.made !== undefined ? { made: rollup.made } : {}),
        operator: rollup.operator ?? 'sum',
        ...(rollup.timePermissionId !== undefined
            ? { timePermissionId: rollup.timePermissionId }
            : {}),
        ...(rollup.maximumLines !== undefined
            ? { maximumLines: rollup.maximumLines }
            : {}),
        ...(rollup.aggregandFieldId !== undefined
            ? { aggregandFieldId: rollup.aggregandFieldId }
            : {}),
        // ROLLUPS-S1: the inner total, one level deep.
        ...(rollup.aggregandTotal
            ? { aggregandTotal: rollupSpec(rollup.aggregandTotal) }
            : {}),
        precision: rollup.precision,
        scale: rollup.scale,
        ...(rollup.filter ? { filter: rollup.filter } : {}),
        ...(rollup.window ? { window: rollup.window } : {}),
    };
}
const COMPARISON_SQL = {
    equal: '=',
    notEqual: '<>',
    lessThan: '<',
    lessThanOrEqual: '<=',
    greaterThan: '>',
    greaterThanOrEqual: '>=',
};
/**
 * G13: an aggregate's filter as SQL over the child row. PostgreSQL's NULL
 * logic is the validation language's three-valued logic (a comparison with
 * an absent value is unknown; not, and and or are Kleene), and WHERE keeps a
 * child only when the filter is TRUE: an unknown child is not counted.
 */
function aggregateFilterSql(filter, alias, values) {
    const column = (fieldId) => {
        const entry = filter.columns.get(fieldId);
        if (!entry)
            throw failure('MODULE_QUERY_CONTRACT_INVALID', 'a total filter reads an unavailable field', fieldId);
        return entry;
    };
    const operand = (term) => {
        if (term.kind === 'path' || term.kind === 'link')
            throw failure('MODULE_QUERY_CONTRACT_INVALID', 'a total filter reads the lines it counts');
        if (term.kind === 'field') {
            const entry = column(term.fieldId);
            const reference = qualified(alias, entry.column);
            return term.select === 'textLength'
                ? `char_length(${reference})`
                : entry.kind === 'integer' || entry.kind === 'decimal'
                    ? `${reference}::numeric`
                    : reference;
        }
        const scalar = term.scalar;
        switch (scalar.kind) {
            case 'text':
                return `${parameter(values, scalar.value)}::text`;
            case 'boolean':
                return `${parameter(values, scalar.value)}::boolean`;
            case 'date':
                return `${parameter(values, scalar.value)}::date`;
            case 'integer':
            case 'decimal':
                return `${parameter(values, scalar.value)}::numeric`;
            default:
                throw failure('MODULE_QUERY_CONTRACT_INVALID', 'a total filter compares an unsupported value');
        }
    };
    const walk = (term) => {
        switch (term.kind) {
            case 'required': {
                if (term.operand.kind !== 'field')
                    throw failure('MODULE_QUERY_CONTRACT_INVALID', 'a total filter checks a field of the lines');
                return `(${qualified(alias, column(term.operand.fieldId).column)} IS NOT NULL)`;
            }
            case 'comparison':
                return `(${operand(term.left)} ${COMPARISON_SQL[term.operator]} ${operand(term.right)})`;
            case 'not':
                return `(NOT ${walk(term.term)})`;
            case 'all':
                return `(${term.terms.map(walk).join(' AND ')})`;
            case 'any':
                return `(${term.terms.map(walk).join(' OR ')})`;
        }
    };
    return walk(filter.predicate);
}
/**
 * G13 fix round (B5): the stored integers a filter reads, which the
 * validation evaluator bounds (at most 40 characters). A child holding one
 * outside that bound is malformed: the aggregate is refused, never counted.
 * Fix round 2: every filter operand, `required` included (SQL reads it as IS
 * NOT NULL, the evaluator would refuse the value). `null` when the filter
 * reads no stored integer.
 */
function aggregateFilterMalformedSql(filter, alias) {
    const columns = new Set();
    const bounded = (operand) => {
        if (operand.kind !== 'field' || operand.select !== 'value')
            return;
        const entry = filter.columns.get(operand.fieldId);
        if (entry?.kind === 'integer')
            columns.add(entry.column);
    };
    const visit = (term) => {
        switch (term.kind) {
            case 'not':
                visit(term.term);
                return;
            case 'all':
            case 'any':
                term.terms.forEach(visit);
                return;
            case 'required':
                bounded(term.operand);
                return;
            case 'comparison':
                bounded(term.left);
                bounded(term.right);
        }
    };
    visit(filter.predicate);
    if (!columns.size)
        return null;
    return `(${[...columns]
        .sort()
        .map((column) => `coalesce(char_length(${qualified(alias, column)}::text) > ${String(VALIDATION_INTEGER_TEXT_LIMIT)}, false)`)
        .join(' OR ')})`;
}
/** The validation evaluator's bound on an integer operand's text. */
const VALIDATION_INTEGER_TEXT_LIMIT = 40;
/** The text an aggregate reads when a counted child is malformed (B5). */
const MALFORMED_AGGREGATE_TEXT = 'malformed';
/** TIME-TOTALS-1: the company column of a record, or NULL when it has none. */
function companySql(alias, entity) {
    const owner = legalEntityReadScopeRequirement(entity);
    return owner ? qualified(alias, owner.column) : 'NULL::uuid';
}
function windowEndSql(end, valueType, anchor, values) {
    if (!end.shift)
        return anchor;
    if (valueType === 'date')
        return `(${anchor} + ${parameter(values, end.shift.amount)}::integer)`;
    const unit = end.shift.unit === 'hours' ? 'hour' : 'minute';
    return `(${anchor} + ${parameter(values, end.shift.amount)}::integer * interval '1 ${unit}')`;
}
/**
 * F5-a obligations 2-4, widened by G13: the aggregate over the record's LIVE
 * children (lines or linked records), in its tenant, environment and
 * company and, on a read, under the request's verified company scope;
 * counting only children whose filter is TRUE and whose date lies inside the
 * window. A count or sum over no children is a typed zero; a min or max over
 * none is ABSENT; any counted child with no amount makes a sum, min or max
 * ABSENT (never a partial value); an absent window end makes it ABSENT.
 */
function rollupExpression(record, plan, index, readScope, values, anchorSql) {
    const guarded = rollupSubquery(record, plan, `rollup_line_${String(index)}`, ROLLUP_RECORD_ALIAS, readScope, values, anchorSql);
    return `(${guarded})::text AS ${quoted(`rollup_total_${String(index)}`)}`;
}
/**
 * One total as a scalar subquery over the children of the row `recordAlias`
 * names (ROLLUPS-S1: the record, or a child row for an inner total).
 */
function rollupSubquery(record, plan, line, recordAlias, readScope, values, anchorSql = (end) => qualified(recordAlias, end.column)) {
    if (plan.made)
        return madeTotalInputSql(plan.made, (column) => qualified(recordAlias, column), qualified(recordAlias, record.recordIdentity.column), companySql(recordAlias, record));
    // TIME-TOTALS-1: the record's own clocked time: the statement states the
    // record and its company; the hours are read after it, in that company.
    if (plan.time || plan.booked)
        return `json_build_object('records', json_build_array(${qualified(recordAlias, record.recordIdentity.column)}), 'companies', json_build_array(${companySql(recordAlias, record)}))`;
    const timeInner = plan.aggregandTotal?.time ? plan.aggregandTotal : undefined;
    // ROLLUPS-S1: a total of totals reads each child's own total, computed
    // once per child row over that child's children (a lateral join), as text
    // so an inner malformed child refuses the outer total too (B5).
    const innerAlias = `${line}_total`;
    // The inner total's record is THIS child row.
    const innerRecordAlias = line;
    const innerJoin = plan.aggregandTotal && !timeInner
        ? `
        CROSS JOIN LATERAL (SELECT (${rollupSubquery(plan.lines, plan.aggregandTotal, `${line}_inner`, innerRecordAlias, readScope, values)})::text AS value) AS ${quoted(innerAlias)}`
        : '';
    const innerText = qualified(innerAlias, 'value');
    const amount = plan.aggregandTotal
        ? `(CASE WHEN ${innerText} = '${MALFORMED_AGGREGATE_TEXT}' THEN NULL ELSE (${innerText})::numeric END)`
        : plan.aggregandColumn === null
            ? null
            : qualified(line, plan.aggregandColumn);
    const child = qualified(line, plan.lines.recordIdentity.column);
    const value = plan.members
        ? `string_agg(${child}::text, ',' ORDER BY ${child})`
        : plan.operator === 'count' || amount === null
            ? 'count(*)'
            : plan.operator === 'sum'
                ? `CASE WHEN count(*) = count(${amount}) THEN coalesce(sum(${amount}), 0) END`
                : `CASE WHEN count(*) = count(${amount}) THEN ${plan.operator}(${amount}) END`;
    const conditions = [];
    const filterMalformed = plan.filter
        ? aggregateFilterMalformedSql(plan.filter, line)
        : null;
    if (plan.onlyChild !== undefined)
        conditions.push(`${child} = ${parameter(values, plan.onlyChild)}`);
    if (plan.filter)
        conditions.push(filterMalformed
            ? `(${aggregateFilterSql(plan.filter, line, values)} OR ${filterMalformed})`
            : aggregateFilterSql(plan.filter, line, values));
    const innerMalformed = plan.aggregandTotal && !timeInner
        ? `coalesce(${innerText} = '${MALFORMED_AGGREGATE_TEXT}', false)`
        : null;
    const malformed = filterMalformed && innerMalformed
        ? `(${filterMalformed} OR ${innerMalformed})`
        : (filterMalformed ?? innerMalformed);
    const anchors = [];
    if (plan.window) {
        const dated = qualified(line, plan.window.column);
        for (const [end, side] of [
            [plan.window.from, 'from'],
            [plan.window.to, 'to'],
        ]) {
            if (!end)
                continue;
            const anchor = anchorSql(end);
            anchors.push(anchor);
            const bound = windowEndSql(end, plan.window.valueType, anchor, values);
            const operator = side === 'from'
                ? end.inclusive
                    ? '>='
                    : '>'
                : end.inclusive
                    ? '<='
                    : '<';
            conditions.push(`(${dated} ${operator} ${bound})`);
        }
    }
    // TIME-TOTALS-1: a roll-up of clocked time states every live linked
    // record (no company or scope narrowing that could skip one silently, at
    // most one past its bound) with its company and the totalling record's;
    // the hours of all of them are read after it in ONE call, and the total is
    // withheld whole when any record's time is withheld or lies in another
    // company than this record's.
    if (timeInner?.time) {
        const kids = quoted(`${line}_kids`);
        const maximum = plan.maximumLines ?? 0;
        const conditionSql = conditions
            .map((condition) => `\n            AND ${condition}`)
            .join('');
        const timeSubquery = `(WITH ${kids} AS MATERIALIZED (
         SELECT ${qualified(line, plan.lines.recordIdentity.column)} AS record,
                ${companySql(line, plan.lines)} AS company,
                ${filterMalformed ? `coalesce(${filterMalformed}, false)` : 'false'} AS malformed
           FROM north_star_module.${quoted(plan.lines.physicalTableName)} AS ${quoted(line)}
          WHERE ${qualified(line, 'tenant_id')} = ${qualified(recordAlias, 'tenant_id')}
            AND ${qualified(line, 'environment_id')} = ${qualified(recordAlias, 'environment_id')}
            AND ${qualified(line, plan.parentColumn)} = ${qualified(recordAlias, record.recordIdentity.column)}
            AND ${qualified(line, plan.lines.archive.archivedAtColumn)} IS NULL${conditionSql}
          ORDER BY 1
          LIMIT ${String(maximum + 1)})
       SELECT json_build_object(
         'records', coalesce(json_agg(kid.record ORDER BY kid.record), '[]'::json),
         'companies', coalesce(json_agg(kid.company ORDER BY kid.record), '[]'::json),
         'malformed', coalesce(bool_or(kid.malformed), false),
         'parent', ${companySql(recordAlias, record)},
         'self', ${qualified(recordAlias, record.recordIdentity.column)})
         FROM ${kids} AS kid)`;
        return anchors.length
            ? `CASE WHEN ${anchors.map((anchor) => `${anchor} IS NULL`).join(' OR ')} THEN NULL ELSE ${timeSubquery} END`
            : timeSubquery;
    }
    const scope = readScope === undefined
        ? ''
        : legalEntityReadScopeJoinConjunction(plan.lines, readScope, values, line);
    // B5: a malformed child (kept by the OR above) refuses the whole aggregate.
    const selected = malformed
        ? `CASE WHEN bool_or(${malformed}) THEN '${MALFORMED_AGGREGATE_TEXT}' ELSE (${value})::text END`
        : value;
    const subquery = `(SELECT ${selected}
         FROM north_star_module.${quoted(plan.lines.physicalTableName)} AS ${quoted(line)}${innerJoin}
        WHERE ${qualified(line, 'tenant_id')} = ${qualified(recordAlias, 'tenant_id')}
          AND ${qualified(line, 'environment_id')} = ${qualified(recordAlias, 'environment_id')}
          AND ${qualified(line, plan.parentColumn)} = ${qualified(recordAlias, record.recordIdentity.column)}
          AND ${qualified(line, plan.lines.archive.archivedAtColumn)} IS NULL${sameCompanySql(line, plan.lines, recordAlias, record)}${scope}${conditions.map((condition) => `\n          AND ${condition}`).join('')})`;
    return anchors.length
        ? `CASE WHEN ${anchors.map((anchor) => `${anchor} IS NULL`).join(' OR ')} THEN NULL ELSE ${subquery} END`
        : subquery;
}
function withRollupValues(record, rollups, row, timeValues, madeValues, bookedValues) {
    if (!rollups.length)
        return record;
    const withheld = [];
    const running = {};
    // MADE-PLAN-1: the record opens, and the total says why it has no value.
    const unread = {};
    const totals = Object.fromEntries(rollups.map((plan, index) => {
        const value = row[`rollup_total_${String(index)}`];
        if (value === null || value === undefined)
            return [plan.fieldId, null];
        if (plan.made) {
            const made = madeValues?.get(plan.fieldId);
            if (made === undefined)
                throw failure('MODULE_QUERY_CONTRACT_INVALID', 'a total of what a button made was not read', plan.fieldId);
            if (made === 'withheld')
                withheld.push(plan.fieldId);
            else if (typeof made === 'string')
                unread[plan.fieldId] = made;
            else if (fitsRollup(plan, made.value))
                return [plan.fieldId, made.value];
            else
                unread[plan.fieldId] = 'tooLarge';
            return [plan.fieldId, null];
        }
        if (plan.booked) {
            const booked = bookedValues?.get(plan.fieldId);
            if (booked === undefined)
                throw failure('MODULE_QUERY_CONTRACT_INVALID', 'the time of a booking was not read', plan.fieldId);
            if (booked === 'withheld')
                withheld.push(plan.fieldId);
            else if (typeof booked === 'string')
                unread[plan.fieldId] = booked;
            else
                return [
                    plan.fieldId,
                    checkedRollupText(plan, String(booked[plan.booked.count])),
                ];
            return [plan.fieldId, null];
        }
        // TIME-TOTALS-1: read (or withheld whole) by resolveTimeTotals.
        if (timeTotalPlan(plan)) {
            const time = timeValues?.get(plan.fieldId);
            if (time === undefined)
                throw failure('MODULE_QUERY_CONTRACT_INVALID', 'a total of clocked time was not read', plan.fieldId);
            if (time === null) {
                withheld.push(plan.fieldId);
                return [plan.fieldId, null];
            }
            if (time.running) {
                const { with: shown } = time.running;
                running[plan.fieldId] = Object.freeze({
                    ...time.running,
                    // A figure of its own that does not fit is said, never cut.
                    with: shown !== null && fitsRollup(plan, shown) ? shown : null,
                });
            }
            return [plan.fieldId, checkedRollupText(plan, time.value)];
        }
        const text = String(value);
        // B5: a child the filter compares is outside the evaluator's bound.
        if (text === MALFORMED_AGGREGATE_TEXT)
            throw failure('MODULE_ROLLUP_VALUE_MALFORMED', 'a total filter compares a stored value outside the validation bound', plan.fieldId);
        return [plan.fieldId, checkedRollupText(plan, text)];
    }));
    return Object.freeze({
        ...record,
        rollupValues: Object.freeze(totals),
        ...(withheld.length ? { rollupWithheld: Object.freeze(withheld) } : {}),
        ...(Object.keys(running).length
            ? { rollupRunning: Object.freeze(running) }
            : {}),
        ...(Object.keys(unread).length
            ? { rollupUnread: Object.freeze(unread) }
            : {}),
    });
}
/**
 * Obligation 5: a total that does not fit its declared precision is refused
 * by name, never shown truncated.
 */
function fitsRollup(plan, text) {
    const whole = text.replace(/^-/u, '').split('.')[0].replace(/^0+/u, '');
    return whole.length <= plan.precision - plan.scale;
}
function checkedRollupText(plan, text) {
    if (!fitsRollup(plan, text))
        throw failure('MODULE_ROLLUP_VALUE_OVERFLOW', 'the total does not fit its declared precision', plan.fieldId);
    return text;
}
/** TIME-TOTALS-1: the record's own clocked time, or a roll-up of it. */
function timeTotalPlan(plan) {
    return plan.time ?? plan.aggregandTotal?.time;
}
function timeTotalInput(plan, value) {
    const malformed = () => failure('MODULE_QUERY_CONTRACT_INVALID', 'a total of clocked time stated malformed records', plan.fieldId);
    const input = (typeof value === 'string' ? JSON.parse(value) : value);
    if (!input ||
        !Array.isArray(input.records) ||
        !Array.isArray(input.companies) ||
        input.records.length !== input.companies.length ||
        !input.records.every((id) => typeof id === 'string') ||
        !input.companies.every((id) => id === null || typeof id === 'string') ||
        (plan.aggregandTotal !== undefined && typeof input.self !== 'string'))
        throw malformed();
    return input;
}
/**
 * TIME-TOTALS-1: each clocked-time total of a get, from the records its
 * statement stated: ONE call of `platform.time_seconds_for_records` per
 * total, as the runtime login (the only role it is granted to), in the same
 * read transaction, then the module role is taken back. `null` = withheld
 * whole: any record's time withheld from the reader (no permission in its
 * company, no company), or (a roll-up) any record in another company than
 * the totalling record. Hours are the summed seconds rounded once in SQL.
 */
async function resolveTimeTotals(memoised, rollups, row) {
    const asked = rollups.flatMap((plan, index) => {
        const time = timeTotalPlan(plan);
        const value = row[`rollup_total_${String(index)}`];
        if (!time || value === null || value === undefined)
            return [];
        const input = timeTotalInput(plan, value);
        if (input.malformed)
            throw failure('MODULE_ROLLUP_VALUE_MALFORMED', 'a total filter compares a stored value outside the validation bound', plan.fieldId);
        if (plan.aggregandTotal && input.records.length > (plan.maximumLines ?? 0))
            throw failure('MODULE_ROLLUP_VALUE_OVERFLOW', 'the total reads more records than its declared line maximum', plan.fieldId);
        return [{ plan, time, input }];
    });
    const values = new Map();
    if (!asked.length)
        return values;
    // Never through a snapshot's statement memo: the role checks and the
    // time read reach the server (finding 1 of the TIME-TOTALS-1 review).
    const client = unmemoised(memoised);
    await MODULE_RUNTIME_READ_ROLE.restore(client, true);
    let failed = false;
    try {
        for (const { plan, time, input } of asked) {
            // A roll-up also asks for the totalling record itself, in its own
            // company, NOT counted: a roll-up with no records is still decided by
            // the permission, and the record never adds its own time, even when
            // its records are its own type (a phase under a phase; confirm 1).
            const records = plan.aggregandTotal
                ? [...input.records, input.self]
                : input.records;
            const companies = plan.aggregandTotal
                ? [...input.companies, input.parent ?? null]
                : input.companies;
            const counted = records.map((_, position) => position < input.records.length);
            const parameters = [
                time.releaseId,
                time.permissionId,
                time.entityId,
                records,
                companies,
                counted,
                plan.scale,
            ];
            const result = await client.query(`SELECT count(*)::integer AS returned,
                coalesce(sum(time_row.seconds), 0)::text AS seconds,
                round(coalesce(sum(time_row.seconds), 0) / 3600, $7::integer)::text AS hours,
                coalesce(sum(time_row.entries), 0)::text AS entries
           FROM platform.time_seconds_for_records($1::uuid, $2::text, $3::text, $4::uuid[], $5::uuid[], $6::boolean[]) AS time_row`, parameters);
            const read = result.rows[0];
            // Withheld whole, never smaller: every record's time is returned (the
            // reader holds the time permission in its company), and a roll-up's
            // records all lie in the totalling record's own company (never
            // skipped, never summed across it).
            const whole = read.returned === new Set(records).size &&
                !(plan.aggregandTotal &&
                    input.companies.some((company) => company === null || company !== input.parent));
            if (!whole) {
                values.set(plan.fieldId, null);
                continue;
            }
            const counts = (plan.aggregandTotal ?? plan).operator === 'count';
            // SMALL-GAPS-271: asked only once the whole total may be shown.
            const { rows: open } = await client.query(`SELECT sum(running.clocks - running.forgotten)::integer AS clocks,
                round(sum(running.seconds) / 3600, $7::integer)::text AS hours,
                round(($8::numeric + sum(running.seconds)) / 3600, $7::integer)::text AS with,
                sum(running.forgotten)::integer AS forgotten,
                max(running.after_hours) AS after_hours
           FROM platform.time_running_for_records($1::uuid, $2::text, $3::text, $4::uuid[], $5::uuid[], $6::boolean[]) AS running
         HAVING count(*) > 0`, [
                ...parameters.slice(0, 6),
                counts ? DEFAULT_TIME_TOTAL_SCALE : plan.scale,
                read.seconds,
            ]);
            const [runs] = open;
            const value = counts ? read.entries : read.hours;
            values.set(plan.fieldId, {
                value,
                ...(runs && {
                    running: {
                        clocks: runs.clocks,
                        hours: runs.hours,
                        // A number of entries that have ended stays what it is.
                        with: counts ? value : runs.with,
                        ...(runs.forgotten > 0 && {
                            forgotten: runs.forgotten,
                            afterHours: runs.after_hours,
                        }),
                    },
                }),
            });
        }
    }
    catch (error) {
        // The transaction is aborted: re-assuming the role would throw and mask
        // the first error. The read fails whole either way.
        failed = true;
        throw error;
    }
    finally {
        if (!failed)
            await MODULE_RUNTIME_READ_ROLE.assume(client, true);
    }
    return values;
}
/**
 * FACTS-OF-DATES-1: the time of the record's own booking, one read for each
 * role however many totals count it, as the runtime login, in the read's own
 * transaction. The count is the price block's (`countBetweenMoments`).
 */
async function resolveBookedTimes(memoised, rollups, row) {
    const values = new Map();
    const client = unmemoised(memoised);
    const bySlot = new Map();
    await MODULE_RUNTIME_READ_ROLE.restore(client, true);
    let failed = false;
    try {
        for (const [index, plan] of rollups.entries()) {
            const stated = row[`rollup_total_${String(index)}`];
            if (!plan.booked || stated === null || stated === undefined)
                continue;
            const { slotId, permissionId, entityId } = plan.booked;
            let time = bySlot.get(slotId);
            if (!time) {
                const { records, companies } = timeTotalInput(plan, stated);
                const { rows } = await client.query('SELECT out_at, back_at, whole, zone FROM platform.booking_moments_for_records($1::text, $2::text, $3::text, $4::uuid[], $5::uuid[])', [permissionId, entityId, slotId, records, companies]);
                time = bookedTimeOf(rows);
                bySlot.set(slotId, time);
            }
            values.set(plan.fieldId, time);
        }
    }
    catch (error) {
        // As in `resolveTimeTotals`: the first error is the one that is told.
        failed = true;
        throw error;
    }
    finally {
        if (!failed)
            await MODULE_RUNTIME_READ_ROLE.assume(client, true);
    }
    return values;
}
function bookedTimeOf(rows) {
    const [moments] = rows;
    if (rows.length !== 1 || !moments)
        return 'withheld';
    if (!moments.out_at)
        return 'notOut';
    if (!moments.back_at)
        return 'stillOut';
    if (!moments.whole)
        return 'timeWithGap';
    const count = moments.zone === null
        ? null
        : countBetweenMoments(moments.out_at.valueOf(), moments.back_at.valueOf(), moments.zone);
    if (!count)
        throw failure('MODULE_QUERY_CONTRACT_INVALID', 'a booking has a time and a company calendar');
    return count;
}
/** MADE-PLAN-1: the links by the runtime login, the amounts by the module role,
 * in the read's own snapshot. */
async function resolveMadeTotals(memoised, rollups, row) {
    const asked = rollups.flatMap((plan, index) => {
        const value = row[`rollup_total_${String(index)}`];
        return plan.made && value !== null && value !== undefined
            ? [{ fieldId: plan.fieldId, plan, made: plan.made, value }]
            : [];
    });
    const values = new Map();
    if (!asked.length)
        return values;
    const client = unmemoised(memoised);
    const linked = new Map();
    await MODULE_RUNTIME_READ_ROLE.restore(client, true);
    let failed = false;
    try {
        for (const { fieldId, plan, made, value } of asked)
            linked.set(fieldId, await madeLinks(client, made, value, plan.operator === 'count'));
    }
    catch (error) {
        failed = true;
        throw error;
    }
    finally {
        if (!failed)
            await MODULE_RUNTIME_READ_ROLE.assume(client, true);
    }
    for (const { fieldId, plan, made, value } of asked)
        values.set(fieldId, await madeTotal(client, made, value, linked.get(fieldId), {
            count: plan.operator === 'count',
            scale: plan.scale,
        }));
    return values;
}
/** The same read with these totals withheld whole. */
function withoutTotals(request, fieldIds) {
    const { rollups } = request;
    if (!rollups)
        return request;
    const out = rollups.authorized.filter((id) => fieldIds.includes(id));
    return {
        ...request,
        rollups: {
            ...rollups,
            authorized: rollups.authorized.filter((id) => !out.includes(id)),
            withheld: [...rollups.withheld, ...out],
        },
    };
}
/**
 * SMALL-GAPS-271, CLOCKS-1: the running time of the totals this reader may
 * read, and each shown figure worked out from one of them, worked out again
 * with it. `values` are the figures without it.
 */
function runningOf(record, authorized, derivedTotals, withheld, values) {
    const running = {};
    for (const [fieldId, time] of Object.entries(record.rollupRunning ?? {}))
        if (authorized.includes(fieldId))
            running[fieldId] = time;
    if (!Object.keys(running).length)
        return {};
    const now = { ...values };
    for (const [fieldId, time] of Object.entries(running))
        now[fieldId] = time.with;
    for (const total of derivedTotals) {
        const of = [...derivedOperandIds(total.expression)].flatMap((id) => Object.hasOwn(running, id) ? [running[id]] : []);
        if (withheld.includes(total.fieldId) || !of.length)
            continue;
        // Never a figure made of one that is not known.
        let worked = null;
        if (of.every((time) => time.with !== null)) {
            const outcome = evaluateDerivedField(total, now);
            if (outcome.kind === 'value' && typeof outcome.value === 'string')
                worked = outcome.value;
        }
        now[total.fieldId] = worked;
        const most = (key) => Math.max(0, ...of.map((time) => time[key] ?? 0));
        running[total.fieldId] = Object.freeze({
            clocks: Math.max(...of.map((time) => time.clocks)),
            hours: null,
            with: worked,
            ...(most('forgotten') && {
                forgotten: most('forgotten'),
                afterHours: most('afterHours'),
            }),
        });
    }
    return { runningTime: Object.freeze(running) };
}
/** The get's totals: a value, absent (`null`), or withheld (named). */
function withRollups(dto, record, rollups, derivedTotals = []) {
    if (!rollups)
        return dto;
    const values = { ...dto.values };
    // TIME-TOTALS-1: a total the record's statement withheld is withheld here.
    const withheld = [...rollups.withheld];
    const unread = { ...record.rollupUnread };
    for (const fieldId of rollups.authorized)
        if (record.rollupWithheld?.includes(fieldId))
            withheld.push(fieldId);
        else
            values[fieldId] = record.rollupValues?.[fieldId] ?? null;
    // X12: each derived total in the pinned evaluation order, from this read's
    // totals, the stored values the get returns and the derived totals before
    // it. One that reads a withheld total, or a value the get does not return,
    // is withheld itself: it never discloses what its reader cannot read.
    for (const total of derivedTotals) {
        if ([...derivedOperandIds(total.expression)].some((operand) => withheld.includes(operand) || !Object.hasOwn(values, operand))) {
            withheld.push(total.fieldId);
            continue;
        }
        let outcome;
        try {
            outcome = evaluateDerivedField(total, values);
        }
        catch {
            throw failure('MODULE_FIELD_VALUE_INVALID', 'a derived total reads an operand that is not a decimal', total.fieldId);
        }
        if (outcome.kind === 'overflow')
            throw failure('MODULE_DERIVED_VALUE_OVERFLOW', 'the derived total does not fit its declared precision', total.fieldId);
        values[total.fieldId] = outcome.kind === 'value' ? outcome.value : null;
        // What is left of a total that has no value says the same.
        const [why] = [...derivedOperandIds(total.expression)].flatMap((operand) => unread[operand] ?? []);
        if (why && values[total.fieldId] === null)
            unread[total.fieldId] = why;
    }
    return Object.freeze({
        ...dto,
        values: Object.freeze(values),
        ...(withheld.length ? { withheldFieldIds: Object.freeze(withheld) } : {}),
        ...runningOf(record, rollups.authorized, derivedTotals, withheld, values),
        ...(Object.keys(unread).length
            ? { unreadTotals: Object.freeze(unread) }
            : {}),
    });
}
function rawFieldSelection(column, reference) {
    const value = column.fieldContract.fieldKind === 'dateFieldType'
        ? civilDateSql(reference)
        : reference;
    return `${value} AS ${quoted(column.physicalName)}`;
}
// PostgreSQL DATE is a civil day. Select it as ISO text before the driver can
// interpret it as midnight in the process time zone.
function civilDateSql(reference) {
    return `to_char(${reference}::timestamp, 'YYYY-MM-DD')`;
}
function archivePredicate(entity, includeArchived) {
    return includeArchived
        ? []
        : [`${quoted(entity.archive.archivedAtColumn)} IS NULL`];
}
function rawRecord(entity, row) {
    const revision = Number(row[entity.optimisticRevision.column]);
    if (!Number.isSafeInteger(revision) || revision < 1) {
        throw failure('MODULE_RECORD_MALFORMED', 'record revision is invalid');
    }
    const values = Object.fromEntries(entity.columns
        .filter((column) => !isAddressComponent(entity, column.canonicalFieldId) &&
        !isDateTimeComponent(entity, column.canonicalFieldId))
        .map((column) => {
        const dateTime = dateTimeCheck(entity, column.canonicalFieldId);
        return [
            column.canonicalFieldId,
            dateTime
                ? readDateTime(dateTime, row)
                : hasAddress(entity, column.canonicalFieldId)
                    ? addressJson(readAddress(addressColumns(entity, column.canonicalFieldId), row))
                    : immutableDatabaseValue(row[column.physicalName]),
        ];
    }));
    return Object.freeze({
        archivedAt: (row[entity.archive.archivedAtColumn] ?? null),
        recordId: requiredUuid(row[entity.recordIdentity.column], 'recordId'),
        revision,
        values: Object.freeze(values),
    });
}
function toDto(entity, record, selections) {
    const allowed = selections
        ? new Set(selections.map((selection) => selection.fieldId))
        : null;
    return Object.freeze({
        archived: record.archivedAt !== null,
        entityId: entity.entityId,
        recordId: record.recordId,
        revision: record.revision,
        values: Object.freeze(Object.fromEntries(Object.entries(record.values).filter(([fieldId]) => allowed === null || allowed.has(fieldId)))),
    });
}
function queryResult(queryId, outcome, records, unsupportedReason) {
    return Object.freeze({
        kind: 'semanticQueryResult',
        outcome,
        queryId,
        records: Object.freeze([...records]),
        schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
        unsupportedReason,
    });
}
export async function loadPinnedStorageTarget(client, request, observeValidation) {
    const result = await client.query(`SELECT artifact_kind, content_hash, domain_tag, media_type, canonical_bytes
       FROM platform.read_tenant_release_artifacts($1)`, [request.view.release.releaseId]);
    observeValidation('tenantVisibleArtifactsRead');
    const artifacts = new Map(result.rows.map((row) => [row.content_hash, row]));
    for (const artifact of artifacts.values())
        verifyArtifact(artifact);
    observeValidation('artifactHashesVerified');
    const root = artifacts.get(request.view.release.contentHash);
    if (!root || root.artifact_kind !== 'releaseManifest') {
        throw failure('MODULE_PINNED_RELEASE_MISSING', 'pinned release manifest is not tenant-visible');
    }
    const manifest = decodeCanonical(root.canonical_bytes);
    const projections = Array.isArray(manifest.projections)
        ? manifest.projections
        : [];
    const reference = projections.find((entry) => isRecord(entry) && entry.familyId === PROJECTION_FAMILY_IDS.storageTarget);
    if (!reference || typeof reference.artifactRoot !== 'string') {
        throw failure('MODULE_STORAGE_PROJECTION_MISSING', 'pinned release has no supported storage target');
    }
    const projectionArtifact = artifacts.get(reference.artifactRoot);
    if (!projectionArtifact ||
        projectionArtifact.artifact_kind !== 'projectionManifest') {
        throw failure('MODULE_STORAGE_PROJECTION_MISSING', 'storage projection manifest is missing');
    }
    const projection = decodeCanonical(projectionArtifact.canonical_bytes);
    if (projection.familyId !== PROJECTION_FAMILY_IDS.storageTarget ||
        !Array.isArray(projection.chunks) ||
        projection.chunks.length !== 1 ||
        !isRecord(projection.chunks[0]) ||
        typeof projection.chunks[0].contentHash !== 'string') {
        throw failure('MODULE_STORAGE_PROJECTION_MALFORMED', 'storage projection manifest is malformed');
    }
    const chunk = artifacts.get(projection.chunks[0].contentHash);
    if (!chunk || chunk.artifact_kind !== 'projectionChunk') {
        throw failure('MODULE_STORAGE_PROJECTION_MISSING', 'storage projection chunk is missing');
    }
    const target = decodeCanonical(chunk.canonical_bytes);
    observeValidation('canonicalArtifactsDecoded');
    assertSupportedStorageTargetArtifactVersions({
        projectionPayloadSchemaVersion: projection.payloadSchemaVersion,
        referencePayloadSchemaVersion: reference.payloadSchemaVersion,
        targetSchemaVersion: target.schemaVersion,
    });
    if (target.kind !== 'storageTargetPayload' ||
        !Array.isArray(target.entities) ||
        !Array.isArray(target.relations) ||
        !isRecord(target.providerAbi) ||
        target.providerAbi.managedSchema !== 'north_star_module' ||
        target.providerAbi.runtimeRole !== 'north_star_module_runtime') {
        throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'storage target does not match the provider ABI');
    }
    const validated = target;
    assertModuleSemanticStorageContract(validated);
    let retired = new Set();
    const measured = parsePinnedOperationCatalog(request.view.projections.operation.payload).some((op) => 'inputContract' in op &&
        Boolean(op.inputContract?.quantityEntries?.length));
    // CROSS-RECORD-RULES S1: a guard guardMove wrote names its blocking record
    // in words, so the labels it needs are read here, as the runtime login and
    // once per pinned release, never by the module role inside a write.
    const catalog = parsePinnedOperationCatalog(request.view.projections.operation.payload);
    const guarded = holdLinks(catalog).length > 0 ||
        (request.view.projections.formulaRule !== undefined &&
            parseFormulaValidationBindings(request.view.projections.formulaRule.payload).some((binding) => linkedInGuardShape(binding.rule) !== null)) ||
        // BOOKING-EDGES-1: so do these, and a record that others hold.
        catalog.some((operation) => operation.lifecycle !== 'retired' &&
            // GREEN-TAG-1: and of a step whose opened record is refused.
            (operation.opens !== undefined ||
                // MADE-UNIT-1: and of a finish that is undone.
                undoesFinish(catalog, operation) ||
                operation.effect.conditions !==
                    undefined ||
                sendsWhereLaterIsBooked(catalog, operation.effect) ||
                // JOB-RIGHT-1: and of a record that stays as it was agreed.
                operation.effect.keeps
                    ?.whileLinked !== undefined));
    const dated = validated.entities.some((entity) => dateTimeChecks(entity).length);
    let guardLabels;
    if (guarded && !measured && !dated) {
        const { rows } = await client.query(`SELECT revision.desired_state FROM platform.tenant_releases AS release
         JOIN platform.app_package_revisions AS revision
           ON revision.tenant_id = release.tenant_id AND revision.revision_id = release.app_package_revision_id
        WHERE release.tenant_id = $1 AND release.environment_id = $2 AND release.release_id = $3`, [
            request.context.tenantId,
            request.context.environmentId,
            request.view.release.releaseId,
        ]);
        const bytes = rows[0]?.desired_state;
        if (bytes &&
            hashBytes(CONTENT_HASH_DOMAIN, bytes) ===
                manifest.normalizedDefinitionDigest)
            guardLabels = guardMoveLabels(bytes);
    }
    if (measured || dated) {
        const { rows } = await client.query(`SELECT revision.desired_state FROM platform.tenant_releases AS release
         JOIN platform.app_package_revisions AS revision
           ON revision.tenant_id = release.tenant_id AND revision.revision_id = release.app_package_revision_id
        WHERE release.tenant_id = $1 AND release.environment_id = $2 AND release.release_id = $3`, [
            request.context.tenantId,
            request.context.environmentId,
            request.view.release.releaseId,
        ]);
        const bytes = rows[0]?.desired_state;
        if (!bytes ||
            hashBytes(CONTENT_HASH_DOMAIN, bytes) !==
                manifest.normalizedDefinitionDigest)
            throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'dateTime storage has no matching pinned definition');
        if (measured &&
            quantityStorageProblem(parseNormalizedApplicationPackageJson(bytes), validated))
            throw failure('UNIT_ENTRY_CONTRACT_MISMATCH', 'Measured storage disagrees with the release');
        retired = declaredDateTimeFields(bytes).retired;
        if (guarded)
            guardLabels = guardMoveLabels(bytes);
    }
    const { slice: logicBlockDefinition, fieldLabels } = await pinnedLogicBlockDefinition(client, request, manifest.normalizedDefinitionDigest);
    observeValidation('schemaValidated');
    return {
        ...validated,
        retiredDateTimeFields: retired,
        logicBlockDefinition,
        fieldLabels,
        definitionDigest: String(manifest.normalizedDefinitionDigest),
        ...(guardLabels ? { guardLabels } : {}),
    };
}
/**
 * SANDBOXED-LOGIC-2: the logic blocks that are used on a record, and the
 * fields of the record types they are used on, from the pinned definition
 * whose digest the release manifest names. A definition that cannot be read
 * or does not match refuses the save rather than skipping a block's guard.
 */
async function pinnedLogicBlockDefinition(client, request, digest) {
    const { rows } = await client.query(`SELECT revision.desired_state FROM platform.tenant_releases AS release
       JOIN platform.app_package_revisions AS revision
         ON revision.tenant_id = release.tenant_id AND revision.revision_id = release.app_package_revision_id
      WHERE release.tenant_id = $1 AND release.environment_id = $2 AND release.release_id = $3`, [
        request.context.tenantId,
        request.context.environmentId,
        request.view.release.releaseId,
    ]);
    const bytes = rows[0]?.desired_state;
    if (!bytes || hashBytes(CONTENT_HASH_DOMAIN, bytes) !== digest)
        throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'the pinned definition is missing or does not match its release');
    // Review L2: the definition is content-addressed (its digest was checked
    // just above), so one parse serves every request of that version.
    const known = pinnedDefinitions.get(digest);
    if (known)
        return known;
    const parsed = JSON.parse(Buffer.from(bytes).toString('utf8'));
    const fieldLabels = new Map();
    for (const shape of [...(parsed.fields ?? []), ...(parsed.relations ?? [])])
        if (typeof shape.label === 'string' &&
            typeof ('fieldId' in shape ? shape.fieldId : shape.relationId) ===
                'string')
            fieldLabels.set(String('fieldId' in shape ? shape.fieldId : shape.relationId), shape.label);
    const blocks = (parsed.logicBlocks ?? []).filter((block) => block.uses?.length);
    const used = new Set(blocks.flatMap((block) => block.uses.map(({ entityId }) => entityId)));
    const result = Object.freeze({
        slice: blocks.length
            ? Object.freeze({
                logicBlocks: blocks,
                fields: (parsed.fields ?? []).filter((field) => used.has(field.entity.targetId)),
            })
            : NO_BLOCKS,
        fieldLabels,
    });
    if (pinnedDefinitions.size >= 32)
        pinnedDefinitions.clear();
    pinnedDefinitions.set(digest, result);
    return result;
}
const pinnedDefinitions = new Map();
function guardMoveLabels(bytes) {
    const parsed = JSON.parse(Buffer.from(bytes).toString('utf8'));
    if (!isRecord(parsed))
        return undefined;
    const rows = (name) => Object.freeze((Array.isArray(parsed[name]) ? parsed[name] : []));
    return Object.freeze({
        entities: rows('entities'),
        stateMachines: rows('stateMachines'),
        operations: rows('operations'),
        queries: rows('queries'),
        surfaces: rows('surfaces'),
        rollups: rows('rollups'),
        fields: rows('fields'),
    });
}
export function assertSupportedStorageTargetArtifactVersions(versions) {
    if (!SUPPORTED_STORAGE_TARGET_PAYLOAD_VERSIONS.some((supportedVersion) => supportedVersion === versions.referencePayloadSchemaVersion)) {
        throw failure('MODULE_STORAGE_PROJECTION_MISSING', 'pinned release has no supported storage target');
    }
    if (versions.projectionPayloadSchemaVersion !==
        versions.referencePayloadSchemaVersion) {
        throw failure('MODULE_STORAGE_PROJECTION_MALFORMED', 'storage projection manifest payload version does not match its release reference');
    }
    if (versions.targetSchemaVersion !== versions.referencePayloadSchemaVersion) {
        throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'storage target payload version does not match its projection manifest');
    }
}
function verifyArtifact(artifact) {
    if (artifact.media_type !== artifactMediaType ||
        !sha256Pattern.test(artifact.content_hash) ||
        hashBytes(artifact.domain_tag, artifact.canonical_bytes) !==
            artifact.content_hash) {
        throw failure('MODULE_ARTIFACT_DIGEST_MISMATCH', 'pinned release artifact failed content verification');
    }
    decodeCanonical(artifact.canonical_bytes);
}
function decodeCanonical(bytes) {
    try {
        const text = new TextDecoder().decode(bytes);
        const value = JSON.parse(text);
        if (!isRecord(value) || canonicalize(value) !== text)
            throw new Error();
        return value;
    }
    catch {
        throw failure('MODULE_ARTIFACT_NOT_CANONICAL', 'pinned release artifact is not canonical JSON');
    }
}
/**
 * The module role as a page's read snapshot assumes it (SPEED-1): the same
 * statements and the same role-fact checks as `withModuleRuntimeRole`, the
 * checks run the first time each direction is taken in a snapshot. The
 * snapshot's opening envelope has already verified the runtime login role.
 */
export const MODULE_RUNTIME_READ_ROLE = Object.freeze({
    async assume(client, verify) {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        if (!verify)
            return;
        const assumed = await roleFacts(client);
        if (assumed.currentRole !== 'north_star_module_runtime' ||
            assumed.sessionRole !== 'north_star_runtime' ||
            assumed.superuser ||
            assumed.bypassRls) {
            throw failure('MODULE_ROLE_ASSUMPTION_INVALID', 'module DML role assumption violated least privilege');
        }
    },
    async restore(client, verify) {
        await client.query('RESET ROLE');
        if (!verify)
            return;
        const reset = await roleFacts(client);
        if (reset.currentRole !== 'north_star_runtime' ||
            reset.sessionRole !== 'north_star_runtime') {
            throw failure('MODULE_ROLE_RESET_FAILED', 'trusted runtime role was not restored before evidence writes');
        }
    },
});
/**
 * HELD-SESSION-2: run `read` as the trusted runtime login on a connection that
 * may be under the module role, and put the module role back. Each direction
 * is checked as `withModuleRuntimeRole` checks it. A decision that refuses
 * (throws) leaves the role as it found it too.
 */
export async function asTrustedRuntimeLogin(client, read) {
    const { currentRole } = await roleFacts(client);
    if (currentRole !== 'north_star_module_runtime')
        return read();
    await MODULE_RUNTIME_READ_ROLE.restore(client, true);
    let result;
    try {
        result = await read();
    }
    catch (error) {
        // An aborted transaction refuses this statement too; the caller's error
        // names the cause, and nothing more can run on this transaction.
        await MODULE_RUNTIME_READ_ROLE.assume(client, true).catch(() => undefined);
        throw error;
    }
    await MODULE_RUNTIME_READ_ROLE.assume(client, true);
    return result;
}
export async function withModuleRuntimeRole(client, run) {
    const initial = await roleFacts(client);
    if (initial.currentRole !== 'north_star_runtime' ||
        initial.sessionRole !== 'north_star_runtime') {
        throw failure('MODULE_ROLE_ASSUMPTION_SOURCE_INVALID', 'module role assumption requires the trusted runtime login');
    }
    // PUBLISH-SPEED-1: the switch and the read of its result go in one round
    // trip (one simple query, two statements, run in order); the read still
    // follows the switch and is checked before any DML runs.
    const assumed = await roleFacts(client, 'SET LOCAL ROLE north_star_module_runtime');
    if (assumed.currentRole !== 'north_star_module_runtime' ||
        assumed.sessionRole !== 'north_star_runtime' ||
        assumed.superuser ||
        assumed.bypassRls) {
        throw failure('MODULE_ROLE_ASSUMPTION_INVALID', 'module DML role assumption violated least privilege');
    }
    const result = await run();
    const reset = await roleFacts(client, 'RESET ROLE');
    if (reset.currentRole !== 'north_star_runtime' ||
        reset.sessionRole !== 'north_star_runtime') {
        throw failure('MODULE_ROLE_RESET_FAILED', 'trusted runtime role was not restored before evidence writes');
    }
    return result;
}
const ROLE_FACTS_SQL = `SELECT current_user AS current_role,
            session_user AS session_role,
            role.rolsuper AS superuser,
            role.rolbypassrls AS bypass_rls
       FROM pg_catalog.pg_roles AS role
      WHERE role.rolname = current_user`;
/**
 * The connection's role facts. With `before`, that role statement and the read
 * are sent as ONE simple query (`before; SELECT ...`), so PostgreSQL runs the
 * read after the statement in the same transaction; a failing statement fails
 * the call and the read does not run. The read is the result checked.
 */
async function roleFacts(client, before) {
    const row = before
        ? roleFactsRowAfter((await client.query(`${before}; ${ROLE_FACTS_SQL}`)))
        : (await client.query(ROLE_FACTS_SQL)).rows[0];
    if (!row)
        throw failure('MODULE_ROLE_MISSING', 'database role is missing');
    return {
        bypassRls: row.bypass_rls,
        currentRole: row.current_role,
        sessionRole: row.session_role,
        superuser: row.superuser,
    };
}
/** The read's row from a two-statement simple query: exactly two results, the second one the read. */
function roleFactsRowAfter(results) {
    if (!Array.isArray(results) || results.length !== 2)
        throw failure('MODULE_ROLE_MISSING', 'the role switch and its role read did not both answer');
    return results[1].rows[0];
}
/**
 * Exported so a gate can ask the REAL write path whether an input is acceptable
 * without standing up a database.
 *
 * This is the first thing `#executeOperation` does (`:311`), before a
 * connection is taken, and it is where every compiled value contract is
 * enforced -- enum membership, decimal precision and scale, ISO date, time and
 * date-time shape against the declared precision and timezone semantics. A
 * browser round trip that asserts what a form SUBMITS is asserting a proxy
 * unless something decides whether the provider would accept it; this is that
 * decision, not a copy of it.
 */
export function parseMutationInput(definition, value, surface, catalog) {
    const civilInputs = catalog
        ? datedBindings(catalog).map((r) => r.selectionPolicy.headerDateFieldId)
        : [];
    const contract = definition.inputContract;
    if (!contract) {
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'pinned operation lacks the required semantic input contract', definition.operationId);
    }
    const input = requireRecord(value, 'operation input');
    const recordId = requiredUuid(input.recordId, 'recordId');
    switch (definition.effect.kind) {
        case 'createRecordEffect':
            assertAllowedKeys(input, [
                ...contract.closedArgumentKeys,
                ...(mayBeLeftEmpty(contract).length ? [LEFT_EMPTY_INPUT] : []),
            ]);
            return validateMutationInput(contract, {
                ...leftEmptyOf(contract, input),
                expectedRevision: null,
                patch: immutableRecord(input.values, 'values'),
                recordId,
                relations: uuidRecord(input.relations, 'relations'),
                systemInput: requiredSystemInput(contract, input),
            }, surface, civilInputs);
        case 'updateRecordEffect':
            assertAllowedKeys(input, contract.closedArgumentKeys);
            return validateMutationInput(contract, {
                expectedRevision: requiredRevision(input.expectedRevision),
                patch: immutableRecord(input.patch, 'patch'),
                recordId,
                relations: Object.freeze({}),
                systemInput: null,
            }, surface, civilInputs);
        case 'transitionStateEffect': {
            assertAllowedKeys(input, [
                ...contract.closedArgumentKeys,
                // COMPANY-RULES-1: what the rules of this action read.
                ...(definition.effect.kind === 'transitionStateEffect' &&
                    ruledSteps(definition.effect.linkedSteps).length
                    ? ['ruleInputs']
                    : []),
                // BILLED-STANDS-1: a yes to closing work billed in part.
                BILLED_REST,
                // CREDIT-LIMIT-2: the figures the yes was given to.
                ...(letsThroughCredit(definition.effect) ? [FIGURES_SEEN] : []),
            ]);
            const args = input.arguments === undefined
                ? {}
                : immutableRecord(input.arguments, 'arguments');
            assertAllowedKeys(args, contract.writableFieldIds);
            for (const field of contract.fields)
                if (field.required && !Object.hasOwn(args, field.fieldId))
                    throw failure('MODULE_REQUIRED_FIELD_MISSING', 'required move argument is missing', field.fieldId);
            return validateMutationInput(contract, {
                expectedRevision: requiredRevision(input.expectedRevision),
                patch: args,
                recordId,
                relations: Object.freeze({}),
                systemInput: null,
            }, surface);
        }
        case 'setRelationEffect': {
            // LINK-SET-LATER S1 (confirm2 B3): all three keys are required; only
            // an explicit null clears. The gateway refuses the same call first.
            assertAllowedKeys(input, contract.closedArgumentKeys);
            if (!Object.hasOwn(input, 'target'))
                throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'a link change names its target, or null to clear it', definition.operationId);
            const relationId = definition.effect.relationId;
            if (!relationId)
                throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'a link change names its link', definition.operationId);
            return Object.freeze({
                expectedRevision: requiredRevision(input.expectedRevision),
                linkSet: Object.freeze({
                    relationId,
                    target: input.target === null ? null : requiredUuid(input.target, 'target'),
                }),
                patch: Object.freeze({}),
                recordId,
                relations: Object.freeze({}),
                systemInput: null,
            });
        }
        case 'archiveRecordEffect':
        case 'restoreRecordEffect':
            assertAllowedKeys(input, contract.closedArgumentKeys);
            return validateMutationInput(contract, {
                expectedRevision: requiredRevision(input.expectedRevision),
                patch: Object.freeze({}),
                recordId,
                relations: Object.freeze({}),
                systemInput: null,
            });
    }
}
/** The fields and links left empty on purpose; a name that no rule fills in is
 * refused, not passed over. */
function leftEmptyOf(contract, input) {
    const named = input[LEFT_EMPTY_INPUT];
    if (named === undefined)
        return {};
    const known = new Set(mayBeLeftEmpty(contract));
    if (!Array.isArray(named) ||
        named.some((id) => typeof id !== 'string' || !known.has(id)))
        throw failure('MODULE_INPUT_MALFORMED', 'what is left empty on purpose is not a field that is filled in');
    return { leftEmpty: Object.freeze([...named]) };
}
/** A typed price without the zeros that say nothing, read once from its end. */
export const enteredDecimal = (value) => withoutTrailing(value, '0').replace(/\.$/u, '').replace(/^-0$/u, '0');
function validateMutationInput(contract, input, surface, civilInputs = []) {
    const priced = pricedValues(contract.resolvedValues);
    const evidence = new Set([
        ...priced.flatMap(resolvedEvidenceFields),
        ...startingValues(contract.resolvedValues).flatMap((rule) => startingValueFields(rule).filter((id) => id !== rule.fieldId)),
    ]);
    if (priced.length) {
        const patch = { ...input.patch };
        const explicitlyEntered = [];
        for (const rule of priced) {
            let value = patch[rule.fieldId];
            if (rule.selectionPolicy &&
                isRecord(value) &&
                Object.keys(value).length === 1 &&
                typeof value.enteredValue === 'string') {
                // A person may re-enter yesterday's price while changing the quantity.
                // A scalar echo from an older writer still follows the current source.
                patch[rule.fieldId] = value = value.enteredValue;
                explicitlyEntered.push(rule.fieldId);
            }
            if (typeof value === 'string' && /^-?(?:0|[1-9]\d*)\.\d+$/u.test(value))
                patch[rule.fieldId] = enteredDecimal(value);
        }
        input = {
            ...input,
            patch,
            ...(explicitlyEntered.length ? { explicitlyEntered } : {}),
        };
    }
    const clears = emptyScopedUniqueTextPatch(contract.fields, input.patch, surface);
    if (Object.keys(clears).length > 0)
        input = { ...input, patch: { ...input.patch, ...clears } };
    const fields = new Map(contract.fields.map((field) => [field.fieldId, field]));
    const writable = new Set(contract.writableFieldIds);
    for (const [fieldId, value] of Object.entries(input.patch)) {
        if (evidence.has(fieldId))
            continue;
        const field = fields.get(fieldId);
        if (!field || !writable.has(fieldId) || !field.writable) {
            throw failure('MODULE_FIELD_UNSUPPORTED', 'operation input contains a field outside its writable set', fieldId);
        }
        if (!(civilInputs.includes(fieldId) &&
            typeof value === 'string' &&
            isValidIsoDate(value)))
            validateFieldValue(field, value);
    }
    if (input.expectedRevision === null) {
        for (const field of contract.fields) {
            if (field.required &&
                !Object.hasOwn(input.patch, field.fieldId) &&
                !contract.quantityEntries?.some((b) => b.fieldId === field.fieldId &&
                    input.patch[b.enteredFieldId] != null &&
                    input.patch[b.enteredCodeId] != null)) {
                throw failure('MODULE_REQUIRED_FIELD_MISSING', 'required operation input field is missing', field.fieldId);
            }
            // UX-FORM-QUIET: a required text field is not stated by blank text on
            // create. Every caller -- form, API, workflow, AI operator -- reaches
            // this seam, so none can store a record whose required text is "".
            const value = input.patch[field.fieldId];
            if (field.required &&
                field.fieldKind === 'textFieldType' &&
                typeof value === 'string' &&
                value.trim() === '') {
                throw failure('MODULE_REQUIRED_FIELD_MISSING', 'required operation input field is blank', field.fieldId);
            }
        }
    }
    const relations = new Map(contract.relationInputs.map((relation) => [relation.relationId, relation]));
    for (const relationId of Object.keys(input.relations)) {
        if (!relations.has(relationId)) {
            throw failure('MODULE_RELATION_UNSUPPORTED', 'operation input contains an unknown relation', relationId);
        }
    }
    for (const relation of contract.relationInputs) {
        if (relation.required &&
            !Object.hasOwn(input.relations, relation.relationId)) {
            throw failure('MODULE_REQUIRED_RELATION_MISSING', 'required operation input relation is missing', relation.relationId);
        }
    }
    return input;
}
function emptyScopedUniqueTextPatch(fields, values, surface) {
    const clears = {};
    for (const field of fields) {
        if (field.fieldKind !== 'textFieldType' || values[field.fieldId] !== '')
            continue;
        const label = scopedUniqueFieldLabel(surface, field.fieldId);
        if (label === undefined)
            continue;
        if (field.required)
            throw failure('MODULE_REQUIRED_FIELD_MISSING', `Required field "${label}" is missing.`, field.fieldId);
        clears[field.fieldId] = null;
    }
    return clears;
}
function requiredSystemInput(contract, input) {
    const systemInput = contract.systemInput;
    if (!systemInput)
        return null;
    if (!Object.hasOwn(input, systemInput.argumentKey)) {
        throw failure('MODULE_REQUIRED_SYSTEM_INPUT_MISSING', 'required compiler-derived operation input is missing', systemInput.argumentKey);
    }
    return Object.freeze({
        contract: systemInput,
        value: requiredUuid(input[systemInput.argumentKey], systemInput.argumentKey),
    });
}
function assertOperationSystemInputStorageContract(definition, entity, input) {
    const contract = definition.inputContract;
    const systemInput = contract?.systemInput;
    const storageInput = entity.legalEntity;
    if (definition.effect.kind !== 'createRecordEffect') {
        if (systemInput || input.systemInput) {
            throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'immutable system input is present on a non-create operation', definition.operationId);
        }
        return;
    }
    if (!storageInput && !systemInput && !input.systemInput)
        return;
    if (!storageInput ||
        !systemInput ||
        !input.systemInput ||
        systemInput.argumentKey !== 'legalEntityId' ||
        systemInput.classification !== 'INTERNAL' ||
        systemInput.immutableAfterCreate !== storageInput.immutableAfterCreate ||
        systemInput.physicalColumn !== storageInput.column ||
        systemInput.required !== !storageInput.nullable ||
        systemInput.valueKind !== storageInput.postgresqlType) {
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'pinned operation system input does not match compiled storage', definition.operationId);
    }
}
/**
 * ADR-0015:100. A compiler-declared legal-entity create operand names new
 * work, so the selected master must still have active business status and
 * must not be generically archived when the row is inserted. The master row
 * is locked in the same accepted-mutation transaction as the create; a
 * concurrent status or archive update cannot pass between this check and the
 * insert.
 */
async function requireActiveCreateLegalEntity(client, storage, entity, definition, input) {
    if (definition.effect.kind !== 'createRecordEffect' ||
        entity.legalEntity === undefined) {
        return;
    }
    if (!input.systemInput) {
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'entity-owned create reached execution without its system input', definition.operationId);
    }
    if (!(await lockActiveCompany(client, storage, input.systemInput.value, 
    // EXCEL-IN-1: a rehearsal is undone, so nothing of it can outlive its
    // company. It reads the row and holds nobody up who saves meanwhile; what
    // moves stock or money keeps the lock and the order that it gives.
    rehearsingRecordWrite() && definition.tier === 'o0'))) {
        throw failure('MODULE_LEGAL_ENTITY_CREATE_INACTIVE', 'legal entity is not active for new work', input.systemInput.value);
    }
}
async function lockActiveCompany(client, storage, companyId, onlyRead = false) {
    const masters = storage.entities.filter((candidate) => candidate.legalEntityMaster !== undefined);
    if (masters.length !== 1) {
        throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'company selection requires exactly one legal-entity master', companyId);
    }
    const master = masters[0];
    const descriptor = master.legalEntityMaster;
    for (const identifier of [
        master.physicalTableName,
        master.recordIdentity.column,
        master.archive.archivedAtColumn,
        descriptor.fieldColumns.status,
    ]) {
        safeIdentifier(identifier);
    }
    const selected = await client.query(`SELECT ${quoted(descriptor.fieldColumns.status)}::text AS status,
            ${quoted(master.archive.archivedAtColumn)} AS "archivedAt"
       FROM north_star_module.${quoted(master.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(master.recordIdentity.column)} = $1
      ${onlyRead ? '' : 'FOR NO KEY UPDATE'}`, [companyId]);
    return (selected.rows[0]?.status === descriptor.activeStatusValue &&
        selected.rows[0].archivedAt === null);
}
function validateFieldValue(field, value) {
    if (value === null) {
        if (field.required) {
            throw failure('MODULE_REQUIRED_FIELD_CLEAR_FORBIDDEN', 'required operation input field cannot be cleared', field.fieldId);
        }
        return;
    }
    let valid = false;
    switch (field.fieldKind) {
        case 'addressFieldType':
            valid = AddressWriteSchema.safeParse(value).success;
            break;
        case 'booleanFieldType':
            valid = typeof value === 'boolean';
            break;
        case 'textFieldType':
            valid =
                typeof value === 'string' &&
                    (field.bounds.maximumLength === null ||
                        [...value].length <= field.bounds.maximumLength);
            // A declared allowed-values list is exact and case-sensitive.
            if (valid &&
                field.allowedTexts &&
                !field.allowedTexts.includes(value))
                throw failure('MODULE_FIELD_VALUE_NOT_ALLOWED', `Choose ${allowedText(field.allowedTexts)}.`, field.fieldId);
            break;
        case 'enumFieldType':
            valid = typeof value === 'string' && field.enumOptionIds.includes(value);
            break;
        case 'integerFieldType':
            valid =
                typeof value === 'string' && /^(?:0|-[1-9]\d*|[1-9]\d*)$/u.test(value);
            break;
        case 'exactDecimalFieldType':
        case 'moneyFieldType':
        case 'quantityFieldType':
            valid =
                typeof value === 'string' &&
                    decimalFits(value, field.bounds.precision, field.bounds.scale);
            break;
        case 'dateFieldType':
            valid = typeof value === 'string' && isValidIsoDate(value);
            break;
        case 'timeFieldType':
            valid =
                typeof value === 'string' &&
                    isValidIsoTime(value, field.temporal.precision);
            break;
        case 'dateTimeFieldType':
            // A logical ADR-0087 value is checked against its declaration inside
            // the write; a plain instant field refuses an object there.
            valid =
                (typeof value === 'string' &&
                    isValidIsoDateTime(value, field.temporal.precision, field.temporal.timezoneSemantics)) ||
                    (field.temporal.timezoneSemantics === 'utcInstant' &&
                        DateTimeWriteSchema.safeParse(value).success);
            break;
    }
    if (!valid) {
        throw failure(field.fieldKind === 'enumFieldType'
            ? 'MODULE_ENUM_VALUE_INVALID'
            : 'MODULE_FIELD_VALUE_INVALID', 'operation input field violates its compiled value contract', field.fieldId);
    }
}
/** "CAD, USD or EUR": the allowed values as a person reads them. */
function allowedText(values) {
    return values.length === 1
        ? values[0]
        : `${values.slice(0, -1).join(', ')} or ${values.at(-1)}`;
}
function decimalFits(value, precision, scale) {
    if (precision === null ||
        scale === null ||
        !/^-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/u.test(value) ||
        value === '-0') {
        return false;
    }
    const unsigned = value.startsWith('-') ? value.slice(1) : value;
    const [integer, fraction = ''] = unsigned.split('.');
    const integerDigits = integer === '0' ? 0 : integer.length;
    return (fraction.length <= scale &&
        integerDigits <= precision - scale &&
        Math.max(1, integerDigits + fraction.length) <= precision);
}
function isValidIsoDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
    if (!match)
        return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1)
        return false;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= days[month - 1];
}
function isValidIsoTime(value, precision) {
    if (precision === null)
        return false;
    const match = new RegExp(`^(\\d{2}):(\\d{2}):(\\d{2})${precision === 'millisecond' ? '\\.\\d{3}' : ''}$`, 'u').exec(value);
    return (match !== null &&
        Number(match[1]) < 24 &&
        Number(match[2]) < 60 &&
        Number(match[3]) < 60);
}
function isValidIsoDateTime(value, precision, timezoneSemantics) {
    if (precision === null ||
        (timezoneSemantics !== 'utcInstant' &&
            timezoneSemantics !== 'offsetDateTime')) {
        return false;
    }
    const fraction = precision === 'millisecond' ? '(\\.\\d{3})' : '';
    const zone = timezoneSemantics === 'utcInstant' ? '(Z)' : '([+-](\\d{2}):(\\d{2}))';
    const match = new RegExp(`^(\\d{4}-\\d{2}-\\d{2})T(\\d{2}:\\d{2}:\\d{2})${fraction}${zone}$`, 'u').exec(value);
    if (!match || !isValidIsoDate(match[1]))
        return false;
    const time = `${match[2]}${precision === 'millisecond' ? match[3] : ''}`;
    if (!isValidIsoTime(time, precision))
        return false;
    if (timezoneSemantics === 'utcInstant')
        return true;
    const zoneValue = match.at(-3);
    const offsetHour = Number(match.at(-2));
    const offsetMinute = Number(match.at(-1));
    if (zoneValue === '-00:00')
        return false;
    return (offsetMinute < 60 &&
        (offsetHour < 14 || (offsetHour === 14 && offsetMinute === 0)));
}
export function assertModuleSemanticStorageContract(storage) {
    const invalidEntity = storage.entities.find((entity) => !Array.isArray(entity.checkConstraints) ||
        entity.columns.some((column) => !column.fieldContract ||
            column.fieldContract.schemaVersion !==
                'northstar.module-field-contract/v1' ||
            !column.fieldContract.temporal));
    const invalidRelation = storage.relations.find((relation) => relation.archiveBehavior !== 'restrict' &&
        relation.archiveBehavior !== 'retainReference');
    if (invalidEntity || invalidRelation) {
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'pinned storage lacks the required semantic enforcement contract', invalidRelation?.relationId ?? invalidEntity?.entityId ?? null);
    }
}
/**
 * The compiler-owned marker is the entire dispatch key. Module identity,
 * entity identity, and domain-specific families are intentionally absent.
 */
export function legalEntityReadScopeRequirement(entity) {
    if (!Object.hasOwn(entity, 'legalEntity'))
        return null;
    const legalEntity = entity.legalEntity;
    if (!legalEntity ||
        legalEntity.column !== 'legal_entity_id' ||
        legalEntity.familyClassification !== 'entityOwned' ||
        legalEntity.immutableAfterCreate !== true ||
        legalEntity.nullable !== false ||
        legalEntity.postgresqlType !== 'uuid' ||
        legalEntity.referencedFamilyId !== 'legal_entity') {
        throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'entity-owned storage has an invalid legal-entity scope descriptor', entity.entityId);
    }
    safeIdentifier(legalEntity.column);
    return Object.freeze({ column: legalEntity.column, kind: 'legalEntity' });
}
function masterExistenceKey(master, ids) {
    return `legal-entity-master:${master.physicalTableName}:${ids.join(',')}`;
}
async function verifyLegalEntityReadScope(client, snapshot, storage, value, readEntities) {
    const required = [];
    for (const entity of readEntities) {
        const requirement = legalEntityReadScopeRequirement(entity);
        if (requirement)
            required.push({ entity, requirement });
    }
    if (required.length === 0)
        return null;
    if (value === null || value === undefined) {
        throw failure('MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED', 'entity-owned reads require an issued legal-entity read scope', required[0].entity.entityId);
    }
    const legalEntityIds = value.legalEntityIds;
    const masters = storage.entities.filter((entity) => entity.legalEntityMaster !== undefined);
    if (masters.length !== 1) {
        throw failure('MODULE_STORAGE_TARGET_MALFORMED', 'entity-owned storage requires exactly one legal-entity master', required[0].entity.entityId);
    }
    const master = masters[0];
    safeIdentifier(master.physicalTableName);
    safeIdentifier(master.recordIdentity.column);
    const readMaster = async () => {
        const result = await client.query(`SELECT ${quoted(master.recordIdentity.column)}::text AS legal_entity_id
       FROM north_star_module.${quoted(master.physicalTableName)}
      WHERE ${quoted(master.recordIdentity.column)} = ANY($1::uuid[])`, [[...legalEntityIds]]);
        return result.rows.map((row) => requiredUuid(row.legal_entity_id, 'legalEntityId'));
    };
    const existingIds = new Set(snapshot
        ? await snapshot.memo(masterExistenceKey(master, legalEntityIds), readMaster)
        : await readMaster());
    const missingId = legalEntityIds.find((legalEntityId) => !existingIds.has(legalEntityId));
    if (missingId) {
        throw failure('MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND', 'issued legal-entity read scope contains no tenant-visible entity', missingId);
    }
    return Object.freeze({ legalEntityIds });
}
function appendLegalEntityReadScopePredicate(entity, readScope, values, predicates, alias) {
    // The company master identifies itself by its primary key. Its list's
    // restriction comes from memberships for that list permission.
    const columnName = entity.legalEntityMaster && readScope?.companyListOnly
        ? entity.recordIdentity.column
        : legalEntityReadScopeRequirement(entity)?.column;
    if (!columnName)
        return;
    if (!readScope) {
        throw failure('MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED', 'verified legal-entity read scope is absent during predicate lowering', entity.entityId);
    }
    const column = alias ? qualified(alias, columnName) : quoted(columnName);
    predicates.push(`${column} = ANY(${parameter(values, [...readScope.legalEntityIds])}::uuid[])`);
}
function legalEntityReadScopeJoinConjunction(entity, readScope, values, alias) {
    const requirement = legalEntityReadScopeRequirement(entity);
    if (!requirement)
        return '';
    if (!readScope) {
        throw failure('MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED', 'verified legal-entity read scope is absent during join lowering', entity.entityId);
    }
    return `
          AND ${qualified(alias, requirement.column)} = ANY(${parameter(values, [...readScope.legalEntityIds])}::uuid[])`;
}
function createChanges(contract, input, logicFields = new Map()) {
    const changes = [
        Object.freeze({
            classification: 'INTERNAL',
            fieldId: 'recordLifecycle',
            newState: valueState('created'),
            oldState: Object.freeze({ state: 'ABSENT' }),
        }),
    ];
    if (input.systemInput) {
        changes.push(Object.freeze({
            classification: input.systemInput.contract.classification,
            fieldId: input.systemInput.contract.argumentKey,
            newState: valueState(input.systemInput.value),
            oldState: Object.freeze({ state: 'ABSENT' }),
        }));
    }
    for (const [fieldId, value] of Object.entries(input.patch).sort(compareEntry)) {
        changes.push(Object.freeze({
            classification: fieldClassification(contract, fieldId, logicFields),
            fieldId: auditFieldId(fieldId),
            newState: valueState(value),
            oldState: Object.freeze({ state: 'ABSENT' }),
        }));
    }
    for (const [relationId, recordId] of Object.entries(input.relations).sort(compareEntry)) {
        changes.push(Object.freeze({
            classification: 'INTERNAL',
            fieldId: auditFieldId(relationId),
            newState: valueState(recordId),
            oldState: Object.freeze({ state: 'ABSENT' }),
        }));
    }
    return Object.freeze(changes);
}
function updateChanges(contract, prior, patch, logicFields = new Map()) {
    if (Object.keys(patch).length === 0) {
        throw failure('MODULE_PATCH_EMPTY', 'update patch must not be empty');
    }
    return Object.freeze(Object.entries(patch)
        .sort(compareEntry)
        .map(([fieldId, value]) => Object.freeze({
        classification: fieldClassification(contract, fieldId, logicFields),
        fieldId: auditFieldId(fieldId),
        newState: valueState(value),
        oldState: valueState(prior.values[fieldId] ?? null),
    })));
}
function fieldClassification(contract, fieldId, 
/** SANDBOXED-LOGIC-2 (review S2): fields a logic block set on this write. */
logicFields = new Map()) {
    const field = contract?.fields.find((candidate) => candidate.fieldId === fieldId) ??
        contract?.assignedFields?.find((candidate) => candidate.fieldId === fieldId) ??
        contract?.derivedFields?.find((candidate) => candidate.fieldId === fieldId);
    if (!field &&
        (contract?.quantityEntries?.some((b) => quantityOutputs(b).includes(fieldId)) ||
            // LOOKUP-KEEP-1: what was looked up, and where, is nobody's input.
            startingValues(contract?.resolvedValues).some((rule) => startingValueFields(rule).includes(fieldId))))
        return 'INTERNAL';
    if (!field && logicFields.has(fieldId))
        return logicFields.get(fieldId);
    if (!field) {
        throw failure('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'pinned operation lacks canonical field classification', fieldId);
    }
    return field.classification;
}
function valueState(value) {
    return value === null
        ? Object.freeze({ state: 'CLEARED' })
        : Object.freeze({ state: 'VALUE', value });
}
export function auditFieldId(canonicalId) {
    const readable = canonicalId.replaceAll(/[^A-Za-z0-9_.-]/g, '.');
    return readable.length <= 120
        ? readable
        : `field.${createHash('sha256').update(canonicalId).digest('hex')}`;
}
function eventTypeFor(operationId) {
    return operationId.includes(':operation.')
        ? operationId.replace(':operation.', ':event.')
        : `${operationId}.event`;
}
function classified(classification, value) {
    return Object.freeze({ classification, value });
}
function requiredEntity(target, entityId) {
    const entity = target.entities.find((candidate) => candidate.entityId === entityId);
    if (!entity) {
        throw failure('MODULE_ENTITY_UNSUPPORTED', 'entity has no storage target');
    }
    safeIdentifier(entity.physicalTableName);
    return entity;
}
function requireMutation(rowCount) {
    if (rowCount !== 1) {
        throw failure('MODULE_MUTATION_PRECONDITION_FAILED', 'module mutation did not match one current record');
    }
}
function parameter(values, value) {
    values.push(value);
    return `$${String(values.length)}`;
}
function databaseValue(value) {
    if (Array.isArray(value) || isRecord(value)) {
        throw failure('MODULE_VALUE_UNSUPPORTED', 'ordinary module fields accept scalar values only');
    }
    return value;
}
function immutableDatabaseValue(value) {
    if (isRecord(value)) {
        const address = SavedAddressSchema.safeParse(value);
        if (address.success)
            return addressJson(address.data);
    }
    if (value === null ||
        typeof value === 'boolean' ||
        typeof value === 'string') {
        return value;
    }
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (value instanceof Date)
        return value.toISOString();
    if (typeof value === 'bigint')
        return value.toString();
    throw failure('MODULE_VALUE_MALFORMED', 'database returned a non-DTO value');
}
function requireRecord(value, name) {
    if (!isRecord(value)) {
        throw failure('MODULE_INPUT_MALFORMED', `${name} must be an object`);
    }
    return value;
}
function immutableRecord(value, name) {
    if (value === undefined)
        return Object.freeze({});
    return requireRecord(value, name);
}
function uuidRecord(value, name) {
    const record = immutableRecord(value, name);
    return Object.freeze(Object.fromEntries(Object.entries(record).map(([key, entry]) => [
        key,
        requiredUuid(entry, `${name}.${key}`),
    ])));
}
function assertAllowedKeys(value, allowed) {
    const allowedSet = new Set(allowed);
    if (Object.keys(value).some((key) => !allowedSet.has(key))) {
        throw failure('MODULE_INPUT_MALFORMED', 'operation input has unknown keys');
    }
}
function requiredRevision(value) {
    if (!Number.isSafeInteger(value) || Number(value) < 1) {
        throw failure('MODULE_INPUT_MALFORMED', 'expectedRevision must be a positive safe integer');
    }
    return Number(value);
}
function boundedLimit(value, maximum) {
    if (value === undefined)
        return maximum;
    if (!Number.isSafeInteger(value) || Number(value) < 1) {
        throw failure('MODULE_INPUT_MALFORMED', 'limit must be a positive integer');
    }
    return Math.min(Number(value), maximum);
}
function optionalBoolean(value, fallback) {
    if (value === undefined)
        return fallback;
    if (typeof value !== 'boolean') {
        throw failure('MODULE_INPUT_MALFORMED', 'includeArchived must be boolean');
    }
    return value;
}
export function requiredSearchText(value) {
    if (typeof value !== 'string' || value.trim() === '' || value.length > 240) {
        throw failure('MODULE_INPUT_MALFORMED', 'text must be non-blank');
    }
    return value;
}
function optionalSearchMatchMode(value) {
    if (value === undefined || value === 'substring')
        return 'substring';
    if (value === 'prefix')
        return 'prefix';
    throw failure('MODULE_INPUT_MALFORMED', 'matchMode must be prefix or substring');
}
function optionalUuid(value, name) {
    return value === undefined ? null : requiredUuid(value, name);
}
export function requiredUuid(value, name) {
    if (typeof value !== 'string' || !uuidPattern.test(value)) {
        throw failure('MODULE_INPUT_MALFORMED', `${name} must be a UUID`);
    }
    return value;
}
function quoted(identifier) {
    safeIdentifier(identifier);
    return `"${identifier}"`;
}
function qualified(tableAlias, identifier) {
    return `${quoted(tableAlias)}.${quoted(identifier)}`;
}
function safeIdentifier(identifier) {
    if (!identifierPattern.test(identifier)) {
        throw failure('MODULE_STORAGE_IDENTIFIER_INVALID', 'storage identifier is invalid');
    }
}
function hashBytes(domainTag, bytes) {
    return createHash('sha256')
        .update(domainTag, 'utf8')
        .update(Uint8Array.of(0))
        .update(bytes)
        .digest('hex');
}
function compareEntry(left, right) {
    return left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function scopedUniqueFieldLabel(surface, fieldId) {
    if (!isRecord(surface) || !Array.isArray(surface.uniqueFields))
        return undefined;
    for (const field of surface.uniqueFields) {
        if (isRecord(field) &&
            field.fieldId === fieldId &&
            typeof field.label === 'string')
            return field.label;
    }
    return undefined;
}
export function translateModuleProviderError(error, storage, entityId, providerErrorMappings = [], surface, progress = false) {
    const entity = requiredEntity(storage, entityId);
    if (error instanceof ModuleRuntimeInterpreterError)
        return error;
    const code = providerErrorProperty(error, 'code');
    const constraint = providerErrorProperty(error, 'constraint');
    const message = providerErrorProperty(error, 'message');
    if (code === 'P0001' && message && /^PROGRESS_[A-Z_]+$/u.test(message))
        return failure(message, message);
    if (progress && (code === '40P01' || code === '40001'))
        return failure('MODULE_WRITE_RETRYABLE', 'Concurrent write conflict. Retry the operation.');
    if (code === '23505') {
        // A compound operation can also write a child row. PostgreSQL reports
        // the index that actually rejected it; map that name on the pinned release.
        const scopedIndex = storage.entities.some((e) => e.indexes.some((i) => i.indexKind === 'scopedUnique' && i.physicalName === constraint));
        if (constraint && scopedIndex) {
            const fieldId = canonicalUniqueSubject(storage, constraint);
            const label = scopedUniqueFieldLabel(surface, fieldId) ?? fieldId;
            return failure('MODULE_UNIQUE_VIOLATION', `"${label}" already has this value on another active record.`, fieldId, { fieldId });
        }
        const uniquePhysicalName = [
            ...entity.uniqueKeys.map((candidate) => candidate.physicalName),
            ...entity.indexes
                .filter((candidate) => candidate.indexKind === 'caseInsensitiveUnique')
                .map((candidate) => candidate.physicalName),
        ].find((candidate) => candidate === constraint);
        const subjectId = uniquePhysicalName
            ? canonicalUniqueSubject(storage, uniquePhysicalName)
            : entity.entityId;
        // BOOKING-EDGES-1 (C2): the field by its own name, so the form says it
        // beside the field. The key covers archived records too, and the sentence
        // never says which record has the value.
        const label = subjectId === entity.entityId
            ? undefined
            : storage.fieldLabels?.get(subjectId);
        if (label)
            return failure('MODULE_UNIQUE_VIOLATION', `"${label}" already has this value on another record, which may be archived. Enter a different one.`, subjectId, { fieldId: subjectId });
        return failure('MODULE_UNIQUE_VIOLATION', 'module uniqueness contract rejected the value', subjectId);
    }
    if (code === '23503') {
        const relation = storage.relations.find((candidate) => candidate.foreignKey.physicalName === constraint);
        return failure('MODULE_RELATION_VIOLATION', 'module relation contract rejected the value', relation?.relationId ?? entity.entityId);
    }
    const registered = registeredProviderFailure(error, entity.entityId, providerErrorMappings);
    if (registered) {
        return registered;
    }
    return unregisteredProviderFailure(error, entity.entityId);
}
function canonicalUniqueSubject(storage, physicalName) {
    const mapping = storage.physicalMapping.records.find((record) => (record.objectKind === 'constraint' || record.objectKind === 'index') &&
        record.physicalName === physicalName);
    return mapping?.canonicalId.split('#')[0] ?? 'module:field.unknown';
}
function providerErrorProperty(error, property) {
    if (typeof error !== 'object' || error === null)
        return null;
    const value = error[property];
    return typeof value === 'string' ? value : null;
}
function providerBoundaryFailure(error, subjectId, providerErrorMappings) {
    if (error instanceof ModuleRuntimeInterpreterError ||
        error instanceof SharedListContractError) {
        return error;
    }
    return (registeredProviderFailure(error, subjectId, providerErrorMappings) ??
        unregisteredProviderFailure(error, subjectId));
}
/** X5-DOCGEN-3 (I2): a refusal of one raised record, prefixed by its line. */
function namedLineFailure(label, error) {
    if (!label || !(error instanceof ModuleRuntimeInterpreterError))
        return error;
    return carryFault(error, failure(error.code, `${label}: ${error.message}`, error.subjectId, error.details, error.providerMetadata));
}
function failure(code, message, subjectId = null, details = Object.freeze({}), providerMetadata = null) {
    return new ModuleRuntimeInterpreterError(code, message, subjectId, details, providerMetadata);
}
function registeredProviderFailure(error, subjectId, providerErrorMappings) {
    const metadata = providerErrorMetadata(error);
    const providerMessage = providerErrorProperty(error, 'message');
    if (!metadata || !providerMessage)
        return null;
    const registration = providerErrorMappings.find((candidate) => candidate.sqlstate === metadata.sqlstate &&
        candidate.providerMessage === providerMessage);
    if (!registration)
        return null;
    let mapped;
    try {
        mapped = registration.translate(Object.freeze({
            detail: providerErrorProperty(error, 'detail'),
            metadata,
            providerMessage,
            subjectId,
        }));
    }
    catch {
        return failure('MODULE_PROVIDER_ERROR_MAPPING_INVALID', 'registered module provider error mapping failed', subjectId);
    }
    if (mapped === null)
        return null;
    if (!/^[A-Z][A-Z0-9_]{1,79}$/u.test(mapped.code) ||
        mapped.message.trim() === '' ||
        (mapped.subjectId !== null && mapped.subjectId.trim() === '') ||
        Object.values(mapped.details).some((value) => typeof value !== 'string')) {
        return failure('MODULE_PROVIDER_ERROR_MAPPING_INVALID', 'registered module provider error mapping returned an invalid result', subjectId);
    }
    return failure(mapped.code, mapped.message, mapped.subjectId, mapped.details);
}
function unregisteredProviderFailure(error, subjectId) {
    const metadata = providerErrorMetadata(error);
    return carryFault(error, failure('MODULE_PROVIDER_FAILURE', metadata
        ? `module provider rejected the operation (sqlstate=${metadata.sqlstate} relation=${metadata.relationName ?? 'unknown'} constraint=${metadata.constraintName ?? 'unknown'} column=${metadata.columnName ?? 'unknown'})`
        : 'module provider rejected the operation', subjectId, Object.freeze({}), metadata));
}
function providerErrorMetadata(error) {
    const sqlstate = providerErrorProperty(error, 'code');
    if (!sqlstate || !/^[0-9A-Z]{5}$/u.test(sqlstate))
        return null;
    return Object.freeze({
        columnName: providerErrorProperty(error, 'column'),
        constraintName: providerErrorProperty(error, 'constraint'),
        relationName: providerErrorProperty(error, 'table'),
        sqlstate,
    });
}
function validatedProviderErrorMappings(mappings) {
    const keys = new Set();
    return Object.freeze(mappings.map((mapping) => {
        if (!/^[0-9A-Z]{5}$/u.test(mapping.sqlstate) ||
            mapping.providerMessage.trim() === '') {
            throw new TypeError('module provider error mapping is invalid');
        }
        const key = `${mapping.sqlstate}\0${mapping.providerMessage}`;
        if (keys.has(key)) {
            throw new TypeError('module provider error mapping is duplicated');
        }
        keys.add(key);
        return Object.freeze({
            providerMessage: mapping.providerMessage,
            sqlstate: mapping.sqlstate,
            translate: mapping.translate,
        });
    }));
}
export async function verifyReportAuthority(client, view, remaining) {
    const fenced = await holdBusinessWriteFence(client, {
        ...view.pointer,
        releaseId: view.release.releaseId,
    });
    const epoch = await client.query('SELECT platform.lock_current_policy_epoch($1,$2) AS policy_version', [view.tenantId, view.environmentId]);
    if (!fenced ||
        currentPolicyVersionOf(epoch.rows[0]?.policy_version) !==
            view.entryPolicyVersion)
        throw new Error('Report authority changed');
    remaining();
}
