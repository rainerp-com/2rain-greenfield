import {
  entity,
  field,
  pricedDocument,
  relation,
} from './line-pricing-fixture.js';

/**
 * POSTED-FREEZE-1: the Customize changes that open each route by which a
 * value of an issued document could change after issue. Everything is an
 * owner-built record type; the names are examples only.
 *
 * - Priced invoice: its lines get their own stages. "Deliver" carries the
 *   line Amount as a move argument (a typed value), "Note" carries the line
 *   Item (a value nothing bills). Each argument is declared by an approval
 *   that is then taken off, so the move is an ordinary one that carries it.
 * - Priced bill: edits of its lines need an approval while the bill is Open.
 * - Charge note: a third receivable document whose line Amount is set by a
 *   calculation from Quantity x Unit price; its lines' "Recount" move
 *   carries the Quantity.
 * - Job: a header with a stored total of its lines' Hours, whose own edits
 *   and whose lines' edits need an approval while it is In progress (F1).
 */
const lines = (kind: string) => entity(`${kind}_lines`);
const lineField = (kind: string, name: string) =>
  field(`${kind}_lines_${name}`);

/** A third open-item document type, the invoice's shape under another name. */
export const chargeNote = () =>
  JSON.parse(
    JSON.stringify(pricedDocument('priced_invoice'))
      .replaceAll('priced_invoice', 'charge_note')
      .replaceAll('Priced invoice', 'Charge note')
      .replaceAll('"PI"', '"CN"'),
  ) as unknown[];

const argumentMove = (kind: string, action: string, fieldIds: string[]) => [
  {
    kind: 'requireApproval',
    entity: lines(kind),
    action,
    argumentFields: fieldIds,
  },
  { kind: 'requireApproval', entity: lines(kind), action, required: false },
];

export const invoiceLineStages = () => [
  {
    kind: 'declareLifecycle',
    entity: lines('priced_invoice'),
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Delivered' }, { label: 'Noted' }],
    transitions: [
      { label: 'Deliver', from: 'Planned', to: 'Delivered' },
      { label: 'Note', from: 'Planned', to: 'Noted' },
    ],
  },
  ...argumentMove('priced_invoice', 'Deliver', [
    lineField('priced_invoice', 'amount'),
  ]),
  ...argumentMove('priced_invoice', 'Note', [
    lineField('priced_invoice', 'item'),
  ]),
];

export const billLineApproval = () => [
  {
    kind: 'requireApproval',
    entity: lines('priced_bill'),
    changes: true,
    whileIn: ['Open'],
    requesterMayDecide: true,
  },
];

export const CHARGE_BLOCK = {
  logicBlockId: 'charge-note-line-amount',
  label: 'Charge line amount',
  description: 'The amount of a charge line is its quantity at its price.',
  inputs: [
    { key: 'quantity', label: 'Quantity (thousandths)', type: 'integer' },
    { key: 'price', label: 'Unit price (cents)', type: 'integer' },
  ],
  // POSTING-RULES-2 (POSTED-FREEZE-1 review M-b): a second output nothing
  // bills, so a revised calculation's kept amount is seen beside it.
  outputs: [
    { key: 'amount', label: 'Amount (cents)', type: 'integer' },
    { key: 'handling', label: 'Handling (cents)', type: 'integer' },
  ],
  body: 'const amount = Math.round(input.quantity * input.price / 1000); return { amount, handling: Math.round(amount / 10) };',
  examples: [
    {
      label: 'Two at 10.00',
      input: { quantity: 2000, price: 1000 },
      output: { amount: 2000, handling: 200 },
    },
  ],
  uses: [
    {
      entityId: lines('charge_note'),
      inputs: [
        {
          port: 'quantity',
          fieldId: lineField('charge_note', 'quantity'),
          decimals: 3,
        },
        {
          port: 'price',
          fieldId: lineField('charge_note', 'unit_price'),
          decimals: 2,
        },
      ],
      sets: [
        {
          port: 'amount',
          fieldId: lineField('charge_note', 'amount'),
          when: 'always',
          decimals: 2,
        },
        {
          port: 'handling',
          fieldId: lineField('charge_note', 'handling'),
          when: 'always',
          decimals: 2,
        },
      ],
      guards: [],
    },
  ],
};

export const chargeLineStages = () => [
  {
    kind: 'addField',
    entity: lines('charge_note'),
    field: { label: 'Handling', type: 'decimal', scale: 2 },
  },
  {
    kind: 'declareLifecycle',
    entity: lines('charge_note'),
    initial: 'Planned',
    states: [
      { label: 'Planned' },
      { label: 'Recounted' },
      { label: 'Renamed' },
    ],
    transitions: [
      { label: 'Recount', from: 'Planned', to: 'Recounted' },
      { label: 'Rename', from: 'Planned', to: 'Renamed' },
    ],
  },
  ...argumentMove('charge_note', 'Recount', [
    lineField('charge_note', 'quantity'),
  ]),
  ...argumentMove('charge_note', 'Rename', [lineField('charge_note', 'item')]),
];

/**
 * Review M1: the charge calculation's next version, approved after a note
 * was issued (a handling charge doubles every amount).
 */
