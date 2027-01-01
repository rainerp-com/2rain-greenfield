/**
 * BOOKS-PARTS-1: the acts of the ledger on a company, each as an entry of the
 * step catalogue needs it. They were Tasks of one hand-made page; a company now
 * puts a button of each on any page. The operations, their rights and what they
 * refuse are the ledger's own and are found by their capability, never by name.
 */
import {
  anyAccount,
  askedAccount,
  type AccountKind,
} from './accounts-source.js';
import { BANK_CAPABILITY_IDS } from './ledger-bank.js';
import { FIXED_ASSET_CAPABILITY_IDS } from './fixed-asset-capabilities.js';
import { CURRENCY_CAPABILITY_IDS } from './currency-capabilities.js';
import { registerEnginePart } from './engine-parts.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { ACCOUNT_KINDS } from './books-sources.js';
import type { AskList } from './engine-sources.js';
import { STORED_CURRENCY_CODES } from './logical-field.js';
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { active, rows, target } from './record-fact.js';
import { BANK_LEFT_SOURCE } from './standing-open-sources.js';
import { OLDER_PAPERS_WAIT } from './older-papers-place.js';
import type { StepInSet } from './step-catalog.js';

export type BooksActKind =
  | 'setBooksStart'
  | 'putAccount'
  | 'nameAccount'
  | 'setUpChart'
  | 'closeBooks'
  | 'closeYear'
  | 'reopenBooks'
  | 'setUpStockBooks'
  | 'depositReceipts'
  | 'voidDeposit'
  | 'startReconciliation'
  | 'matchBankLines'
  | 'postBankLine'
  | 'completeReconciliation'
  | 'reopenReconciliation'
  | 'discardReconciliation'
  | 'chooseAssetAccounts'
  | 'putAssetInService'
  | 'depreciateAssets'
  | 'disposeOfAsset'
  | 'recognizeOverTime'
  | 'reverseRecognized'
  | 'chooseBetweenAccounts'
  | 'postBetweenCompanies'
  | 'reverseBetweenCompanies'
  | 'setUpCurrencies'
  | 'sayCurrency'
  | 'typeRate'
  | 'sayAccountCurrency'
  | 'changeMoney'
  | 'takeChangedMoneyBack'
  | 'workOutOpenAmounts';

export interface BooksAsk {
  /** Its ID, and the argument of the operation it answers. */
  readonly id: string;
  readonly label: string;
  readonly type?: 'day' | 'yesNo' | 'choice' | 'several';
  readonly optional?: true;
  /** What it means that this is said as nothing, for the review. */
  readonly none?: string;
  readonly most?: number;
  /** BOOKS-EASE-1: it is picked from a list of an engine. */
  readonly from?: AskList;
  /** A choice between fixed things: what a person reads, by what is sent. */
  readonly options?: Readonly<Record<string, string>>;
  /** What it offers hangs on this one; without it, on the company. */
  readonly after?: string;
  /** Another company, picked by its name; the books take its code. */
  readonly company?: true;
  /** A yes that stands for the very list of papers the form tells of. */
  readonly agrees?: true;
  /** What follows from saying this, for the review: a person reads it before the yes. */
  readonly follows?: string;
}
export interface BooksAct {
  readonly kind: BooksActKind;
  readonly capabilityId: string;
  readonly label: string;
  readonly does: string;
  readonly asks: readonly BooksAsk[];
  /** Arguments nobody is asked: the act says them itself. */
  readonly says?: Readonly<Record<string, string>>;
  /** Arguments its review works out and shows, and the yes then holds to. */
  readonly found?: readonly { readonly id: string; readonly label: string }[];
  /** Its review comes in pages, one after the other, by this argument: all of
   * them are shown before the yes. */
  readonly pages?: string;
  /** The sources its offers are worked out from, beside its questions' own. */
  readonly offersFrom?: readonly string[];
  /** Of these questions, each optional by itself, one has to say something. */
  readonly oneOf?: readonly string[];
  /** What is typed for `from` goes with what is ticked for `of`; it is no
   * argument of its own. */
  readonly joins?: { readonly of: string; readonly from: string };
  /** What is ticked for `of` is added up as this argument. */
  readonly adds?: { readonly of: string; readonly as: string };
  /** One pick that answers two arguments: `12:3` is entry 12, line 3. */
  readonly splits?: { readonly of: string; readonly as: string };
  /** This question is answered alone: what the form filled in by itself beside
   * it is then not sent. */
  readonly alone?: string;
  readonly posts?: true;
  readonly undo: string | { readonly entry: BooksActKind };
  /** The ledger proposes the whole of it, and that is what is confirmed: no
   * answer is an argument (`ends` names a cost that is booked to its end). */
  readonly proposed?: true;
  /** STANDING-YES-1: a company's own code may prepare it for a person's yes. */
  readonly prepared?: true;
  /** STANDING-YES-1: why no program ever does it by itself. */
  readonly neverAlone?: string;
  /** What it makes, and the answer that names it: for whoever asks whether that
   * is in use by now. */
  readonly makes?: { readonly thing: 'account'; readonly by: string };
  /** BOOKS-START-1: all books rest on what it sets, so the ledger is asked what
   * would hold it there before anything that came after it goes. */
  readonly holdsAll?: 'booksStart';
  /** BOOKS-START-1: it may stand in a ready-made set (`StepInSet`). */
  readonly inSet?: StepInSet;
}

