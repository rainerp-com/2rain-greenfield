/**
 * Declared Lists for the composed application: which columns, saved views,
 * filters, order and export each List offers. This is application content in
 * the canonical `surface.list` vocabulary; the shared List runtime has no
 * knowledge of any of these surfaces.
 */
import { SALES_SHORTAGE_STATES } from '../sales/workspace.js';

const version = 'v6';

type Role = 'title' | 'value' | 'status';
type StatusRole = 'success' | 'attention' | 'blocked' | 'inProgress';

export interface ListColumnSpec {
  readonly local: string;
  readonly label: string;
  readonly field: string;
  readonly role?: Role;
  readonly sortable?: boolean;
  readonly format?: 'date' | 'money';
  readonly reference?: { readonly query: string; readonly labelField: string };
  readonly statusRoles?: Readonly<Record<string, StatusRole>>;
  /** The view (local id) whose rows this date marks "N days late". */
  readonly overdue?: string;
}

/** A list query whose rows are added up per List row, through one relation. */
interface ListProgressSourceSpec {
  readonly query: string;
  readonly relation: string;
  readonly quantity: string;
}

export interface ListSpec {
  readonly pageSize: number;
  readonly columns: readonly ListColumnSpec[];
  readonly defaultSort: readonly {
    readonly column: string;
    readonly direction: 'ascending' | 'descending';
  }[];
  readonly views: readonly {
    readonly local: string;
    readonly label: string;
    readonly filters: Readonly<Record<string, string>>;
    /** Only rows the List's progress leaves something open on. */
    readonly open?: true;
    /** Only rows whose date in this field is before today (UTC). */
    readonly before?: string;
    /** Only rows whose band figure holds one of these values. */
    readonly band?: {
      readonly figure: string;
      readonly values: readonly string[];
    };
    /** Only rows the List's supply leaves something covered or short on. */
    readonly supply?: ListSupplyCondition;
  }[];
  readonly filters: readonly {
    readonly local: string;
    readonly label: string;
    readonly field: string;
    readonly options: readonly (readonly [value: string, label: string])[];
  }[];
  readonly export: boolean;
  /** At compact width, a table that scrolls sideways (LOOK-1 round 3). */
  readonly compact?: 'scrollTable';
  /**
   * Per row, what its lines order and their done rows record, summed by the
   * list statement; outputs are the ids the columns show them under.
   */
  readonly progress?: {
    readonly lines: ListProgressSourceSpec;
    readonly done: ListProgressSourceSpec;
    readonly openIn?: {
      readonly field: string;
      readonly values: readonly string[];
    };
    readonly outputs: {
      readonly ordered: string;
      readonly done: string;
      readonly open: string;
    };
    /**
     * `omit`: supplementary figures. A principal who may not read them still
     * gets the List, with the figures reading "—"; only a view that keeps
     * open rows is refused.
     */
    readonly whenDenied?: 'omit';
    /**
     * What reservations still hold for the lines and what they are short of
     * now, computed beside the progress (SUPPLY-WARNINGS).
     */
    readonly supply?: ListSupplySpec;
  };
  /**
   * Links from a row to its record page, at a named section of it. The first
   * whose condition holds is the row's, so an unconditional one comes last.
   */
  readonly rowActions?: readonly {
    readonly local: string;
    readonly label: string;
    readonly when?: {
      readonly filters?: Readonly<Record<string, string>>;
      /** Only while the row's progress leaves something open. */
      readonly open?: true;
      /** Only while the row's supply leaves something covered or short. */
      readonly supply?: ListSupplyCondition;
    };
    /** A dataset of the record page's composition. */
    readonly section?: string;
  }[];
  /**
   * Per row, figures the list statement computes before the count and the
   * page, in the canonical `surface.list.figures` shape with query ids as
   * strings (REPLENISHMENT).
   */
  readonly figures?: ListFiguresSpec;
  /**
   * Children whose text field also answers the search, through their
   * parentScopedChild relation to the row -- an item's aliases
   * (CATALOG-EXTRAS).
   */
  readonly searchChildren?: readonly {
    readonly query: string;
    readonly relation: string;
    readonly field: string;
  }[];
}

/** Rows of a list query that hold the listed record's id as text. */
interface ListFigureRowsSpec {
  readonly query: string;
  readonly match: string;
  readonly quantity?: string;
}

/**
 * Only rows whose parent holds one of these values in a field: the parent
 * through the rows' relation to it, or the record whose id the rows hold in a
 * text field (`reference`), as a stock balance holds its location.
 */
type ListFigureWithinSpec = {
  readonly query: string;
  readonly field: string;
  readonly values: readonly string[];
} & (
  | { readonly relation: string; readonly reference?: never }
  | { readonly reference: string; readonly relation?: never }
);

type ListFigureOperandSpec =
  { readonly figure: string } | { readonly field: string };

type ListFigureThresholdSpec =
  | { readonly field: string }
  | { readonly figure: string }
  | { readonly value: string };

/** An operand, or a percentage of one by the List's company's own value. */
type ListFigureChoiceValueSpec =
  | ListFigureOperandSpec
  | {
      readonly percent: {
        readonly of: ListFigureOperandSpec;
        readonly company: { readonly query: string; readonly field: string };
      };
    };

interface ListFiguresSpec {
  readonly sums: readonly {
    readonly figureId: string;
    readonly rows: ListFigureRowsSpec;
    readonly within?: ListFigureWithinSpec;
    readonly related?: {
      readonly query: string;
      readonly relation: string;
      readonly quantity: string;
    };
    readonly sum: 'rows' | 'related' | 'remaining';
  }[];
  /** By the row's own enumeration, the first case holding it (CATALOG-EXTRAS). */
  readonly choices?: readonly {
    readonly figureId: string;
    readonly by: string;
    readonly cases: readonly {
      readonly values: readonly string[];
      readonly value?: ListFigureChoiceValueSpec;
    }[];
    readonly otherwise?: ListFigureChoiceValueSpec;
  }[];
  readonly totals?: readonly {
    readonly figureId: string;
    readonly plus: readonly ListFigureOperandSpec[];
    readonly minus: readonly ListFigureOperandSpec[];
    readonly floor?: 'zero';
  }[];
  readonly bands?: readonly {
    readonly figureId: string;
    readonly of: string;
    readonly cases: readonly {
      readonly value: string;
      readonly label: string;
      readonly below?: ListFigureThresholdSpec;
      readonly atMost?: ListFigureThresholdSpec;
      /** The row's own enumeration holds one of these (CATALOG-EXTRAS). */
      readonly when?: {
        readonly field: string;
        readonly values: readonly string[];
      };
    }[];
    readonly otherwise: { readonly value: string; readonly label: string };
  }[];
  readonly latest?: readonly {
    readonly figureId: string;
    readonly rows: { readonly query: string; readonly match: string };
    readonly within: ListFigureWithinSpec;
    readonly by: string;
    readonly value: string;
    readonly label: { readonly query: string; readonly field: string };
  }[];
}

/** A view or row action keeping rows with something covered or short. */
type ListSupplyCondition = 'covered' | 'short';

/** One part of an item's free stock, added up as a figure sum adds it. */
interface ListSupplySumSpec {
  readonly rows: ListFigureRowsSpec;
  readonly within?: ListFigureWithinSpec;
  readonly related?: {
    readonly query: string;
    readonly relation: string;
    readonly quantity: string;
  };
  readonly sum: 'rows' | 'related' | 'remaining';
}

/**
 * Per row, what reservations still hold for its open lines and what those
 * lines are short of now (SUPPLY-WARNINGS, owner ruling R1), in the canonical
 * `surface.list.progress.supply` shape with query ids as strings.
 */
interface ListSupplySpec {
  readonly coverage: {
    readonly query: string;
    readonly relation: string;
    readonly related: {
      readonly query: string;
      readonly relation: string;
      readonly quantity: string;
    };
  };
  readonly item: string;
  readonly free: {
    readonly plus: readonly ListSupplySumSpec[];
    readonly minus: readonly ListSupplySumSpec[];
  };
  readonly shortIn?: {
    readonly field: string;
    readonly values: readonly string[];
  };
  readonly outputs: { readonly covered: string; readonly short: string };
  readonly whenDenied?: 'omit';
}

const CURRENCIES = [
  ['CAD', 'CAD'],
  ['USD', 'USD'],
  ['EUR', 'EUR'],
] as const;

/**
 * What a document List adds up per order (ORDER-PARITY): the units its active
 * lines order against what has been done with them -- shipped for a sales
 * order, received for a purchase order -- and the open remainder while the
 * order is released. The figures are supplementary (owner ruling, 2026-09-30):
 * without the reads they need the List still serves, with "—" in their place,
 * and only the views that keep open rows are refused.
 */