export const CHARGE_BLOCK_REVISED = {
  ...CHARGE_BLOCK,
  label: 'Charge line amount with handling',
  body: 'const amount = Math.round(input.quantity * input.price * 2 / 1000); return { amount, handling: Math.round(amount / 10) };',
  examples: [
    {
      label: 'Two at 10.00, doubled',
      input: { quantity: 2000, price: 1000 },
      output: { amount: 4000, handling: 400 },
    },
  ],
};

const ledgerRole = (name: string) => 'northstar.ledger:role.' + name;

/**
 * Review R1: an invoice whose lines choose their account (the platform adds
 * the line's "Posting role") and are recognized over time (it adds
 * "Recognize from" and "Recognize until"), the invoice's shape otherwise.
 */
export const serviceInvoice = () => {
  const patches = JSON.parse(
    JSON.stringify(pricedDocument('priced_invoice'))
      .replaceAll('priced_invoice', 'service_invoice')
      .replaceAll('Priced invoice', 'Service invoice')
      .replaceAll('"PI"', '"SI"'),
  ) as Record<string, unknown>[];
  const posting = patches.find(
    (patch) => patch.kind === 'declareOpenItemPosting',
  )!;
  posting.allowedRoleIds = [ledgerRole('other_income'), ledgerRole('revenue')];
  posting.defaultRoleId = ledgerRole('revenue');
  posting.lineChoosesAccount = true;
  posting.recognizeOverTime = 'endDate';
  return patches;
};

/** Its lines' stages: "Retype" carries the role, "Extend" the end date. */
export const serviceLineStages = () => [
  {
    kind: 'declareLifecycle',
    entity: lines('service_invoice'),
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Retyped' }, { label: 'Extended' }],
    transitions: [
      { label: 'Retype', from: 'Planned', to: 'Retyped' },
      { label: 'Extend', from: 'Planned', to: 'Extended' },
    ],
  },
  ...argumentMove('service_invoice', 'Retype', [
    lineField('service_invoice', 'posting_role'),
  ]),
  ...argumentMove('service_invoice', 'Extend', [
    lineField('service_invoice', 'recognize_until'),
  ]),
];

export const JOB = entity('freeze_job');
export const job = () => [
  {
    kind: 'addRecordType',
    label: 'Freeze job',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Hours done', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'addLineTable',
    entity: JOB,
    label: 'Lines',
    fields: [
      { label: 'Task', type: 'text' },
      { label: 'Hours', type: 'decimal', scale: 2, required: true },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: JOB,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'In progress' }],
    transitions: [{ label: 'Start', from: 'Draft', to: 'In progress' }],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: JOB,
    value: {
      kind: 'total',
      label: 'Sum of Hours (Lines)',
      relationId: relation('freeze_job_lines_parent'),
      operator: 'sum',
      aggregandFieldId: lineField('freeze_job', 'hours'),
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: JOB,
    value: {
      kind: 'derived',
      fieldId: field('freeze_job_hours_done'),
      expression: { kind: 'value', label: 'Sum of Hours (Lines)' },
    },
  },
  {
    kind: 'requireApproval',
    entity: JOB,
    changes: true,
    whileIn: ['In progress'],
    requesterMayDecide: true,
  },
  {
    kind: 'requireApproval',
    entity: lines('freeze_job'),
    changes: true,
    whileIn: ['In progress'],
    requesterMayDecide: true,
  },
];

/**
 * Ruling 3: a receivable document whose billed Amount is a stored total of
 * its Pieces (a line table that is not the item's lines), with stages on
 * the pieces. The compiler refuses it (a stored value never totals lines of
 * an open item's document).
 */
export const pieceNote = () => {
  const patches = JSON.parse(
    JSON.stringify(pricedDocument('priced_invoice'))
      .replaceAll('priced_invoice', 'piece_note')
      .replaceAll('Priced invoice', 'Piece note')
      .replaceAll('"PI"', '"PN"'),
  ) as Record<string, unknown>[];
  const header = patches[0] as { fields: unknown[] };
  header.fields.push({
    label: 'Amount',
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
  });
  const item = patches.find((patch) => patch.kind === 'declareOpenItem')!;
  delete item.lines;
  item.amountField = field('piece_note_amount');
  const pieces = entity('piece_note_pieces');
  return [
    ...patches,
    {
      kind: 'addLineTable',
      entity: entity('piece_note'),
      label: 'Pieces',
      fields: [
        { label: 'Piece', type: 'text' },
        {
          label: 'Value',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
          required: true,
        },
      ],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity('piece_note'),
      value: {
        kind: 'total',
        label: 'Sum of Value (Pieces)',
        relationId: relation('piece_note_pieces_parent'),
        operator: 'sum',
        aggregandFieldId: field('piece_note_pieces_value'),
      },
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity('piece_note'),
      value: {
        kind: 'derived',
        fieldId: field('piece_note_amount'),
        expression: { kind: 'value', label: 'Sum of Value (Pieces)' },
      },
    },
    {
      kind: 'declareLifecycle',
      entity: pieces,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Revalued' }],
      transitions: [{ label: 'Revalue', from: 'Planned', to: 'Revalued' }],
    },
  ];
};
