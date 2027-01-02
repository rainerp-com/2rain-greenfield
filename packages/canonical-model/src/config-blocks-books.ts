/**
 * SAY-LEDGER: what the ledger's own acts ask, those that a company can put
 * behind a button on any page (`books-acts.ts`): the first day of the books,
 * accounts, closing and opening a month, the bank, things that are kept; and a
 * journal that is typed by hand, with its opposite. What a person is asked comes
 * from that catalogue and is not said again here. What refuses it stands in the
 * database, in the function that `ledger-capability-executor.ts` names for the
 * act; its name is beside each group.
 *
 * What is stated was pressed on PostgreSQL (`config-books.proof.ts`).
 */
import type { ActContract, ActValue, Behavior } from './act-behavior.js';
import { BOOKS_ACTS, type BooksAct } from './books-acts.js';
import {
  accountFor,
  BOOKS_BEGUN,
  BOOKS_SETTING,
  type StatedAct,
} from './config-blocks-papers.js';
import { ACCOUNT_KINDS } from './account-kinds.js';
import { keptTo } from './config-blocks-bills.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Act,
  type Need,
  type Runs,
  type Statement,
  type Value,
  type Want,
  type Where,
} from './config-contract.js';
import {
  FIXED_ASSET_CAPABILITY_IDS,
  FIXED_ASSET_STEPS,
  type FixedAssetStep,
} from './fixed-asset-capabilities.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { active, rows, target, type Json } from './record-fact.js';

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const LEDGER = 'northstar.ledger:capability.';
/** The acts of things that are kept, by the names their own contract gives. */
const ASSET_ACTS = Object.fromEntries(
  FIXED_ASSET_STEPS.map((step) => [
    step,
    FIXED_ASSET_CAPABILITY_IDS[step].slice(LEDGER.length),
  ]),
) as Readonly<Record<FixedAssetStep, string>>;
const KIND = 'northstar.ledger:role.';
const capabilityOf = (op: Json) => target((op.effect as Json).capability);
/** The type whose records are the companies: what it reads back. */
const companyOf = (design: unknown, op: Json) =>
  target(
    live(design, 'queries').find(
      ({ queryId }) => queryId === target(op.readBack),
    )?.sourceEntity,
  );
const operationOf = (design: unknown, act: string) =>
  live(design, 'operations').find((op) => capabilityOf(op) === LEDGER + act);
const rightOf = (design: unknown, act: string) =>
  target(operationOf(design, act)?.permission) || LEDGER + act;

/** The set-up value “the first day of the books”. */
export const BOOKS_START = 'firstDayOfTheBooks';
const START_PAGE = 'Set the first day of the books (books start)';
const ACCOUNT_PAGE = 'Add or change an account (put account)';
const booksStart = (design: unknown): ActValue => ({
  is: 'setUp',
  label: 'the first day of the books',
  page: START_PAGE,
  permissionId: rightOf(design, 'ledger_books_start'),
});
/** Whether the books have begun is a setting of the company; this act is
 * refused until they have. */
export const onceBegun = (
  design: unknown,
  refusal = 'ledger.booksNotStarted',
): Pick<ActContract, 'values' | 'choices'> => ({
  values: { [BOOKS_START]: booksStart(design) },
  choices: [
    {
      id: 'books',
      label:
        'Have the books of the company begun (“Set the first day of the books”)?',
      width: 'company',
      setting: BOOKS_SETTING,
      answers: [
        {
          id: 'notBegun',
          label: 'Not yet: nothing can be booked',
          needs: [{ value: BOOKS_START, refusal }],
        },
        { id: BOOKS_BEGUN, label: 'Yes' },
      ],
    },
  ],
});

/** One refusal that hangs on what is typed, or on how the books stand then. */
type Line = readonly [refusal: string, says: string, cure: string];
interface Stated {
  /** By which refusal it stops while the books have not begun. */
  readonly begun?: string;
  readonly calendar?: true;
  /** An account of one of these kinds has to be there, and the refusal. */
  readonly accounts?: readonly (readonly [
    refusal: string,
    ...kinds: readonly string[],
  ])[];
  /** What is refused where a box is left empty, if it is not the plain one. */
  readonly empty?: Readonly<Record<string, string>>;
  readonly lines: readonly Line[];
  /** What it takes without a word and another act then refuses: told as a hint. */
  readonly later?: readonly (readonly [says: string, cure: string])[];
  /** What can refuse it as well, and nobody has pressed. */
  readonly unpressed?: string;
}
const PLAIN = 'ledger.invalidOperation';
/** Of a day that is left empty: `ledger_civil_date`. */
const NO_DAY = 'ledger.invalidEntry';
/** An account that was chosen, named or booked on, and switched off since: one
 * need of every act that books on it, by the code that this act gives. Only what
 * writes the exact opposite of an entry does not ask it (`ledger_write_entry`). */
export const switchedOff = (refusal: string, whose: string): Line => [
  refusal,
  `${whose} has to be in use still`,
  'Put the account back in use.',
];
const CLOSED: Line = [
  'ledger.closedBooks',
  'the day may not be in a month that is closed',
  'Name a later day, or open that month again.',
];
/** `bank_post_beside_line`: whatever books and can be put on a line of the bank. */
export const PAPER_LINE: Line = [
  'bank.paperLineBooked',
  'it may not stand on a line of the bank that something else booked already',
  'Take it off that line, or undo the match of the line.',
];
/** bank_resolve: an account is named by its number. */
const NO_ACCOUNT: Line = [
  'bank.accountUnknown',
  'the bank account has to be there',
  'Choose one that is offered.',
];
const REASON: Line = [
  'bank.reasonRequired',
  'a reason has to be given',
  'Type why.',
];
const NO_STATEMENT: Line = [
  'bank.reconciliationUnavailable',
  'the account needs a statement that is open',
  'Bring in a bank statement first.',
];