interface OrderWork {
  /** The list query of the document's lines the statement sums. */
  readonly linesQuery: string;
  readonly done: ListProgressSourceSpec & {
    readonly local: string;
    readonly label: string;
  };
  /** The worklist view: released with something open. */
  readonly openView: { readonly local: string; readonly label: string };
  /** A "Late" view over this date column, which then marks late rows. */
  readonly late?: string;
  /** The row's link while something is open, at a section of its page. */
  readonly action: {
    readonly local: string;
    readonly label: string;
    readonly section: string;
  };
  /** A read-model total, shown beside the currency and never sorted. */
  readonly total?: string;
  /**
   * What reservations still hold for the open lines and what the lines are
   * short of now (SUPPLY-WARNINGS): a Short column after Open, a "short" and
   * a "covered" tab after the work tabs, and a link to the order's work
   * leading the row's actions while something reserved is still to ship.
   */
  readonly supply?: {
    readonly spec: ListSupplySpec;
    readonly shortView: { readonly local: string; readonly label: string };
    readonly coveredView: { readonly local: string; readonly label: string };
    readonly action: {
      readonly local: string;
      readonly label: string;
      readonly section: string;
    };
  };
}

function documentList(
  namespace: string,
  document: 'sales_order' | 'purchase_order',
  counterparty: { field: string; label: string },
  dateColumns: readonly { field: string; label: string }[],
  /** Further parties named on the document, such as the salesperson. */
  namedParties: readonly { field: string; label: string }[] = [],
  work?: OrderWork,
): ListSpec {
  const field = (local: string) => `${namespace}:field.${document}_${local}`;
  const state = (local: string) => `${namespace}:state.${document}_${local}`;
  const output = (local: string) =>
    `${namespace}:list_output.${document}_list_${local}`;
  const lifecycle = `${namespace}:derived_state_field.machine.${document}_lifecycle`;
  const released = { [lifecycle]: state('released') };
  return {
    pageSize: 50,
    columns: [
      {
        local: 'number',
        label: 'Number',
        field: field('number'),
        role: 'title',
      },
      {
        local: 'counterparty',
        label: counterparty.label,
        field: field(counterparty.field),
        reference: {
          query: `${namespace}:query.party_list`,
          labelField: `${namespace}:field.party_name`,
        },
      },
      ...namedParties.map((party) => ({
        local: party.field,
        label: party.label,
        field: field(party.field),
        reference: {
          query: `${namespace}:query.party_list`,
          labelField: `${namespace}:field.party_name`,
        },
      })),
      ...dateColumns.map((column) => ({
        local: column.field,
        label: column.label,
        field: field(column.field),
        format: 'date' as const,
        // The rows the Late tab counts read "N days late" on this date.
        ...(work?.late === column.field ? { overdue: 'late' } : {}),
      })),
      {
        local: 'status',
        label: 'Status',
        field: lifecycle,
        role: 'status' as const,
        statusRoles: {
          [state('released')]: 'inProgress' as const,
          [state('closed')]: 'success' as const,
        },
      },
      // Summed in the list statement: shown and exported, never sorted.
      ...(work
        ? [
            {
              local: 'ordered',
              label: 'Ordered',
              field: output('ordered'),
              sortable: false,
            },
            {
              local: work.done.local,
              label: work.done.label,
              field: output(work.done.local),
              sortable: false,
            },
            {
              local: 'open',
              label: 'Open',
              field: output('open'),
              sortable: false,
            },
          ]
        : []),
      // What the open lines are short of now, marked where anything is.
      ...(work?.supply
        ? [
            {
              local: 'short',
              label: 'Short',
              field: work.supply.spec.outputs.short,
              sortable: false,
            },
          ]
        : []),
      // Computed from the page's own rows: shown, never sorted or counted.
      ...(work?.total
        ? [
            {
              local: 'total',
              label: 'Total',
              field: work.total,
              format: 'money' as const,
              sortable: false,
            },
          ]
        : []),
      { local: 'currency', label: 'Currency', field: field('currency') },
    ],
    defaultSort: [{ column: 'order_date', direction: 'descending' }],
    views: [
      { local: 'all', label: 'All', filters: {} },
      // The worklist tabs lead, as the reference's "Open fulfillment" does.
      ...(work
        ? [
            {
              local: work.openView.local,
              label: work.openView.label,
              filters: released,
              open: true as const,
            },
            ...(work.late
              ? [
                  {
                    local: 'late',
                    label: 'Late',
                    filters: released,
                    open: true as const,
                    before: field(work.late),
                  },
                ]
              : []),
            // Then the supply tabs, as the reference's "Blocked by supply"
            // and "Reserved" follow its "Open fulfillment".
            ...(work.supply
              ? [
                  {
                    local: work.supply.shortView.local,
                    label: work.supply.shortView.label,
                    filters: released,
                    supply: 'short' as const,
                  },
                  {
                    local: work.supply.coveredView.local,
                    label: work.supply.coveredView.label,
                    filters: released,
                    supply: 'covered' as const,
                  },
                ]
              : []),
          ]
        : []),
      ...(
        [
          ['draft', 'Draft'],
          ['released', 'Released'],
          ['closed', 'Closed'],
          ['cancelled', 'Cancelled'],
        ] as const
      ).map(([local, label]) => ({
        local,
        label,
        filters: { [lifecycle]: state(local) },
      })),
    ],
    filters: [
      {
        local: 'currency',
        label: 'Currency',
        field: field('currency'),
        options: CURRENCIES,
      },
    ],
    export: true,
    ...(work
      ? {
          progress: {
            lines: {
              query: `${namespace}:query.${work.linesQuery}`,
              relation: `${namespace}:relation.${document}_line_order`,
              quantity: field('line_ordered_quantity'),
            },
            done: {
              query: work.done.query,
              relation: work.done.relation,
              quantity: work.done.quantity,
            },
            openIn: { field: lifecycle, values: [state('released')] },
            outputs: {
              ordered: output('ordered'),
              done: output(work.done.local),
              open: output('open'),
            },
            whenDenied: 'omit' as const,
            ...(work.supply ? { supply: work.supply.spec } : {}),
          },
          // A link to the order at the work, else to the order itself; the
          // page re-checks everything it offers there. Reserved stock still
          // to ship comes first: its Task is the page's, never the List's.
          rowActions: [
            ...(work.supply
              ? [
                  {
                    local: work.supply.action.local,
                    label: work.supply.action.label,
                    when: { filters: released, supply: 'covered' as const },
                    section: work.supply.action.section,
                  },
                ]
              : []),
            {
              local: work.action.local,
              label: work.action.label,
              when: { filters: released, open: true as const },
              section: work.action.section,
            },
            { local: 'view', label: 'View' },
          ],
        }
      : {}),
  };
}

/**
 * What the Sales orders List says about supply (SUPPLY-WARNINGS, owner ruling
 * R1), read from the very queries the order page's Fulfillment reads: a
 * line's coverage is what its own reservations' balances still hold; free
 * stock of an item now is its posted stock at usable locations less what
 * every live reservation of it holds there (LOCATIONS); shortage is stated for
 * draft and confirmed orders, as the page states it, and incoming purchase
 * orders are not counted.
 */
function salesSupply(namespace: string): ListSupplySpec {
  const field = (name: string) => `${namespace}:field.${name}`;
  const query = (name: string) => `${namespace}:query.${name}`;
  const relation = (name: string) => `${namespace}:relation.${name}`;
  const state = (name: string) => `${namespace}:state.sales_order_${name}`;
  const output = (name: string) =>
    `${namespace}:list_output.sales_order_list_${name}`;
  const usable = (locationField: string) => ({
    reference: field(locationField),
    query: query('location_list'),
    field: field('location_status'),
    values: [`${namespace}:option.location_status_usable`],
  });
  const balances = {
    query: query('reservation_balance_list'),
    relation: relation('reservation_balance_reservation'),
    quantity: field('reservation_balance_remaining_quantity'),
  };
  return {
    coverage: {
      query: query('workspace_reservations'),
      relation: relation('reservation_order_line'),
      related: balances,
    },
    item: field('sales_order_line_item_id'),
    free: {
      plus: [
        {
          rows: {
            query: query('workspace_stock'),
            match: field('posted_stock_balance_item_id'),
            quantity: field('posted_stock_balance_posted_quantity'),
          },
          within: usable('posted_stock_balance_location_id'),
          sum: 'rows',
        },
      ],
      minus: [
        {
          rows: {
            query: query('workspace_stock_reservations'),
            match: field('reservation_item_id'),
          },
          within: usable('reservation_location_id'),
          related: balances,
          sum: 'related',
        },
      ],
    },
    // The states the order page states shortage in: one list for both.
    shortIn: {
      field: `${namespace}:derived_state_field.machine.sales_order_lifecycle`,
      values: SALES_SHORTAGE_STATES.map(state),
    },
    outputs: { covered: output('covered'), short: output('short') },
    whenDenied: 'omit',
  };
}

