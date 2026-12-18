import { bookkeepingCloseActions } from './close.js';
import { COMPANY_HOME_CURRENCY_OUTPUTS } from './reports.js';

/** One fact of the company record the page shows, declared by its owner. */
export interface BookkeepingCompanyColumn {
  readonly field: string;
  readonly label: string;
}

/** The ledger's currencies (0071), offered as a company's home currency. */
export const HOME_CURRENCIES = Object.freeze(['CAD', 'EUR', 'USD'] as const);

/**
 * The company's record page with the ledger's books-start command
 * (ACCOUNTING-1 slice 1a-ii). The company is the legal-entity record another
 * module declares; this composition only shows the facts its owner names and
 * adds the ledger's Tasks, "Set books start", "Put account" and "Set up
 * chart", whose inputs
 * are the operations' `arguments`. The person types the books start they expect to replace
 * (empty the first time): a different stored books start is refused by name
 * rather than shown. The stored home currency is shown (ME-1a): the page reads
 * the company through bookkeeping_company_get, a fact shows it, and the
 * books-start choice starts at it.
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
  // ME-1a confirm2 ruling 1: the page reads the company through
  // bookkeeping_company_get, which states the stored home currency and its
  // state; the page shows it as a fact, read-only.
  const metric = (key: keyof typeof COMPANY_HOME_CURRENCY_OUTPUTS) =>
    id('metric', COMPANY_HOME_CURRENCY_OUTPUTS[key]);
  const homeFact = { field: metric('homeCurrency'), label: 'Home currency' };
  const columns = [company.title, ...company.facts, homeFact].map(
    (fact, index) => ({
      columnId: column(index),
      label: fact.label,
      orderKey: (index + 1) * 10,
      field: fact.field,
    }),
  );
  const state = { source: 'record', field: metric('homeCurrencyState') };
  const date = id('input', 'bookkeeping_books_start_date');
  const prior = id('input', 'bookkeeping_books_start_prior');
  const home = id('input', 'bookkeeping_books_start_home_currency');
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
          'Type the first day of these books as YYYY-MM-DD, and the current books start to change it. Home currency starts at the stored one; without one, choose it. Neither changes after an entry.',
        orderKey: 10,
        // Offered while the home currency can still change: not once the
        // company has an entry (the fact above shows it, read-only), and not
        // where the reader cannot see the stored one.
        conditions: [
          { value: state, operator: 'notEquals', compare: 'frozen' },
          { value: state, operator: 'notEquals', compare: 'unavailable' },
        ],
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
          {
            inputId: home,
            label: 'Home currency',
            orderKey: 30,
            type: 'text',
            // ME-1a confirm2 ruling 1: required, starting at the stored home
            // currency; with none stored it starts empty ("Choose home
            // currency"), never "Not set" and never a preselected CAD.
            // Submitting the stored one keeps it with its source.
            required: true,
            presentation: {
              kind: 'choice',
              options: HOME_CURRENCIES.map((code) => ({
                value: code,
                label: code,
              })),
              defaultFrom: { source: 'record', field: metric('homeCurrency') },
            },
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
              {
                path: ['arguments', 'homeCurrency'],
                value: { source: 'input', inputId: home },
              },
            ],
          },
        ],
      },
      accountPutAction(id),
      chartSetupAction(id),
      ...bookkeepingCloseActions(id),
    ],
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
