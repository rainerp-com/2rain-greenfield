/**
 * BILLABLE-SOURCES-1 test fixture (rule 17: a test case only, no business
 * word in runtime code). Three owner-built record types are billable onto one
 * invoice type: Time entry (Hours x Rate, billable once Approved), Part use
 * (Qty x the linked Part's Price, billable once Consumed) and Delivery (Qty x
 * Rate, billable once Delivered). The invoice carries a period (Period from,
 * Period to) and a "Collect billable" button.
 */
const NS = 'northstar.app:';
export const BILLABLE = {
  client: `${NS}entity.custom_client`,
  part: `${NS}entity.custom_part`,
  invoice: `${NS}entity.custom_invoice`,
  invoiceLines: `${NS}entity.custom_invoice_lines`,
  invoiceLinesParent: `${NS}relation.custom_invoice_lines_parent`,
  invoiceClient: `${NS}relation.custom_invoice_client`,
  time: `${NS}entity.custom_time_entry`,
  timeClient: `${NS}relation.custom_time_entry_client`,
  use: `${NS}entity.custom_part_use`,
  useClient: `${NS}relation.custom_part_use_client`,
  usePart: `${NS}relation.custom_part_use_part`,
  delivery: `${NS}entity.custom_delivery`,
  deliveryClient: `${NS}relation.custom_delivery_client`,
  field: (local: string) => `${NS}field.custom_${local}`,
  state: (local: string) => `${NS}state.custom_${local}`,
  operation: `${NS}operation.custom_invoice_collect_generate`,
  permission: `${NS}permission.custom_invoice_collect_generate`,
} as const;

const stored = { kind: 'stored', fieldLabel: 'Currency' } as const;

/** A billable record type: name, currency, the client link and a lifecycle. */
function billableType(
  label: string,
  entity: string,
  fields: readonly Record<string, unknown>[],
  states: readonly [string, string],
  action: string,
) {
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        ...fields,
      ],
    },
    {
      kind: 'addLink',
      entity,
      label: 'Client',
      target: BILLABLE.client,
      required: true,
    },
    {
      kind: 'declareLifecycle',
      entity,
      initial: states[0],
      states: [{ label: states[0] }, { label: states[1] }],
      transitions: [{ label: action, from: states[0], to: states[1] }],
    },
  ];
}

/**
 * Two change sets (a change set holds at most 16 members): the client, the
 * part and the invoice with its period and posting; then the three types.
 */