const LEDGER = 'northstar.ledger';
const ledger = (name: string) => `${LEDGER}:capability.ledger_${name}`;
const day = (id: string, label: string, optional?: true): BooksAsk => ({
  id,
  label,
  type: 'day',
  ...(optional && { optional }),
});
const text = (id: string, label: string, optional?: true): BooksAsk => ({
  id,
  label,
  ...(optional && { optional }),
});
const yesNo = (id: string, label: string, optional?: true): BooksAsk => ({
  id,
  label,
  type: 'yesNo',
  ...(optional && { optional }),
});
/** An account of the books, picked by its number or name. */
const account = (
  id: string,
  label: string,
  kinds: readonly AccountKind[],
  optional?: true,
): BooksAsk => ({
  id,
  label,
  type: 'choice',
  from: askedAccount(...kinds),
  ...(optional && { optional }),
});
const choice = (
  id: string,
  label: string,
  more: Pick<BooksAsk, 'options' | 'after' | 'optional'> = {},
): BooksAsk => ({ id, label, type: 'choice', ...more });
const several = (id: string, label: string, after?: string): BooksAsk => ({
  id,
  label,
  type: 'several',
  optional: true,
  ...(after && { after }),
});
const REASON: BooksAsk = { id: 'reason', label: 'Reason', most: 1_000 };
const BANK = account('bankAccountId', 'Bank account', ['cash']);
// One open reconciliation exists per account and currency.
/** What the books can be kept in: the ledger knows no other. */
const CURRENCIES = Object.fromEntries(
  STORED_CURRENCY_CODES.map((code) => [code, code]),
);
const CURRENCY = choice(
  'currency',
  'Currency (only when the account has statements in more than one)',
  { options: CURRENCIES, optional: true },
);
const CLOSED_THROUGH = day(
  'expectedPrior',
  'Books closed through now (empty if never closed)',
  true,
);
/** Asked only where papers are not in the books yet; their list is agreed to. */
const ACKNOWLEDGED: BooksAsk = {
  ...yesNo(
    'acknowledged',
    'Go on without the papers that are not in the books yet (missing documents)',
    true,
  ),
  agrees: true,
};
/** The one set of accounts a company starts with, and for which places; its
 * newest version is the one that is offered. */
export const CHART_STARTER = {
  id: 'canada',
  label: 'Canada',
  version: '3',
  places: {
    CA: 'Canada, with GST',
    'CA-BC': 'British Columbia, with GST and PST',
    'CA-SK': 'Saskatchewan, with GST and PST',
    'CA-MB': 'Manitoba, with GST and RST',
  },
} as const;
/** A pasted statement: 2,000 lines, each with a description. */
const STATEMENT_MOST = 400_000;

