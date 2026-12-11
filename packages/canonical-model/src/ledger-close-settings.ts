/**
 * CLOSE-2: the two close-related questions the owner's accountant still owes
 * (GL-CLOSE-FX design read, "Needs the owner's ACCOUNTANT"; owner decision
 * 2026-12-11 "all as recommended", the accountant's answer open). Each is a
 * setting with options and a Recommended preset. Design-read amendment 3:
 * until AI-EMPLOYEE's versioned settings exist, the Recommended option is the
 * fixed behaviour and no second settings table is built. The foreign-currency
 * packets that act on them (FX-3b, FX-4) read them from here; the close
 * checklist shows them, with "awaiting your accountant", until answered.
 */
export interface CloseAccountantSetting {
  readonly key: 'foreignInvoiceTaxRate' | 'revaluedBalances';
  /** The owner decision of the design it settles. */
  readonly decision: string;
  readonly question: string;
  readonly options: readonly {
    readonly id: string;
    readonly label: string;
  }[];
  /** The option in force until the accountant answers. */
  readonly recommended: string;
  readonly answered: false;
}

/**
 * Core ledger roles whose foreign-currency balances revalue at a period end
 * under the Recommended option of D4 (design note section 4, M-ACCOUNT-CCY:
 * monetary roles revalue; inventory, fixed, prepaid, deferred revenue and
 * equity do not). Stated explicitly (design-read amendment 16): deposits and
 * customer/supplier credit are in, as the note recommends; tax payable and
 * recoverable are out (their home amounts are frozen at the tax point);
 * currency clearing is in.
 */
export const RECOMMENDED_REVALUED_ROLES = Object.freeze([
  'northstar.ledger:role.cash',
  'northstar.ledger:role.undeposited_funds',
  'northstar.ledger:role.receivable',
  'northstar.ledger:role.other_current_asset',
  'northstar.ledger:role.supplier_prepayments',
  'northstar.ledger:role.supplier_credit',
  'northstar.ledger:role.currency_clearing',
  'northstar.ledger:role.payable',
  'northstar.ledger:role.customer_deposits',
  'northstar.ledger:role.customer_credit',
  'northstar.ledger:role.other_current_liability',
  'northstar.ledger:role.loan',
] as const);

export const CLOSE_ACCOUNTANT_SETTINGS: readonly CloseAccountantSetting[] =
  Object.freeze([
    {
      key: 'foreignInvoiceTaxRate',
      decision: 'D2 (tax)',
      question:
        'Which exchange rate turns GST/HST on a foreign-currency invoice into Canadian dollars',
      options: [
        {
          id: 'bankOfCanadaOnTaxPoint',
          label:
            'The Bank of Canada daily rate on the day the tax becomes payable',
        },
        {
          id: 'documentRate',
          label: 'The rate frozen on the invoice when it is issued',
        },
      ],
      recommended: 'bankOfCanadaOnTaxPoint',
      answered: false,
    },
    {
      key: 'revaluedBalances',
      decision: 'D4',
      question:
        'Which foreign-currency balances are revalued at month end (in particular customer deposits, supplier prepayments and sales tax)',
      options: [
        {
          id: 'monetaryRoles',
          label:
            'Cash, receivables, payables, customer and supplier credit and deposits, loans and other current balances; not sales tax, stock, fixed assets, prepaid expenses, deferred revenue or equity',
        },
        {
          id: 'perAccount',
          label: 'Chosen account by account',
        },
      ],
      recommended: 'monetaryRoles',
      answered: false,
    },
  ]);

/** The option in force for a setting: its Recommended one until answered. */
export function closeSettingInForce(key: CloseAccountantSetting['key']) {
  const setting = CLOSE_ACCOUNTANT_SETTINGS.find((s) => s.key === key);
  if (!setting) throw new Error(`unknown close setting ${key}`);
  const option = setting.options.find((o) => o.id === setting.recommended);
  if (!option)
    throw new Error(`close setting ${key} has no Recommended option`);
  return option;
}
