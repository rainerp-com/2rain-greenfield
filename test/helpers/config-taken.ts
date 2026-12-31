/**
 * SAY-2: orders of a made-up trade (wicks) whose lines hold and take stock, for
 * the statements of `config-blocks-lines.ts`. No code names their types; every
 * part is a change of Customize. They are pressed in `config-taken.proof.ts`.
 */
import {
  CustomizationPatchSchema,
  draftRecordAdditions,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  draftLinkedDocument,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import type { Row } from './company-rule-fixture.js';
import { goodsBillsDesign } from './config-goods-bills.js';
import {
  designOf,
  entity,
  field,
  id,
  lines,
  relation,
  role,
  stages,
  type,
} from './config-made-up.js';

const NOTE = { label: 'Note', type: 'text' };
const OPEN = id('state.custom_wick_waits_open');
const many = { type: 'exactDecimal', precision: 29, scale: 9 };
const common = (owner: string, label: string, target: string, must = true) => ({
  ...{ kind: 'addLink', entity: entity(owner), label },
  ...{ target: id(`entity.${target}`), ...(must ? { required: true } : {}) },
});
/** As it is saved: what takes stock is given its IDs before that. */
const saved = (patch: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(patch));
const member = (owner: string, more: Row): Row => ({
  ...{ kind: 'declareLineStock', schemaVersion: 'v6' },
  ...{ recordType: entity(owner), lines: relation(`${owner}_lines_parent`) },
  item: relation(`${owner}_lines_ware`),
  quantity: field(`${owner}_lines_asked`),
  location: { on: 'header', link: relation(`${owner}_shelf`) },
  ...{ take: { when: 'button' }, costing: 'quantityOnly' },
  ...more,
});
const orders = (label: string, local: string, unit = false) => [
  type(label),
  common(local, 'Shelf', 'location'),
  lines(local, 'Lines', [
    ...[NOTE, { label: 'Asked', ...many, required: true }],
    ...(unit ? [{ label: 'Unit', type: 'text' }] : []),
  ]),
  common(`${local}_lines`, 'Ware', 'item'),
];
const steps = (local: string): Row => ({
  ...stages(
    local,
    ['Draft', 'Open', 'Open'],
    ['Open', 'Closed', 'Close'],
    ['Open', 'Draft', 'Change'],
  ),
  states: ['Draft', 'Open', 'Closed', 'Cancelled'].map((one) => ({
    label: one,
  })),
  transitions: [
    { from: 'Draft', to: 'Open', label: 'Open' },
    { from: 'Open', to: 'Closed', label: 'Close' },
    { from: 'Open', to: 'Draft', label: 'Change' },
    { from: 'Open', to: 'Cancelled', label: 'Cancel', cancels: true },
  ],
});
const holds = (local: string, more: Row = {}): Row => ({
  ...{ kind: 'extendLifecycle', entity: entity(local) },
  ...{ states: [], transitions: [] },
  stock: {
    lines: relation(`${local}_lines_parent`),
    moves: [
      { action: 'Open', does: 'holds' },
      ...['Close', 'Cancel', 'Change'].map((action) => ({
        ...{ action, does: 'releases' },
      })),
    ],
    takeIn: ['Open'],
    ...more,
  },
});
/** A role that also sees wares and places. */
const reads = (label: string, more: readonly string[]): Row => {
  const made = role(label.toLowerCase().replace(' ', '-'), label, more);
  return {
    ...made,
    role: {
      ...made.role,
      applicationPermissions: [
        ...made.role.applicationPermissions,
        ...['item_read', 'location_read'].map((one) => id(`permission.${one}`)),
      ],
    },
  };
};
const works = (label: string, does: readonly string[], sees: boolean): Row =>
  reads(label, [
    ...does.map((one) => `wick_sales_lines_stock_${one}`),
    ...(sees ? ['wick_sales_read'] : []),
  ]);
/** Three ways: `wick_sales` holds when it is opened, and all it holds has to be
 * there; `wick_calls` holds nothing and takes from a place of each line, in the
 * unit it says; `wick_waits` can be ordered for, and waits for goods. */
export function takenDesign(): Row {
  const base = goodsBillsDesign();
  return designOf(
    [
      ...orders('Wick sales', 'wick_sales'),
      steps('wick_sales'),
      member('wick_sales', {}),
      holds('wick_sales'),
      {
        ...{ kind: 'extendLifecycle', entity: entity('wick_sales') },
        ...{ states: [], transitions: [], editableIn: ['Open'] },
      },
      type('Wick calls'),
      {
        ...stages('wick_calls', ['Open', 'Off', 'Call off']),
        transitions: [
          { from: 'Open', to: 'Off', label: 'Call off', cancels: true },
        ],
      },
      lines('wick_calls', 'Lines', [
        NOTE,
        { label: 'Asked', ...many, required: true },
        { label: 'Unit', type: 'text' },
      ]),
      common('wick_calls_lines', 'Ware', 'item'),
      common('wick_calls_lines', 'Shelf', 'location'),
      member('wick_calls', {
        unit: field('wick_calls_lines_unit'),
        location: { on: 'line', link: relation('wick_calls_lines_shelf') },
      }),
      ...orders('Wick waits', 'wick_waits', true),
      steps('wick_waits'),
      // It is changed with a yes, and taken from before that.
      {
        ...{ kind: 'requireApproval', entity: entity('wick_waits') },
        ...{ action: 'Change', requesterMayDecide: true },
      },
      member('wick_waits', {
        ...{ partReturns: true, unit: field('wick_waits_lines_unit') },
        take: { when: 'button', inStates: [OPEN] },
        beforeApproval: { take: [OPEN] },
      }),
      member('wick_waits', {
        unit: field('wick_waits_lines_unit'),
        orderedOn: { recordType: entity('oil_orders'), expected: true },
      }),
      holds('wick_waits', {
        waitsFrom: 'Open',
        beforeApproval: { take: ['Open'], hold: ['Open'] },
      }),
      // Two write slips and two confirm them; one of each may not open the
      // sales they are for.
      ...['Packer', 'Stray packer'].map((one) =>
        works(one, ['draft', 'slip_read'], one === 'Packer'),
      ),
      ...['Carrier', 'Stray carrier'].map((one) =>
        works(
          one,
          ['slip_take', 'slip_read', 'slip_lines_read'],
          one === 'Carrier',
        ),
      ),
    ].map(saved),
    base,
  );
}

/** Deals: they take goods like the others, are billed line by line, and have a
 * button that drafts the credit for what came back. */
export function dealsDesign(): Row {
  const money = {
    ...{ label: 'Amount', type: 'money' },
    currency: { kind: 'stored', fieldLabel: 'Currency' },
  };
  const paper = (
    local: string,
    label: string,
    prefix: string,
    more: readonly unknown[] = [],
  ) =>
    openDocument(
      ...([entity(local), label, entity('wick_buyer'), prefix] as const),
      ...(more as []),
    );
  const base = designOf(
    [
      type('Wick buyer'),
      type('Wick deals', [
        { label: 'Currency', type: 'currency', required: true },
      ]),
      common('wick_deals', 'Shelf', 'location'),
      {
        ...{ kind: 'addLink', entity: entity('wick_deals') },
        ...{ label: 'Customer', target: entity('wick_buyer'), required: true },
      },
      lines('wick_deals', 'Lines', [
        ...[NOTE, { label: 'Asked', ...many, required: true }],
        money,
      ]),
      common('wick_deals_lines', 'Ware', 'item'),
      steps('wick_deals'),
      member('wick_deals', {
        ...{ partReturns: true, costing: 'withCost' },
        take: {
          when: 'button',
          inStates: [id('state.custom_wick_deals_open')],
        },
      }),
      ...paper('deal_bills', 'Deal bills', 'DB'),
      {
        ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
        ...{ label: 'Bill it', source: entity('wick_deals') },
        target: {
          ...{ kind: 'bill', document: entity('deal_bills') },
          counterparty: relation('wick_deals_customer'),
          currency: { fieldId: field('wick_deals_currency') },
          lines: {
            kind: 'relation',
            relation: relation('wick_deals_lines_parent'),
            amount: field('wick_deals_lines_amount'),
            words: {
              into: field('deal_bills_lines_item'),
              own: field('wick_deals_lines_note'),
            },
            lock: 'notIssued',
          },
          earned: { kind: 'pressDay' },
        },
      },
      ...paper('deal_credits', 'Deal credits', 'DC', [
        ...['credit', 'receivable', 'northstar.ledger:role.revenue', false],
        {
          ...{ invoice: entity('deal_bills'), quantity: true },
          lines: entity('deal_bills_lines'),
          from: entity('deal_credits_lines'),
          eachAccount: false,
        },
      ]),
    ].map(saved),
    goodsBillsDesign(true),
  );
  const drafted = draftRecordAdditions(base, entity('wick_deals'), {
    returnCredit: true,
  } as never) as unknown as Row;
  // Three who may press it: one of them may not open the bills, one makes no
  // credit by hand.
  const clerk = (label: string, more: readonly string[]) =>
    role(label.toLowerCase().replace(' ', '-'), label, [
      ...['wick_deals_deal_credits_generate', 'wick_deals_read'],
      ...more,
    ]);
  const bills = ['deal_bills_read', 'deal_bills_lines_read'];
  return designOf(
    [
      ...((drafted.patches as unknown[] | undefined) ?? [drafted]),
      clerk('Clerk', [
        ...bills,
        'deal_credits_create',
        'deal_credits_lines_create',
      ]),
      clerk('Billless clerk', ['deal_credits_create']),
      clerk('Handless clerk', bills),
    ].map(saved),
    base,
  );
}

/** What is short is ordered from the list of wares, into orders of its own.
 * `asks`: they need a value that the list does not put in. */
export function listDesign(asks = false): Row {
  const base = goodsBillsDesign();
  const drafted = draftLinkedDocument(
    base,
    id('entity.location'),
    'Wick buys',
    'exactDecimal',
    {
      ...{ linesLabel: 'Lines', valueLabel: 'Asked', stock: 'supply' },
      headerReference: { target: id('entity.party'), label: 'From' },
      reference: { target: id('entity.item'), label: 'Ware' },
      columns: [
        { label: 'Unit', format: 'shortCode' },
        { label: 'Unit price', format: 'exactDecimal' },
      ],
    },
  ) as unknown as { patches: Row[] };
  const lines_ = ['wick_buys_read', 'wick_buys_lines_read'];
  return designOf(
    [
      ...drafted.patches,
      {
        ...{ kind: 'declareBuyingOrders', entity: entity('wick_buys') },
        ...{ ordering: 'fromList', supplier: relation('wick_buys_from') },
        price: field('wick_buys_lines_unit_price'),
      },
      ...(asks
        ? [
            {
              ...{ kind: 'addField', entity: entity('wick_buys') },
              field: { label: 'Asked by', type: 'text', required: true },
            },
          ]
        : []),
      reads('Buyer', [
        ...lines_,
        ...['wick_buys_create', 'wick_buys_lines_create'],
      ]),
      reads('Lineless buyer', [...lines_, 'wick_buys_create']),
    ].map(saved),
    base,
  );
}