export const BOOKS_ACTS: readonly BooksAct[] = [
  {
    kind: 'setBooksStart',
    capabilityId: ledger('books_start'),
    label: 'Set the first day of the books (books start)',
    does: 'It sets the first day a company keeps its books here. It cannot move once an entry is recorded, except openings that were taken back.',
    asks: [
      {
        ...day('date', 'Books start'),
        none: 'No first day: this company keeps no books here from then on',
        follows: OLDER_PAPERS_WAIT,
      },
      day('expectedPrior', 'Current books start (empty the first time)', true),
    ],
    undo: 'Set another day, as long as nothing is recorded but openings that were taken back.',
    holdsAll: 'booksStart',
    inSet: {
      once: true,
      // A set begins what is not there yet, so it expects no day.
      says: { expectedPrior: '' },
      takenBack: {
        act: 'setBooksStart',
        until:
          'until something is booked that is not an opening which was taken back, and never once stock is kept in the books',
        answers: { date: { says: '' }, expectedPrior: { same: 'date' } },
        // Without accounts every issue from that day on would be refused.
        keeps: ['putAccount', 'putAccounts'],
      },
    },
  },
  {
    kind: 'putAccount',
    capabilityId: ledger('account_put'),
    label: 'Add or change an account (put account)',
    does: 'It adds an account by a new code, or renames or switches off the account with that code; its kind is fixed.',
    asks: [
      { ...text('code', 'Account number'), from: anyAccount },
      choice('kind', 'What it is for (kind)', { options: ACCOUNT_KINDS }),
      text('label', 'Name'),
      yesNo('active', 'In use (active)'),
      text('expectedLabel', 'Its name now (empty for a new number)', true),
      yesNo('expectedActive', 'In use now (empty for a new number)', true),
    ],
    undo: 'Put the account again with its earlier name, or switch it off.',
    makes: { thing: 'account', by: 'code' },
    inSet: {
      // A new account: one that is there is refused, never overwritten.
      says: { active: 'yes', expectedLabel: '', expectedActive: '' },
      // One of this very name that was switched off is switched on.
      again: {
        expectedLabel: { same: 'label' },
        expectedActive: { says: 'no' },
      },
      takenBack: {
        act: 'putAccount',
        // Off, every booking on it would be refused from then on.
        unlessUsed: true,
        // Renamed or switched off by somebody since: refused, so it stays.
        answers: {
          code: { same: 'code' },
          kind: { same: 'kind' },
          label: { same: 'label' },
          active: { says: 'no' },
          expectedLabel: { same: 'label' },
          expectedActive: { says: 'yes' },
        },
      },
    },
  },
  // RULE-ACCOUNT-1: of several accounts of one kind, the one that is used.
  {
    kind: 'nameAccount',
    capabilityId: ledger('map_put'),
    label: 'Say which account is used (account map)',
    does: 'Where a company has more than one account of a kind, it says which one is booked on when a paper or a rule of the company names none. Nothing that is booked changes.',
    asks: [
      account('accountId', 'Account', []),
      choice(
        'currency',
        'Only for amounts in this currency (empty: for all of them)',
        { options: CURRENCIES, optional: true },
      ),
    ],
    found: [
      { id: 'roleId', label: 'Used for' },
      { id: 'expectedVersion', label: 'Used until now' },
    ],
    undo: { entry: 'nameAccount' },
  },
  {
    kind: 'setUpChart',
    capabilityId: ledger('chart_setup'),
    label: 'Start with ready accounts (chart of accounts)',
    does: 'It adds the accounts of a starter: the country rows, plus the province rows when a province is chosen. None of them may exist already.',
    asks: [
      choice('starter', 'Ready accounts of', {
        options: { [CHART_STARTER.id]: CHART_STARTER.label },
      }),
      text('version', 'Their version'),
      choice('jurisdiction', 'Country or province', {
        options: CHART_STARTER.places,
      }),
    ],
    undo: 'Switch off the accounts that are not wanted.',
  },
  {
    kind: 'closeBooks',
    capabilityId: ledger('books_close'),
    label: 'Close a month (books closed through a day)',
    does: 'From then on journal entries dated on or before that day are refused. Nothing already posted changes. Stock is closed apart from it.',
    asks: [day('date', 'Close up to and with'), CLOSED_THROUGH, ACKNOWLEDGED],
    says: { span: 'period' },
    undo: { entry: 'reopenBooks' },
  },
  {
    kind: 'closeYear',
    capabilityId: ledger('books_close'),
    label: 'Close a year (fiscal year)',
    does: 'It closes the books through the last day of a fiscal year. Prior years’ earnings are then fixed for as long as the books stay closed through that day.',
    asks: [
      day('date', 'Last day of the year (fiscal year end)'),
      CLOSED_THROUGH,
      ACKNOWLEDGED,
    ],
    says: { span: 'year' },
    undo: { entry: 'reopenBooks' },
  },
  {
    kind: 'reopenBooks',
    capabilityId: ledger('books_reopen'),
    label: 'Open a closed month again (reopen books)',
    does: 'Journal entries dated after that day are accepted again. Nothing already posted changes, and the reason is kept.',
    asks: [
      day('date', 'Stay closed up to and with'),
      day('expectedPrior', 'Books closed through now'),
      REASON,
    ],
    undo: { entry: 'closeBooks' },
  },
  {
    kind: 'setUpStockBooks',
    capabilityId: ledger('stock_setup'),
    label: 'Choose the accounts of stock (set up stock accounting)',
    does: 'It chooses the accounts stock posts to, before you enter what you have, and enables one stock action, or none yet. The accounts are permanent once chosen. An enabled action stays enabled until a design changes how it works.',
    asks: [
      { id: 'operationId', label: 'Stock action to enable', type: 'choice' },
      account('inventoryAccount', 'Goods you have (inventory)', [
        'inventory_asset',
      ]),
      account(
        'clearingAccount',
        'Goods that came, no bill yet (received not billed)',
        ['accrued_liability'],
      ),
      account(
        'costOfSalesAccount',
        'What sold goods cost (cost of sales; only for an action that sells or issues stock)',
        ['cost_of_sales'],
        true,
      ),
      yesNo('permanent', 'These accounts cannot be changed later. Go on?'),
    ],
    undo: 'The accounts cannot be changed.',
  },
  {
    kind: 'depositReceipts',
    capabilityId: BANK_CAPABILITY_IDS.deposit,
    label: 'Bring money to the bank (deposit receipts)',
    does: 'It moves received payments that wait in undeposited funds to a bank account as one deposit, dated on or after its latest receipt. Each receipt can be in one deposit only.',
    asks: [
      day('date', 'Day it went to the bank'),
      BANK,
      {
        id: 'receipts',
        label: 'Money that came in (receipts)',
        type: 'several',
      },
      text('expectedTotal', 'Total of the deposit'),
    ],
    adds: { of: 'receipts', as: 'expectedTotal' },
    posts: true,
    undo: { entry: 'voidDeposit' },
  },
  {
    kind: 'voidDeposit',
    capabilityId: BANK_CAPABILITY_IDS.depositVoid,
    label: 'Take a deposit back (void deposit)',
    does: 'It reverses a deposit with a new journal entry; its receipts can be deposited again. It is refused while the deposit is matched in a bank reconciliation.',
    asks: [
      {
        id: 'depositId',
        label: 'Which deposit',
        type: 'choice',
      },
      day('date', 'On which day (on or after the deposit)'),
      REASON,
    ],
    posts: true,
    undo: { entry: 'depositReceipts' },
  },
  {
    kind: 'startReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.statement,
    label: 'Bring in a bank statement (start reconciliation)',
    does: 'It starts a bank reconciliation from a statement (CSV with Date, Amount and Description columns). Opening balance plus the lines must equal the closing balance.',
    asks: [
      BANK,
      choice('currency', 'Currency', { options: CURRENCIES }),
      day('periodStart', 'First day of the statement'),
      day('periodEnd', 'Last day of the statement'),
      text('openingBalance', 'Money at the start (opening balance)'),
      text('closingBalance', 'Money at the end (closing balance)'),
      {
        id: 'statementCsv',
        label: 'Statement lines (CSV: paste the file, one line per row)',
        most: STATEMENT_MOST,
      },
    ],
    undo: { entry: 'discardReconciliation' },
  },
  {
    kind: 'matchBankLines',
    capabilityId: BANK_CAPABILITY_IDS.match,
    label: 'Say what each bank line is (match statement lines)',
    does: 'It matches statement lines to journal lines on the bank account, or undoes matches. Undoing a line whose fee or interest was posted reverses that entry (one such line per step).',
    asks: [
      BANK,
      CURRENCY,
      several(
        'pairs',
        'Bank lines and what they are in the books (matches)',
        'bankAccountId',
      ),
      {
        ...text(
          'others',
          'An entry that is not listed: line of the statement = number of the entry',
          true,
        ),
        most: 2_000,
      },
      several('unmatch', 'Take these matches back', 'bankAccountId'),
    ],
    oneOf: ['pairs', 'others', 'unmatch'],
    joins: { of: 'pairs', from: 'others' },
    posts: true,
    offersFrom: [BANK_LEFT_SOURCE],
    undo: { entry: 'matchBankLines' },
  },
  {
    kind: 'postBankLine',
    prepared: true,
    capabilityId: BANK_CAPABILITY_IDS.linePost,
    label: 'Book a bank fee or interest',
    does: 'It posts a statement line the books lack: money out as a bank fee, money in as interest. The entry is matched to the line.',
    asks: [
      BANK,
      CURRENCY,
      choice('statementLine', 'Which line of the statement', {
        after: 'bankAccountId',
      }),
      account('accountId', 'What it is (account)', [
        'bank_fees',
        'other_expense',
        'other_income',
      ]),
    ],
    posts: true,
    offersFrom: [BANK_LEFT_SOURCE],
    undo: { entry: 'matchBankLines' },
  },
  {
    kind: 'completeReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.complete,
    label: 'Finish a bank month (complete reconciliation)',
    does: 'It completes a month when every statement line is matched and the closing balance plus the outstanding items equals the books. The items carry forward.',
    asks: [
      BANK,
      CURRENCY,
      several(
        'outstanding',
        'Older money still on its way (outstanding items)',
        'bankAccountId',
      ),
    ],
    found: [
      { id: 'expectedOutstandingCount', label: 'Outstanding items' },
      { id: 'expectedOutstandingTotal', label: 'Outstanding total' },
      { id: 'expectedReview', label: 'What is confirmed' },
    ],
    pages: 'reviewPage',
    offersFrom: [BANK_LEFT_SOURCE],
    undo: { entry: 'reopenReconciliation' },
  },
  {
    kind: 'reopenReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.reopen,
    label: 'Open a finished bank month again (reopen reconciliation)',
    does: 'It reopens the latest completed bank reconciliation of an account, so its matches can change. The reason is kept.',
    asks: [BANK, CURRENCY, REASON],
    undo: { entry: 'completeReconciliation' },
  },
  {
    kind: 'discardReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.discard,
    label: 'Throw an unfinished statement away (discard reconciliation)',
    does: 'It discards the unfinished reconciliation of an account (wrong statement). Fees and interest posted from its lines stay in the books: undo their matches first, which reverses them.',
    asks: [BANK, CURRENCY, REASON],
    offersFrom: [BANK_LEFT_SOURCE],
    undo: { entry: 'startReconciliation' },
  },
  {
    kind: 'chooseAssetAccounts',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.accounts,
    label: 'Choose the accounts of things you keep (fixed asset accounts)',
    does: 'It chooses the accounts that assets put in service from now on use.',
    asks: [
      account(
        'accumulatedAccountCode',
        'What is worn of them so far (accumulated depreciation)',
        ['accumulated_depreciation'],
      ),
      account(
        'expenseAccountCode',
        'The wear of each month (depreciation expense)',
        ['expense', 'cost_of_sales', 'other_expense'],
      ),
      account(
        'disposalAccountCode',
        'More or less than it was worth, when it goes (gain or loss)',
        ['other_income', 'other_expense', 'revenue', 'expense'],
      ),
    ],
    undo: { entry: 'chooseAssetAccounts' },
  },
  {
    kind: 'putAssetInService',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.register,
    label: 'Start to use a thing you bought (put asset in service)',
    does: 'It puts a bought asset in service from its posted purchase line; nothing is posted, and the month must be open. With only an asset number it takes back an asset put in service by mistake, while none of it is depreciated or disposed of.',
    asks: [
      text('description', 'What it is', true),
      choice('entryNumber', 'Where it was bought (journal entry)', {
        optional: true,
      }),
      text('lineNumber', 'Its line there', true),
      day('inService', 'In use from', true),
      text('lifeMonths', 'Useful life in months', true),
      text('residual', 'What it is worth at the end (residual value)', true),
      choice(
        'withdrawAssetNumber',
        'Or take one back that was put in use by mistake (leave the rest empty)',
        { optional: true },
      ),
    ],
    splits: { of: 'entryNumber', as: 'lineNumber' },
    alone: 'withdrawAssetNumber',
    undo: { entry: 'putAssetInService' },
  },
  {
    kind: 'depreciateAssets',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.run,
    label: 'Book the wear of a month (depreciation)',
    does: 'It posts a month of straight-line depreciation for every asset that is due. With an asset number it undoes the latest posted month of that asset instead.',
    asks: [
      choice('month', 'Month'),
      choice('reverseAssetNumber', 'Or undo that month for one thing alone', {
        optional: true,
      }),
    ],
    found: [{ id: 'digest', label: 'What is posted' }],
    posts: true,
    undo: { entry: 'depreciateAssets' },
  },
  {
    kind: 'disposeOfAsset',
    prepared: true,
    neverAlone: 'an asset that was disposed of is not taken back',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.dispose,
    label: 'A thing is sold or gone (dispose of asset)',
    does: 'It takes an asset out of the books on a day, with any sale proceeds, once every earlier month is depreciated.',
    asks: [
      choice('assetNumber', 'Which one'),
      day('date', 'On which day'),
      text('proceeds', 'Money you got for it (empty if none)', true),
      account(
        'proceedsAccountCode',
        'Where that money went',
        ['cash', 'undeposited_funds', 'currency_clearing'],
        true,
      ),
    ],
    found: [{ id: 'expectedGain', label: 'Gain or loss' }],
    posts: true,
    undo: 'An asset that was disposed of is not taken back.',
  },
  {
    kind: 'recognizeOverTime',
    prepared: true,
    capabilityId: ledger('recognition_run'),
    label: 'Book the months that are due',
    does: 'It prepares one entry with every monthly share that is due: costs paid ahead go to their cost account, income over time to its income account, and credit notes are booked against it.',
    asks: [
      {
        id: 'ends',
        label: 'Which cost ends early (only when no month is due)',
        type: 'choice',
        optional: true,
      },
    ],
    proposed: true,
    posts: true,
    undo: { entry: 'reverseRecognized' },
  },
  {
    kind: 'reverseRecognized',
    prepared: true,
    capabilityId: ledger('recognition_reverse'),
    label: 'Take back the last months booked',
    does: 'It undoes the latest recognition run with its exact mirror on the run’s own day, so the months can be run again.',
    asks: [],
    proposed: true,
    posts: true,
    undo: { entry: 'recognizeOverTime' },
  },
  {
    kind: 'chooseBetweenAccounts',
    capabilityId: ledger('intercompany_designate'),
    label: 'Choose the accounts between own companies',
    does: 'It chooses, in this company, the account for what a partner company owes us and the one for what we owe it. They are set once for each partner.',
    asks: [
      { ...choice('counterpartyCode', 'The other company'), company: true },
      account('dueFromCode', 'What it owes us', ['other_current_asset']),
      account('dueToCode', 'What we owe it', ['other_current_liability']),
    ],
    undo: 'They are set once for each partner.',
  },
  {
    kind: 'postBetweenCompanies',
    capabilityId: ledger('intercompany_post'),
    label: 'Book an amount in two own companies (intercompany)',
    does: 'It books one amount in this company and the partner together, or in neither.',
    asks: [
      { ...choice('counterpartyCode', 'The other company'), company: true },
      choice('currency', 'Currency', { options: CURRENCIES }),
      text('amount', 'Amount'),
      day('date', 'Day'),
      account(
        'fromAccountCode',
        'This company: where it comes from (credit)',
        [],
      ),
      {
        ...account(
          'toAccountCode',
          'The other company: where it goes (debit)',
          [],
        ),
        after: 'counterpartyCode',
        from: { ...askedAccount(), company: 'counterpartyCode' },
      },
    ],
    found: [{ id: 'previewDigest', label: 'What is posted' }],
    posts: true,
    undo: { entry: 'reverseBetweenCompanies' },
  },
  {
    kind: 'reverseBetweenCompanies',
    capabilityId: ledger('intercompany_reverse'),
    label: 'Take back an amount between own companies (reverse)',
    does: 'It books the exact opposite of a step in both companies together, or in neither, on a day not before the step. A step is reversed once.',
    asks: [
      choice('transactionId', 'Which amount'),
      day('date', 'On which day'),
    ],
    posts: true,
    undo: 'Post the step again: it is reversed once.',
  },
  // CURRENCY-1: other currencies.
  {
    kind: 'setUpCurrencies',
    capabilityId: CURRENCY_CAPABILITY_IDS.setup,
    label: 'Set up other currencies',
    does: 'It names the other currencies a company may use in its books, the accounts for what a rate gains or loses, and how old a rate may be. The currency of the books itself cannot change once they hold an entry.',
    asks: [
      text('homeCurrency', 'Currency of the books (for example CAD)'),
      text('currencies', 'Other currencies (for example USD)'),
      text('gainAccount', 'Account for exchange gains (code)'),
      text('lossAccount', 'Account for exchange losses (code)'),
      text(
        'monthGainAccount',
        'Account for gains at the end of a month (empty: the same)',
        true,
      ),
      text(
        'monthLossAccount',
        'Account for losses at the end of a month (empty: the same)',
        true,
      ),
      text('rateDays', 'How many days old a rate may be (empty: 5)', true),
    ],
    found: [{ id: 'expectedSetup', label: 'Set up now' }],
    undo: { entry: 'setUpCurrencies' },
  },
  {
    kind: 'sayCurrency',
    capabilityId: CURRENCY_CAPABILITY_IDS.setup,
    label: 'Say the currency of the books',
    does: 'It says in which currency a company keeps its books. It cannot change once they hold an entry.',
    asks: [text('homeCurrency', 'Currency of the books (for example USD)')],
    found: [{ id: 'expectedSetup', label: 'Set up now' }],
    undo: 'Say another one, as long as nothing is recorded.',
  },
  {
    kind: 'typeRate',
    capabilityId: CURRENCY_CAPABILITY_IDS.rate,
    label: 'Type an exchange rate',
    does: 'It says what one unit of another currency is worth in the currency of the books on a day. A second one for the same day corrects the first; nothing that is posted changes.',
    asks: [
      text('currency', 'Currency (for example USD)'),
      day('date', 'Day'),
      text('rate', 'What 1 is worth (for example 1.35)'),
      yesNo('sure', 'It is far from the last rate, and it is right', true),
    ],
    undo: { entry: 'typeRate' },
  },
  {
    kind: 'sayAccountCurrency',
    capabilityId: CURRENCY_CAPABILITY_IDS.account,
    label: 'Say the currency of an account',
    does: 'It says which one currency a bank account, a till or a loan is in. From then on it takes nothing else. An account that says none is in the currency of the books.',
    asks: [
      text('account', 'Account code'),
      text('currency', 'Its currency (for example USD)'),
    ],
    undo: 'Say another one, as long as the account holds nothing in this one.',
  },
  {
    kind: 'changeMoney',
    capabilityId: CURRENCY_CAPABILITY_IDS.exchange,
    label: 'Change money into another currency',
    does: 'It books that money went from one own account to another in another currency: what left the one and what arrived on the other, as the bank shows both. It is neither gain nor loss. No bank is told.',
    asks: [
      text('from', 'From account (code)'),
      text('to', 'To account (code)'),
      text('left', 'Amount that left'),
      text('arrived', 'Amount that arrived'),
      day('date', 'Day'),
      { ...text('words', 'Words', true), most: 200 },
    ],
    found: [{ id: 'expectedRate', label: 'Worth at home' }],
    posts: true,
    undo: { entry: 'takeChangedMoneyBack' },
  },
  {
    kind: 'takeChangedMoneyBack',
    capabilityId: CURRENCY_CAPABILITY_IDS.exchange_void,
    label: 'Take changed money back',
    does: 'It books the exact opposite of both entries of money that changed its currency, today, each at its own worth. Once.',
    asks: [text('entryNumber', 'Number of one of its two entries'), REASON],
    posts: true,
    undo: { entry: 'changeMoney' },
  },
  {
    kind: 'workOutOpenAmounts',
    capabilityId: CURRENCY_CAPABILITY_IDS.month_end,
    label: 'Work out open amounts',
    does: 'It books what open papers, money and loans in other currencies are worth at the rate of a day, usually the last of a month. What papers settle later is turned back the next day; money and loans stay. Nothing that is owed changes.',
    asks: [day('date', 'Through')],
    found: [{ id: 'expectedRows', label: 'To work out' }],
    posts: true,
    undo: 'Type the right rate for that day and press again: it books only what is missing.',
  },
];
/** The operations of a design whose act asks something: their input takes it,
 * whether or not a Task of a page binds it. */
