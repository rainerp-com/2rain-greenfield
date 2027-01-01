/**
 * BOOKS-START-1: "Start the books", a ready-made set as saved data: what a company
 * says yes to on the first day of its books. A company that takes it from Customize
 * has it as its own, and rewords, changes, copies or takes it off there.
 *
 * It takes old books as lists, each by its own page of files, where the app has
 * one; it names no page and no record type. It holds no tax: a rate is shown only with the address of its official page and
 * the day that was read, and none was read yet.
 */
const START = 'northstar.start';
const PLACES = {
  CA: 'Canada, a province that is not named here',
  'CA-BC': 'British Columbia',
  'CA-MB': 'Manitoba',
  'CA-SK': 'Saskatchewan',
  other: 'Another country: I type my own accounts',
} as const;

/** The kinds of account the ledger knows, in the words of its lists. */
const KINDS = {
  cash: 'Cash and bank',
  undeposited_funds: 'Undeposited funds',
  receivable: 'Owed by customers',
  tax_recoverable: 'Tax to get back',
  prepaid_expense: 'Prepaid costs',
  fixed_asset: 'Fixed assets',
  accumulated_depreciation: 'Depreciation of fixed assets',
  other_current_asset: 'Other current assets',
  supplier_prepayments: 'Paid to suppliers in advance',
  supplier_credit: 'Credit at suppliers',
  currency_clearing: 'Currency clearing',
  payable: 'Owed to suppliers',
  tax_payable: 'Tax to pay',
  deferred_revenue: 'Income of later months',
  customer_deposits: 'Deposits of customers',
  customer_credit: 'Credit of customers',
  accrued_liability: 'Costs owed, no bill yet',
  other_current_liability: 'Other current debts, such as a credit card',
  loan: 'Loans',
  owner_equity: 'Owner',
  retained_earnings: 'Kept earnings',
  opening_balance: 'Opening balances',
  revenue: 'Sales',
  other_income: 'Other income',
  discounts_given: 'Discounts given',
  expense: 'Costs',
  cost_of_sales: 'Cost of sales',
  purchase_price_variance: 'Price difference',
  stock_differences: 'Stock differences',
  other_expense: 'Other costs',
  bank_fees: 'Bank fees',
  rounding_difference: 'Rounding',
  exchange_gain: 'Exchange gains',
  exchange_loss: 'Exchange losses',
  inventory_asset: 'Stock',
} as const;
const options = (of: Readonly<Record<string, string>>) =>
  Object.entries(of).map(([optionId, label]) => ({ optionId, label }));

export const START_THE_BOOKS = {
  setId: 'northstar.app:ready_set.custom_start_the_books',
  label: 'Start the books',
  about:
    'The first day of these books, and the accounts. Say where the company is and save: accounts are proposed. Change them, leave some out or add your own, such as a credit card. Say what each held or owed the day before, or give your old balances as a list; the list then counts. Your year begins in January; if that is wrong, ask your accountant first. Taxes are entered on the page “Sales tax”.',
  status: 'active',
  offered: {
    noneIn: `${START}:source.begun`,
    says: 'The books of this company have not begun yet. Start them?',
    unless: {
      in: `${START}:source.issued_before`,
      says: 'This company has issued papers already, and they are in no books. They cannot be brought into books that begin now yet, so the books cannot be started here.',
    },
  },
  questions: [
    { questionId: 'day', label: 'First day', type: 'day', required: true },
    {
      questionId: 'place',
      label: 'Where the company is',
      type: 'choice',
      required: true,
      options: options(PLACES),
    },
    {
      questionId: 'currency',
      label: 'Currency of the amounts below',
      type: 'choice',
      options: options({ CAD: 'CAD', USD: 'USD', EUR: 'EUR' }),
    },
    {
      questionId: 'accounts',
      label: 'Accounts',
      type: 'rows',
      most: 80,
      asks: [
        { questionId: 'code', label: 'Number', type: 'text', required: true },
        { questionId: 'name', label: 'Name', type: 'text', required: true },
        {
          questionId: 'kind',
          label: 'Kind',
          type: 'choice',
          required: true,
          options: options(KINDS),
        },
        {
          questionId: 'holds',
          label: 'Held the day before',
          type: 'amount',
        },
        { questionId: 'owes', label: 'Owed the day before', type: 'amount' },
      ],
      from: {
        sourceId: `${START}:source.accounts`,
        where: { column: `${START}:column.place`, answer: 'place' },
        fills: [
          { ask: 'code', column: `${START}:column.code` },
          { ask: 'name', column: `${START}:column.name` },
          { ask: 'kind', column: `${START}:column.kind` },
        ],
      },
    },
  ],
  steps: [
    {
      stepId: 'start',
      label: 'First day',
      act: 'setBooksStart',
      answers: [{ ask: 'date', answer: 'day' }],
    },
    {
      stepId: 'accounts',
      label: 'Account',
      act: 'putAccount',
      each: 'accounts',
      answers: [
        { ask: 'code', row: 'code' },
        { ask: 'kind', row: 'kind' },
        { ask: 'label', row: 'name' },
      ],
    },
    {
      stepId: 'more',
      label: 'Accounts of the old books',
      act: 'putAccounts',
      lists: true,
      answers: [],
    },
    {
      stepId: 'papers',
      label: 'What was open',
      act: 'carryIn',
      lists: true,
      answers: [],
    },
    {
      stepId: 'balances',
      label: 'Balances of the day before',
      act: 'openBooks',
      lists: true,
      typed: {
        each: 'accounts',
        of: 'code',
        sides: ['holds', 'owes'],
        currency: 'currency',
      },
      answers: [],
    },
    {
      stepId: 'months',
      label: 'Old books by month',
      act: 'oldBooks',
      lists: true,
      answers: [],
    },
  ],
} as const;

/** ADOPT-3. Kept separate while the ordinary sign-in remains closed to
 * this act. The answers belong to the person who reads the set. */
export const START_WITH_OLDER_PAPERS = {
  ...START_THE_BOOKS,
  offered: {
    noneIn: START_THE_BOOKS.offered.noneIn,
    says: START_THE_BOOKS.offered.says,
  },
  questions: [
    ...START_THE_BOOKS.questions,
    {
      questionId: 'olderTax',
      label: 'Was sales tax typed as an ordinary line on an older paper?',
      type: 'yesNo',
      required: true,
    },
    {
      questionId: 'sameDebt',
      label: 'Is a debt on an older paper also in the balances you entered?',
      type: 'yesNo',
      required: true,
    },
  ],
  steps: [
    ...START_THE_BOOKS.steps.slice(0, 3),
    {
      stepId: 'older',
      label: 'Papers issued before the books began',
      act: 'bringOlderPapersIn',
      answers: [
        { ask: 'tax', answer: 'olderTax' },
        { ask: 'same', answer: 'sameDebt' },
      ],
    },
    ...START_THE_BOOKS.steps.slice(3),
  ],
} as const;