/**
 * A settlement document's List (receivables' invoices, payables' bills): each
 * document with its balance, the tabs its states, the counterparty named
 * through the party list.
 */
interface SettlementListSpec {
  /** The document entity's local id. */
  readonly document: string;
  readonly counterparty: {
    readonly local: string;
    readonly label: string;
    readonly field: string;
  };
  /** A further text column, such as the supplier's own invoice number. */
  readonly reference?: {
    readonly local: string;
    readonly label: string;
    readonly field: string;
  };
  readonly date: {
    readonly local: string;
    readonly label: string;
    readonly field: string;
  };
}

function settlementList(
  namespace: string,
  settlement: SettlementListSpec,
): ListSpec {
  const field = (local: string) =>
    `${namespace}:field.${settlement.document}_${local}`;
  const state = (local: string) =>
    `${namespace}:option.${settlement.document}_state_${local}`;
  return {
    pageSize: 50,
    columns: [
      {
        local: 'number',
        label: 'Number',
        field: field('number'),
        role: 'title',
      },
      {
        local: settlement.counterparty.local,
        label: settlement.counterparty.label,
        field: field(settlement.counterparty.field),
        reference: {
          query: `${namespace}:query.party_list`,
          labelField: `${namespace}:field.party_name`,
        },
      },
      ...(settlement.reference
        ? [
            {
              local: settlement.reference.local,
              label: settlement.reference.label,
              field: field(settlement.reference.field),
            },
          ]
        : []),
      {
        local: settlement.date.local,
        label: settlement.date.label,
        field: field(settlement.date.field),
        format: 'date',
      },
      {
        local: 'due_date',
        label: 'Due',
        field: field('due_date'),
        format: 'date',
      },
      {
        local: 'status',
        label: 'Status',
        field: field('state'),
        role: 'status',
        statusRoles: {
          [state('open')]: 'inProgress',
          [state('partially_paid')]: 'attention',
          [state('paid')]: 'success',
        },
      },
      {
        local: 'total',
        label: 'Total',
        field: field('total'),
        format: 'money',
      },
      {
        local: 'balance',
        label: 'Balance',
        field: field('balance'),
        format: 'money',
      },
      { local: 'currency', label: 'Currency', field: field('currency') },
    ],
    defaultSort: [{ column: settlement.date.local, direction: 'descending' }],
    views: [
      { local: 'all', label: 'All', filters: {} },
      ...(
        [
          ['open', 'Open'],
          ['partially_paid', 'Partially paid'],
          ['paid', 'Paid'],
          ['void', 'Void'],
        ] as const
      ).map(([local, label]) => ({
        local,
        label,
        filters: { [field('state')]: state(local) },
      })),
    ],
    filters: [
      {
        local: 'currency',
        label: 'Currency',
        field: field('currency'),
        options: CURRENCIES,
      },
    ],
    export: true,
  };
}

/** Receivables' Invoices List (owner ruling C). */
export const INVOICE_LIST: SettlementListSpec = Object.freeze({
  document: 'customer_invoice',
  counterparty: {
    local: 'customer',
    label: 'Customer',
    field: 'customer_party_id',
  },
  date: { local: 'invoice_date', label: 'Invoice date', field: 'invoice_date' },
});

/** Payables' Bills List (PAYABLES), with the supplier's own invoice number. */
export const BILL_LIST: SettlementListSpec = Object.freeze({
  document: 'vendor_bill',
  counterparty: {
    local: 'vendor',
    label: 'Vendor',
    field: 'supplier_party_id',
  },
  reference: {
    local: 'supplier_invoice',
    label: 'Supplier invoice',
    field: 'supplier_invoice_number',
  },
  date: { local: 'bill_date', label: 'Bill date', field: 'bill_date' },
});

/**
 * Stock documents (INVENTORY-PARITY): the documents a person records --
 * adjustments and transfers -- newest first. The List reads them through a
 * query that admits only those two types (STOCK-COUNTS, ADR-0049 condition
 * 3): the companion transactions the posting kernel writes for receipts,
 * shipments, returns and counts are never listed beside them.
 */
function inventoryTransactionList(namespace: string): ListSpec {
  const field = (local: string) =>
    `${namespace}:field.inventory_transaction_${local}`;
  const option = (local: string) =>
    `${namespace}:option.inventory_transaction_${local}`;
  return {
    pageSize: 50,
    columns: [
      {
        local: 'number',
        label: 'Number',
        field: field('number'),
        role: 'title',
      },
      { local: 'type', label: 'Type', field: field('type') },
      { local: 'reason', label: 'Reason', field: field('reason_code') },
      {
        local: 'effective',
        label: 'Effective',
        field: field('effective_at'),
        format: 'date',
      },
      {
        local: 'state',
        label: 'State',
        field: field('state'),
        role: 'status',
        statusRoles: {
          [option('state_draft')]: 'inProgress',
          [option('state_posted')]: 'success',
          [option('state_reversed')]: 'attention',
        },
      },
    ],
    defaultSort: [{ column: 'effective', direction: 'descending' }],
    // The type is chosen by its tab: a List filters a field its views do not.
    views: [
      { local: 'all', label: 'All', filters: {} },
      {
        local: 'drafts',
        label: 'Drafts',
        filters: { [field('state')]: option('state_draft') },
      },
      {
        local: 'adjustments',
        label: 'Adjustments',
        filters: { [field('type')]: option('type_adjustment') },
      },
      {
        local: 'transfers',
        label: 'Transfers',
        filters: { [field('type')]: option('type_transfer') },
      },
    ],
    filters: [],
    export: false,
  };
}

/**
 * Stock counts (STOCK-COUNTS): every count, newest first, with its location
 * named; the tabs follow a count from counting to posted.
 */
function stockCountList(namespace: string): ListSpec {
  const field = (local: string) => `${namespace}:field.stock_count_${local}`;
  const state = (local: string) =>
    `${namespace}:option.stock_count_state_${local}`;
  return {
    pageSize: 50,
    columns: [
      {
        local: 'number',
        label: 'Number',
        field: field('number'),
        role: 'title',
      },
      {
        local: 'location',
        label: 'Location',
        field: field('location_id'),
        reference: {
          query: `${namespace}:query.location_list`,
          labelField: `${namespace}:field.location_name`,
        },
      },
      { local: 'kind', label: 'Kind', field: field('kind') },
      {
        local: 'counted',
        label: 'Counted',
        field: field('counted_at'),
        format: 'date',
      },
      {
        local: 'state',
        label: 'State',
        field: field('state'),
        role: 'status',
        statusRoles: {
          [state('draft')]: 'inProgress',
          [state('counting')]: 'inProgress',
          [state('reviewed')]: 'attention',
          [state('posted')]: 'success',
          [state('cancelled')]: 'blocked',
        },
      },
    ],
    defaultSort: [{ column: 'counted', direction: 'descending' }],
    views: [
      { local: 'all', label: 'All', filters: {} },
      {
        local: 'counting',
        label: 'Counting',
        filters: { [field('state')]: state('counting') },
      },
      {
        local: 'reviewed',
        label: 'Reviewed',
        filters: { [field('state')]: state('reviewed') },
      },
      {
        local: 'posted',
        label: 'Posted',
        filters: { [field('state')]: state('posted') },
      },
      {
        local: 'cancelled',
        label: 'Cancelled',
        filters: { [field('state')]: state('cancelled') },
      },
    ],
    filters: [],
    export: false,
  };
}

/**
 * Budgets (BUDGET-1): each budget by fiscal year, newest first; the tabs
 * follow a budget from Draft to Approved to Superseded.
 */
function budgetList(namespace: string): ListSpec {
  const field = (local: string) =>
    `${namespace}:field.bookkeeping_budget_${local}`;
  const state = (local: string) =>
    `${namespace}:state.bookkeeping_budget_state_${local}`;
  const lifecycle = `${namespace}:derived_state_field.machine.bookkeeping_budget_lifecycle`;
  return {
    pageSize: 50,
    columns: [
      { local: 'name', label: 'Budget', field: field('name'), role: 'title' },
      {
        local: 'fiscal_year',
        label: 'Fiscal year',
        field: field('fiscal_year'),
      },
      { local: 'scenario', label: 'Scenario', field: field('scenario') },
      {
        local: 'status',
        label: 'Status',
        field: lifecycle,
        role: 'status',
        statusRoles: {
          [state('draft')]: 'inProgress',
          [state('approved')]: 'success',
          [state('superseded')]: 'blocked',
        },
      },
    ],
    defaultSort: [{ column: 'fiscal_year', direction: 'descending' }],
    views: [
      { local: 'all', label: 'All', filters: {} },
      ...(
        [
          ['draft', 'Draft'],
          ['approved', 'Approved'],
          ['superseded', 'Superseded'],
        ] as const
      ).map(([local, label]) => ({
        local,
        label,
        filters: { [lifecycle]: state(local) },
      })),
    ],
    filters: [],
    // The budget queries declare no export limit.
    export: false,
  };
}

