/**
 * DESIGN-COMMERCE probe (docs only). Two loops authored as a tenant on main:
 * C = contract selling (agreement, negotiated prices, credit terms, blanket
 * order with scheduled releases), K = counter selling (walk-in, take payment,
 * receipt, till). First-party Sales, Catalog price lists, Receivables and the
 * SALES-EXTRAS counter-sale Task are the base; the steps are the deltas.
 */
import { NS, type Json, type Step } from './lib.js';

const E = (l: string) => `${NS}:entity.custom_${l}`;
const F = (l: string) => `${NS}:field.custom_${l}`;
const O = (l: string) => `${NS}:operation.custom_${l}`;
const Q = (l: string) => `${NS}:query.custom_${l}`;
const S = (l: string) => `${NS}:state.custom_${l}`;
const fp = (kind: string, l: string) => `${NS}:${kind}.${l}`;
const money = { type: 'money', currency: { kind: 'stored', fieldLabel: 'Currency' } };
const AGREEMENT = E('customer_agreement');
const BLANKET = E('blanket_order');
const RELEASE = E('blanket_release');
const TILL = E('till_session');
const TICKET = E('counter_ticket');
const fpOps = (...ops: string[]) => ops.map((o) => fp('operation', o));

export const commerceSteps: Step[] = [
  {
    id: 'C1', title: 'Customer agreement: party, price list, credit terms, limit, term, lifecycle',
    patches: [{
      kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Customer agreement', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
          { label: 'Credit terms', type: 'choice', options: ['Due on receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'] },
          { label: 'Credit limit', ...money }, { label: 'Starts', type: 'date' }, { label: 'Ends', type: 'date' }] },
        { kind: 'addLink', entity: AGREEMENT, label: 'Customer', target: fp('entity', 'party'), required: true },
        { kind: 'addLink', entity: AGREEMENT, label: 'Price list', target: fp('entity', 'price_list') },
        { kind: 'declareLifecycle', entity: AGREEMENT, initial: 'Draft',
          states: [{ label: 'Draft' }, { label: 'Active', role: 'success' }, { label: 'Expired' }],
          transitions: [{ label: 'Activate', from: 'Draft', to: 'Active' }, { label: 'Expire', from: 'Active', to: 'Expired' }] },
      ] }],
  },
  {
    id: 'C2', title: 'Agreement price lines (tenant line table: item, min qty, price, valid from/to)',
    patches: [{ kind: 'addLineTable', entity: AGREEMENT, label: 'Prices', fields: [
      { label: 'Item SKU', type: 'text' }, { label: 'Minimum quantity', type: 'decimal', scale: 4 },
      { label: 'Unit price', ...money }, { label: 'Valid from', type: 'date' }, { label: 'Valid to', type: 'date' }] }],
  },
  { id: 'C3', title: 'Valid from on the first-party price list header',
    patches: [{ kind: 'addField', entity: fp('entity', 'price_list'), field: { label: 'Valid from', type: 'date' }, screens: 'record' }] },
  { id: 'C4', title: 'Valid from on the first-party price list assignment',
    patches: [{ kind: 'addField', entity: fp('entity', 'price_list_assignment'), field: { label: 'Valid from', type: 'date' }, screens: 'record' }] },
  { id: 'C5', title: 'Link the price list assignment to the agreement',
    patches: [{ kind: 'addLink', entity: fp('entity', 'price_list_assignment'), label: 'Agreement', target: AGREEMENT }] },
  { id: 'C6', title: 'Add "Net 45" to the party payment terms', patches: [{ kind: 'addChoice', enumField: fp('field', 'party_payment_terms'), option: 'Net 45' }] },
  { id: 'C7', title: 'Add "Net 45" to the sales order payment terms', patches: [{ kind: 'addChoice', enumField: fp('field', 'sales_order_payment_terms'), option: 'Net 45' }] },
  {
    id: 'C8', title: 'Blanket order: customer, agreement, lines (item, committed qty, price, released qty), lifecycle',
    patches: [{
      kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Blanket order', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Ends', type: 'date' }] },
        { kind: 'addLink', entity: BLANKET, label: 'Customer', target: fp('entity', 'party'), required: true },
        { kind: 'addLink', entity: BLANKET, label: 'Agreement', target: AGREEMENT },
        { kind: 'declareLifecycle', entity: BLANKET, initial: 'Draft',
          states: [{ label: 'Draft' }, { label: 'Active', role: 'success' }, { label: 'Consumed' }, { label: 'Closed' }],
          transitions: [{ label: 'Activate', from: 'Draft', to: 'Active' }, { label: 'Consume', from: 'Active', to: 'Consumed' }, { label: 'Close', from: 'Active', to: 'Closed' }] },
        { kind: 'addLineTable', entity: BLANKET, label: 'Lines', fields: [
          { label: 'Item SKU', type: 'text' }, { label: 'Committed quantity', type: 'decimal', scale: 4 },
          { label: 'Unit price', ...money }, { label: 'Released quantity', type: 'decimal', scale: 4 }] },
      ] }],
  },
  { id: 'C9', title: 'A second line table "Releases" on the blanket order',
    patches: [{ kind: 'addLineTable', entity: BLANKET, label: 'Releases', fields: [{ label: 'Release date', type: 'date' }, { label: 'Quantity', type: 'decimal', scale: 4 }] }] },
  {
    id: 'C10', title: 'Blanket release as its own record (blanket link, date, qty, lifecycle)',
    patches: [{
      kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Blanket release', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Release date', type: 'date' }, { label: 'Item SKU', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 4 }] },
        { kind: 'addLink', entity: RELEASE, label: 'Blanket order', target: BLANKET, required: true },
        { kind: 'addLink', entity: RELEASE, label: 'Sales order', target: fp('entity', 'sales_order') },
        { kind: 'declareLifecycle', entity: RELEASE, initial: 'Scheduled',
          states: [{ label: 'Scheduled' }, { label: 'Released', role: 'success' }, { label: 'Cancelled' }],
          transitions: [{ label: 'Release', from: 'Scheduled', to: 'Released' }, { label: 'Cancel', from: 'Scheduled', to: 'Cancelled' }] },
      ] }],
  },
  {
    id: 'C11', title: 'Workflow: release Released -> create the sales order + lines at the contract price (guest code)',
    patches: [{ kind: 'saveWorkflow', workflow: {
      schemaVersion: 'v6', workflowId: 'blanket-release-to-order',
      trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: RELEASE, toStateId: S('blanket_release_released') },
      bodyDigest: 'c'.repeat(64),
      grants: { operations: [...fpOps('sales_order_create', 'sales_order_line_create'), O('blanket_release_update'), O('blanket_order_lines_update')],
        queries: [Q('blanket_release_get'), Q('blanket_order_get'), Q('blanket_order_lines_get')] } } }],
  },
  {
    id: 'C11b', title: 'Same workflow also Confirms the order (sales_order_release)',
    patches: [{ kind: 'saveWorkflow', workflow: {
      schemaVersion: 'v6', workflowId: 'blanket-release-confirm',
      trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: RELEASE, toStateId: S('blanket_release_released') },
      bodyDigest: 'd'.repeat(64), grants: { operations: fpOps('sales_order_create', 'sales_order_line_create', 'sales_order_release'), queries: [Q('blanket_release_get')] } } }],
  },
  {
    id: 'C12', title: 'Workflow on a date reached (release date) - trigger kind',
    patches: [{ kind: 'saveWorkflow', workflow: {
      schemaVersion: 'v6', workflowId: 'blanket-release-on-date',
      trigger: { kind: 'dateReached', triggerVersion: 'v1', recordTypeId: RELEASE, fieldId: F('blanket_release_release_date') },
      bodyDigest: 'a'.repeat(64), grants: { operations: [O('blanket_release_update')], queries: [Q('blanket_release_get')] } } }],
  },
  { id: 'C13', title: 'Link the first-party sales order to the agreement', patches: [{ kind: 'addLink', entity: fp('entity', 'sales_order'), label: 'Agreement', target: AGREEMENT }] },
  { id: 'C14', title: 'Workaround: agreement reference as text on the sales order',
    patches: [{ kind: 'addField', entity: fp('entity', 'sales_order'), field: { label: 'Agreement reference', type: 'text' }, screens: 'record' }] },
  { id: 'C15', title: 'Contract price (money) on the first-party sales order line',
    patches: [{ kind: 'addField', entity: fp('entity', 'sales_order_line'), field: { label: 'Contract price', type: 'decimal', scale: 4 }, screens: 'record' }] },
  {
    id: 'C16', title: 'Workflow: first-party sales order Released -> check agreement (trigger on first-party type)',
    patches: [{ kind: 'saveWorkflow', workflow: {
      schemaVersion: 'v6', workflowId: 'order-confirmed-agreement-check',
      trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: fp('entity', 'sales_order'), toStateId: fp('state', 'sales_order_released') },
      bodyDigest: 'b'.repeat(64), grants: { operations: [O('customer_agreement_update')], queries: [fp('query', 'sales_order_get'), Q('customer_agreement_get')] } } }],
  },
  // ---- K: counter selling ----
  { id: 'K1', title: 'Add "Card" to the customer payment method', patches: [{ kind: 'addChoice', enumField: fp('field', 'customer_payment_method'), option: 'Card' }] },
  {
    id: 'K2', title: 'Till session: location, opening float, expected and counted cash, lifecycle',
    patches: [{
      kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Till session', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
          { label: 'Opening float', ...money }, { label: 'Expected cash', ...money }, { label: 'Counted cash', ...money }, { label: 'Over short', ...money }] },
        { kind: 'addLink', entity: TILL, label: 'Location', target: fp('entity', 'location') },
        { kind: 'declareLifecycle', entity: TILL, initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Counted', role: 'attention' }, { label: 'Closed', role: 'success' }],
          transitions: [{ label: 'Count', from: 'Open', to: 'Counted' }, { label: 'Close', from: 'Counted', to: 'Closed' }] },
      ] }],
  },
  { id: 'K3', title: 'Link the first-party customer payment to the till session', patches: [{ kind: 'addLink', entity: fp('entity', 'customer_payment'), label: 'Till session', target: TILL }] },
  { id: 'K4', title: 'Workaround: till reference as text on the customer payment',
    patches: [{ kind: 'addField', entity: fp('entity', 'customer_payment'), field: { label: 'Till', type: 'text' }, screens: 'record' }] },
  { id: 'K5', title: 'Receipt email on the first-party sales order', patches: [{ kind: 'addField', entity: fp('entity', 'sales_order'), field: { label: 'Receipt email', type: 'text' }, screens: 'record' }] },
  {
    id: 'K6', title: 'Receipt template on the first-party sales order (documentKind invoice)',
    patches: [{ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1',
      templateId: `${NS}:template.custom_counter_receipt`, revisionId: `${NS}:revision.custom_counter_receipt_1`, previousRevisionId: null,
      entityId: fp('entity', 'sales_order'), label: 'Counter receipt', documentKind: 'invoice', headerQueryId: fp('query', 'sales_order_get'),
      identityFieldId: fp('field', 'sales_order_number'), currencyFieldId: null,
      format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' },
      layout: [{ kind: 'heading', text: 'Receipt' }], pageNumbers: false }],
  },
  {
    id: 'K7', title: 'Tenant counter ticket (lines) + workflow Paid -> order, reserve, ship, post, invoice, pay (guest code)',
    patches: [
      { kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Counter ticket', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true },
          { label: 'Paid by', type: 'choice', options: ['Cash', 'Card', 'Cheque'] }, { label: 'Tendered', ...money }, { label: 'Change', ...money }] },
        { kind: 'addLink', entity: TICKET, label: 'Till session', target: TILL },
        { kind: 'addLink', entity: TICKET, label: 'Sales order', target: fp('entity', 'sales_order') },
        { kind: 'declareLifecycle', entity: TICKET, initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Paid', role: 'success' }, { label: 'Voided' }],
          transitions: [{ label: 'Take payment', from: 'Open', to: 'Paid' }, { label: 'Void', from: 'Open', to: 'Voided' }] },
        { kind: 'addLineTable', entity: TICKET, label: 'Lines', fields: [
          { label: 'Item SKU', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 4 }, { label: 'Unit price', ...money }] },
      ] },
      { kind: 'saveWorkflow', workflow: {
        schemaVersion: 'v6', workflowId: 'counter-ticket-post',
        trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: TICKET, toStateId: S('counter_ticket_paid') },
        bodyDigest: '9'.repeat(64),
        grants: { operations: fpOps('sales_order_create', 'sales_order_line_create', 'sales_order_release', 'reservation_create', 'reservation_reserve',
          'shipment_create', 'shipment_line_create', 'shipment_post', 'customer_invoice_create', 'customer_invoice_line_create', 'customer_invoice_post',
          'customer_payment_create', 'customer_payment_post'), queries: [Q('counter_ticket_get'), Q('counter_ticket_lines_get')] } } },
    ],
  },
  {
    id: 'K8', title: 'Workflow: payment posted -> add to the till expected cash (first-party trigger)',
    patches: [{ kind: 'saveWorkflow', workflow: {
      schemaVersion: 'v6', workflowId: 'payment-to-till',
      trigger: { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: fp('entity', 'customer_payment') },
      bodyDigest: '8'.repeat(64), grants: { operations: [O('till_session_update')], queries: [fp('query', 'customer_payment_get'), Q('till_session_get')] } } }],
  },
];

export const commerceEdits: Step[] = [
  {
    id: 'CB1', title: 'Blanket line released qty = sum of release quantities (rollup over a reference link)',
    edit: (a: Json) => {
      a.rollups = [...(a.rollups ?? []), { schemaVersion: 'v6', fieldId: F('blanket_order_released_total'), entityId: BLANKET, label: 'Released total', relationId: `${NS}:relation.custom_blanket_release_blanket_order`, operator: 'sum', aggregandFieldId: F('blanket_release_quantity'), maximumLines: 1000, materialize: 'onRead' }];
    },
  },
];
