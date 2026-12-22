import { bookkeepingCloseActions } from './close.js';
import { bookkeepingIntercompanyActions } from './intercompany.js';
import { bookkeepingRecognitionActions } from './recognition.js';
import { bookkeepingBankActions } from './bank.js';
import { bookkeepingFixedAssetActions } from './fixed-assets.js';

/** One fact of the company record the page shows, declared by its owner. */
export interface BookkeepingCompanyColumn {
  readonly field: string;
  readonly label: string;
}

/**
 * The company's record page with the ledger's books-start command
 * (ACCOUNTING-1 slice 1a-ii). The company is the legal-entity record another
 * module declares; this composition only shows the facts its owner names and
 * adds the ledger's Tasks, "Set books start", "Put account" and "Set up
 * chart", whose inputs
 * are the operations' `arguments`. The person types the books start they expect to replace
 * (empty the first time): there is no ledger read model yet, so a different
 * stored value is refused by name rather than shown (1a-iv adds the read).
 */
export function bookkeepingCompanyWorkspace(
  namespace: string,
  company: {
    readonly title: BookkeepingCompanyColumn;
    readonly facts: readonly BookkeepingCompanyColumn[];
  },
): Record<string, unknown> {
  const id = (kind: string, name: string) => `${namespace}:${kind}.${name}`;
  const column = (index: number) =>
    id('column', `bookkeeping_books_company_${index}`);
  const columns = [company.title, ...company.facts].map((fact, index) => ({
    columnId: column(index),
    label: fact.label,
    orderKey: (index + 1) * 10,
    field: fact.field,
  }));
  const date = id('input', 'bookkeeping_books_start_date');
  const prior = id('input', 'bookkeeping_books_start_prior');
  return {
    kind: 'surfaceComposition',
    schemaVersion: 'v6',
    presentation: {
      header: {
        title: column(0),
        subtitle: [],
        facts: columns.slice(1).map((value) => value.columnId),
      },
      context: {
        label: 'Books',
        description:
          'Books start is the first day this company keeps its books here. Each change is confirmed before it changes anything.',
      },
      recordActions: 'progressive',
      technicalDetails: 'progressive',
    },
    fields: columns,
    children: [],
    actions: [
      {
        actionId: id('action', 'bookkeeping_books_start_set'),
        label: 'Set books start',
        description:
          'Type the first day of these books as YYYY-MM-DD. To change it, also type the current books start; leave that empty the first time. Books start cannot move once an entry is recorded.',
        orderKey: 10,
        conditions: [],
        inputs: [
          {
            inputId: date,
            label: 'Books start (YYYY-MM-DD)',
            orderKey: 10,
            type: 'text',
            required: true,
          },
          {
            inputId: prior,
            label: 'Current books start (empty the first time)',
            orderKey: 20,
            type: 'text',
            required: false,
          },
        ],
        steps: [
          {
            stepId: id('step', 'bookkeeping_books_start_set'),
            operation: {
              kind: 'operationReference',
              schemaVersion: 'v6',
              targetId: id('operation', 'bookkeeping_books_start_set'),
            },
            bindings: [
              {
                path: ['recordId'],
                value: { source: 'record', field: 'recordId' },
              },
              {
                path: ['expectedRevision'],
                value: { source: 'record', field: 'revision' },
              },
              {
                path: ['arguments', 'date'],
                value: { source: 'input', inputId: date },
              },
              {
                path: ['arguments', 'expectedPrior'],
                value: { source: 'input', inputId: prior },
              },
            ],
          },
        ],
      },
      accountPutAction(id),
      chartSetupAction(id),
      stockSetupAction(id),
      ...bookkeepingCloseActions(id),
      ...bookkeepingIntercompanyActions(id),
      ...bookkeepingRecognitionActions(id),
      ...bookkeepingBankActions(id),
      // FIXED-ASSETS-WIRING-1: the fixed-asset register's four Tasks.
      ...bookkeepingFixedAssetActions(id),
    ],
  };
}

