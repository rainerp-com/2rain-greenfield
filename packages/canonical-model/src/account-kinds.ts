/** The kinds an account can have in the chart, in its order. */
export const ACCOUNT_KINDS = {
  cash: 'Cash and bank',
  undeposited_funds: 'Undeposited funds',
  receivable: 'Owed by customers',
  tax_recoverable: 'Tax to get back',
  prepaid_expense: 'Prepaid costs',
  inventory_asset: 'Stock',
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
  other_current_liability: 'Other current debts',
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
} as const;
/** The same as choices of a list. A kind is fixed for the life of an account. */
export const ACCOUNT_KIND_CHOICES: readonly {
  readonly id: string;
  readonly label: string;
}[] = Object.entries(ACCOUNT_KINDS).map(([id, label]) => ({ id, label }));
export const accountKindLabel = (id: string): string =>
  (ACCOUNT_KINDS as Readonly<Record<string, string>>)[id] ?? id;
