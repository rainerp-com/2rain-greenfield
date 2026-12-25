/**
 * SEND-MAIL-1: a Bill with an Issue, a Quote without one and their customer,
 * as Customize changes (test cases only), and how each is sent by email.
 * Free of the database world, so unit tests and the drafting cases read it.
 */
const NS = 'northstar.app';
const id = (kind: string, name: string) => `${NS}:${kind}.${name}`;
export const EMAIL = {
  client: id('entity', 'custom_client'),
  address: id('field', 'custom_client_email'),
  quote: id('entity', 'custom_quote'),
  quoteClient: id('relation', 'custom_quote_client'),
  quoteTemplate: id('template', 'custom_quote_pdf'),
  quoteFinal: id('operation', 'custom_quote_action_offer'),
  quoteState: (name: string) => id('state', 'custom_quote_' + name),
} as const;

export const pdfLayout = (
  entityLocal: string,
  template: string,
  label: string,
  documentKind: 'quote' | 'invoice',
  fields: readonly { readonly fieldId: string; readonly label: string }[],
  identity: string,
  table: Readonly<Record<string, unknown>> | null = null,
) => ({
  kind: 'addDocumentTemplateRevision',
  schemaVersion: 'northstar.document-template-revision/v1',
  templateId: id('template', template),
  revisionId: id('revision', template + '_1'),
  previousRevisionId: null,
  entityId: id('entity', entityLocal),
  label,
  documentKind,
  headerQueryId: id('query', entityLocal + '_get'),
  identityFieldId: id('field', identity),
  currencyFieldId: null,
  format: {
    locale: 'en-CA',
    timeZone: 'America/Edmonton',
    currency: 'CAD',
    dateStyle: 'medium',
    numberGrouping: true,
    pageSize: 'LETTER',
  },
  layout: [
    { kind: 'heading', text: label },
    ...fields.map((field) => ({ kind: 'field', ...field })),
    ...(table ? [table] : []),
  ],
  pageNumbers: true,
});

/** A client with an address, and a quote with stages and a PDF. */
export const quoteTypes = () => [
  {
    kind: 'addRecordType',
    label: 'Client',
    companyOwnership: 'tenantShared',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Email', type: 'text' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Quote',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Notes', type: 'text' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: EMAIL.quote,
    label: 'Lines',
    fields: [
      { label: 'Item', type: 'text' },
      { label: 'Price', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'addLink',
    entity: EMAIL.quote,
    label: 'Client',
    target: EMAIL.client,
    required: true,
  },
  {
    kind: 'declareLifecycle',
    entity: EMAIL.quote,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Offered' }, { label: 'Accepted' }],
    transitions: [
      { label: 'Offer', from: 'Draft', to: 'Offered' },
      { label: 'Accept', from: 'Offered', to: 'Accepted' },
    ],
  },
  // Its lines can still change once it is offered.
  {
    kind: 'extendLifecycle',
    entity: EMAIL.quote,
    states: [],
    transitions: [],
    editableIn: ['Draft', 'Offered'],
  },
  pdfLayout(
    'custom_quote',
    'custom_quote_pdf',
    'Quote PDF',
    'quote',
    [{ fieldId: id('field', 'custom_quote_notes'), label: 'Notes' }],
    'custom_quote_name',
    {
      kind: 'table',
      label: 'Lines',
      queryId: id('query', 'custom_quote_lines_list'),
      parentRelationId: id('relation', 'custom_quote_lines_parent'),
      currencyFieldId: null,
      columns: [
        { fieldId: id('field', 'custom_quote_lines_item'), label: 'Item' },
        { fieldId: id('field', 'custom_quote_lines_price'), label: 'Price' },
      ],
    },
  ),
];

export const quoteEmail = (over: Readonly<Record<string, unknown>> = {}) => ({
  kind: 'declareDocumentEmail',
  entity: EMAIL.quote,
  template: EMAIL.quoteTemplate,
  customer: EMAIL.quoteClient,
  address: EMAIL.address,
  finalAction: EMAIL.quoteFinal,
  stages: [EMAIL.quoteState('offered')],
  subject: 'Quote {number}',
  words: 'Hello {customer},\n\nYour quote {number} is attached.',
  ...over,
});