/**
 * A budget's lines (BUDGET-1), reached from the budget's page: by period,
 * then account, with a Period filter.
 */
function budgetLineList(namespace: string): ListSpec {
  const field = (local: string) =>
    `${namespace}:field.bookkeeping_budget_line_${local}`;
  return {
    pageSize: 100,
    columns: [
      {
        local: 'account',
        label: 'Account code',
        field: field('account_code'),
        role: 'title',
      },
      {
        local: 'cost_object',
        label: 'Cost object',
        field: field('cost_object'),
      },
      { local: 'period', label: 'Period', field: field('period') },
      {
        local: 'amount',
        label: 'Amount',
        field: field('amount'),
        format: 'money',
      },
    ],
    defaultSort: [
      { column: 'period', direction: 'ascending' },
      { column: 'account', direction: 'ascending' },
    ],
    views: [{ local: 'all', label: 'All lines', filters: {} }],
    filters: [
      {
        local: 'period',
        label: 'Period',
        field: field('period'),
        options: Array.from(
          { length: 12 },
          (_, index) =>
            [
              `${namespace}:option.bookkeeping_budget_line_period_${String(index + 1)}`,
              `Period ${String(index + 1)}`,
            ] as const,
        ),
      },
    ],
    // The budget queries declare no export limit.
    export: false,
  };
}

/**
 * Expected receipts (PURCHASING-PARITY): released purchase orders with
 * something still to arrive, one row per ORDER, as the reference's worklist
 * is. Ordered, Received and Open add the units of the order's active lines
 * across items; open is zero unless the order is released, so a draft, closed
 * or cancelled order has nothing to receive. "Late" keeps those whose expected
 * date is before today (UTC), and the same view marks the date "N days late".
 */
function expectedReceiptList(namespace: string): ListSpec {
  const field = (local: string) => `${namespace}:field.${local}`;
  const output = (local: string) =>
    `${namespace}:list_output.${EXPECTED_RECEIPT_LIST}_${local}`;
  const lifecycle = `${namespace}:derived_state_field.machine.purchase_order_lifecycle`;
  const released = {
    [lifecycle]: `${namespace}:state.purchase_order_released`,
  };
  return {
    pageSize: 50,
    columns: [
      {
        local: 'number',
        label: 'Number',
        field: field('purchase_order_number'),
        role: 'title',
      },
      {
        local: 'supplier',
        label: 'Supplier',
        field: field('purchase_order_supplier_party_id'),
        reference: {
          query: `${namespace}:query.party_list`,
          labelField: field('party_name'),
        },
      },
      {
        local: 'expected_date',
        label: 'Expected',
        field: field('purchase_order_expected_date'),
        format: 'date',
        overdue: 'late',
      },
      // Summed in the list statement: shown and exported, never sorted.
      {
        local: 'ordered',
        label: 'Ordered',
        field: output('ordered'),
        sortable: false,
      },
      {
        local: 'received',
        label: 'Received',
        field: output('received'),
        sortable: false,
      },
      { local: 'open', label: 'Open', field: output('open'), sortable: false },
      {
        local: 'currency',
        label: 'Currency',
        field: field('purchase_order_currency'),
      },
    ],
    defaultSort: [{ column: 'expected_date', direction: 'ascending' }],
    views: [
      {
        local: 'to_receive',
        label: 'To receive',
        filters: released,
        open: true,
      },
      {
        local: 'late',
        label: 'Late',
        filters: released,
        open: true,
        before: field('purchase_order_expected_date'),
      },
      { local: 'all_released', label: 'All released', filters: released },
    ],
    filters: [],
    export: true,
    progress: {
      lines: {
        query: `${namespace}:query.purchase_order_line_list`,
        relation: `${namespace}:relation.purchase_order_line_order`,
        quantity: field('purchase_order_line_ordered_quantity'),
      },
      done: {
        query: `${namespace}:query.purchase_order_received_list`,
        relation: `${namespace}:relation.purchase_order_received_order_line`,
        quantity: field('purchase_order_received_received_quantity'),
      },
      openIn: {
        field: lifecycle,
        values: [`${namespace}:state.purchase_order_released`],
      },
      outputs: {
        ordered: output('ordered'),
        done: output('received'),
        open: output('open'),
      },
    },
  };
}

/** The Expected receipts List surface and the query it reads, by local id. */
export const EXPECTED_RECEIPT_LIST = 'expected_receipt_list';

/** Counter sales (SALES-EXTRAS), a worklist beside Sales orders, by local id. */
export const COUNTER_SALE_LIST = 'counter_sale_list';

/** Stock by item and the Buying worklist (REPLENISHMENT), by local id. */
export const ITEM_STOCK_LIST = 'item_stock_list';
export const ITEM_BUYING_LIST = 'item_buying_list';

/**
 * Stock by item and the Buying worklist (REPLENISHMENT): one row per catalog
 * item, with figures the list statement adds up in the one company the List
 * is entered with. On hand is the item's posted stock; Usable the part of it
 * held at usable locations (LOCATIONS); Reserved what its live reservations
 * still hold; Available the usable stock less what reservations hold at
 * usable locations; Incoming what released purchase orders still have to
 * receive, line by line; Open demand what confirmed sales orders still have
 * to ship, line by line. Projected is usable stock plus incoming less open
 * demand -- not available stock, since open demand already holds the units
 * reservations set aside. An item is due at or below its reorder point; one
 * without a reorder point never is, and without a reorder-up-to level its
 * suggestion is unstated. Figures are shown, never sorted.
 */