/**
 * The company's posting accounts (ACCOUNT-MAP-1): a second page of the same
 * company record, because the company page already carries the 24 Tasks a page
 * may hold. It shows the company's name and offers "Choose account".
 */
export function bookkeepingPostingAccountsWorkspace(
  namespace: string,
  title: BookkeepingCompanyColumn,
): Record<string, unknown> {
  const id = (kind: string, name: string) => `${namespace}:${kind}.${name}`;
  const column = id('column', 'bookkeeping_posting_accounts_company');
  return {
    kind: 'surfaceComposition',
    schemaVersion: 'v6',
    presentation: {
      header: { title: column, subtitle: [], facts: [] },
      context: {
        label: 'Posting accounts',
        description:
          'When this company has more than one active account of a kind, choose the one new postings use. Each change is confirmed before it changes anything.',
      },
      recordActions: 'progressive',
      technicalDetails: 'progressive',
    },
    fields: [
      {
        columnId: column,
        label: title.label,
        orderKey: 10,
        field: title.field,
      },
    ],
    children: [],
    actions: [accountChooseAction(id)],
  };
}

/**
 * "Put account": add an account to the company's chart by a new code, or
 * change the label or active state of the account with that code. The person
 * types the label and active state they expect to replace (both empty for a
 * new code); a different stored account is refused by name.
 */
function accountPutAction(id: (kind: string, name: string) => string) {
  const input = (
    name: string,
    label: string,
    orderKey: number,
    required: boolean,
  ) => ({
    inputId: id('input', `bookkeeping_account_put_${name}`),
    label,
    orderKey,
    type: 'text',
    required,
  });
  const inputs = [
    ['code', 'Account code', true],
    ['kind', 'Kind (a core role name, such as cash)', true],
    ['label', 'Name', true],
    ['active', 'Active (yes or no)', true],
    ['prior_label', 'Current name (empty for a new code)', false],
    [
      'prior_active',
      'Currently active (yes or no; empty for a new code)',
      false,
    ],
  ] as const;
  const argumentOf: Readonly<Record<string, string>> = {
    prior_label: 'expectedLabel',
    prior_active: 'expectedActive',
  };
  return {
    actionId: id('action', 'bookkeeping_account_put'),
    label: 'Put account',
    description:
      "Add an account to this company's chart by a new code, or rename, deactivate or reactivate the account with that code. Its kind cannot change once it exists.",
    orderKey: 20,
    conditions: [],
    inputs: inputs.map(([name, label, required], index) =>
      input(name, label, (index + 1) * 10, required),
    ),
    steps: [
      {
        stepId: id('step', 'bookkeeping_account_put'),
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: id('operation', 'bookkeeping_account_put'),
        },
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
          ...inputs.map(([name]) => ({
            path: ['arguments', argumentOf[name] ?? name],
            value: {
              source: 'input',
              inputId: id('input', `bookkeeping_account_put_${name}`),
            },
          })),
        ],
      },
    ],
  };
}

/**
 * "Choose account" (ACCOUNT-MAP-1): when a company has more than one active
 * account of a kind, the person picks the one postings of that use go to. The
 * task offers the uses in words and the active accounts by code and name; the
 * review shows the account next to the current choice, and the confirmation
 * binds that exact account.
 */
function accountChooseAction(id: (kind: string, name: string) => string) {
  const inputs = [
    ['use', 'roleId', 'Used for (such as Cash)'],
    ['account', 'accountId', 'Account (code, or pick from the list)'],
  ] as const;
  return {
    actionId: id('action', 'bookkeeping_account_choose'),
    label: 'Choose account',
    description:
      'Choose which active account new postings use when this company has more than one of a kind, such as Cash on hand and Bank. Entries already posted do not change.',
    orderKey: 10,
    conditions: [],
    inputs: inputs.map(([name, , label], index) => ({
      inputId: id('input', `bookkeeping_account_choose_${name}`),
      label,
      orderKey: (index + 1) * 10,
      type: 'text',
      required: true,
    })),
    steps: [
      {
        stepId: id('step', 'bookkeeping_account_choose'),
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: id('operation', 'bookkeeping_account_choose'),
        },
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
          ...inputs.map(([name, argument]) => ({
            path: ['arguments', argument],
            value: {
              source: 'input',
              inputId: id('input', `bookkeeping_account_choose_${name}`),
            },
          })),
        ],
      },
    ],
  };
}

