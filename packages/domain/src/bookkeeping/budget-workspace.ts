/**
 * A budget's page (BUDGET-1 fix round, review finding 1): its header and its
 * lines, with the lines added and removed on the budget itself while it is a
 * Draft. Every task is an existing generic budget operation, so the parent
 * guard that freezes an Approved or Superseded budget refuses them as it
 * refuses any other route; Approve and Supersede stay the record's commands.
 */
export function budgetWorkspace(namespace: string): Record<string, unknown> {
  const id = (type: string, name: string) => `${namespace}:${type}.${name}`;
  const ref = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
  });
  const field = (name: string) => id('field', `bookkeeping_budget_${name}`);
  const stateField = id(
    'derived_state_field',
    'machine.bookkeeping_budget_lifecycle',
  );
  const column = (
    name: string,
    label: string,
    orderKey: number,
    value: string,
  ) => ({
    columnId: id('column', `bookkeeping_budget_${name}`),
    label,
    orderKey,
    field: value,
  });
  const role = <T extends object>(
    value: T,
    kind: 'primary' | 'secondary' | 'quantity' | 'detail',
    priority: number,
  ) => ({ ...value, presentation: { role: kind, priority } });
  const record = (name: string) => ({ source: 'record', field: name });
  const selected = (name: string) => ({ source: 'selected', field: name });
  const input = (name: string) => ({
    source: 'input',
    inputId: id('input', `bookkeeping_budget_line_${name}`),
  });
  const bind = (path: string[], value: unknown) => ({ path, value });
  const step = (name: string, operation: string, bindings: unknown[]) => ({
    stepId: id('step', `bookkeeping_budget_${name}`),
    operation: ref('operationReference', id('operation', operation)),
    bindings,
  });
  const draft = {
    value: record(stateField),
    operator: 'equals',
    compare: id('state', 'bookkeeping_budget_state_draft'),
  };
  const lines = id('dataset', 'bookkeeping_budget_lines');
  const lineField = (name: string) => field(`line_${name}`);
  const textInput = (
    name: string,
    label: string,
    orderKey: number,
    required: boolean,
  ) => ({
    inputId: id('input', `bookkeeping_budget_line_${name}`),
    label,
    orderKey,
    type: 'text',
    required,
  });
  return {
    kind: 'surfaceComposition',
    schemaVersion: 'v6',
    presentation: {
      header: {
        title: id('column', 'bookkeeping_budget_name'),
        subtitle: [id('column', 'bookkeeping_budget_fiscal_year')],
        status: id('column', 'bookkeeping_budget_state'),
        facts: [id('column', 'bookkeeping_budget_scenario')],
      },
      context: {
        label: 'Budget',
        description:
          'Amounts are in the company’s home currency, exact to the cent. A budget never posts. Lines are added and removed while it is a Draft; once approved it is frozen, and a revision is a new Draft budget.',
      },
      recordActions: 'progressive',
      technicalDetails: 'progressive',
      task: { mode: 'nativeDialog', fallback: 'page' },
    },
    fields: [
      column('name', 'Budget', 10, field('name')),
      column('fiscal_year', 'Fiscal year', 20, field('fiscal_year')),
      column('scenario', 'Scenario', 30, field('scenario')),
      column('state', 'Status', 40, stateField),
    ],
    children: [
      {
        datasetId: lines,
        presentation: { selection: 'explicit', selectedActions: 'row' },
        label: 'Lines',
        orderKey: 10,
        query: ref(
          'queryReference',
          id('query', 'bookkeeping_budget_line_list'),
        ),
        sort: [
          { fieldId: lineField('period'), direction: 'ascending' },
          { fieldId: lineField('account_code'), direction: 'ascending' },
        ],
        parent: {
          relationId: id('relation', 'bookkeeping_budget_line_budget'),
          value: record('recordId'),
          ownership: 'parentScopedChild',
        },
        columns: [
          role(
            column(
              'line_account',
              'Account code',
              10,
              lineField('account_code'),
            ),
            'primary',
            10,
          ),
          role(
            column(
              'line_cost_object',
              'Cost object',
              20,
              lineField('cost_object'),
            ),
            'secondary',
            20,
          ),
          role(
            column('line_period', 'Period', 30, lineField('period')),
            'detail',
            30,
          ),
          role(
            {
              ...column('line_amount', 'Amount', 40, lineField('amount')),
              format: 'money' as const,
            },
            'quantity',
            40,
          ),
        ],
      },
    ],
    actions: [
      {
        actionId: id('action', 'bookkeeping_budget_add_line'),
        label: 'Add line',
        description:
          'Plans an amount for one account in one period of this budget’s fiscal year, exact to the cent. Lines for the same account and period add up.',
        orderKey: 10,
        conditions: [draft],
        inputs: [
          textInput('account_code', 'Account code', 10, true),
          textInput('cost_object', 'Cost object', 20, false),
          {
            ...textInput('period', 'Period', 30, true),
            presentation: {
              kind: 'choice',
              options: Array.from({ length: 12 }, (_, index) => ({
                value: id(
                  'option',
                  `bookkeeping_budget_line_period_${String(index + 1)}`,
                ),
                label: `Period ${String(index + 1)}`,
              })),
            },
          },
          textInput('amount', 'Amount', 40, true),
        ],
        steps: [
          step('line_create', 'bookkeeping_budget_line_create', [
            bind(['recordId'], { source: 'generated', value: 'uuid' }),
            bind(['legalEntityId'], { source: 'generated', value: 'scope' }),
            ...(
              ['account_code', 'cost_object', 'period', 'amount'] as const
            ).map((name) => bind(['values', lineField(name)], input(name))),
            bind(
              ['relations', id('relation', 'bookkeeping_budget_line_budget')],
              record('recordId'),
            ),
          ]),
        ],
      },
      {
        actionId: id('action', 'bookkeeping_budget_remove_line'),
        presentation: { placement: 'selection' },
        label: 'Remove line',
        description: 'Removes this line from the draft budget.',
        orderKey: 20,
        datasetId: lines,
        conditions: [draft],
        inputs: [],
        steps: [
          step('line_archive', 'bookkeeping_budget_line_archive', [
            bind(['recordId'], selected('recordId')),
            bind(['expectedRevision'], selected('revision')),
          ]),
        ],
      },
    ],
  };
}