function itemFigureList(
  namespace: string,
  local: typeof ITEM_STOCK_LIST | typeof ITEM_BUYING_LIST,
): ListSpec {
  const field = (name: string) => `${namespace}:field.${name}`;
  const query = (name: string) => `${namespace}:query.${name}`;
  const relation = (name: string) => `${namespace}:relation.${name}`;
  const figure = (name: string) => `${namespace}:list_figure.${local}_${name}`;
  const band = (name: string) => `${namespace}:list_band.${local}_${name}`;
  const buying = local === ITEM_BUYING_LIST;
  const lines = (
    document: 'purchase_order' | 'sales_order',
    states: string[],
  ) =>
    ({
      relation: relation(`${document}_line_order`),
      query: query(`${document}_list`),
      field: `${namespace}:derived_state_field.machine.${document}_lifecycle`,
      values: states.map((state) => `${namespace}:state.${document}_${state}`),
    }) as const;
  // Only rows held at a usable location (LOCATIONS, owner ruling L-A): stock
  // in quarantine, damaged, in transit or return pending is on hand but
  // neither usable nor available. A row naming no live location counts
  // nowhere usable.
  const usable = (locationField: string) => ({
    reference: field(locationField),
    query: query('location_list'),
    field: field('location_status'),
    values: [`${namespace}:option.location_status_usable`],
  });
  const onHand = {
    query: query('posted_stock_balance_list'),
    match: field('posted_stock_balance_item_id'),
    quantity: field('posted_stock_balance_posted_quantity'),
  };
  // What each reservation still holds: nothing once released or consumed,
  // and a draft has no balance yet.
  const reservations = {
    rows: {
      query: query('workspace_stock_reservations'),
      match: field('reservation_item_id'),
    },
    related: {
      query: query('reservation_balance_list'),
      relation: relation('reservation_balance_reservation'),
      quantity: field('reservation_balance_remaining_quantity'),
    },
    sum: 'related' as const,
  };
  const sums: ListFiguresSpec['sums'] = [
    { figureId: figure('on_hand'), rows: onHand, sum: 'rows' },
    {
      figureId: figure('usable'),
      rows: onHand,
      within: usable('posted_stock_balance_location_id'),
      sum: 'rows',
    },
    { figureId: figure('reserved'), ...reservations },
    // What reservations hold at usable locations: Available is what is left
    // of the usable stock (PaneFlow's `on_hand - reserved` where usable).
    {
      figureId: figure('reserved_usable'),
      ...reservations,
      within: usable('reservation_location_id'),
    },
    {
      figureId: figure('incoming'),
      rows: {
        query: query('purchase_order_line_list'),
        match: field('purchase_order_line_item_id'),
        quantity: field('purchase_order_line_ordered_quantity'),
      },
      within: lines('purchase_order', ['released']),
      related: {
        query: query('purchase_order_received_list'),
        relation: relation('purchase_order_received_order_line'),
        quantity: field('purchase_order_received_received_quantity'),
      },
      sum: 'remaining',
    },
    // The plain clone of the line list: the line list carries the
    // fulfillment read model, which the statement never runs.
    {
      figureId: figure('open_demand'),
      rows: {
        query: query('commercial_lines'),
        match: field('sales_order_line_item_id'),
        quantity: field('sales_order_line_ordered_quantity'),
      },
      within: lines('sales_order', ['released']),
      related: {
        query: query('sales_order_shipped_list'),
        relation: relation('sales_order_shipped_order_line'),
        quantity: field('sales_order_shipped_shipped_quantity'),
      },
      sum: 'remaining',
    },
  ];
  // CATALOG-EXTRAS: an item's reorder point is its own, or -- under the
  // company rule -- the company's percentage of its reorder-up-to level, in
  // the one company the List is read in; nothing is rewritten. A company
  // without a percentage gives such an item no reorder point there.
  const option = (name: string) => `${namespace}:option.${name}`;
  const reorderPoint = { figure: figure('reorder_point') };
  const notStocked = {
    value: band('not_stocked'),
    label: 'Not stocked',
    when: {
      field: field('item_inventory_policy'),
      values: [option('item_inventory_policy_non_stocked')],
    },
  };
  const figures: ListFiguresSpec = {
    sums,
    choices: [
      {
        figureId: figure('reorder_point'),
        by: field('item_reorder_rule'),
        cases: [
          {
            values: [option('item_reorder_rule_company')],
            value: {
              percent: {
                of: { field: field('item_reorder_up_to') },
                company: {
                  query: query('legal_entity_list'),
                  field: field('legal_entity_reorder_point_percent'),
                },
              },
            },
          },
        ],
        otherwise: { field: field('item_reorder_point') },
      },
    ],
    totals: [
      {
        figureId: figure('available'),
        plus: [{ figure: figure('usable') }],
        minus: [{ figure: figure('reserved_usable') }],
      },
      // Usable stock, not on hand: what sits in quarantine cannot meet
      // demand (PaneFlow's projected = usable + incoming - demand).
      {
        figureId: figure('projected'),
        plus: [{ figure: figure('usable') }, { figure: figure('incoming') }],
        minus: [{ figure: figure('open_demand') }],
      },
      // Back up to the item's level; unstated without one.
      ...(buying
        ? [
            {
              figureId: figure('suggested'),
              plus: [{ field: field('item_reorder_up_to') }],
              minus: [{ figure: figure('projected') }],
              floor: 'zero' as const,
            },
          ]
        : []),
    ],
    // A non-stocked item is never short, due or to buy (CATALOG-EXTRAS):
    // its band names it first, so no view that keeps a range keeps it.
    bands: [
      buying
        ? {
            figureId: figure('due'),
            of: figure('projected'),
            cases: [
              notStocked,
              { value: band('due'), label: 'To buy', atMost: reorderPoint },
            ],
            otherwise: { value: band('covered'), label: 'Covered' },
          }
        : {
            figureId: figure('status'),
            of: figure('projected'),
            cases: [
              notStocked,
              {
                value: band('shortage'),
                label: 'Shortage',
                below: { value: '0' },
              },
              {
                value: band('reorder'),
                label: 'Reorder',
                atMost: reorderPoint,
              },
            ],
            otherwise: { value: band('healthy'), label: 'Healthy' },
          },
    ],
    // The supplier of the newest released or closed purchase order with a
    // line for the item, named through the party list.
    ...(buying
      ? {
          latest: [
            {
              figureId: figure('last_supplier'),
              rows: {
                query: query('purchase_order_line_list'),
                match: field('purchase_order_line_item_id'),
              },
              within: lines('purchase_order', ['released', 'closed']),
              by: field('purchase_order_order_date'),
              value: field('purchase_order_supplier_party_id'),
              label: { query: query('party_list'), field: field('party_name') },
            },
          ],
        }
      : {}),
  };
  const shown = (name: string, label: string): ListColumnSpec => ({
    local: name,
    label,
    field: figure(name),
    sortable: false,
  });
  return {
    pageSize: 50,
    columns: [
      { local: 'sku', label: 'SKU', field: field('item_sku'), role: 'title' },
      { local: 'item', label: 'Item', field: field('item_name') },
      {
        local: 'unit',
        label: 'Unit',
        field: field('item_base_unit'),
        sortable: false,
      },
      ...(buying
        ? [shown('usable', 'Usable')]
        : [
            shown('on_hand', 'On hand'),
            shown('usable', 'Usable'),
            shown('reserved', 'Reserved'),
          ]),
      shown('available', 'Available'),
      shown('incoming', 'Incoming'),
      shown('open_demand', 'Open demand'),
      shown('projected', 'Projected'),
      // The point the bands judge: the item's own, or the company's rule.
      shown('reorder_point', 'Reorder point'),
      ...(buying
        ? [
            {
              local: 'reorder_up_to',
              label: 'Reorder up to',
              field: field('item_reorder_up_to'),
            },
            shown('suggested', 'Suggested'),
            shown('last_supplier', 'Last supplier'),
          ]
        : [
            {
              ...shown('status', 'Status'),
              role: 'status' as const,
              statusRoles: {
                [band('shortage')]: 'blocked' as const,
                [band('reorder')]: 'attention' as const,
                [band('healthy')]: 'success' as const,
              },
            },
          ]),
    ],
    defaultSort: [{ column: 'sku', direction: 'ascending' }],
    // Figures read across a row: a scrolling table on a phone (round 3).
    compact: 'scrollTable',
    views: buying
      ? [
          {
            local: 'to_buy',
            label: 'To buy',
            filters: {},
            band: { figure: figure('due'), values: [band('due')] },
          },
        ]
      : [
          { local: 'all', label: 'All', filters: {} },
          {
            local: 'shortage',
            label: 'Shortage',
            filters: {},
            band: { figure: figure('status'), values: [band('shortage')] },
          },
          {
            local: 'reorder',
            label: 'Reorder',
            filters: {},
            band: { figure: figure('status'), values: [band('reorder')] },
          },
        ],
    filters: [],
    export: true,
    figures,
  };
}

/**
 * The locations (LOCATIONS): each with its type and inventory status, the
 * status shown as a status and filtered by value, so what is in quarantine or
 * damaged is one choice away. Names sort; the reason is shown, never sorted.
 */
function locationList(namespace: string): ListSpec {
  const field = (name: string) => `${namespace}:field.location_${name}`;
  const option = (name: string) => `${namespace}:option.${name}`;
  const status = (name: string) => option(`location_status_${name}`);
  const statuses = [
    [status('usable'), 'Usable'],
    [status('quarantine'), 'Quarantine'],
    [status('damaged'), 'Damaged'],
    [status('in_transit'), 'In transit'],
    [status('return_pending'), 'Return pending'],
  ] as const;
  const types: (readonly [string, string])[] = [
    [option('warehouse'), 'Warehouse'],
    [option('store'), 'Store'],
    ...(
      [
        ['storage', 'Storage'],
        ['receiving', 'Receiving'],
        ['shipping', 'Shipping'],
        ['quarantine', 'Quarantine'],
        ['in_transit', 'In transit'],
        ['scrap', 'Scrap'],
        ['yard', 'Yard'],
      ] as const
    ).map(
      ([local, label]) => [option(`location_type_${local}`), label] as const,
    ),
  ];
  return {
    pageSize: 50,
    columns: [
      { local: 'code', label: 'Code', field: field('code'), role: 'title' },
      { local: 'name', label: 'Name', field: field('name') },
      { local: 'type', label: 'Type', field: field('type') },
      {
        local: 'status',
        label: 'Inventory status',
        field: field('status'),
        role: 'status',
        statusRoles: {
          [status('usable')]: 'success',
          [status('quarantine')]: 'attention',
          [status('damaged')]: 'blocked',
          [status('in_transit')]: 'inProgress',
          [status('return_pending')]: 'attention',
        },
      },
      {
        local: 'status_reason',
        label: 'Status reason',
        field: field('status_reason'),
        sortable: false,
      },
    ],
    defaultSort: [{ column: 'code', direction: 'ascending' }],
    views: [],
    filters: [
      {
        local: 'status',
        label: 'Inventory status',
        field: field('status'),
        options: statuses,
      },
      { local: 'type', label: 'Type', field: field('type'), options: types },
    ],
    // The location query declares no export limit; a short setup list.
    export: false,
  };
}

/**
 * The Items List (CATALOG-EXTRAS): every item by SKU, with its unit, policy
 * and CAD price. Its search also finds an item through its aliases -- another
 * SKU, a barcode or a supplier's code -- and its tabs keep the stocked and the
 * non-stocked. Declared only where Catalog is mounted with its extras: the
 * builder declares Lists over the surfaces it composes.
 */
