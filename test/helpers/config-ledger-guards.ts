/**
 * SAY-LEDGER-CURE: what can refuse an act of the books (`config-guards.ts` reads
 * it from the database), and the accounts it books on. `LEDGER` and `LOOKS` say
 * of each what no statement tells, and why.
 */
import { all, but, type List, type Look } from './config-guards.js';

/** Every function that stands as a trigger on a table these acts write, and what
 * it is for. One that is not here is new: open it, state what it refuses, and
 * then add it. */
const GUARDS: Readonly<Record<string, string>> = {
  ...all(
    'refuses a person: each of its codes is stated, not known, or explained below',
    `bank_receipt_void_guard fixed_asset_source_guard tax_return_entry_stands
     stock_cost_source_guard bank_post_beside_line stock_finish_held_guard
     ledger_dimension_role_guard bank_match_beside_paper bank_lines_matched_stay
     fixed_asset_withdrawn_guard fixed_asset_guard fixed_asset_close_guard
     ledger_recognition_close_guard currency_close_guard ready_before_close
     ledger_hand_tax_line_agrees stock_negative_policy`,
  ),
  ...all(
    'holds the engine to its own rows, whatever is pressed',
    `program_never_writes standing_never_a_person ledger_entry_balanced
     bank_match_whole open_item_settlement_named ledger_history_paired
     ledger_scheduled_reversal_guard ledger_grant_immutable ledger_grant_receipt
     require_grant_attempt bank_rows_guard bank_line_rows_guard bank_match_sets_guard
     bank_holder_rows_guard ledger_closed_through_audited currency_home_fixed
     currency_exchange_whole currency_exchange_filled_once
     record_move_approvals_immutable bank_totals_follow bank_totals_guard`,
  ),
  ...all(
    'writes beside it, and refuses nothing',
    `ledger_create_company_map ledger_price_difference_origin bank_lines_rows_follow
     bank_match_happened move_approval_passage_over record_move_approval_audit`,
  ),
  reservation_stock_keep:
    'holds what a booking keeps of the stock; no record of the books is one',
};

/** Refusals that nobody meets who presses a button on a page, in any act. */
const NOBODY: Readonly<Record<string, string>> = {
  ...all(
    'what was read is not so any more, or was read by nobody: the page reads it again',
    `ledger.stalePolicy ledger.staleRelease ledger.staleRevision ledger.previewChanged
     ledger.approvalRequired ledger.approvalSpent ledger.approvalExpired
     bank.reconciliationChanged bank.outstandingChanged bank.reviewChanged
     ledger.documentPosted ledger.documentChanged`,
  ),
  ...all(
    'who may press it stands in the rights of the act, and its company is there',
    `ledger.unavailable ledger.companyUnavailable ledger.companyRegistryUnavailable
     fixedAsset.permissionDenied program.needsAPerson program.notAPerson standing.notAPerson`,
  ),
  ...all(
    'how the engine writes: a page sends nothing that sets it off',
    `ledger.requiresReadCommitted ledger.oneEntryPerTransaction ledger.instantWithoutOffset
     ledger.dateBasisRefused ledger.projectionMismatch ledger.receiptUnverified
     ledger.grantImmutable ledger.approvalDelegation import.grantAttemptMismatch
     ledger.appendOnly bank.appendOnly boundary.appendOnly ledger.bindingUnavailable
     ledger.homeAmountMissing ledger.homeAmountWrong ledger.homeUnbalanced
     ledger.tooFewLines ledger.roleMisfit ledger.reversalOriginalRefused
     ledger.takesBackUnnamed ledger.closeUnaudited fixedAsset.immutable
     fixedAsset.amountInvalid fixedAsset.unavailable fixedAsset.calendarRefused
     bank.reconciliationLocked bank.reconciliationExists bank.depositExists
     bank.reconciliationNotCompleted bank.reconciliationNotOpen`,
  ),
  ...all(
    'a box holds less: eighteen digits of an amount, and a day is a day',
    'ledger.amountTooLarge',
  ),
  ...all(
    'what other acts write through the same writer: openings, currencies that are changed or valued, papers that are settled, differences at the bank',
    `ledger.cutoverSealed ledger.openingDateRefused ledger.carryInCounterRefused
     ledger.creditUsedOn ledger.historyUnpaired ledger.settlementHalf ledger.settlementUnbound
     ledger.exchangeUnbound ledger.exchangeHalf ledger.monthEndUnbound ledger.currencyNotHere
     ledger.cashMovedNeeded ledger.cashMovedInvalid ledger.clearingAccount ledger.rateInvalid
     ledger.homeCurrencyFrozen bank.differenceWithoutMatch bank.matchNotWhole bank.partCrosses`,
  ),
  ...all(
    'of a record that books or stocks something else: a move of any type goes by there',
    `stock.numberHeldByBooking stock.askedByKind stock.bookingChanging
     booking.endpointUnavailable booking.unsupportedBinding booking.invalidResourceTimeOff`,
  ),
};

