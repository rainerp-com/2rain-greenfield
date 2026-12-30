/**
 * BOOKS-PARTS-1: the acts of the ledger on a company, each as an entry of the
 * step catalogue needs it. They were Tasks of one hand-made page; a company now
 * puts a button of each on any page. The operations, their rights and what they
 * refuse are the ledger's own and are found by their capability, never by name.
 */
import { BANK_CAPABILITY_IDS } from './ledger-bank.js';
import { FIXED_ASSET_CAPABILITY_IDS } from './fixed-asset-capabilities.js';
import { CURRENCY_CAPABILITY_IDS } from './currency-capabilities.js';
import { registerEnginePart } from './engine-parts.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { active, rows, target } from './record-fact.js';

export type BooksActKind =
  | 'setBooksStart'
  | 'putAccount'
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
  readonly most?: number;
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
  readonly posts?: true;
  readonly undo: string | { readonly entry: BooksActKind };
  /** The ledger proposes the whole of it, and that is what is confirmed: no
   * answer is an argument (`ends` names a cost that is booked to its end). */
  readonly proposed?: true;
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
const REASON: BooksAsk = { id: 'reason', label: 'Reason', most: 1_000 };
const BANK = text('bankAccountId', 'Bank account code');
// One open reconciliation exists per account and currency.
const CURRENCY = text(
  'currency',
  'Currency (only when the account has statements in more than one)',
  true,
);
const CLOSED_THROUGH = day(
  'expectedPrior',
  'Books closed through now (empty if never closed)',
  true,
);
const ACKNOWLEDGED = text(
  'acknowledged',
  'Acknowledged missing documents (the digest from the close review; empty if none)',
  true,
);
/** A pasted statement: 2,000 lines, each with a description. */
const STATEMENT_MOST = 400_000;