/** By the capability, as its function refuses (`ledger_apply_*`, `bank_apply_*`). */
const ACTS: Readonly<Record<string, Stated>> = {
  // ledger_set_books_start behind it.
  ledger_books_start: {
    empty: { date: NO_DAY },
    unpressed:
      'stock that is kept in the books already (ledger.booksStartStock)',
    lines: [
      [
        'ledger.priorChanged',
        'the first day as it is now has to be named with it',
        'Read the page again.',
      ],
      [
        'ledger.booksStartLocked',
        'nothing but openings that were taken back may stand in the books, nor an old paper that was brought in',
        'Leave the day as it is, and correct what is booked.',
      ],
      [
        'ledger.booksStartUsed',
        'no month may be closed, and no bank statement may be there',
        'Open the months again, and throw the statement away.',
      ],
    ],
  },
  ledger_account_put: {
    begun: 'ledger.booksNotStarted',
    unpressed:
      'the account of a sales tax (ledger.taxAccountKind, ledger.taxAccountInactive, ledger.taxAccountChanged, ledger.taxUnknown)',
    lines: [
      [
        'ledger.priorChanged',
        'an account with that number may not be there already, unless its name is given with it',
        'Choose another number, or change the account that has it.',
      ],
      [
        'ledger.accountKindFixed',
        'the kind of an account that is there stays as it is',
        'Add another account of that kind.',
      ],
      [
        'ledger.unknownAccountKind',
        'the kind has to be one that is offered',
        'Choose one of the kinds.',
      ],
    ],
  },
  ledger_chart_setup: {
    begun: 'ledger.chartBeforeBooksStart',
    lines: [
      [
        'ledger.unknownStarter',
        'the ready accounts have to be a set that is offered, in its version',
        'Choose one that is offered.',
      ],
      [
        'ledger.chartCodeTaken',
        'none of their numbers may be there already',
        'Add the accounts that are missing one by one.',
      ],
    ],
  },
  // ledger_close_findings behind it.
  ledger_books_close: {
    begun: 'ledger.booksNotStarted',
    empty: { date: NO_DAY },
    calendar: true,
    unpressed:
      'a journal that is still to be reversed by then, income or cost that is still to be spread, money in another currency that is still to be valued, months with very many entries or papers, and a company whose papers cannot be counted (ledger.closeReversalDue, closeRecognitionDue, closeCurrencyDue, closeExceptionsTooMany, closeCheckTooLarge, closeCoverageUnknown, closeProjectionMismatch, calendarUnavailable)',
    lines: [
      // fixed_asset_close_guard, on `ledger_companies`.
      [
        'ledger.closeDepreciationUnfinished',
        'no wear of these months may be booked for some things and refused for others',
        'Book the wear of that month again.',
      ],
      [
        'ledger.closePriorChanged',
        'the day through which they are closed now has to be named with it',
        'Read the page again.',
      ],
      [
        'ledger.closeNotForward',
        'the day has to be after the one through which they are closed',
        'Name a later day.',
      ],
      [
        'ledger.closeBeforeBooksStart',
        'the day may not be before the first day of the books',
        'Name a later day.',
      ],
      [
        'ledger.closeFuture',
        'the day has to be over',
        'Name a day before today.',
      ],
      [
        'ledger.closeNotYearEnd',
        'a year is closed through its last day',
        'Name the last day of the financial year.',
      ],
      [
        'ledger.closeExceptionsChanged',
        'papers that are not in the books yet have to be agreed to',
        'Read which ones they are, and agree to them.',
      ],
    ],
  },
  ledger_books_reopen: {
    begun: 'ledger.booksNotStarted',
    empty: {
      ...{ date: NO_DAY, reason: 'ledger.reopenReasonRequired' },
      expectedPrior: 'ledger.closePriorChanged',
    },
    lines: [
      [
        'ledger.closePriorChanged',
        'the day through which they are closed now has to be named with it',
        'Read the page again.',
      ],
      [
        'ledger.reopenNotBack',
        'a month has to be closed, and the day before its end',
        'Name an earlier day.',
      ],
    ],
  },
  // `stock-setup-review.ts` refuses first, then ledger_apply_stock_setup.
  ledger_stock_setup: {
    begun: 'stockAccounting.unavailable',
    accounts: [
      ['stockSetup.reviewRefused', 'inventory_asset'],
      ['stockSetup.reviewRefused', 'accrued_liability'],
    ],
    empty: {
      operationId: 'stockSetup.reviewRefused',
      inventoryAccount: 'stockSetup.reviewRefused',
      clearingAccount: 'stockSetup.reviewRefused',
      permanent: 'stockSetup.permanenceNotConfirmed',
    },
    unpressed:
      'stock that moved before, may go below nothing, or was booked by hand and taken back (stockAccounting.liveEntry, stockAccounting.nonEmpty, stockAccounting.incomplete, stockAccounting.negativePolicy), an assistant that presses it (stockSetup.personOnly), and all that a stock action which is enabled with it asks',
    lines: [
      [
        'stockSetup.openingNotOpen',
        'without a stock action, whoever runs the program has to have opened the count of what is there',
        'Choose a stock action, or ask whoever runs the program.',
      ],
      [
        'stockSetup.reviewRefused',
        'the action has to be one that is offered, and both accounts of the kind that is asked for, with nothing booked on them',
        'Choose among those that are offered.',
      ],
      [
        'stockSetup.notConfirmed',
        'whoever presses it reads first which accounts they are',
        'Open the page and press it there.',
      ],
      [
        'stockSetup.accountChanged',
        'an account may not have changed since it was read',
        'Read it again.',
      ],
      [
        'stockSetup.notNeeded',
        'an account for the cost of sales is taken only where an action uses it',
        'Leave it empty.',
      ],
      [
        'stockSetup.alreadySetUp',
        'something has to be new',
        'It is done already.',
      ],
      [
        'stockSetup.alreadyChosen',
        'accounts that were chosen once stay',
        'Go on with those.',
      ],
    ],
  },
  bank_deposit: {
    accounts: [['bank.accountUnknown', 'cash']],
    unpressed:
      'money in several currencies at once or in another one than the books, and money that comes with a payout (bank.mixedCurrencies, ledger.accountCurrency, bank.comesWithPayout)',
    lines: [
      [
        'bank.accountNotBank',
        'the account has to be one for cash and bank, and in use',
        'Choose a bank account.',
      ],
      [
        'bank.amountInvalid',
        'what goes to the bank has to stand in the books, and its total has to be an amount',
        'Choose money that came in.',
      ],
      [
        'bank.entryUnknown',
        'the first receipt must name an entry in this company’s books',
        'Choose a receipt in this company.',
      ],
      [
        'bank.notUndepositedReceipt',
        'it has to be money that waits to go to the bank',
        'Choose money that waits.',
      ],
      [
        'bank.receiptAlreadyDeposited',
        'none of it may be in another deposit',
        'Take it off, or make that deposit void.',
      ],
      [
        'bank.depositBeforeReceipt',
        'the day may not be before that of the money',
        'Name that day or a later one.',
      ],
      [
        'bank.depositTotalChanged',
        'the total has to be that of the money that is chosen',
        'Type the total of what is chosen.',
      ],
      [
        'bank.receiptUnavailable',
        'each entry has to have the line that is named',
        'Choose among those that are offered.',
      ],
      switchedOff(
        'ledger.accountInactive',
        'the account where the money waits',
      ),
      CLOSED,
    ],
  },
  bank_deposit_void: {
    empty: { reason: REASON[0] },
    lines: [
      [
        'bank.depositUnavailable',
        'there has to be such a deposit',
        'Choose one that is offered.',
      ],
      [
        'bank.depositVoided',
        'it may not be void already',
        'Choose another one.',
      ],
      [
        'bank.depositReconciled',
        'it may not be matched with a line of the bank',
        'Take that match back first.',
      ],
      switchedOff('bank.accountRetired', 'each account of the deposit'),
      [
        'bank.voidBeforeDeposit',
        'the day may not be before the deposit',
        'Name that day or a later one.',
      ],
      CLOSED,
    ],
  },
  bank_statement: {
    accounts: [['bank.accountUnknown', 'cash']],
    empty: { statementCsv: 'bank.statementDoesNotAddUp' },
    // bank_apply_line_post: ledger.beforeBooksStart. The statement asks nothing.
    later: [
      [
        'a fee or interest that is to be booked from its lines has to be of the first day of the books or later',
        'Begin the statement on that day, or name an earlier first day of the books before it is there.',
      ],
    ],
    unpressed:
      'an account that takes no more statements, and lines of an earlier month that came late (bank.accountTakesNoLines, bank.lateLines, bank.lateLineRefused)',
    lines: [
      [
        'bank.accountNotBank',
        'the account has to be one for cash and bank, and in use',
        'Choose a bank account.',
      ],
      [
        'bank.periodInvalid',
        'its last day may not be before its first',
        'Correct the days.',
      ],
      [
        'bank.statementLineInvalid',
        'every line needs a day within the statement, and an amount',
        'Correct the line, or the days of the statement.',
      ],
      [
        'bank.reconciliationOpen',
        'the account may not have another statement that is open',
        'Finish that one, or throw it away.',
      ],
      [
        'bank.periodOverlaps',
        'it may not begin before the last finished one ends',
        'Name a later first day.',
      ],
      [
        'bank.openingMismatch',
        'it has to begin with what the last finished one ended with',
        'Correct the money at the start.',
      ],
      [
        'bank.statementDoesNotAddUp',
        'the money at the start and its lines have to come to the money at the end',
        'Correct an amount, or add the line that is missing.',
      ],
    ],
  },
  // bank_match_make behind it.
  bank_match: {
    unpressed:
      'an account with statements in several currencies, an entry in another one, an entry that was turned back, somebody who may take back only their own matches, a line that a rule of the bank booked, and one with a paper that is booked elsewhere (bank.reconciliationAmbiguous, bank.currencyMismatch, bank.entryReversed, bank.notYourMatch, bank.lineBooked, bank.countsTwice)',
    lines: [
      NO_STATEMENT,
      [
        PLAIN,
        'at least one line has to be matched, or taken back',
        'Choose a line.',
      ],
      [
        'bank.statementLineUnavailable',
        'the line has to be on that statement',
        'Choose one of its lines.',
      ],
      [
        'bank.statementLineMatched',
        'the line may not be matched already',
        'Take that match back first.',
      ],
      [
        'bank.entryUnknown',
        'the entry has to be in the books',
        'Choose one that is offered.',
      ],
      NO_ACCOUNT,
      [
        'bank.entryUnavailable',
        'the entry has to be one on that bank account',
        'Choose one that is offered.',
      ],
      [
        'bank.entryAlreadyMatched',
        'the entry may not be matched already',
        'Choose another one.',
      ],
      [
        'bank.entryAfterPeriod',
        'the entry may not be dated after the statement',
        'Match it with a line of a later statement.',
      ],
      [
        'bank.depositVoided',
        'a deposit that was made void is matched with nothing',
        'Choose the entry that stands.',
      ],
      [
        'bank.onePostedLinePerStep',
        'of lines whose fee or interest was booked, one is taken back at a time',
        'Take them back one after another.',
      ],
      [
        'bank.amountMismatch',
        'both have to be of one amount',
        'Choose the entry of that amount.',
      ],
      [
        'bank.notMatched',
        'only what is matched can be taken back',
        'Choose a line that is matched.',
      ],
      // Of a line whose fee was booked, the entry goes back on its own day
      // (bank_reverse_post): by new lines, so its accounts are asked again.
      switchedOff(
        'ledger.accountInactive',
        'where a fee or interest is taken back, each account it was booked on',
      ),
      CLOSED,
    ],
  },
  bank_line_post: {
    unpressed:
      'a statement in another currency than the books, and a line with a paper that is booked elsewhere (ledger.rateMissing, ledger.accountCurrency, bank.countsTwice)',
    accounts: [
      [
        'bank.accountUnknown',
        ...['bank_fees', 'other_expense', 'other_income'],
      ],
    ],
    lines: [
      NO_STATEMENT,
      [
        'bank.statementLineUnavailable',
        'the line has to be on that statement',
        'Choose one of its lines.',
      ],
      [
        'bank.statementLineMatched',
        'the line may not be matched already',
        'Take that match back first.',
      ],
      [
        'bank.feeAccountRefused',
        'money that left is booked as a cost, on an account that is in use',
        'Choose an account for bank fees or other costs.',
      ],
      [
        'bank.interestAccountRefused',
        'money that came is booked as other income, on an account that is in use',
        'Choose an account for other income.',
      ],
      switchedOff('bank.accountNotBank', 'the bank account'),
      [
        'ledger.beforeBooksStart',
        'the line may not be of a day before the first day of the books',
        'Throw the statement away, and bring in one that begins on that day.',
      ],
      CLOSED,
    ],
  },
  bank_complete: {
    unpressed:
      'an entry that is said to be on its way and is not (bank.outstandingRefused)',
    lines: [
      NO_STATEMENT,
      NO_ACCOUNT,
      [
        'bank.statementLinesUnmatched',
        'every line has to be matched',
        'Match the lines that are left, or book them.',
      ],
      [
        'bank.differenceNotZero',
        'the statement and what is still on its way have to come to the books',
        'Look for the entry that is missing or twice there.',
      ],
      switchedOff('bank.accountNotBank', 'the bank account'),
      [
        'bank.outstandingConfirmationRequired',
        'whoever presses it reads first what is still on its way',
        'Open the page and press it there.',
      ],
    ],
  },
  bank_reopen: {
    empty: { reason: REASON[0] },
    lines: [
      NO_ACCOUNT,
      [
        'bank.reconciliationUnavailable',
        'the account needs a bank month that is finished',
        'Finish one first.',
      ],
      [
        'bank.laterReconciliationExists',
        'no later statement may stand on it',
        'Open the later one again, or throw it away.',
      ],
    ],
  },
  bank_discard: {
    unpressed:
      'a line that a rule of the bank made something of (bank.lineBooked, bank.lineMatched)',
    empty: { reason: REASON[0] },
    lines: [
      NO_STATEMENT,
      NO_ACCOUNT,
      [
        'bank.postedLinesBound',
        'no fee or interest of its lines may stand in the books',
        'Take the matches of those lines back first.',
      ],
    ],
  },
  [ASSET_ACTS.accounts]: {
    accounts: [
      ['fixedAsset.accountUnknown', 'accumulated_depreciation'],
      [
        'fixedAsset.accountUnknown',
        ...['expense', 'cost_of_sales', 'other_expense'],
      ],
    ],
    empty: {
      accumulatedAccountCode: 'fixedAsset.accountUnknown',
      expenseAccountCode: 'fixedAsset.accountUnknown',
      disposalAccountCode: 'fixedAsset.accountUnknown',
    },
    lines: [
      [
        'fixedAsset.accountRefused',
        'each account has to be of the kind that is asked for, in use, none that stock posts to, and the last two not the same',
        'Choose among those that are offered.',
      ],
    ],
  },
  // fixed_asset_register behind it.
  [ASSET_ACTS.register]: {
    unpressed:
      'goods that became equipment, and a cost that is to be reversed by itself (fixedAsset.fromStock, fixedAsset.costReversalDue)',
    lines: [
      [
        'fixedAsset.accountsNotSet',
        'the accounts of things that are kept have to be chosen',
        'Choose the accounts of things you keep first.',
      ],
      switchedOff(
        'fixedAsset.accountRefused',
        'the account of what it cost, and each that was chosen for things that are kept,',
      ),
      [
        'fixedAsset.invalidTerms',
        'the first day, the months, what it is and what it is worth at the end have to fit',
        'Fill in all of them, and less than it cost.',
      ],
      [
        'fixedAsset.costLineRefused',
        'the line has to be a cost on an account for fixed assets, and still stand',
        'Choose the line it was bought with.',
      ],
      [
        'fixedAsset.costLineRegistered',
        'that line may not be in the register already',
        'Choose another one.',
      ],
      [
        'fixedAsset.inServiceBeforeCost',
        'it may not be in use before it was bought',
        'Name that day or a later one.',
      ],
      [
        'fixedAsset.inServiceClosed',
        'the first month it is used may not be closed',
        'Name a later day, or open that month again.',
      ],
      [
        'fixedAsset.assetUnknown',
        'one that is taken back has to be in the register',
        'Choose one that is there.',
      ],
      [
        'fixedAsset.withdrawn',
        'it may not be taken back already',
        'Choose another one.',
      ],
      [
        'fixedAsset.disposed',
        'one that is sold or gone is not taken back',
        'Choose another one.',
      ],
      [
        'fixedAsset.depreciationLive',
        'none of its wear may be booked when it is taken back',
        'Take those months back first.',
      ],
    ],
  },
  // fixed_asset_run_post behind it, for each thing.
  [ASSET_ACTS.run]: {
    calendar: true,
    empty: { month: 'fixedAsset.invalidMonth' },
    unpressed:
      'a thing that wears in another way than evenly (fixedAsset.belowResidual, fixedAsset.totalMismatch)',
    lines: [
      [
        'fixedAsset.reviewChanged',
        'whoever presses it reads first what is booked',
        'Open the page and press it there.',
      ],
      [
        'fixedAsset.assetUnknown',
        'one whose month is undone has to be in the register',
        'Choose one that is there.',
      ],
      [
        'fixedAsset.disposed',
        'no month is undone of one that is sold or gone',
        'Leave it as it is.',
      ],
      [
        'fixedAsset.nothingDue',
        'something has to be due in that month',
        'Name a month in which something is used.',
      ],
      [
        'fixedAsset.notPosted',
        'a month that is undone for one thing has to be booked for it',
        'Name a month that is booked.',
      ],
      [
        'fixedAsset.laterPeriodPosted',
        'no later month of that thing may be booked',
        'Undo the last month first.',
      ],
      switchedOff(
        'fixedAsset.accountRefused',
        'each account that a thing was registered with',
      ),
      // postFixedAssetRun: each thing by itself; `ledger.close…` waits for all.
      [
        'fixedAsset.runIncomplete',
        'nothing that is due may be refused, or the others are booked without it and the month cannot be closed',
        'Do what is said there for each thing, and book the month again.',
      ],
      [
        'ledger.closedBooks',
        'the month may not be closed',
        'Open that month again.',
      ],
    ],
  },
  [ASSET_ACTS.dispose]: {
    calendar: true,
    empty: {
      assetNumber: 'fixedAsset.assetUnknown',
      date: 'fixedAsset.invalidDisposal',
    },
    lines: [
      [
        'fixedAsset.previewChanged',
        'whoever presses it reads first what is gained or lost',
        'Open the page and press it there.',
      ],
      [
        'fixedAsset.laterPeriodPosted',
        'no wear may be booked for that month or a later one',
        'Take those months back first, or name a later day.',
      ],
      [
        'fixedAsset.assetUnknown',
        'it has to be in the register',
        'Choose one that is there.',
      ],
      [
        'fixedAsset.withdrawn',
        'it may not have been taken back from the register',
        'Choose another one.',
      ],
      [
        'fixedAsset.accountUnknown',
        'the account that money for it goes to has to be there',
        'Choose one that is offered.',
      ],
      [
        'fixedAsset.disposed',
        'it may not be gone already',
        'Choose another one.',
      ],
      [
        'fixedAsset.invalidDisposal',
        'the day has to be over and not before it was used, and money needs the account it went to',
        'Correct the day, or name that account.',
      ],
      [
        'fixedAsset.accountRefused',
        'money for it goes to an account for cash and bank, or for money that waits',
        'Choose such an account.',
      ],
      switchedOff(
        'fixedAsset.accountRefused',
        'each account that the thing was registered with',
      ),
      [
        'fixedAsset.periodSkipped',
        'the wear of every month before has to be booked',
        'Book the months that are missing first.',
      ],
      CLOSED,
    ],
  },
};