export const askedOperations = (
  design: unknown,
  /** Only these acts, where a design says so. */
  among?: ReadonlySet<string>,
): readonly string[] => {
  const asking = new Set(
    BOOKS_ACTS.flatMap(({ kind, asks, proposed, capabilityId }) =>
      asks.length && !proposed && (among?.has(kind) ?? true)
        ? [capabilityId]
        : [],
    ),
  );
  return rows(design, 'operations').flatMap((operation) =>
    asking.has(
      String(target((operation.effect as { capability?: unknown }).capability)),
    )
      ? [String(operation.operationId)]
      : [],
  );
};
export const booksAct = (kind: string): BooksAct | undefined =>
  BOOKS_ACTS.find((one) => one.kind === kind);

/** What every part of the books says of what is posted. */
const STAYS =
  'Everything posted stays in the books, and reports still count it. Added again, all of it is there.';
/** Without a first day and accounts none of them can begin. */
const BEGIN: readonly BooksActKind[] = ['setBooksStart', 'putAccount'];

/** The journals people write: the types whose Post is the ledger's own, and the
 * statements the ledger answers on a company. */
const booksPages = (design: unknown): readonly string[] => {
  const journals = new Set(
    rows(design, 'operations').flatMap((operation) => {
      const { engine, header } = (operation.documentPosting ?? {}) as {
        readonly engine?: unknown;
        readonly header?: { readonly entity?: unknown };
      };
      return active(operation) && engine === JOURNAL_ENGINE && header?.entity
        ? [String(header.entity)]
        : [];
    }),
  );
  return rows(design, 'surfaces').flatMap((surface) => {
    const of = rows(design, 'queries').find(
      ({ queryId }) => queryId === target(surface.dataSource),
    );
    return active(surface) &&
      surface.surfaceRole === 'list' &&
      journals.has(String(target(of?.sourceEntity)))
      ? [String(surface.surfaceId)]
      : [];
  });
};
const booksStatements = (design: unknown): readonly string[] =>
  rows(design, 'queries').flatMap((query) =>
    active(query) &&
    (query.readModel as { readonly binding?: unknown } | undefined)?.binding ===
      JOURNAL_INQUIRY_BINDING
      ? [String(query.queryId)]
      : [],
  );

