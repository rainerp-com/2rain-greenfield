/**
 * INVOICE-WORDS-1: an application with an order whose lines name a product,
 * and an invoice, all made of Customize changes. "Bill lines" is drafted by
 * the function the Customize form and the assistant call, with the words it
 * suggests; "Old order" has the same button as it was drafted before the form
 * offered words. Orders, products and invoices are test words only.
 */
import assert from 'node:assert/strict';

import {
  collectTargets,
  draftCollect,
} from '../../packages/customization/src/collect-draft.js';
import {
  customPermissionBindings,
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { applyTo } from './priced-supply-fixture.js';

export const NS = 'northstar.app:';
export const id = (kind: string, local: string) => `${NS}${kind}.${local}`;
export const field = (local: string) => id('field', `custom_${local}`);
export const relation = (local: string) => id('relation', `custom_${local}`);
export const entity = (local: string) => id('entity', `custom_${local}`);
const state = (local: string) => id('state', `custom_${local}`);
const stored = { kind: 'stored', fieldLabel: 'Currency' };

/** An order type whose lines name a product. */
const order = (
  local: string,
  label: string,
  more: readonly Record<string, unknown>[] = [],
) => [
  {
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(local),
    label: 'Client',
    target: entity('client'),
    required: true,
  },
  {
    kind: 'addLineTable',
    entity: entity(local),
    label: 'Lines',
    fields: [
      { label: 'Description', type: 'text' },
      { label: 'Quantity', type: 'exactDecimal', precision: 12, scale: 2 },
      { label: 'Amount', type: 'money', currency: stored },
      { label: 'Serial', type: 'text' },
      { label: 'Site note', type: 'text' },
      { label: 'Urgent', type: 'yesNo' },
      ...more,
    ],
  },
  {
    kind: 'addLink',
    entity: entity(`${local}_lines`),
    label: 'Product',
    target: entity('product'),
  },
];

/** A record type that is billed by the hour, each record one line. */
const collected = (label: 'Visit' | 'Trip') => {
  const local = label.toLowerCase();
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Rate', type: 'decimal', scale: 2 },
        { label: 'Done on', type: 'date' },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(local),
      label: 'Client',
      target: entity('client'),
      required: true,
    },
    {
      kind: 'declareLifecycle',
      entity: entity(local),
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Done' }, { label: 'Checked' }],
      transitions: [
        { label: 'Finish', from: 'Planned', to: 'Done' },
        { label: 'Check', from: 'Done', to: 'Checked' },
        { label: 'Reopen', from: 'Done', to: 'Planned' },
      ],
    },
  ];
};

export const TEMPLATE = id('template', 'custom_invoice_pdf');

export const invoiceWordsTypes = () => [
  {
    kind: 'addRecordType',
    label: 'Client',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Product',
    companyOwnership: 'tenantShared',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Code', type: 'text', required: true, unique: 'everywhere' },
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
      { label: 'Customer PO', type: 'text' },
      { label: 'Document date', type: 'date' },
      { label: 'Period from', type: 'date' },
      { label: 'Period to', type: 'date' },
      ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
        label,
        type: 'money',
        currency: stored,
      })),
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity('invoice'),
    initial: 'Draft',
    states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
      (label) => ({ label }),
    ),
    transitions: [
      { label: 'Issue', from: 'Draft', to: 'Open' },
      { label: 'Void', from: 'Open', to: 'Void' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: entity('invoice'),
    label: 'Lines',
    fields: [
      { label: 'Item', type: 'text' },
      { label: 'Amount', type: 'money', currency: stored },
      { label: 'Serial', type: 'text' },
      { label: 'Remark', type: 'text' },
    ],
  },
  {
    kind: 'addLink',
    entity: entity('invoice'),
    label: 'Client',
    target: entity('client'),
    required: true,
  },
  {
    kind: 'declareOpenItem',
    entity: entity('invoice'),
    direction: 'receivable',
    side: 'debit',
    counterparty: relation('invoice_client'),
    currencyField: field('invoice_currency'),
    numberField: field('invoice_number'),
    documentDateField: field('invoice_document_date'),
    subtotalField: field('invoice_subtotal'),
    totalField: field('invoice_total'),
    appliedField: field('invoice_applied'),
    balanceField: field('invoice_balance'),
    lines: {
      relation: relation('invoice_lines_parent'),
      amountField: field('invoice_lines_amount'),
    },
    states: {
      draft: state('invoice_draft'),
      open: state('invoice_open'),
      partiallySettled: state('invoice_partially_settled'),
      settled: state('invoice_settled'),
      void: state('invoice_void'),
    },
    issue: id('transition', 'custom_invoice_issue'),
    void: id('transition', 'custom_invoice_void'),
    numbering: { prefix: 'IN' },
  },
  {
    kind: 'declareOpenItemPosting',
    entity: entity('invoice'),
    defaultRoleId: 'northstar.ledger:role.revenue',
    allowedRoleIds: ['northstar.ledger:role.revenue'],
  },
  // Records collected onto an invoice, one line each: a visit says its name
  // there, a trip nothing.
  ...(['Visit', 'Trip'] as const).flatMap((label) => collected(label)),
  {
    kind: 'addRecordType',
    label: 'Reminder',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: entity('reminder'),
    label: 'Invoice',
    target: entity('invoice'),
    required: true,
  },
  ...order('order', 'Order'),
  ...order('old_order', 'Old order', [
    { label: 'Wanted on', type: 'date' },
    { label: 'Colour', type: 'choice', options: ['Red', 'Blue'] },
  ]),
  {
    kind: 'declareLifecycle',
    entity: entity('old_order_lines'),
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Packed' }],
    transitions: [{ label: 'Pack', from: 'Planned', to: 'Packed' }],
  },
];