/** What people are asked, by the button that a company puts on a page. */
const buttonsOf = (act: string): readonly BooksAct[] =>
  BOOKS_ACTS.filter(({ capabilityId }) => capabilityId === LEDGER + act);
const boxOf = (act: string, id: string) => `${act} ${id}`;
const askedBy = (act: string, stated: Stated, button: BooksAct): Behavior => ({
  id: button.kind,
  label: button.label,
  needs: button.asks
    .filter(({ optional }) => !optional)
    .map(({ id }) => ({
      value: boxOf(act, id),
      refusal: stated.empty?.[id] ?? PLAIN,
    })),
  shows: button.asks.map(({ id, optional }) => ({
    value: boxOf(act, id),
    must: !optional,
    ...(optional ? { empty: 'it is not said', usedBy: button.kind } : {}),
  })),
});
const isPlaced = (design: unknown, buttons: readonly BooksAct[]) =>
  live(design, 'surfaces').some((page) =>
    rows(page, 'popupActions').some(
      (one) =>
        // One that was taken off stands there still, and nobody presses it.
        one.status === 'active' &&
        buttons.some(({ kind }) => JSON.stringify(one).includes(`"${kind}"`)),
    ),
  );
const accountsOf = (design: unknown, stated: Stated) =>
  (stated.accounts ?? []).map(([refusal, ...kinds]) => {
    const names: Readonly<Record<string, string>> = ACCOUNT_KINDS;
    return {
      refusal,
      id: accountFor(...kinds.map((one) => KIND + one)),
      value: {
        is: 'setUp',
        label: `an account in use for ${kinds.map((one) => `“${names[one] ?? one}”`).join(' or ')}`,
        page: ACCOUNT_PAGE,
        permissionId: rightOf(design, 'ledger_account_put'),
      } satisfies ActValue,
    };
  });