/**
 * "Set up chart": add a starter's accounts to the company's chart, for the
 * country or province chosen. It only adds accounts; a starter code already
 * in use refuses the whole chart by name.
 */
function chartSetupAction(id: (kind: string, name: string) => string) {
  const inputs = [
    ['starter', 'Starter (canada)'],
    ['version', 'Starter version (2 includes inventory and customer credits)'],
    ['jurisdiction', 'Country or province (CA, or CA-BC, CA-SK, CA-MB)'],
  ] as const;
  return {
    actionId: id('action', 'bookkeeping_chart_setup'),
    label: 'Set up chart',
    description:
      'Add the starter accounts for this company: the country rows, plus the province rows when a province is chosen. Accounts it would add must not already exist.',
    orderKey: 30,
    conditions: [],
    inputs: inputs.map(([name, label], index) => ({
      inputId: id('input', `bookkeeping_chart_setup_${name}`),
      label,
      orderKey: (index + 1) * 10,
      type: 'text',
      required: true,
    })),
    steps: [
      {
        stepId: id('step', 'bookkeeping_chart_setup'),
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: id('operation', 'bookkeeping_chart_setup'),
        },
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
          ...inputs.map(([name]) => ({
            path: ['arguments', name],
            value: {
              source: 'input',
              inputId: id('input', `bookkeeping_chart_setup_${name}`),
            },
          })),
        ],
      },
    ],
  };
}

/**
 * "Set up stock accounting" (STOCK-ACCOUNT-SETUP-1): the person picks one
 * published stock action by its plain name (the task offers them) and names
 * the inventory, received-not-billed clearing and, for selling, cost-of-sales
 * accounts by code. The review step shows each account's code, name and kind
 * and the confirmation binds those exact accounts. The accounts are permanent
 * once chosen; the starter chart may suggest codes but never chooses them.
 * After a new design is published, the same task enables the action again
 * with the same accounts.
 */
function stockSetupAction(id: (kind: string, name: string) => string) {
  const inputs = [
    ['operation', 'operationId', 'Stock action to enable', true],
    ['inventory', 'inventoryAccount', 'Inventory account code', true],
    [
      'clearing',
      'clearingAccount',
      'Goods received not billed account code',
      true,
    ],
    [
      'cost',
      'costOfSalesAccount',
      'Cost of sales account code (only for an action that sells or issues stock)',
      false,
    ],
    [
      'permanent',
      'permanent',
      'These accounts cannot be changed later. Type yes to confirm',
      true,
    ],
  ] as const;
  return {
    actionId: id('action', 'bookkeeping_stock_setup'),
    label: 'Set up stock accounting',
    description:
      'Choose the accounts stock posts to and enable one published stock action. The review shows each account by code, name and kind. The accounts are permanent once chosen. Enable each action again after a new design is published.',
    orderKey: 35,
    conditions: [],
    inputs: inputs.map(([name, , label, required], index) => ({
      inputId: id('input', `bookkeeping_stock_setup_${name}`),
      label,
      orderKey: (index + 1) * 10,
      type: 'text',
      required,
    })),
    steps: [
      {
        stepId: id('step', 'bookkeeping_stock_setup'),
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: id('operation', 'bookkeeping_stock_setup'),
        },
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
          ...inputs.map(([name, argument]) => ({
            path: ['arguments', argument],
            value: {
              source: 'input',
              inputId: id('input', `bookkeeping_stock_setup_${name}`),
            },
          })),
        ],
      },
    ],
  };
}