/** What the writer asks of every entry, and one of an act of the company has. */
const PLAIN = all(
  'the engine puts the entry together: two sides, of accounts and amounts that are there, in books that have begun',
  `ledger.invalidEntry ledger.unbalanced ledger.amountNotPositive
   ledger.unrepresentableAmount ledger.accountUnavailable ledger.booksNotStarted
   ledger.reversalUnscheduled`,
);
const NO_MARK = all(
  'its lines name no job, no shop and no tax',
  `ledger.costObjectRole ledger.costObjectUnavailable ledger.dimensionKind
   ledger.dimensionRole ledger.dimensionUnavailable stockFinish.costInStock`,
);
const NO_RECORD = all(
  'its entry is of no record that can stand on a line of the bank',
  'bank.paperLineBooked',
);
const KINDS = all(
  'the kinds of account it takes are none that customers, suppliers or stock post to',
  'ledger.controlRoleRefused ledger.originClaimRequired',
);
/** Guards on `ledger_entries` that look at an entry which is taken back. */
const TAKES_NOTHING_BACK = all(
  'it writes an entry of its own, and the guard asks only one that names what it takes back',
  `bank.receiptDeposited bank.entryMatched bank.entryFinished bank.entryFinishedReopen
   fixedAsset.sourceCapitalized fixedAsset.sourceDisposed taxReturn.filedEntry
   stockCost.sourceInUse`,
);
const NOT_OF_THESE = all(
  'only of a tax return, or of a bill whose cost went into stock (tax_return_file, stock_cost_sources); each is taken back by itself',
  'taxReturn.filedEntry stockCost.sourceInUse',
);
const COPIED = all(
  'it carries what it takes back, at the worth it had',
  `ledger.accountCurrency ledger.currencyTax ledger.currencyKept ledger.currencyNotSetUp
   ledger.rateMissing ledger.rateStale ledger.homeAmountZero`,
);
const AT_HOME = all(
  'a thing that is kept stands in the money of the books alone (currency_line_allowed)',
  Object.keys(COPIED).join(' '),
);
const LATER = all(
  'its day is that of what it stands on, or later, and that is in the books',
  'ledger.beforeBooksStart',
);
const NO_CLOCK = all(
  'it asks nobody which day it is (pressed)',
  'calendar.undeclared',
);
const FIRST = (codes: string) =>
  all('another refusal that is stated comes before it', codes);
/** bank_resolve is one function for all steps of the bank. */
const OTHER_STEP = (codes: string) =>
  all('of another step at the bank: it names no such thing', codes);
// 0525 changes the first receipt lookup inside the step = 'deposit'
// branch of bank_resolve. Matching checks its own entries separately.
const RECEIPT_ONLY = all(
  'only a deposit looks up its first receipt to read the currency of the expected total',
  'bank.notUndepositedReceipt bank.entryUnknown',
);
const BANK_ENTRY = {
  ...{ ...PLAIN, ...NO_MARK, ...NO_RECORD, ...KINDS },
  ...{ ...TAKES_NOTHING_BACK, ...LATER, ...NO_CLOCK },
};
const DOLLARS =
  'ledger.currencyTax ledger.currencyKept ledger.currencyNotSetUp ledger.rateMissing ledger.rateStale ledger.homeAmountZero ledger.accountCurrency';