export const BOOKS_ACTS: readonly BooksAct[] = [
  {
    kind: 'setBooksStart',
    capabilityId: ledger('books_start'),
    label: 'Set books start',
    does: 'It sets the first day a company keeps its books here. It cannot move once an entry is recorded.',
    asks: [
      day('date', 'Books start'),
      day('expectedPrior', 'Current books start (empty the first time)', true),
    ],
    undo: 'Set another day, as long as nothing is recorded.',
  },
  {
    kind: 'putAccount',
    capabilityId: ledger('account_put'),
    label: 'Put account',
    does: 'It adds an account by a new code, or renames or switches off the account with that code; its kind is fixed.',
    asks: [
      text('code', 'Account code'),
      text('kind', 'Kind (a core role name, such as cash)'),
      text('label', 'Name'),
      yesNo('active', 'Active'),
      text('expectedLabel', 'Current name (empty for a new code)', true),
      yesNo('expectedActive', 'Currently active (empty for a new code)', true),
    ],
    undo: 'Put the account again with its earlier name, or switch it off.',
  },
  {
    kind: 'setUpChart',
    capabilityId: ledger('chart_setup'),
    label: 'Set up chart',
    does: 'It adds the accounts of a starter: the country rows, plus the province rows when a province is chosen. None of them may exist already.',
    asks: [
      text('starter', 'Starter (canada)'),
      text(
        'version',
        'Starter version (3 includes inventory, customer credits and Price difference)',
      ),
      text('jurisdiction', 'Country or province (CA, or CA-BC, CA-SK, CA-MB)'),
    ],
    undo: 'Switch off the accounts that are not wanted.',
  },
  {
    kind: 'closeBooks',
    capabilityId: ledger('books_close'),
    label: 'Close books through',
    does: 'From then on journal entries dated on or before that day are refused. Nothing already posted changes. Stock is closed apart from it.',
    asks: [day('date', 'Close books through'), CLOSED_THROUGH, ACKNOWLEDGED],
    says: { span: 'period' },
    undo: { entry: 'reopenBooks' },
  },
  {
    kind: 'closeYear',
    capabilityId: ledger('books_close'),
    label: 'Close year',
    does: 'It closes the books through the last day of a fiscal year. Prior years’ earnings are then fixed for as long as the books stay closed through that day.',
    asks: [day('date', 'Fiscal year end'), CLOSED_THROUGH, ACKNOWLEDGED],
    says: { span: 'year' },
    undo: { entry: 'reopenBooks' },
  },
  {
    kind: 'reopenBooks',
    capabilityId: ledger('books_reopen'),
    label: 'Reopen books to',
    does: 'Journal entries dated after that day are accepted again. Nothing already posted changes, and the reason is kept.',
    asks: [
      day('date', 'Reopen books to'),
      day('expectedPrior', 'Books closed through now'),
      REASON,
    ],
    undo: { entry: 'closeBooks' },
  },
  {
    kind: 'setUpStockBooks',
    capabilityId: ledger('stock_setup'),
    label: 'Set up stock accounting',
    does: 'It chooses the accounts stock posts to and enables one published stock action. The accounts are permanent once chosen. An enabled action stays enabled until a design changes how it works.',
    asks: [
      { id: 'operationId', label: 'Stock action to enable', type: 'choice' },
      text('inventoryAccount', 'Inventory account code'),
      text('clearingAccount', 'Goods received not billed account code'),
      text(
        'costOfSalesAccount',
        'Cost of sales account code (only for an action that sells or issues stock)',
        true,
      ),
      yesNo('permanent', 'These accounts cannot be changed later. Go on?'),
    ],
    undo: 'The accounts cannot be changed.',
  },
  {
    kind: 'depositReceipts',
    capabilityId: BANK_CAPABILITY_IDS.deposit,
    label: 'Deposit receipts',
    does: 'It moves received payments that wait in undeposited funds to a bank account as one deposit, dated on or after its latest receipt. Each receipt can be in one deposit only.',
    asks: [
      day('date', 'Deposit date'),
      { ...BANK, label: 'Bank account', type: 'choice' },
      { id: 'receipts', label: 'Payments to deposit', type: 'several' },
      text('expectedTotal', 'Deposit total you expect'),
    ],
    posts: true,
    undo: { entry: 'voidDeposit' },
  },
  {
    kind: 'voidDeposit',
    capabilityId: BANK_CAPABILITY_IDS.depositVoid,
    label: 'Void deposit',
    does: 'It reverses a deposit with a new journal entry; its receipts can be deposited again. It is refused while the deposit is matched in a bank reconciliation.',
    asks: [
      {
        id: 'depositId',
        label: 'Deposit journal entry number',
        type: 'choice',
      },
      day('date', 'Void date (on or after the deposit)'),
      REASON,
    ],
    posts: true,
    undo: { entry: 'depositReceipts' },
  },
  {
    kind: 'startReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.statement,
    label: 'Start bank reconciliation',
    does: 'It starts a bank reconciliation from a statement (CSV with Date, Amount and Description columns). Opening balance plus the lines must equal the closing balance.',
    asks: [
      BANK,
      text('currency', 'Currency (e.g. CAD)'),
      day('periodStart', 'Statement from'),
      day('periodEnd', 'Statement to'),
      text('openingBalance', 'Opening balance'),
      text('closingBalance', 'Closing balance'),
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
    label: 'Match statement lines',
    does: 'It matches statement lines to journal lines on the bank account, or undoes matches. Undoing a line whose fee or interest was posted reverses that entry (one such line per step).',
    asks: [
      BANK,
      CURRENCY,
      {
        ...text(
          'pairs',
          'Matches: statement line = journal entry number (entry:line when not line 1), comma-separated',
          true,
        ),
        most: 40_000,
      },
      {
        ...text('unmatch', 'Undo matches: statement line numbers', true),
        most: 10_000,
      },
    ],
    posts: true,
    undo: { entry: 'matchBankLines' },
  },
  {
    kind: 'postBankLine',
    capabilityId: BANK_CAPABILITY_IDS.linePost,
    label: 'Post bank fee or interest',
    does: 'It posts a statement line the books lack: money out as a bank fee, money in as interest. The entry is matched to the line.',
    asks: [
      BANK,
      CURRENCY,
      text('statementLine', 'Statement line number'),
      text('accountId', 'Fee or interest account code'),
    ],
    posts: true,
    undo: { entry: 'matchBankLines' },
  },
  {
    kind: 'completeReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.complete,
    label: 'Complete bank reconciliation',
    does: 'It completes a month when every statement line is matched and the closing balance plus the outstanding items equals the books. The items carry forward.',
    asks: [
      BANK,
      CURRENCY,
      {
        ...text(
          'outstanding',
          'Older outstanding items: journal entry numbers (entry:line when not line 1), comma-separated',
          true,
        ),
        most: 10_000,
      },
    ],
    found: [
      { id: 'expectedOutstandingCount', label: 'Outstanding items' },
      { id: 'expectedOutstandingTotal', label: 'Outstanding total' },
      { id: 'expectedReview', label: 'What is confirmed' },
    ],
    pages: 'reviewPage',
    undo: { entry: 'reopenReconciliation' },
  },
  {
    kind: 'reopenReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.reopen,
    label: 'Reopen bank reconciliation',
    does: 'It reopens the latest completed bank reconciliation of an account, so its matches can change. The reason is kept.',
    asks: [BANK, CURRENCY, REASON],
    undo: { entry: 'completeReconciliation' },
  },
  {
    kind: 'discardReconciliation',
    capabilityId: BANK_CAPABILITY_IDS.discard,
    label: 'Discard bank reconciliation',
    does: 'It discards the unfinished reconciliation of an account (wrong statement). Fees and interest posted from its lines stay in the books: undo their matches first, which reverses them.',
    asks: [BANK, CURRENCY, REASON],
    undo: { entry: 'startReconciliation' },
  },
  {
    kind: 'chooseAssetAccounts',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.accounts,
    label: 'Set fixed asset accounts',
    does: 'It chooses the accounts that assets put in service from now on use.',
    asks: [
      text('accumulatedAccountCode', 'Accumulated depreciation: account code'),
      text('expenseAccountCode', 'Depreciation expense: account code'),
      text('disposalAccountCode', 'Gain or loss on disposal: account code'),
    ],
    undo: { entry: 'chooseAssetAccounts' },
  },
  {
    kind: 'putAssetInService',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.register,
    label: 'Put asset in service',
    does: 'It puts a bought asset in service from its posted purchase line; nothing is posted, and the month must be open. With only an asset number it takes back an asset put in service by mistake, while none of it is depreciated or disposed of.',
    asks: [
      text('description', 'Description', true),
      text('entryNumber', 'Purchase: journal entry number', true),
      text('lineNumber', 'Purchase: line number of the asset cost', true),
      day('inService', 'In service from', true),
      text('lifeMonths', 'Useful life in months', true),
      text('residual', 'Residual value (for example 100.00)', true),
      text(
        'withdrawAssetNumber',
        'To take back an asset put in service by mistake instead: asset number (leave the rest empty)',
        true,
      ),
    ],
    undo: { entry: 'putAssetInService' },
  },
  {
    kind: 'depreciateAssets',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.run,
    label: 'Depreciate fixed assets',
    does: 'It posts a month of straight-line depreciation for every asset that is due. With an asset number it undoes the latest posted month of that asset instead.',
    asks: [
      text('month', 'Month (YYYY-MM)'),
      text(
        'reverseAssetNumber',
        'To undo that month for one asset instead: asset number',
        true,
      ),
    ],
    found: [{ id: 'digest', label: 'What is posted' }],
    posts: true,
    undo: { entry: 'depreciateAssets' },
  },
  {
    kind: 'disposeOfAsset',
    capabilityId: FIXED_ASSET_CAPABILITY_IDS.dispose,
    label: 'Dispose of asset',
    does: 'It takes an asset out of the books on a day, with any sale proceeds, once every earlier month is depreciated.',
    asks: [
      text('assetNumber', 'Asset number'),
      day('date', 'Disposed on'),
      text(
        'proceeds',
        'Sale proceeds (for example 700.00; empty if none)',
        true,
      ),
      text('proceedsAccountCode', 'Proceeds received into: account code', true),
    ],
    found: [{ id: 'expectedGain', label: 'Gain or loss' }],
    posts: true,
    undo: 'An asset that was disposed of is not taken back.',
  },
  {
    kind: 'recognizeOverTime',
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
    label: 'Set intercompany accounts',
    does: 'It chooses, in this company, the account for what a partner company owes us and the one for what we owe it. They are set once for each partner.',
    asks: [
      text('counterpartyCode', 'Partner company code'),
      text('dueFromCode', 'Owed to us by the partner: account code'),
      text('dueToCode', 'We owe the partner: account code'),
    ],
    undo: 'They are set once for each partner.',
  },
  {
    kind: 'postBetweenCompanies',
    capabilityId: ledger('intercompany_post'),
    label: 'Post intercompany step',
    does: 'It books one amount in this company and the partner together, or in neither.',
    asks: [
      text('counterpartyCode', 'Partner company code'),
      text('currency', 'Currency (for example CAD)'),
      text('amount', 'Amount (for example 123.45)'),
      day('date', 'Date'),
      text('fromAccountCode', 'This company: account to credit (code)'),
      text('toAccountCode', 'Partner company: account to debit (code)'),
    ],
    found: [{ id: 'previewDigest', label: 'What is posted' }],
    posts: true,
    undo: { entry: 'reverseBetweenCompanies' },
  },
  {
    kind: 'reverseBetweenCompanies',
    capabilityId: ledger('intercompany_reverse'),
    label: 'Reverse intercompany step',
    does: 'It books the exact opposite of a step in both companies together, or in neither, on a day not before the step. A step is reversed once.',
    asks: [text('transactionId', 'Step ID'), day('date', 'Reverse on')],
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
          'The page “Sales tax” and the tax report stay. Only the account of a tax cannot be chosen there while “Put account” stands on no page.',
        ]
      : [],
  clock: {
    takenOff:
      'A journal that was agreed to be reversed on a day is still reversed on that day.',
    // `REVERSALS_SOURCE`, by its ID: its module loads the catalogue of acts.
    due: 'northstar.journals:source.to_reverse',
  },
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