function companyAct(
  design: unknown,
  act: string,
  op: Json,
): StatedAct | undefined {
  const stated = Object.hasOwn(ACTS, act) ? ACTS[act] : undefined;
  if (!stated) return undefined;
  const buttons = buttonsOf(act);
  const label = String(op.label);
  const accounts = accountsOf(design, stated);
  const begun = stated.begun ? onceBegun(design, stated.begun) : undefined;
  const boxes = [
    ...new Map(
      buttons
        .flatMap(({ asks }) => asks)
        .map((ask) => [boxOf(act, ask.id), ask] as const),
    ),
  ];
  const ways = buttons.map((one) => askedBy(act, stated, one));
  const needs: Need[] = stated.lines.map(([refusal, says, cure]) => ({
    ...{ block: 'act of the books', says, cure, refusal, where: OWN },
    want: { kind: 'limit', values: [] },
    otherwise: 'refuse',
  }));
  // Nothing refuses it here, so it carries no code.
  for (const [says, cure] of stated.later ?? [])
    needs.push({
      ...{ block: 'act of the books', says, cure, where: OWN },
      want: { kind: 'limit', values: [] },
      otherwise: 'refuse',
    });
  if (stated.calendar)
    needs.unshift({
      ...{ block: 'act of the books', where: OWN, otherwise: 'refuse' },
      refusal: 'calendar.undeclared',
      says: 'the business calendar of the company says which day it is',
      want: { kind: 'filled', value: CALENDAR.id },
      cure: 'Have the business calendar of the company set up before anybody works there.',
    });
  return {
    block: 'act of the books',
    act: {
      ...{ entityId: companyOf(design, op), label, needs },
      // Whoever has none of these things presses none of these buttons.
      ...(isPlaced(design, buttons) ? {} : { unasked: true as const }),
      shows: boxes.map(([value, { optional }]) => ({ value, must: !optional })),
      inside: {
        contract: {
          ...{ act, label },
          values: {
            ...begun?.values,
            ...Object.fromEntries([
              ...boxes.map(([id, ask]) => [
                id,
                { label: `“${ask.label}”`, is: 'inAct' },
              ]),
              ...accounts.map(({ id, value }) => [id, value]),
            ]),
          },
          always: [
            {
              ...{ id: 'accounts', label: 'the accounts it books on' },
              needs: accounts.map(({ id, refusal }) => ({
                ...{ value: id, refusal },
              })),
            },
            ...(ways.length === 1 ? ways : []),
          ],
          choices: [
            ...(begun?.choices ?? []),
            ...(ways.length > 1
              ? [
                  {
                    id: 'button',
                    label: 'Which button is it?',
                    width: 'press' as const,
                    answers: ways,
                  },
                ]
              : []),
          ],
        },
        answers: [{ chosen: {} }],
      },
    },
    sees: [],
  };
}