const OP = 'northstar.app:operation.bookkeeping_';
const JOURNAL = 'northstar.app:entity.bookkeeping_draft';
const open = (act: string) => `${act}: not pressed`;
/** Every act of the books that is stated. */
export const LOOKS: Readonly<Record<string, Look>> = {
  [`${OP}draft_post`]: {
    runs: ['ledger_apply_document_post'],
    not: {
      ...{ ...TAKES_NOTHING_BACK, ...NO_CLOCK },
      ...all(
        'it stands ready when it is posted, and the page sends no more',
        'ledger.notReady ledger.invalidOperation ledger.invalidEntry ledger.reversalUnscheduled',
      ),
    },
    unknown: {
      'journal in another currency': `ledger.currencyNeedsReview ledger.currencyTax
        ledger.currencyKept ledger.rateMissing ledger.rateStale
        ledger.homeAmountZero ledger.accountCurrency`,
      // Where a design lets its lines name one.
      'operations.documentPosting.costObject':
        'ledger.costObjectRole ledger.costObjectUnavailable stockFinish.costInStock',
      'operations.documentPosting.dimensions':
        'ledger.dimensionKind ledger.dimensionRole ledger.dimensionUnavailable',
      'operations.documentPosting.handTax':
        'ledger.handTaxElsewhere ledger.handTaxMissing ledger.handTaxUnknown ledger.handTaxAmbiguous',
    },
    accounts: { 'the account of each line': 'ledger.accountInactive' },
  },
  [`turnBack ${OP}draft_post`]: {
    runs: ['ledger_apply_turn_back'],
    not: {
      ...{ ...PLAIN, ...NOT_OF_THESE, ...KINDS, ...COPIED, ...LATER },
      ...all('the page sends the day', 'ledger.invalidOperation'),
      ...all(
        'only what waits for the bank and was booked by a paper or a rule goes into a deposit; and the other is said of a rule alone',
        'bank.receiptDeposited bank.entryFinishedReopen',
      ),
      ...all(
        'what turns back brings nothing in (bank_post_beside_line)',
        'bank.paperLineBooked',
      ),
      ...all(
        'the exact opposite takes the accounts as they are (pressed)',
        'ledger.accountInactive',
      ),
    },
    unknown: {
      'operations.documentPosting.costObject':
        'ledger.costObjectRole ledger.costObjectUnavailable stockFinish.costInStock',
      'operations.documentPosting.dimensions':
        'ledger.dimensionKind ledger.dimensionRole ledger.dimensionUnavailable',
    },
    accounts: { 'the account of each line': null },
  },
  [`${OP}books_start_set`]: {
    runs: ['ledger_apply_books_start'],
    not: all('the page sends the day', 'ledger.invalidOperation'),
  },
  [`${OP}account_put`]: { runs: ['ledger_apply_account_put'] },
  [`${OP}chart_setup`]: {
    runs: ['ledger_apply_chart_setup'],
    not: FIRST('ledger.accountKindFixed'),
  },
  [`${OP}stock_setup`]: {
    runs: ['ledger_apply_stock_setup'],
    not: {
      ...FIRST(
        'ledger.booksNotStarted stockSetup.accountKind stockSetup.costNotUsed',
      ),
      ...all('the page sends the choices', 'ledger.invalidOperation'),
    },
  },
  [`${OP}books_close`]: {
    runs: ['ledger_apply_books_close'],
    not: all(
      'the page sends the day',
      'ledger.invalidOperation fixedAsset.invalidMonth',
    ),
    unknown: {
      [open('ledger_books_close')]:
        `ledger.currencyNotSetUp ledger.rateMissing ledger.rateStale
        recognition.roleNotIncome recognition.accountRetired ledger.ambiguousRole
        ledger.unmappedRole ledger.accountInactive ledger.accountUnavailable`,
      // A section of its own, which no block states.
      readyBefore: 'readyBefore.boundaryUnnamed readyBefore.unasked',
    },
  },
  [`${OP}books_reopen`]: {
    runs: ['ledger_apply_books_reopen'],
    not: {
      ...all('the page sends the day', 'ledger.invalidOperation'),
      ...all(
        'these guards ask only a day that moves on (NEW.closed_through > OLD.closed_through; action close)',
        `ledger.closeRecognitionDue recognition.roleNotIncome recognition.accountRetired
         ledger.ambiguousRole ledger.unmappedRole ledger.accountInactive
         ledger.accountUnavailable ledger.closeDepreciationUnfinished fixedAsset.invalidMonth
         ledger.closeCurrencyDue ledger.currencyNotSetUp ledger.rateMissing ledger.rateStale
         readyBefore.boundaryUnnamed readyBefore.unasked`,
      ),
    },
  },
  [`${OP}bank_deposit`]: {
    runs: ['bank_apply_deposit'],
    not: {
      ...BANK_ENTRY,
      ...OTHER_STEP(
        'bank.depositUnavailable bank.reconciliationAmbiguous bank.reconciliationUnavailable',
      ),
    },
    unknown: {
      payouts: `pay.unavailable pay.payoutBefore pay.payoutDiffers pay.payoutNotSent
        pay.trial pay.broughtAlready pay.partNotTakenBack pay.partNotBooked
        pay.payoutOnlyCosts`,
      [open('bank_deposit')]: DOLLARS,
    },
    accounts: {
      'the bank account': 'bank.accountNotBank',
      'the account where the money waits': 'ledger.accountInactive',
    },
  },
  [`${OP}bank_deposit_void`]: {
    runs: ['bank_apply_deposit_void'],
    not: {
      ...{ ...BANK_ENTRY, ...COPIED, ...FIRST('ledger.accountInactive') },
      ...RECEIPT_ONLY,
      ...OTHER_STEP(
        'bank.accountUnknown bank.amountInvalid bank.reconciliationAmbiguous bank.reconciliationUnavailable',
      ),
    },
    accounts: {
      'the bank account': 'bank.accountRetired',
      'the account where the money waited': 'bank.accountRetired',
    },
  },
  [`${OP}bank_statement`]: {
    runs: ['bank_apply_statement'],
    not: {
      ...RECEIPT_ONLY,
      ...OTHER_STEP(
        'bank.depositUnavailable bank.reconciliationAmbiguous bank.reconciliationUnavailable',
      ),
      ...FIRST('bank.amountInvalid'),
      ...all('every day comes from a box for a day', 'ledger.invalidEntry'),
    },
    unknown: {
      'lines of the bank': `bank.linesUnsure bank.lineBound bank.lineMatched bank.lineBooked
        bank.holderUnavailable bank.holderNamesNobody bank.accountHeld bank.rowUnavailable
        bank.rowsChanged bank.rowAnswer bank.dayClosed calendar.undeclared
        bank.accountHasNoLines bank.reasonRequired bank.importUnavailable
        bank.importTakenBack bank.importOfReconciliation bank.importOfConnection
        bank.notYourImport bank.linesBound bank.importConnectionFirst
        bank.importReplacedSince bank.importCameAgain bank.linesChanged bank.nothingNew
        bank.noLines bank.balancesRequired`,
    },
  },
  [`${OP}bank_match`]: {
    runs: ['bank_apply_match'],
    not: {
      ...{ ...BANK_ENTRY, ...COPIED },
      ...but(RECEIPT_ONLY, 'bank.entryUnknown'),
      ...OTHER_STEP('bank.amountInvalid bank.depositUnavailable'),
    },
    unknown: {
      'matches of parts': `bank.lineUnavailable bank.lineTaken bank.differenceOneLine
        bank.entryLeft bank.partsDoNotAddUp bank.differenceNeedsRight
        bank.differenceAccount bank.matchUndone bank.matchUnavailable bank.asksAPerson
        bank.accountNotBank`,
    },
    accounts: {
      'the bank account, where a fee is taken back': 'ledger.accountInactive',
      'the account of that fee': 'ledger.accountInactive',
    },
  },
  [`${OP}bank_line_post`]: {
    runs: ['bank_apply_line_post'],
    not: {
      ...but(BANK_ENTRY, 'ledger.beforeBooksStart'),
      ...FIRST('ledger.accountInactive'),
      ...RECEIPT_ONLY,
      ...OTHER_STEP('bank.amountInvalid bank.depositUnavailable'),
    },
    unknown: {
      [open('bank_line_post')]: DOLLARS,
      [open('bank_match')]: 'bank.reconciliationAmbiguous',
    },
    accounts: {
      'the bank account': 'bank.accountNotBank',
      'the account of the fee': 'bank.feeAccountRefused',
      'the account of the interest': 'bank.interestAccountRefused',
    },
  },
  ...Object.fromEntries(
    ['complete', 'reopen'].map((step): [string, Look] => [
      `${OP}bank_${step}`,
      {
        runs: [`bank_apply_${step}`],
        not: {
          ...RECEIPT_ONLY,
          ...OTHER_STEP('bank.amountInvalid bank.depositUnavailable'),
        },
        unknown: { [open('bank_match')]: 'bank.reconciliationAmbiguous' },
      },
    ]),
  ),
  [`${OP}bank_discard`]: {
    runs: ['bank_apply_discard'],
    not: {
      ...{ ...BANK_ENTRY, ...COPIED },
      ...RECEIPT_ONLY,
      ...OTHER_STEP('bank.amountInvalid bank.depositUnavailable'),
      ...all(
        'it writes no entry: a match that did has to be taken back before (bank.postedLinesBound)',
        'ledger.closedBooks ledger.accountInactive bank.matchUndone',
      ),
    },
    unknown: { [open('bank_match')]: 'bank.reconciliationAmbiguous' },
    accounts: { 'none: it writes no entry': null },
  },
  [`${OP}fixed_asset_accounts`]: {
    runs: ['ledger_apply_fixed_asset_accounts'],
    not: all('the page sends the numbers', 'ledger.invalidOperation'),
  },
  [`${OP}fixed_asset_register`]: {
    runs: ['ledger_apply_fixed_asset_register'],
    not: {
      ...all(
        'the page sends its boxes',
        'ledger.invalidOperation ledger.invalidEntry',
      ),
      ...all(
        'each press makes a new one, under a number of its own',
        'fixedAsset.alreadyRegistered fixedAsset.recordRegistered',
      ),
      ...all(
        'without books there are no accounts to choose, and that is stated',
        'ledger.closedBooks',
      ),
    },
    unknown: {
      'how things wear': `calendar.undeclared fixedAsset.wayUnknown fixedAsset.rateNeeded
        fixedAsset.rateUnasked fixedAsset.rateOutside fixedAsset.halfLife
        fixedAsset.reviewChanged fixedAsset.wearOf fixedAsset.wearSame
        fixedAsset.wearNoChange fixedAsset.wearBooked fixedAsset.fullyDepreciated
        fixedAsset.halfBooked fixedAsset.halfYear fixedAsset.periodOutOfLife
        fixedAsset.accountUnknown`,
    },
  },
  [`${OP}fixed_asset_run`]: {
    runs: [
      ...['ledger_apply_fixed_asset_run', 'fixed_asset_run_pending'],
      'fixed_asset_run_post',
    ],
    not: {
      ...{ ...PLAIN, ...NO_MARK, ...NO_RECORD, ...KINDS, ...AT_HOME },
      ...{ ...TAKES_NOTHING_BACK, ...FIRST('ledger.accountInactive') },
      ...FIRST('ledger.beforeBooksStart ledger.invalidOperation'),
      ...all(
        'the plan that was read holds only what is due (fixed_asset_run_plan)',
        `fixedAsset.withdrawn fixedAsset.invalidMode fixedAsset.runUnavailable
         fixedAsset.futurePeriod fixedAsset.notInService fixedAsset.fullyDepreciated
         fixedAsset.periodSkipped fixedAsset.previewChanged`,
      ),
    },
    unknown: {
      'how things wear': 'fixedAsset.wayUnknown fixedAsset.periodOutOfLife',
    },
    accounts: {
      'the cost of wear': 'fixedAsset.accountRefused',
      'the wear so far': 'fixedAsset.accountRefused',
      'both, where a month is undone': null,
    },
  },
  [`${OP}fixed_asset_dispose`]: {
    runs: ['ledger_apply_fixed_asset_dispose'],
    not: {
      ...{ ...PLAIN, ...NO_MARK, ...NO_RECORD, ...KINDS, ...AT_HOME },
      ...{
        ...TAKES_NOTHING_BACK,
        ...LATER,
        ...FIRST('ledger.accountInactive'),
      },
      ...all('the page sends its boxes', 'ledger.invalidOperation'),
    },
    accounts: {
      'what it cost': 'fixedAsset.accountRefused',
      'the wear so far': 'fixedAsset.accountRefused',
      'what is gained or lost': 'fixedAsset.accountRefused',
      'where the money goes': 'fixedAsset.accountRefused',
    },
  },
  [`repeat ${JOURNAL}`]: { runs: ['ledger_repeat_put'] },
  [`repeat ${JOURNAL} month`]: {
    runs: ['ledger_repeat_take'],
    not: all(
      'it was right when it was set up, and nobody writes to it since',
      'ledger.repeatInvalid ledger.repeatUnbalanced',
    ),
    unknown: {
      'drafts of the daily run':
        'ledger.repeatRunRight ledger.repeatRunOff ledger.repeatRunEarlier',
    },
  },
};
/** A rule of a company, by its two actions; which needs one has hangs on the
 * accounts and the jobs it names, so they are asked of a design with all. */