/** The PDF of an invoice: its lines, as they are stored. */
export const invoiceTemplate = () => ({
  kind: 'addDocumentTemplateRevision',
  schemaVersion: 'northstar.document-template-revision/v1',
  templateId: TEMPLATE,
  revisionId: id('revision', 'custom_invoice_pdf_1'),
  previousRevisionId: null,
  entityId: entity('invoice'),
  label: 'Invoice',
  documentKind: 'workOrder',
  headerQueryId: id('query', 'custom_invoice_get'),
  identityFieldId: field('invoice_name'),
  currencyFieldId: field('invoice_currency'),
  format: {
    locale: 'en-CA',
    timeZone: 'America/Edmonton',
    currency: 'CAD',
    dateStyle: 'medium',
    numberGrouping: true,
    pageSize: 'LETTER',
  },
  layout: [
    { kind: 'heading', text: 'Invoice' },
    {
      kind: 'table',
      label: 'Lines',
      queryId: id('query', 'custom_invoice_lines_list'),
      parentRelationId: relation('invoice_lines_parent'),
      currencyFieldId: null,
      columns: [{ fieldId: field('invoice_lines_item'), label: 'Item' }],
    },
  ],
  pageNumbers: true,
});

/** The types before any button, as the form's catalog reads them. */
export function wordsAuthored(members: readonly unknown[] = []) {
  const result = applyTo(firstPartyAuthored, [
    ...invoiceWordsTypes(),
    ...members,
  ]);
  if (result.status !== 'applied') throw new Error(JSON.stringify(result));
  return result.authored;
}

/** "Bill lines" of one order type, as the Customize form drafts it. */
export function billButton(
  source: string,
  words?: Parameters<typeof draftLineBilling>[6],
) {
  const targets = lineBillingTargets(wordsAuthored()).filter(
    (t) => t.source === entity(source) && t.document === entity('invoice'),
  );
  assert.equal(targets.length, 1, JSON.stringify(targets.length));
  return draftLineBilling(
    targets,
    lineBillingKey(targets[0]!),
    'Bill lines',
    {},
    undefined,
    undefined,
    words,
  );
}

/** The same button, copying the serial number of each line as well. */
export function withSerial(button: ReturnType<typeof billButton>) {
  const member = structuredClone(button.member) as unknown as {
    target: { lines: Record<string, unknown> };
  };
  member.target.lines.copy = [
    { from: field('order_lines_serial'), to: field('invoice_lines_serial') },
  ];
  return member;
}

/** A button that reads the name of an invoice. */
export const reminderButton = () => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Raise reminder',
  source: entity('invoice'),
  target: {
    kind: 'create',
    entity: entity('reminder'),
    backLink: relation('reminder_invoice'),
    header: [{ from: field('invoice_name'), to: field('reminder_name') }],
    repeat: 'eachPress',
  },
});

/** "Collect visits" on a draft invoice, as the Customize form drafts it. */
export function collectButton(words?: null) {
  return draftCollect(collectTargets(wordsAuthored()), 'Collect visits', {
    invoice: entity('invoice'),
    period: {
      from: field('invoice_period_from'),
      to: field('invoice_period_to'),
    },
    sources: ['visit', 'trip'].map((local) => ({
      entity: entity(local),
      counterparty: relation(`${local}_client`),
      currency: { fieldId: field(`${local}_currency`) },
      states: [state(`${local}_done`), state(`${local}_checked`)],
      earned: field(`${local}_done_on`),
      quantity: { fieldId: field(`${local}_hours`) },
      price: { fieldId: field(`${local}_rate`) },
      ...((words === null || local === 'trip') && { words: null }),
    })),
  });
}

/**
 * Another product on a trip, as a person's own change with its history.
 * Customize makes no such action (and a line table can have none), so it is
 * written by hand, a copy of the update's grant and read, as in
 * `link-set-fixture.ts`.
 */
export const SET_PRODUCT = 'custom_trip_set_product';
function withProductChange(authored: ReturnType<typeof wordsAuthored>) {
  const operations = authored.operations as unknown as (Record<
    string,
    unknown
  > & { operationId: string; effect: Record<string, unknown> })[];
  const update = operations.find(
    (one) => one.operationId === id('operation', 'custom_trip_update'),
  );
  assert.ok(update, 'the update of a trip');
  operations.push({
    ...update,
    operationId: id('operation', SET_PRODUCT),
    label: 'Set product',
    confirmation: 'humanRequired',
    effect: {
      entity: update.effect.entity,
      kind: 'setRelationEffect',
      relationId: relation('trip_product'),
      schemaVersion: update.effect.schemaVersion,
    },
  });
}

export function invoiceWordsApplication(
  more: readonly unknown[] = [],
  /** With it no page of the application can be shown: operations only. */
  { productChange = false } = {},
) {
  const authored = wordsAuthored([
    withSerial(billButton('order')),
    billButton('old_order', null).member,
    collectButton(),
    reminderButton(),
    invoiceTemplate(),
    ...(productChange
      ? [
          {
            kind: 'addLink',
            entity: entity('trip'),
            label: 'Product',
            target: entity('product'),
          },
        ]
      : []),
    ...more,
  ]);
  if (productChange) withProductChange(authored);
  return rentalApplication(authored, customPermissionBindings(authored));
}