registerEnginePart({
  partId: 'northstar.ledger:part.books',
  label: 'Books',
  about:
    'Accounts, journals, statements and closing, for a company that keeps its books here.',
  acts: [
    'setBooksStart',
    'putAccount',
    'setUpChart',
    'closeBooks',
    'closeYear',
    'reopenBooks',
  ],
  pages: booksPages,
  statements: booksStatements,
  takenOff: [
    STAYS,
    'Closed months stay closed, and nobody can open one until this is back.',
  ],
  restsOnIt: (design) =>
    rows(design, 'documentTaxes').length
      ? [
          'The page “Sales tax” and the tax report stay. Only the account of a tax cannot be chosen there while “Add or change an account (put account)” stands on no page.',
        ]
      : [],
  clock: {
    takenOff:
      'A journal that was agreed to be reversed on a day is still reversed on that day.',
    // `REVERSALS_SOURCE`, by its ID: its module loads the catalogue of acts.
    due: 'northstar.journals:source.to_reverse',
  },
});
// RULE-ACCOUNT-1: beside the books and not in them, for a part that has an act more
// than its review knew is closed whole in the real sign-in (`isReviewedPart`).
registerEnginePart({
  partId: 'northstar.ledger:part.which_account',
  label: 'Which account is used',
  about:
    'Of several accounts of one kind, the one that papers and the company’s own rules book on.',
  acts: ['nameAccount'],
  needs: BEGIN,
  takenOff: [
    STAYS,
    'What was said stays in force. Nobody can say another account until this is back.',
  ],
  clock: 'none',
});
registerEnginePart({
  partId: 'northstar.ledger:part.stock_in_books',
  label: 'Stock in the books',
  about: 'The accounts that stock posts to.',
  acts: ['setUpStockBooks'],
  needs: BEGIN,
  takenOff: [
    STAYS,
    'Stock goes on posting to the accounts that were chosen. If a change of the design touches a stock action, that action is refused until somebody sets it up again, and that needs this back.',
  ],
  clock: 'none',
});
registerEnginePart({
  partId: 'northstar.ledger:part.bank',
  label: 'Bank',
  about: 'Deposits, and a bank account checked against its statement.',
  acts: [
    'depositReceipts',
    'voidDeposit',
    'startReconciliation',
    'matchBankLines',
    'postBankLine',
    'completeReconciliation',
    'reopenReconciliation',
    'discardReconciliation',
  ],
  needs: BEGIN,
  takenOff: [
    STAYS,
    'A reconciliation that is open stays open and waits: nobody can finish or discard it until this is back.',
  ],
  clock: 'none',
});
registerEnginePart({
  partId: 'northstar.ledger:part.fixed_assets',
  label: 'Fixed assets',
  about:
    'Things the company keeps and uses: what they cost, and what is worn of them.',
  acts: [
    'chooseAssetAccounts',
    'putAssetInService',
    // WEAR-1: by an engine half of its own, over the act above.
    'chooseWear',
    'depreciateAssets',
    'disposeOfAsset',
  ],
  needs: BEGIN,
  takenOff: [
    STAYS,
    'Months that are not depreciated yet wait, and can be booked once this is back.',
  ],
  clock: 'none',
});
registerEnginePart({
  partId: 'northstar.ledger:part.over_time',
  label: 'Income and costs over time',
  about: 'Income or a cost that is booked month by month.',
  acts: ['recognizeOverTime', 'reverseRecognized'],
  needs: BEGIN,
  takenOff: [
    STAYS,
    'What is still to be spread is not booked any more. It waits, and can be booked once this is back.',
  ],
  clock: 'none',
});
registerEnginePart({
  partId: 'northstar.ledger:part.between_own_companies',
  label: 'Between own companies',
  about: 'An amount booked in two companies of the same owner at once.',
  acts: [
    'chooseBetweenAccounts',
    'postBetweenCompanies',
    'reverseBetweenCompanies',
  ],
  needs: BEGIN,
  takenOff: [
    STAYS,
    'A step that was posted cannot be turned back here until this is back.',
  ],
  clock: 'none',
});
registerEnginePart({
  partId: 'northstar.ledger:part.other_currencies',
  label: 'Other currencies',
  about:
    'Papers and accounts in another currency than the books, at rates that somebody types.',
  acts: [
    'setUpCurrencies',
    'sayCurrency',
    'typeRate',
    'sayAccountCurrency',
    'changeMoney',
    'takeChangedMoneyBack',
    'workOutOpenAmounts',
  ],
  lists: [
    'northstar.currency:source.rates',
    'northstar.currency:source.open_papers',
  ],
  needs: BEGIN,
  takenOff: [
    STAYS,
    'Papers in another currency that are open stay open and can still be paid from what is there, but a new payment needs a rate, and nobody can type one until this is back.',
  ],
  clock: 'none',
});