const RULE = {
  ...all(
    'how the engine reads the rule: the compiler proves it, or two press at once',
    `postingRule.bindingUnavailable postingRule.recordChanged postingRule.unbalanced
     postingRule.alreadyPosted`,
  ),
  ...all(
    'of another action while it is booked, and stated there',
    `postingRule.leftPosted postingRule.recordPosted postingRule.currencyChanged
     postingRule.dateChanged`,
  ),
  ...all(
    'its day and its currency are musts of the form, which takes only currencies the books know (pressed)',
    'postingRule.dateMissing ledger.unknownCurrency',
  ),
  ...all(
    'a rule names no kind that customers, suppliers or a tax post to, and a job only where income or cost is booked (posting-rule.ts)',
    'ledger.controlRoleRefused ledger.currencyTax ledger.costObjectRole',
  ),
};
const RULE_UNKNOWN = {
  // `gapOf`: a mark that is no job, and a job whose goods go into stock.
  'rule ': `ledger.dimensionKind ledger.dimensionRole ledger.dimensionUnavailable
    stockFinish.costInStock`,
};
export const RULE_LOOKS: Readonly<Record<'post' | 'reverse', Look>> = {
  post: {
    runs: ['posting_rule_step'],
    not: {
      ...but(PLAIN, 'ledger.booksNotStarted'),
      ...{ ...TAKES_NOTHING_BACK, ...RULE },
    },
    unknown: RULE_UNKNOWN,
    accounts: {
      'the account named for each kind': 'postingRule.namedOff',
      'the account used at the journal writer': 'ledger.accountInactive',
    },
  },
  reverse: {
    runs: ['posting_rule_step'],
    not: {
      ...{ ...PLAIN, ...RULE, ...NOT_OF_THESE, ...KINDS, ...COPIED, ...LATER },
      ...all(
        'only of the action that books',
        `postingRule.negativeAmount postingRule.amountMissing postingRule.roleUnmapped
         postingRule.fractionalMinorUnit postingRule.forwardDate`,
      ),
      ...all(
        'the reverse returns the opposite of the held entry before the first nonzero leg asks about its rule or picks an account',
        `postingRule.roleAmbiguous postingRule.roleSetAside postingRule.namedOff
         postingRule.still postingRule.beforeSwitchedOn`,
      ),
      ...all(
        'the exact opposite takes accounts and jobs as they are',
        'ledger.accountInactive ledger.costObjectUnavailable',
      ),
      ...all(
        'what takes back brings nothing in (bank_post_beside_line)',
        'bank.paperLineBooked',
      ),
      ...all('said of a rule by its own code', 'bank.entryFinished'),
    },
    unknown: RULE_UNKNOWN,
    accounts: { 'the account named for each kind': null },
  },
};
export const LEDGER: List = { guards: GUARDS, nobody: NOBODY };