function itemList(namespace: string): ListSpec {
  const field = (name: string) => `${namespace}:field.${name}`;
  const policy = field('item_inventory_policy');
  const option = (name: string) =>
    `${namespace}:option.item_inventory_policy_${name}`;
  return {
    pageSize: 50,
    columns: [
      { local: 'sku', label: 'SKU', field: field('item_sku'), role: 'title' },
      { local: 'item', label: 'Item', field: field('item_name') },
      { local: 'unit', label: 'Unit', field: field('item_base_unit') },
      { local: 'policy', label: 'Inventory policy', field: policy },
      {
        local: 'price_cad',
        label: 'Price (CAD)',
        field: field('item_price_cad'),
        format: 'money',
      },
    ],
    defaultSort: [{ column: 'sku', direction: 'ascending' }],
    views: [
      { local: 'all', label: 'All', filters: {} },
      {
        local: 'stocked',
        label: 'Stocked',
        filters: { [policy]: option('stocked') },
      },
      {
        local: 'non_stocked',
        label: 'Non-stocked',
        filters: { [policy]: option('non_stocked') },
      },
    ],
    filters: [],
    export: false,
    searchChildren: [
      {
        query: `${namespace}:query.item_alias_list`,
        relation: `${namespace}:relation.item_alias_item`,
        field: field('item_alias_value'),
      },
    ],
  };
}

/**
 * A worklist is a second List over a document's records beside the
 * document's own List, read through its own clone of that List's query so its
 * company entry, its cursor and its agent preset are its own. The clone keeps
 * the source's selections, scope, permission and export limit; nothing about
 * the source List or the source query changes.
 */
interface Worklist {
  readonly source: string;
  readonly label: string;
  /**
   * A List over records every company shares, read in one company
   * (REPLENISHMENT: Catalog's items with their stock). Its clone gains the
   * exactly-one company operand its source does not declare, and an export
   * limit, so its figures add up that company's rows; it is cut only where
   * every query its figures read is composed and its source selects every
   * field it names. Read-only: no bulk action.
   */
  readonly inCompany?: {
    /** The module whose navigation group lists it. */
    readonly navigationModule: string;
    /** The List query whose company read authorizes its entry. */
    readonly authorization: string;
  };
}

const WORKLISTS: Readonly<Record<string, Worklist>> = Object.freeze({
  [EXPECTED_RECEIPT_LIST]: {
    source: 'purchase_order_list',
    label: 'Expected receipts',
  },
  [COUNTER_SALE_LIST]: {
    source: 'sales_order_list',
    label: 'Counter sales',
  },
  [ITEM_STOCK_LIST]: {
    source: 'item_list',
    label: 'Stock by item',
    inCompany: {
      navigationModule: 'inventory',
      authorization: 'posted_stock_balance_list',
    },
  },
  [ITEM_BUYING_LIST]: {
    source: 'item_list',
    label: 'Buying worklist',
    inCompany: {
      navigationModule: 'inventory',
      authorization: 'posted_stock_balance_list',
    },
  },
});

/**
 * Whether a worklist read in one company can be cut: every query its figures
 * read is composed, and its source selects every field its columns, totals
 * and bands name.
 */
function figuresComposed(
  namespace: string,
  local: string,
  source: Record<string, unknown>,
  queries: readonly Record<string, unknown>[],
): boolean {
  const spec = composedListSpecs(namespace)[local];
  if (!spec?.figures) return true;
  const figures = spec.figures;
  const composed = new Set(queries.map((query) => String(query.queryId)));
  const read = [
    ...figures.sums.flatMap((sum) => [
      sum.rows.query,
      ...(sum.within ? [sum.within.query] : []),
      ...(sum.related ? [sum.related.query] : []),
    ]),
    ...(figures.latest ?? []).flatMap((latest) => [
      latest.rows.query,
      latest.within.query,
      latest.label.query,
    ]),
    ...choiceValues(figures).flatMap((value) =>
      'percent' in value ? [value.percent.company.query] : [],
    ),
  ];
  const selected = new Set(
    (source.selections as { field: { targetId: string } }[]).map(
      (selection) => selection.field.targetId,
    ),
  );
  const figureIds = new Set([
    ...figures.sums.map((sum) => sum.figureId),
    ...(figures.choices ?? []).map((choice) => choice.figureId),
    ...(figures.totals ?? []).map((total) => total.figureId),
    ...(figures.bands ?? []).map((band) => band.figureId),
    ...(figures.latest ?? []).map((latest) => latest.figureId),
  ]);
  const operand = (value: { figure: string } | { field: string }) =>
    'field' in value ? [value.field] : [];
  const named = [
    ...spec.columns
      .map((column) => column.field)
      .filter((field) => !figureIds.has(field)),
    ...(figures.totals ?? []).flatMap((total) =>
      [...total.plus, ...total.minus].flatMap(operand),
    ),
    ...(figures.bands ?? []).flatMap((band) =>
      band.cases.flatMap((entry) => {
        if (entry.when) return [entry.when.field];
        const threshold = entry.below ?? entry.atMost;
        return threshold && 'field' in threshold ? [threshold.field] : [];
      }),
    ),
    ...(figures.choices ?? []).map((choice) => choice.by),
    ...choiceValues(figures).flatMap((value) =>
      operand('percent' in value ? value.percent.of : value),
    ),
  ];
  return (
    read.every((queryId) => composed.has(queryId)) &&
    named.every((fieldId) => selected.has(fieldId))
  );
}

/** Every value a List's choices take, cases and otherwise alike. */
function choiceValues(
  figures: ListFiguresSpec,
): readonly ListFigureChoiceValueSpec[] {
  return (figures.choices ?? []).flatMap((choice) => [
    ...choice.cases.flatMap((entry) => (entry.value ? [entry.value] : [])),
    ...(choice.otherwise ? [choice.otherwise] : []),
  ]);
}

/** Clones of the worklists' source queries, when their source is composed. */
export function worklistQueries(
  namespace: string,
  queries: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  return Object.entries(WORKLISTS).flatMap(([local, worklist]) => {
    const source = queries.find(
      (query) => query.queryId === `${namespace}:query.${worklist.source}`,
    );
    if (!source) return [];
    const clone = renamed(source, [
      [`:query.${worklist.source}`, `:query.${local}`],
      [`:selection.${worklist.source}_`, `:selection.${local}_`],
      [`:parameter.${worklist.source}_`, `:parameter.${local}_`],
    ]);
    if (!worklist.inCompany) return [clone];
    if (!figuresComposed(namespace, local, source, queries)) return [];
    const parameterId = `${namespace}:parameter.${local}_legal_entity_scope`;
    return [
      {
        ...clone,
        legalEntityScope: {
          cardinality: 'exactlyOne',
          kind: 'queryLegalEntityScope',
          operand: {
            kind: 'queryParameterReference',
            parameterId,
            schemaVersion: version,
          },
          schemaVersion: version,
        },
        parameters: [
          {
            kind: 'queryParameterDefinition',
            orderKey: 10,
            parameterId,
            schemaVersion: version,
          },
        ],
        // The declared List exports its whole filtered set in one statement.
        exportMaximumResultCount: 5_000,
      },
    ];
  });
}

/**
 * The worklists' List surfaces, cut from their source List's surface where
 * their query is composed.
 */
export function worklistSurfaces(
  namespace: string,
  surfaces: readonly Record<string, unknown>[],
  queries: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  return Object.entries(WORKLISTS).flatMap(([local, worklist]) => {
    const source = surfaces.find(
      (surface) =>
        surface.surfaceId === `${namespace}:surface.${worklist.source}`,
    );
    if (
      !source ||
      !queries.some((query) => query.queryId === `${namespace}:query.${local}`)
    )
      return [];
    const surface = renamed(source, [
      [`:surface.${worklist.source}`, `:surface.${local}`],
      [`:slot.${worklist.source}_`, `:slot.${local}_`],
      [`:query.${worklist.source}`, `:query.${local}`],
    ]);
    return [
      {
        ...surface,
        label: worklist.label,
        ...(worklist.inCompany
          ? {
              slots: (surface.slots as Record<string, unknown>[]).filter(
                (slot) => slot.slot !== 'bulkActions',
              ),
            }
          : {}),
      },
    ];
  });
}

/** The worklists by local id, for the workspace pass (navigation, entry). */
export function isWorklist(local: string): boolean {
  return Object.hasOwn(WORKLISTS, local);
}

/**
 * Where a worklist read in one company is listed and what authorizes its
 * entry; `null` for every other List.
 */
export function worklistPlacement(local: string): Worklist['inCompany'] | null {
  return (
    (Object.hasOwn(WORKLISTS, local) && WORKLISTS[local]?.inCompany) || null
  );
}

function renamed(
  value: Record<string, unknown>,
  renames: readonly (readonly [from: string, to: string])[],
): Record<string, unknown> {
  let text = JSON.stringify(value);
  for (const [from, to] of renames) text = text.replaceAll(from, to);
  return JSON.parse(text) as Record<string, unknown>;
}

/**
 * The Sales orders List: its work tabs (ORDER-PARITY), its supply tabs
 * (SUPPLY-WARNINGS) and the lifecycle tabs -- eight saved views, the most
 * the language admits.
 */