export function billableTypes() {
  const b = BILLABLE;
  const f = b.field;
  const all = [
    {
      kind: 'addRecordType',
      label: 'Client',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addRecordType',
      label: 'Part',
      companyOwnership: 'tenantShared',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Price', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Invoice',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' },
        { label: 'Document date', type: 'date' },
        { label: 'Period from', type: 'date' },
        { label: 'Period to', type: 'date' },
        { label: 'Subtotal', type: 'money', currency: stored },
        { label: 'Total', type: 'money', currency: stored },
        { label: 'Applied', type: 'money', currency: stored },
        { label: 'Balance', type: 'money', currency: stored },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: b.invoice,
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Open' },
        { label: 'Partially settled' },
        { label: 'Settled' },
        { label: 'Void' },
      ],
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: b.invoice,
      label: 'Lines',
      fields: [
        { label: 'Item', type: 'text' },
        { label: 'Amount', type: 'money', currency: stored },
      ],
    },
    {
      kind: 'addLink',
      entity: b.invoice,
      label: 'Client',
      target: b.client,
      required: true,
    },
    {
      kind: 'declareOpenItem',
      entity: b.invoice,
      direction: 'receivable',
      side: 'debit',
      counterparty: b.invoiceClient,
      currencyField: f('invoice_currency'),
      numberField: f('invoice_number'),
      documentDateField: f('invoice_document_date'),
      subtotalField: f('invoice_subtotal'),
      totalField: f('invoice_total'),
      appliedField: f('invoice_applied'),
      balanceField: f('invoice_balance'),
      lines: {
        relation: b.invoiceLinesParent,
        amountField: f('invoice_lines_amount'),
      },
      states: {
        draft: b.state('invoice_draft'),
        open: b.state('invoice_open'),
        partiallySettled: b.state('invoice_partially_settled'),
        settled: b.state('invoice_settled'),
        void: b.state('invoice_void'),
      },
      issue: `${NS}transition.custom_invoice_issue`,
      void: `${NS}transition.custom_invoice_void`,
      numbering: { prefix: 'IN' },
    },
    {
      kind: 'declareOpenItemPosting',
      entity: b.invoice,
      defaultRoleId: 'northstar.ledger:role.revenue',
      allowedRoleIds: [
        'northstar.ledger:role.revenue',
        'northstar.ledger:role.other_income',
      ],
      lineChoosesAccount: true,
    },
    ...billableType(
      'Time entry',
      b.time,
      [
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Rate', type: 'decimal', scale: 2 },
        { label: 'Worked on', type: 'date' },
      ],
      ['Submitted', 'Approved'],
      'Approve',
    ),
    ...billableType(
      'Part use',
      b.use,
      [
        { label: 'Qty', type: 'decimal', scale: 2 },
        { label: 'Used on', type: 'date' },
      ],
      ['Planned', 'Consumed'],
      'Consume',
    ),
    {
      kind: 'addLink',
      entity: b.use,
      label: 'Part',
      target: b.part,
      required: true,
    },
    ...billableType(
      'Delivery',
      b.delivery,
      [
        { label: 'Qty', type: 'decimal', scale: 2 },
        { label: 'Rate', type: 'decimal', scale: 2 },
        { label: 'Delivered on', type: 'date' },
      ],
      ['Planned', 'Delivered'],
      'Deliver',
    ),
  ];
  const split = all.findIndex(
    (m) => m.kind === 'addRecordType' && m.label === 'Time entry',
  );
  return [
    { kind: 'changeSet', patches: all.slice(0, split) },
    { kind: 'changeSet', patches: all.slice(split) },
  ] as const;
}

/** "Collect billable" on the invoice: time, parts and deliveries. */
export function collectBillable(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const b = BILLABLE;
  const f = b.field;
  const revenue = 'northstar.ledger:role.revenue';
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Collect billable',
    source: b.invoice,
    target: {
      kind: 'collect',
      period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
      sources: [
        {
          entity: b.time,
          counterparty: b.timeClient,
          currency: { fieldId: f('time_entry_currency') },
          states: [b.state('time_entry_approved')],
          earned: f('time_entry_worked_on'),
          quantity: { fieldId: f('time_entry_hours') },
          price: { fieldId: f('time_entry_rate') },
          roleId: 'northstar.ledger:role.other_income',
          copy: [{ from: f('time_entry_name'), to: f('invoice_lines_item') }],
        },
        {
          entity: b.use,
          counterparty: b.useClient,
          currency: { fieldId: f('part_use_currency') },
          states: [b.state('part_use_consumed')],
          earned: f('part_use_used_on'),
          quantity: { fieldId: f('part_use_qty') },
          price: { via: b.usePart, fieldId: f('part_price') },
          roleId: revenue,
          copy: [{ from: f('part_use_name'), to: f('invoice_lines_item') }],
        },
        {
          entity: b.delivery,
          counterparty: b.deliveryClient,
          currency: { fieldId: f('delivery_currency') },
          states: [b.state('delivery_delivered')],
          earned: f('delivery_delivered_on'),
          quantity: { fieldId: f('delivery_qty') },
          price: { fieldId: f('delivery_rate') },
          roleId: revenue,
          copy: [{ from: f('delivery_name'), to: f('invoice_lines_item') }],
        },
      ],
    },
    ...overrides,
  };
}