type Ask = (
  refusal: string,
  says: string,
  want: Want,
  cure: string,
  where?: Where,
) => void;
const nameOf = (design: unknown, id: string) =>
  `“${String(live(design, 'fields').find(({ fieldId }) => fieldId === id)?.label ?? id)}”`;
/** A journal that is typed by hand (`ledger_manual_plan`, then the writer). */
function journalPost(design: unknown, op: Json): StatedAct | undefined {
  const posting = op.documentPosting as Json | undefined;
  if (posting?.engine !== JOURNAL_ENGINE) return undefined;
  const roles = posting.roles as Readonly<Record<string, string>>;
  const options = posting.options as Readonly<Record<string, string>>;
  const state = posting.state as Json;
  const entityId = String((posting.header as Json).entity);
  const relationId = String((posting.lines as Json).relation);
  const line = target(
    live(design, 'relations').find((one) => one.relationId === relationId)
      ?.sourceEntity,
  );
  const needs: Need[] = [];
  const ask: Ask = (refusal, says, want, cure, where = OWN) =>
    needs.push({
      ...{ block: 'journal', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  const keeps = (
    refusal: string,
    says: string,
    cure: string,
    ...values: readonly string[]
  ) =>
    ask(refusal, says, keptTo(design, values, { kind: 'limit', values }), cure);
  ask(
    'ledger.openingNotYet',
    `${nameOf(design, roles.kind!)} has to be a journal typed by hand: an opening is brought in from a list`,
    { kind: 'answer', value: roles.kind!, values: [options.manual!] },
    'Choose the other kind, or bring the balances in from a list.',
  );
  ask(
    'ledger.lineCount',
    'it needs lines, at least two and at most 200',
    { kind: 'some' },
    'Add the lines before.',
    { at: 'here', relationId },
  );
  const day = roles.date!;
  for (const [refusal, says, cure, ...values] of [
    [
      'ledger.lineCount',
      'it needs at least two lines, and at most 200',
      'Add the other line.',
    ],
    [
      'ledger.unbalanced',
      'both sides have to come to the same',
      'Correct an amount or a side.',
    ],
    [
      'ledger.amountNotPositive',
      'every amount has to be above nothing',
      'Type more than nothing, or take the line off.',
    ],
    [
      'ledger.unrepresentableAmount',
      'no amount may have more decimals than its currency',
      'Type it in whole cents.',
    ],
    [
      'ledger.accountUnavailable',
      'the account of every line has to be there',
      'Type the number of an account that is there.',
    ],
    switchedOff('ledger.accountInactive', 'the account of every line'),
    [
      'ledger.controlRoleRefused',
      'no line may be booked on what customers owe, or what is owed to suppliers',
      'Make a paper or a credit for them.',
    ],
    [
      'ledger.originClaimRequired',
      'no line may be booked on an account that stock posts to',
      'Choose another account.',
    ],
    [
      'ledger.handTaxNoPlace',
      'the account of a sales tax needs a place on the line that says which tax',
      'Add “Tax on journal lines” first.',
    ],
    [
      'ledger.closedBooks',
      `${nameOf(design, day)} may not be in a month that is closed`,
      'Type a day after it, or open that month again.',
      day,
    ],
    [
      'ledger.beforeBooksStart',
      `${nameOf(design, day)} may not be before the first day of the books`,
      'Type that day or a later one.',
      day,
    ],
    PAPER_LINE,
    [
      'ledger.unknownCurrency',
      `${nameOf(design, roles.currency!)} has to be a currency that the books know`,
      'Type its three letters, such as CAD.',
      roles.currency!,
    ],
    [
      'ledger.currencyNotSetUp',
      `${nameOf(design, roles.currency!)} has to be the money of the books, or one that is set up, with its rate`,
      'Choose the currency of the books, or set the other one up first.',
      roles.currency!,
    ],
  ] as const)
    keeps(refusal, says, cure, ...values);
  // Its opposite by itself needs a review that names the day, and only a journal
  // with a job or a shop on its lines has one. Whoever is refused can empty the
  // box again, so it is told as a hint.
  if (roles.reverseOn !== undefined) {
    keeps(
      'ledger.reverseOnNotAfter',
      `${nameOf(design, roles.reverseOn)} may not be the day of the journal or one before it`,
      'Leave it empty.',
      roles.reverseOn,
    );
    keeps(
      'ledger.reverseOnNeedsReview',
      `${nameOf(design, roles.reverseOn)} has to stay empty: a journal without a job on its lines is never reversed by itself`,
      'Leave it empty, and turn the journal back on that day.',
      roles.reverseOn,
    );
  }
  return {
    block: 'journal',
    act: {
      ...{ entityId, label: String(op.label ?? 'Post'), needs },
      ...{ from: [String(state.from)], to: String(state.to) },
      inside: {
        contract: {
          ...{ act: 'journal.post', label: String(op.label ?? 'Post') },
          ...{ always: [], ...onceBegun(design) },
        },
        answers: [{ chosen: {} }],
      },
    },
    sees: [line],
  };
}

/** What the ledger states of one of its operations. */
export const statedBooksAct = (
  design: unknown,
  op: Json,
): StatedAct | undefined => {
  const capability = capabilityOf(op);
  return capability.startsWith(LEDGER)
    ? (journalPost(design, op) ??
        companyAct(design, capability.slice(LEDGER.length), op))
    : undefined;
};
/** The acts of the books that are stated, for whoever presses them. */
export const statedBooksActs = (): readonly string[] => Object.keys(ACTS);

/** What an entry that is taken back meets, whatever booked it: the bank
 * (`bank_receipt_void_guard`) and the register (`fixed_asset_source_guard`). */
export const MATCHED: Line = [
  'bank.entryMatched',
  'it may not be matched with a line of the bank',
  'Take that match back first.',
];
export const REGISTERED: readonly Line[] = [
  [
    'fixedAsset.sourceCapitalized',
    'what it brought may not stand in the register of fixed assets',
    'Take it out of the register first, where it was put there by mistake.',
  ],
  [
    'fixedAsset.sourceDisposed',
    'what it brought may not be sold or gone from the register of fixed assets',
    'Leave it, and correct the rest with another journal.',
  ],
];
const ENTRY_GOES_BACK: readonly Line[] = [MATCHED, ...REGISTERED];

/** A posted journal turned back on a day that somebody names: the exact opposite,
 * once (`ledger_apply_turn_back`). It takes the right to post one. */
function turnBack(design: unknown, op: Json): Act {
  const posting = op.documentPosting as Json;
  const day = `${String(op.operationId)} day`;
  const keeps = (refusal: string, says: string, cure: string): Need => ({
    ...{ block: 'journal', says, cure, refusal, where: OWN },
    want: { kind: 'limit', values: [] },
    otherwise: 'refuse',
  });
  const read = live(design, 'queries').find(
    ({ queryId }) => queryId === target(op.readBack),
  );
  return {
    actId: `turnBack ${String(op.operationId)}`,
    ...{ block: 'journal', label: 'Turn back this journal' },
    entityId: String((posting.header as Json).entity),
    by: {
      kind: 'person',
      rights: [
        { permissionId: target(op.permission), to: 'press' },
        { permissionId: target(read?.permission), to: 'read' },
      ],
    },
    from: [String((posting.state as Json).to)],
    unasked: true,
    shows: [{ value: day, must: true }],
    fills: [],
    needs: [
      {
        ...{ block: 'journal', where: OWN, otherwise: 'refuse' },
        refusal: 'calendar.undeclared',
        says: 'the business calendar of the company says which day it is',
        want: { kind: 'filled', value: CALENDAR.id },
        cure: 'Have the business calendar of the company set up before anybody works there.',
      },
      keeps(
        'ledger.reversalPosted',
        'it may not be turned back already',
        'Write the journal again.',
      ),
      keeps(
        'ledger.reversalBeforeEntry',
        'the day may not be before that of the journal',
        'Name that day or a later one.',
      ),
      keeps(
        'ledger.reversalNotDue',
        'the day may not be one to come',
        'Name today, or a day before.',
      ),
      keeps(
        'ledger.closedBooks',
        'the day may not be in a month that is closed',
        'Name a later day, or open that month again.',
      ),
      keeps(
        'ledger.reversalNamed',
        'it may not have a day already on which it is turned back by itself',
        'Wait for that day.',
      ),
      // The guards on `ledger_entries`. Two more stand there that a journal by
      // hand never meets: a tax return and a cost of stock are other entries
      // (`tax_return_file`, `stock_cost_sources`).
      ...ENTRY_GOES_BACK.map((line) => keeps(...line)),
      keeps(
        'bank.entryFinished',
        'the day may not be in a bank month that is finished and shows it',
        'Name a day after that month, or open the bank month again.',
      ),
    ],
  };
}

/** What a person or the daily run does for a journal that stands ready again each
 * month (`declareMonthlyBooks`): `ledger_repeat_put`, and `ledger_repeat_take`
 * for the draft of one month. Nothing is posted by either. */
function repeated(design: unknown, op: Json): readonly Act[] {
  const posting = op.documentPosting as Json;
  const roles = posting.roles as Readonly<Record<string, string>>;
  const entityId = String((posting.header as Json).entity);
  const relationId = String((posting.lines as Json).relation);
  const line = target(
    live(design, 'relations').find((one) => one.relationId === relationId)
      ?.sourceEntity,
  );
  const makerOf = (type: string) =>
    live(design, 'operations').find(
      ({ effect }) =>
        (effect as Json).kind === 'createRecordEffect' &&
        target((effect as Json).entity) === type,
    );
  const reads = [entityId, line].map((type) =>
    live(design, 'queries').find(
      ({ sourceEntity, queryType, readModel }) =>
        queryType === 'get' && !readModel && target(sourceEntity) === type,
    ),
  );
  const by: Act['by'] = {
    kind: 'person',
    rights: [
      ...[entityId, line].map((type) => ({
        permissionId: target(makerOf(type)?.permission),
        to: 'press' as const,
      })),
      ...reads.map((one) => ({
        permissionId: target(one?.permission),
        to: 'read' as const,
      })),
    ],
  };
  const setUp = `repeat ${entityId}`;
  const need = (
    refusal: string,
    says: string,
    want: Want,
    cure: string,
    where: Where = OWN,
  ): Need => ({
    ...{ block: 'journal that repeats', says, cure, refusal, where, want },
    otherwise: 'refuse',
  });
  const keeps = (refusal: string, says: string, cure: string) =>
    need(refusal, says, { kind: 'limit', values: [] }, cure);
  const account = keeps(
    ...switchedOff('ledger.repeatAccount', 'the account of every line'),
  );
  const both = { entityId, by, block: 'journal that repeats', fills: [] };
  const days = ['first', 'last'].map((one) => `${setUp} ${one}`);
  return [
    {
      ...both,
      ...{ actId: setUp, label: 'Repeat this journal' },
      shows: days.map((value) => ({ value, must: true })),
      needs: [
        need(
          'ledger.repeatInvalid',
          'it needs its lines, at least two and at most 100',
          { kind: 'some' },
          'Add the lines first.',
          { at: 'here', relationId },
        ),
        ...(
          [
            [
              'ledger.repeatInvalid',
              'it needs at least two lines, and at most 100',
              'Add the other line.',
            ],
            // The form says it in words before the table does.
            [
              'ledger_journal_repeats_check',
              'its last day has to be after its first',
              'Name a later last day.',
            ],
            [
              'ledger.repeatTwice',
              'it may not repeat already',
              'Change the one that stands, or say yes to a second one.',
            ],
            [
              'ledger.repeatUnbalanced',
              'both sides have to come to the same',
              'Correct an amount or a side.',
            ],
            [
              'ledger.repeatAmount',
              'every amount has to be above nothing, and in whole cents',
              'Correct the amount.',
            ],
            [
              'ledger.repeatChanged',
              'one that is changed has to be as it was read',
              'Read the page again.',
            ],
            [
              'ledger.repeatBeforeFirst',
              'one that is changed may not begin before its first month',
              'Name that month or a later one.',
            ],
            [
              'ledger.repeatMonthMade',
              'it is changed from a month on whose draft is not made yet',
              'Name a later month.',
            ],
            [
              'ledger.unknownCurrency',
              'its currency has to be one that the books know',
              'Type its three letters, such as CAD.',
            ],
          ] as const
        ).map(([refusal, says, cure]) => keeps(refusal, says, cure)),
        account,
      ],
    },
    {
      ...both,
      ...{ actId: `${setUp} month`, label: 'Make the draft of a month' },
      unattended: true,
      shows: [],
      needs: [
        need(
          'ledger.repeatChanged',
          'the journal has to be one that repeats, as it was read',
          { kind: 'settled', by: [setUp] },
          'Let it repeat first.',
        ),
        need(
          'calendar.undeclared',
          'the business calendar of the company says which day it is',
          { kind: 'filled', value: CALENDAR.id },
          'Have the business calendar of the company set up before anybody works there.',
        ),
        ...(
          [
            [
              'ledger.repeatNotDue',
              'the day of that month has to have come',
              'Wait for that day.',
            ],
            [
              'ledger.closedBooks',
              'that month may not be closed',
              'Open that month again.',
            ],
            [
              'ledger.beforeBooksStart',
              'that month may not be before the first day of the books',
              'Let it repeat from a later month on.',
            ],
          ] as const
        ).map(([refusal, says, cure]) => keeps(refusal, says, cure)),
        account,
      ],
      // It puts in what a journal is made of, and nothing else of its form.
      alsoMakes: [
        {
          entityId,
          copies: [],
          gives: ['kind', 'currency', 'date', 'memo'].flatMap((key) =>
            roles[key] === undefined ? [] : [{ to: roles[key] }],
          ),
        },
        {
          entityId: line,
          copies: [],
          gives: [
            ...['number', 'account', 'side', 'amount'].flatMap((key) =>
              roles[key] === undefined ? [] : [{ to: roles[key] }],
            ),
            { to: relationId },
          ],
        },
      ],
      inside: {
        contract: {
          ...{ act: 'journal.repeat', label: 'Make the draft of a month' },
          ...{ always: [], ...onceBegun(design) },
        },
        answers: [{ chosen: {} }],
      },
    },
  ];
}
const repeatedOf = (design: unknown) =>
  journalsOf(design).filter(({ documentPosting }) =>
    rows(design, 'monthlyBooks').some(
      ({ part, entityId }) =>
        part === 'repeatingJournal' &&
        entityId === ((documentPosting as Json).header as Json).entity,
    ),
  );

const journalsOf = (design: unknown) =>
  live(design, 'operations').filter(
    ({ documentPosting }) =>
      (documentPosting as Json | undefined)?.engine === JOURNAL_ENGINE,
  );
registerConfigBlock({
  block: 'act of the books',
  nature: {
    ...{ money: true, stock: false, givesRight: true },
    changed: { none: 'No change alters what an act of the ledger asks.' },
    takenOff: { none: 'Its button is taken off a page, and the act stays.' },
  },
  reads: {
    operations: `operationId label permission@ref readBack@ref
      effect:registeredCapabilityEffect(capability@ref)
      effect:createRecordEffect(entity@ref)
      documentPosting(engine header(entity) lines(relation) state(from to)
        roles(kind currency date reverseOn) options(manual))`,
    queries:
      'queryId permission@ref sourceEntity@ref queryType lifecycle=active|retired',
    relations: 'relationId sourceEntity@ref lifecycle=active|retired',
    fields: 'fieldId label lifecycle=active|retired',
    monthlyBooks: 'part=repeatingJournal entityId',
  },
  quiet: {
    'it does nothing any more, and is only taken off': {
      monthlyBooks: 'part=cashFlow|paymentRun',
    },
    'a must of its form, and what is written there is only read': {
      operations: `documentPosting(roles(memo number account side amount)
        options(opening debit credit))`,
    },
  },
  open: {
    'operations.documentPosting.costObject':
      'engine: the job that a line of a journal is booked for',
    'operations.documentPosting.dimensions':
      'engine: the shop or place that a line of a journal is booked for',
    'operations.documentPosting.handTax':
      'engine: which tax a line of a journal is about',
  },
  states: (design): Statement => {
    const known = new Map(
      live(design, 'operations').flatMap((op) => {
        const act = capabilityOf(op).slice(LEDGER.length);
        return capabilityOf(op).startsWith(LEDGER) && Object.hasOwn(ACTS, act)
          ? [[act, companyOf(design, op)] as const]
          : [];
      }),
    );
    const values = [...known.keys()].flatMap((act): Value[] =>
      buttonsOf(act).flatMap(({ asks }) =>
        asks.map(({ id, label }) => ({
          ...{ id: boxOf(act, id), label: `“${label}”`, is: 'inAct' },
        })),
      ),
    );
    return {
      values: [
        ...values,
        ...journalsOf(design).map(({ operationId }): Value => ({
          id: `${String(operationId)} day`,
          ...{ label: '“On which day”', is: 'inAct' },
        })),
        ...repeatedOf(design).flatMap(({ documentPosting }) =>
          (
            [
              ['first', '“First day it repeats on”'],
              ['last', '“Not after this day”'],
            ] as const
          ).map(([key, label]): Value => ({
            id: `repeat ${String(((documentPosting as Json).header as Json).entity)} ${key}`,
            ...{ label, is: 'inAct' },
          })),
        ),
      ],
      acts: [
        ...journalsOf(design).map((op) => turnBack(design, op)),
        ...repeatedOf(design).flatMap((op) => repeated(design, op)),
      ],
      runs: repeatedOf(design).map(({ documentPosting }): Runs => {
        const setUp = `repeat ${String(((documentPosting as Json).header as Json).entity)}`;
        return {
          runId: `${setUp} each day`,
          ...{ block: 'journal that repeats', label: 'Journals that repeat' },
          startedBy: { other: 'each day, where a person asked for it' },
          ...{ does: [`${setUp} month`], proposes: [], decides: false },
        };
      }),
      // The same operations have other doors: what those ask is not said.
      open: [
        ...journalsOf(design).map(({ documentPosting }) => ({
          ...{ block: 'journal', subject: 'journal in another currency' },
          entityId: String(((documentPosting as Json).header as Json).entity),
          why: 'A journal in another currency than the books can be refused for more than was pressed: its rate, how old it is, whether somebody read it, and the accounts that take that currency (ledger.rateMissing, ledger.rateStale, ledger.currencyNeedsReview, ledger.currencyKept, ledger.currencyTax, ledger.accountCurrency, ledger.homeAmountZero).',
        })),
        ...repeatedOf(design).map(({ documentPosting }) => ({
          ...{ block: 'journal', subject: 'drafts of the daily run' },
          entityId: String(((documentPosting as Json).header as Json).entity),
          why: 'The daily run makes the draft of a month only while whoever asked for it may still make one, and from the month they named on; nobody has pressed what it does otherwise (ledger.repeatRunRight, ledger.repeatRunOff, ledger.repeatRunEarlier).',
        })),
        ...[
          ...OTHER_DOORS,
          ...Object.entries(ACTS).flatMap(([act, { unpressed }]) =>
            unpressed
              ? [
                  [
                    act,
                    `${act}: not pressed`,
                    `“${String(operationOf(design, act)?.label)}” can be refused for more than was pressed: ${unpressed}.`,
                  ] as const,
                ]
              : [],
          ),
        ].flatMap(([act, subject, why]) =>
          known.has(act)
            ? [
                {
                  ...{ block: 'act of the books', subject, why },
                  entityId: known.get(act)!,
                },
              ]
            : [],
        ),
      ],
    };
  },
});
/** Buttons that use one of these operations in a way of their own. */
const OTHER_DOORS = [
  [
    'bank_statement',
    'lines of the bank',
    'Lines that come from a file or a service of the bank, whose account it is, and taking them back: what these ask is stated by no declaration yet.',
  ],
  [
    'bank_match',
    'matches of parts',
    'A line that is matched with parts of several entries, or with a difference: what that asks is stated by no declaration yet.',
  ],
  [
    'bank_deposit',
    'payouts',
    'A payout of the payment service that comes to the bank: what that asks is stated by no declaration yet.',
  ],
  [
    ASSET_ACTS.register,
    'how things wear',
    'How a thing wears, and goods of the stock that become equipment: what these ask is stated by no declaration yet.',
  ],
] as const;