function salesOrderList(namespace: string): ListSpec {
  return documentList(
    namespace,
    'sales_order',
    { field: 'customer_party_id', label: 'Customer' },
    [
      { field: 'order_date', label: 'Order date' },
      { field: 'requested_date', label: 'Requested' },
    ],
    [{ field: 'salesperson_party_id', label: 'Salesperson' }],
    {
      // The plain clone of the line list: the line list itself carries the
      // fulfillment read model, which the statement never runs.
      linesQuery: 'commercial_lines',
      // Shipped per line, net of corrections, as the fulfillment kernel
      // keeps it.
      done: {
        local: 'shipped',
        label: 'Shipped',
        query: `${namespace}:query.sales_order_shipped_list`,
        relation: `${namespace}:relation.sales_order_shipped_order_line`,
        quantity: `${namespace}:field.sales_order_shipped_shipped_quantity`,
      },
      openView: { local: 'to_ship', label: 'To ship' },
      // Something open and nothing reserved: the order's fulfillment
      // section, where its lines are reserved.
      action: {
        local: 'fulfill',
        label: 'Fulfill',
        section: `${namespace}:dataset.fulfillment_lines`,
      },
      // SUPPLY-WARNINGS: the reference's "Blocked by supply" and
      // "Reserved", the Short column, and "Post shipment" while reserved
      // stock is still to ship -- a link to the same section, whose
      // reservations the page's own ship Task takes.
      supply: {
        spec: salesSupply(namespace),
        shortView: { local: 'blocked', label: 'Blocked by supply' },
        coveredView: { local: 'reserved', label: 'Reserved' },
        action: {
          local: 'post_shipment',
          label: 'Post shipment',
          section: `${namespace}:dataset.fulfillment_lines`,
        },
      },
    },
  );
}

/**
 * Counter sales (SALES-EXTRAS): the sales orders whose counter flag is set,
 * with the Sales orders List's columns, figures and row actions. They were a
 * tab on that List; a ninth saved view is past the language's eight, so they
 * are a worklist of their own (decision I-M8(a)), read through its own clone
 * of the Sales orders query as Expected receipts is, over one view of every
 * flagged order.
 */
function counterSaleList(namespace: string): ListSpec {
  const sales = JSON.parse(
    JSON.stringify(salesOrderList(namespace)).replaceAll(
      `${namespace}:list_output.sales_order_list_`,
      `${namespace}:list_output.${COUNTER_SALE_LIST}_`,
    ),
  ) as ListSpec;
  return {
    ...sales,
    views: [
      {
        local: 'all',
        label: 'All',
        filters: { [`${namespace}:field.sales_order_counter_sale`]: 'true' },
      },
    ],
  };
}

/** The declared Lists of the composed application, by List surface local id. */
export function composedListSpecs(
  namespace: string,
): Readonly<Record<string, ListSpec>> {
  const item = (labelField: string) => ({
    query: `${namespace}:query.item_list`,
    labelField: `${namespace}:field.${labelField}`,
  });
  return {
    inventory_value_list: {
      pageSize: 25,
      columns: [
        {
          local: 'item',
          label: 'Item',
          field: `${namespace}:field.item_name`,
          role: 'title',
          sortable: true,
        },
        ...[
          ['on_hand', 'On hand'],
          ['average_cost', 'Average cost'],
          ['inventory_value', 'Known value'],
          ['unvalued_quantity', 'Unvalued quantity'],
          ['landed_cost_coverage', 'Landed cost coverage'],
        ].map(([local, label]) => ({
          local: local!,
          label: label!,
          field: `${namespace}:metric.${local}`,
          sortable: false,
        })),
      ],
      defaultSort: [{ column: 'item', direction: 'ascending' }],
      views: [{ local: 'all', label: 'All items', filters: {} }],
      filters: [],
      export: true,
    },
    sales_order_list: salesOrderList(namespace),
    // Counter sales (SALES-EXTRAS) as a worklist of their own (I-M8(a)).
    [COUNTER_SALE_LIST]: counterSaleList(namespace),
    purchase_order_list: documentList(
      namespace,
      'purchase_order',
      { field: 'supplier_party_id', label: 'Supplier' },
      [
        { field: 'order_date', label: 'Order date' },
        { field: 'expected_date', label: 'Expected' },
      ],
      [],
      {
        linesQuery: 'purchase_order_line_list',
        done: {
          local: 'received',
          label: 'Received',
          query: `${namespace}:query.purchase_order_received_list`,
          relation: `${namespace}:relation.purchase_order_received_order_line`,
          quantity: `${namespace}:field.purchase_order_received_received_quantity`,
        },
        openView: { local: 'to_receive', label: 'To receive' },
        late: 'expected_date',
        action: {
          local: 'receive',
          label: 'Receive',
          section: `${namespace}:dataset.purchasing_lines`,
        },
        // The List reads the commercial clone of its query (LIST_DATA_SOURCES
        // in the builder), whose read model states each order's total.
        total: `${namespace}:metric.order_total`,
      },
    ),
    // What is still to arrive (PURCHASING-PARITY), beside Purchase orders.
    [EXPECTED_RECEIPT_LIST]: expectedReceiptList(namespace),
    // Receivables (owner ruling C): each invoice with its balance; the tabs
    // are the invoice states, the customer is named through the party list.
    customer_invoice_list: settlementList(namespace, INVOICE_LIST),
    // Payables (PAYABLES): each vendor bill the same way, with the supplier's
    // own invoice number.
    vendor_bill_list: settlementList(namespace, BILL_LIST),
    // Stock documents, recorded in the draft editor (INVENTORY-PARITY).
    inventory_transaction_list: inventoryTransactionList(namespace),
    stock_count_list: stockCountList(namespace),
    // Budgets by status, and a budget's lines by period (BUDGET-1).
    bookkeeping_budget_list: budgetList(namespace),
    bookkeeping_budget_line_list: budgetLineList(namespace),
    // Stock by item and the Buying worklist (REPLENISHMENT).
    [ITEM_STOCK_LIST]: itemFigureList(namespace, ITEM_STOCK_LIST),
    [ITEM_BUYING_LIST]: itemFigureList(namespace, ITEM_BUYING_LIST),
    // Every location with its type and inventory status (LOCATIONS).
    location_list: locationList(namespace),
    // The catalog's own Items List (CATALOG-EXTRAS): found by an alias as by
    // its SKU or name, with tabs by inventory policy.
    item_list: itemList(namespace),
    // A balance, not a document: no lifecycle, so no saved views; item and
    // location are named through their own lists rather than shown as ids.
    posted_stock_balance_list: {
      pageSize: 50,
      columns: [
        {
          local: 'sku',
          label: 'SKU',
          field: `${namespace}:field.posted_stock_balance_item_id`,
          role: 'title',
          reference: item('item_sku'),
        },
        {
          local: 'item',
          label: 'Item',
          field: `${namespace}:field.posted_stock_balance_item_id`,
          reference: item('item_name'),
        },
        {
          local: 'location',
          label: 'Location',
          field: `${namespace}:field.posted_stock_balance_location_id`,
          reference: {
            query: `${namespace}:query.location_list`,
            labelField: `${namespace}:field.location_code`,
          },
        },
        {
          local: 'on_hand',
          label: 'On hand',
          field: `${namespace}:field.posted_stock_balance_posted_quantity`,
        },
        {
          local: 'unit',
          label: 'Unit',
          field: `${namespace}:field.posted_stock_balance_unit_id`,
          sortable: false,
        },
      ],
      defaultSort: [{ column: 'sku', direction: 'ascending' }],
      views: [],
      filters: [],
      export: true,
    },
  };
}

