/**
 * CLOSE-1: close and reopen the books of a company (GL-CLOSE-FX design
 * section 6). Two confirmation-class operations on the company record, each
 * run by its own ledger capability under its own permission: "Close books
 * through" moves the books' closed-through date forward after the ledger's
 * checks, "Reopen books to" moves it back with a typed reason. "Close year" is
 * the close operation with span `year`: its date must be a fiscal year end.
 * The ledger's SQL (migration `ledger_books_close`) holds every check and
 * writes one audit row per move. The books lock stays separate from the stock
 * lock (Inventory's period lock): the wording matches, the labels differ.
 */
export const LEDGER_BOOKS_CLOSE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_books_close' as const;
export const LEDGER_BOOKS_REOPEN_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_books_reopen' as const;
/**
 * CLOSE-2: put a person item on the close checklist (the readiness block's
 * person items; the gate is the close capability above).
 */
export const LEDGER_CLOSE_ITEM_PUT_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_close_item_put' as const;

export function bookkeepingCloseIds(namespace: string) {
  return {
    operationIds: {
      close: `${namespace}:operation.bookkeeping_books_close`,
      reopen: `${namespace}:operation.bookkeeping_books_reopen`,
      itemPut: `${namespace}:operation.bookkeeping_close_item_put`,
    },
    permissionIds: {
      close: `${namespace}:permission.bookkeeping_books_close`,
      reopen: `${namespace}:permission.bookkeeping_books_reopen`,
      itemPut: `${namespace}:permission.bookkeeping_close_item_put`,
    },
  } as const;
}

type Id = (kind: string, name: string) => string;

const bound = (path: readonly string[], value: Record<string, unknown>) => ({
  path,
  value,
});
const recordBindings = [
  bound(['recordId'], { source: 'record', field: 'recordId' }),
  bound(['expectedRevision'], { source: 'record', field: 'revision' }),
];

/**
 * The company page's books-lock Tasks, in the stock lock's Task shape: one
 * Task per move, a date input, the date the person expects to replace, and
 * each confirmed before it changes anything.
 */
export function bookkeepingCloseActions(id: Id): Record<string, unknown>[] {
  const input = (
    name: string,
    label: string,
    orderKey: number,
    required: boolean,
  ) => ({
    inputId: id('input', `bookkeeping_books_${name}`),
    label,
    orderKey,
    type: 'text',
    required,
  });
  const fromInput = (name: string) => ({
    source: 'input',
    inputId: id('input', `bookkeeping_books_${name}`),
  });
  const close = (
    span: 'period' | 'year',
    label: string,
    description: string,
    orderKey: number,
  ) => {
    const name = span === 'year' ? 'close_year' : 'close';
    return {
      actionId: id('action', `bookkeeping_books_${name}`),
      label,
      description,
      orderKey,
      conditions: [],
      inputs: [
        input(
          `${name}_date`,
          span === 'year'
            ? 'Fiscal year end (YYYY-MM-DD)'
            : 'Close books through (YYYY-MM-DD)',
          10,
          true,
        ),
        input(
          `${name}_prior`,
          'Books closed through now (empty if never closed)',
          20,
          false,
        ),
        input(
          `${name}_acknowledged`,
          'Acknowledged missing documents (the digest from the close checklist; empty if none)',
          30,
          false,
        ),
        input(
          `${name}_acknowledged_checks`,
          'Acknowledged check exceptions (the checks digest from the close checklist; empty if none)',
          40,
          false,
        ),
      ],
      steps: [
        {
          stepId: id('step', `bookkeeping_books_${name}`),
          operation: {
            kind: 'operationReference',
            schemaVersion: 'v6',
            targetId: id('operation', 'bookkeeping_books_close'),
          },
          bindings: [
            ...recordBindings,
            bound(['arguments', 'date'], fromInput(`${name}_date`)),
            bound(['arguments', 'expectedPrior'], fromInput(`${name}_prior`)),
            bound(['arguments', 'span'], { source: 'literal', value: span }),
            bound(
              ['arguments', 'acknowledged'],
              fromInput(`${name}_acknowledged`),
            ),
            bound(
              ['arguments', 'acknowledgedChecks'],
              fromInput(`${name}_acknowledged_checks`),
            ),
          ],
        },
      ],
    };
  };
  return [
    close(
      'period',
      'Close books through',
      'Journal entries dated on or before this day will be refused in this company. Nothing already posted changes. Books closed through is separate from Stock closed through.',
      40,
    ),
    close(
      'year',
      'Close year',
      'Close the books through the last day of a fiscal year. The year stays closed while the books stay closed through that day; prior years’ earnings are then fixed.',
      50,
    ),
    {
      actionId: id('action', 'bookkeeping_books_reopen'),
      label: 'Reopen books to',
      description:
        'Journal entries dated after this day will be accepted again in this company. Nothing already posted changes. A reason is required and kept with the change.',
      orderKey: 60,
      conditions: [],
      inputs: [
        input('reopen_date', 'Reopen books to (YYYY-MM-DD)', 10, true),
        input('reopen_prior', 'Books closed through now', 20, true),
        input('reopen_reason', 'Reason', 30, true),
      ],
      steps: [
        {
          stepId: id('step', 'bookkeeping_books_reopen'),
          operation: {
            kind: 'operationReference',
            schemaVersion: 'v6',
            targetId: id('operation', 'bookkeeping_books_reopen'),
          },
          bindings: [
            ...recordBindings,
            bound(['arguments', 'date'], fromInput('reopen_date')),
            bound(['arguments', 'expectedPrior'], fromInput('reopen_prior')),
            bound(['arguments', 'reason'], fromInput('reopen_reason')),
          ],
        },
      ],
    },
    {
      actionId: id('action', 'bookkeeping_close_item_put'),
      label: 'Put close checklist item',
      description:
        'Add your own item to the close checklist of a period, or tick it, note it or withdraw it. Items are evidence for whoever closes; they never stand in for a declared check.',
      orderKey: 70,
      conditions: [],
      inputs: [
        input('item_through', 'Period closed through (YYYY-MM-DD)', 10, true),
        input('item_label', 'Item', 20, true),
        input('item_done', 'Done (yes or no)', 30, false),
        input('item_note', 'Note', 40, false),
        input(
          'item_id',
          'Item ID (empty for a new item; from the close checklist)',
          50,
          false,
        ),
        input(
          'item_version',
          'Item version (empty for a new item; from the close checklist)',
          60,
          false,
        ),
        input('item_withdrawn', 'Withdraw (yes or no)', 70, false),
      ],
      steps: [
        {
          stepId: id('step', 'bookkeeping_close_item_put'),
          operation: {
            kind: 'operationReference',
            schemaVersion: 'v6',
            targetId: id('operation', 'bookkeeping_close_item_put'),
          },
          bindings: [
            ...recordBindings,
            bound(['arguments', 'through'], fromInput('item_through')),
            bound(['arguments', 'label'], fromInput('item_label')),
            bound(['arguments', 'done'], fromInput('item_done')),
            bound(['arguments', 'note'], fromInput('item_note')),
            bound(['arguments', 'item'], fromInput('item_id')),
            bound(['arguments', 'expectedVersion'], fromInput('item_version')),
            bound(['arguments', 'withdrawn'], fromInput('item_withdrawn')),
          ],
        },
      ],
    },
  ];
}