function lowerList(namespace: string, listLocal: string, spec: ListSpec) {
  const id = (kind: string, local: string) =>
    `${namespace}:${kind}.${listLocal}_${local}`;
  return {
    kind: 'surfaceList',
    schemaVersion: version,
    pageSize: spec.pageSize,
    columns: spec.columns.map((column, index) => ({
      columnId: id('list_column', column.local),
      label: column.label,
      orderKey: (index + 1) * 10,
      field: column.field,
      role: column.role ?? 'value',
      priority: index,
      sortable: column.sortable ?? true,
      ...(column.format ? { format: column.format } : {}),
      ...(column.reference
        ? {
            reference: {
              query: {
                kind: 'queryReference',
                schemaVersion: version,
                targetId: column.reference.query,
              },
              labelField: {
                kind: 'fieldReference',
                schemaVersion: version,
                targetId: column.reference.labelField,
              },
            },
          }
        : {}),
      ...(column.statusRoles
        ? {
            statusRoles: Object.entries(column.statusRoles).map(
              ([value, role]) => ({ value, role }),
            ),
          }
        : {}),
      ...(column.overdue
        ? { overdue: { view: id('list_view', column.overdue) } }
        : {}),
    })),
    defaultSort: spec.defaultSort.map((sort) => ({
      columnId: id('list_column', sort.column),
      direction: sort.direction,
    })),
    views: spec.views.map((view, index) => ({
      viewId: id('list_view', view.local),
      label: view.label,
      orderKey: (index + 1) * 10,
      filters: Object.entries(view.filters).map(([field, value]) => ({
        field,
        value,
      })),
      ...(view.open ? { open: true } : {}),
      ...(view.before
        ? { before: { field: view.before, anchor: 'startOfTodayUtc' } }
        : {}),
      ...(view.band
        ? { band: { figure: view.band.figure, values: [...view.band.values] } }
        : {}),
      ...(view.supply ? { supply: view.supply } : {}),
    })),
    filters: spec.filters.map((filter, index) => ({
      filterId: id('list_filter', filter.local),
      label: filter.label,
      orderKey: (index + 1) * 10,
      field: filter.field,
      options: filter.options.map(([value, label]) => ({ value, label })),
    })),
    ...(spec.export ? { export: { format: 'csv' } } : {}),
    ...(spec.compact ? { compact: spec.compact } : {}),
    ...(spec.progress
      ? {
          progress: {
            lines: progressSource(spec.progress.lines),
            done: progressSource(spec.progress.done),
            ...(spec.progress.openIn
              ? {
                  openIn: {
                    field: spec.progress.openIn.field,
                    values: [...spec.progress.openIn.values],
                  },
                }
              : {}),
            outputs: { ...spec.progress.outputs },
            ...(spec.progress.whenDenied
              ? { whenDenied: spec.progress.whenDenied }
              : {}),
            ...(spec.progress.supply
              ? { supply: lowerSupply(spec.progress.supply) }
              : {}),
          },
        }
      : {}),
    ...(spec.figures ? { figures: lowerFigures(spec.figures) } : {}),
    ...(spec.searchChildren
      ? {
          searchChildren: spec.searchChildren.map((child) => ({
            query: {
              kind: 'queryReference',
              schemaVersion: version,
              targetId: child.query,
            },
            relation: child.relation,
            field: child.field,
          })),
        }
      : {}),
    ...(spec.rowActions
      ? {
          rowActions: spec.rowActions.map((action, index) => ({
            actionId: id('list_row_action', action.local),
            label: action.label,
            orderKey: (index + 1) * 10,
            ...(action.when
              ? {
                  when: {
                    ...(action.when.filters
                      ? {
                          filters: Object.entries(action.when.filters).map(
                            ([field, value]) => ({ field, value }),
                          ),
                        }
                      : {}),
                    ...(action.when.open ? { open: true } : {}),
                    ...(action.when.supply
                      ? { supply: action.when.supply }
                      : {}),
                  },
                }
              : {}),
            ...(action.section ? { section: action.section } : {}),
          })),
        }
      : {}),
  };
}

/** A List's supply in the canonical shape: each query as its reference. */
function lowerSupply(supply: ListSupplySpec) {
  const queryReference = (targetId: string) => ({
    kind: 'queryReference',
    schemaVersion: version,
    targetId,
  });
  const related = (value: ListSupplySpec['coverage']['related']) => ({
    query: queryReference(value.query),
    relation: value.relation,
    quantity: value.quantity,
  });
  const sum = (value: ListSupplySumSpec) => ({
    rows: {
      query: queryReference(value.rows.query),
      match: value.rows.match,
      ...(value.rows.quantity ? { quantity: value.rows.quantity } : {}),
    },
    ...(value.within
      ? {
          within: {
            ...(value.within.reference !== undefined
              ? { reference: value.within.reference }
              : { relation: value.within.relation }),
            query: queryReference(value.within.query),
            field: value.within.field,
            values: [...value.within.values],
          },
        }
      : {}),
    ...(value.related ? { related: related(value.related) } : {}),
    sum: value.sum,
  });
  return {
    coverage: {
      query: queryReference(supply.coverage.query),
      relation: supply.coverage.relation,
      related: related(supply.coverage.related),
    },
    item: supply.item,
    free: {
      plus: supply.free.plus.map(sum),
      minus: supply.free.minus.map(sum),
    },
    ...(supply.shortIn
      ? {
          shortIn: {
            field: supply.shortIn.field,
            values: [...supply.shortIn.values],
          },
        }
      : {}),
    outputs: { ...supply.outputs },
    ...(supply.whenDenied ? { whenDenied: supply.whenDenied } : {}),
  };
}

/** A List's figures in the canonical shape: each query as its reference. */
function lowerFigures(figures: ListFiguresSpec) {
  const queryReference = (targetId: string) => ({
    kind: 'queryReference',
    schemaVersion: version,
    targetId,
  });
  const within = (value: ListFigureWithinSpec) => ({
    ...(value.reference !== undefined
      ? { reference: value.reference }
      : { relation: value.relation }),
    query: queryReference(value.query),
    field: value.field,
    values: [...value.values],
  });
  const taken = (value: ListFigureChoiceValueSpec) =>
    'percent' in value
      ? {
          percent: {
            of: { ...value.percent.of },
            company: {
              query: queryReference(value.percent.company.query),
              field: value.percent.company.field,
            },
          },
        }
      : { ...value };
  return {
    sums: figures.sums.map((sum) => ({
      figureId: sum.figureId,
      rows: {
        query: queryReference(sum.rows.query),
        match: sum.rows.match,
        ...(sum.rows.quantity ? { quantity: sum.rows.quantity } : {}),
      },
      ...(sum.within ? { within: within(sum.within) } : {}),
      ...(sum.related
        ? {
            related: {
              query: queryReference(sum.related.query),
              relation: sum.related.relation,
              quantity: sum.related.quantity,
            },
          }
        : {}),
      sum: sum.sum,
    })),
    ...(figures.choices
      ? {
          choices: figures.choices.map((choice) => ({
            figureId: choice.figureId,
            by: choice.by,
            cases: choice.cases.map((entry) => ({
              values: [...entry.values],
              ...(entry.value ? { value: taken(entry.value) } : {}),
            })),
            ...(choice.otherwise ? { otherwise: taken(choice.otherwise) } : {}),
          })),
        }
      : {}),
    ...(figures.totals
      ? {
          totals: figures.totals.map((total) => ({
            figureId: total.figureId,
            plus: total.plus.map((operand) => ({ ...operand })),
            minus: total.minus.map((operand) => ({ ...operand })),
            ...(total.floor ? { floor: total.floor } : {}),
          })),
        }
      : {}),
    ...(figures.bands
      ? {
          bands: figures.bands.map((band) => ({
            figureId: band.figureId,
            of: band.of,
            cases: band.cases.map((entry) => ({
              value: entry.value,
              label: entry.label,
              ...(entry.below ? { below: { ...entry.below } } : {}),
              ...(entry.atMost ? { atMost: { ...entry.atMost } } : {}),
              ...(entry.when
                ? {
                    when: {
                      field: entry.when.field,
                      values: [...entry.when.values],
                    },
                  }
                : {}),
            })),
            otherwise: { ...band.otherwise },
          })),
        }
      : {}),
    ...(figures.latest
      ? {
          latest: figures.latest.map((latest) => ({
            figureId: latest.figureId,
            rows: {
              query: queryReference(latest.rows.query),
              match: latest.rows.match,
            },
            within: within(latest.within),
            by: latest.by,
            value: latest.value,
            label: {
              query: queryReference(latest.label.query),
              field: latest.label.field,
            },
          })),
        }
      : {}),
  };
}

function progressSource(source: ListProgressSourceSpec) {
  return {
    query: {
      kind: 'queryReference',
      schemaVersion: version,
      targetId: source.query,
    },
    relation: source.relation,
    quantity: source.quantity,
  };
}

/**
 * Adds each declared List to its surface, with the savedViews slot when it
 * declares views. Export limits belong to the queries, which their modules
 * declare; this pass changes surfaces only.
 */
export function declareLists(
  namespace: string,
  surfaces: Record<string, unknown>[],
  specs: Readonly<Record<string, ListSpec>> = composedListSpecs(namespace),
): Record<string, unknown>[] {
  return surfaces.map((surface) => {
    const local = String(surface.surfaceId).split(':surface.')[1] ?? '';
    const spec = specs[local];
    if (!spec) return surface;
    const slots = surface.slots as Record<string, unknown>[];
    return {
      ...surface,
      list: lowerList(namespace, local, spec),
      slots:
        spec.views.length > 0 &&
        !slots.some((slot) => slot.slot === 'savedViews')
          ? [
              ...slots,
              {
                kind: 'surfaceSlot',
                schemaVersion: version,
                slot: 'savedViews',
                slotId: `${namespace}:slot.${local}_saved_views`,
                orderKey: 15,
                content: {
                  kind: 'opaqueSurfaceContentReference',
                  schemaVersion: version,
                  targetId: `${namespace}:capability.standard_surface_content`,
                },
              },
            ]
          : slots,
    };
  });
}
