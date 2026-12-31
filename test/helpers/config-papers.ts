/**
 * SAY-1: papers and goods of a made-up trade (lantern oil), for the statements
 * of the engines of papers and stock. No code names their types; every part is a
 * change of Customize. They are pressed with `config-papers-world.ts`.
 */
import {
  applicationDocument,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import type { Row } from './company-rule-fixture.js';
import {
  check,
  compare,
  designOf,
  entity,
  field,
  fixed,
  id,
  lines,
  link,
  own,
  relation,
  role,
  stages,
  type,
} from './config-made-up.js';

export const kindOfAccount = (name: string) => `northstar.ledger:role.${name}`;
/** Bills with lines, money with an amount, and the uses of it: what the office
 * buys (oil), and what it sells (wicks). `wick_bank` goes straight to the bank. */
export const oilPapers = (): readonly unknown[] => [
  type('Oil seller'),
  ...openDocument(
    entity('oil_bills'),
    'Oil bills',
    entity('oil_seller'),
    'OB',
    'debit',
    'payable',
  ),
  ...openDocument(
    entity('oil_paid'),
    'Oil paid',
    entity('oil_seller'),
    'OP',
    'credit',
    'payable',
  ),
  ...applicationDocument(
    entity('oil_uses'),
    'Oil uses',
    entity('oil_paid'),
    entity('oil_bills'),
    'Payment',
    'Bill',
  ),
];
export const wickPapers = (): readonly unknown[] => [
  type('Wick buyer'),
  ...openDocument(
    entity('wick_bills'),
    'Wick bills',
    entity('wick_buyer'),
    'WB',
  ),
  ...openDocument(
    entity('wick_money'),
    'Wick money',
    entity('wick_buyer'),
    'WM',
    'credit',
  ),
  ...openDocument(
    entity('wick_bank'),
    'Wick bank',
    entity('wick_buyer'),
    'WK',
    'credit',
    'receivable',
    undefined,
    true,
  ),
  ...applicationDocument(
    entity('wick_uses'),
    'Wick uses',
    entity('wick_money'),
    entity('wick_bills'),
    'Receipt',
    'Invoice',
  ),
];
/** Credits that take back lines of these papers, and their uses on them. */
const creditOf = (
  paper: string,
  local: string,
  party: string,
  prefix: string,
  direction: 'receivable' | 'payable',
) => {
  const label = (one: string) =>
    (one.charAt(0).toUpperCase() + one.slice(1)).replaceAll('_', ' ');
  const sells = direction === 'receivable';
  return [
    ...openDocument(
      entity(local),
      label(local),
      entity(party),
      prefix,
      'credit',
      direction,
      kindOfAccount(sells ? 'revenue' : 'expense'),
      false,
      {
        invoice: entity(paper),
        lines: entity(`${paper}_lines`),
        from: entity(`${local}_lines`),
        quantity: sells,
        eachAccount: !sells,
      },
    ),
    ...applicationDocument(
      entity(`${local}_uses`),
      label(`${local}_uses`),
      entity(local),
      entity(paper),
      'Credit',
      sells ? 'Invoice' : 'Bill',
    ),
  ];
};
export const oilCredits = () =>
  creditOf('oil_bills', 'oil_credits', 'oil_seller', 'OC', 'payable');
export const wickCredits = () =>
  creditOf('wick_bills', 'wick_credits', 'wick_buyer', 'WC', 'receivable');
export const jobCredits = () =>
  creditOf('job_bills', 'job_credits', 'wick_buyer', 'JC', 'receivable');
/** Each line says its kind, its account, or both. */
export const LINE_KINDS: Readonly<Record<string, readonly string[]>> = {
  oil_bills: ['expense', 'fixed_asset'],
  wick_bills: ['revenue', 'other_income'],
};
export const eachLineSays = (papers: readonly unknown[]): readonly unknown[] =>
  papers.map((one) => {
    const patch = one as Row;
    const [, kinds] =
      Object.entries(LINE_KINDS).find(
        ([type]) => patch.entity === entity(type),
      ) ?? [];
    return patch.kind === 'declareOpenItemPosting' && kinds
      ? {
          ...patch,
          allowedRoleIds: kinds.map(kindOfAccount),
          ...{ lineChoosesAccount: true, lineAccounts: true },
        }
      : patch;
  });
export const papersDesign = (
  papers: readonly unknown[],
  more: readonly unknown[] = [],
): Row => designOf([...papers, ...more]);

/** SAY-1: jobs and calls whose lines are billed, each on papers of its own: a
 * job by the day its line was done, a call by what the line says it was. */
const MONEY = {
  ...{ label: 'Amount', type: 'money' },
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const papersFor = (label: string, prefix: string) => {
  const local = label.toLowerCase().replace(' ', '_');
  return openDocument(entity(local), label, entity('wick_buyer'), prefix).map(
    (one) => {
      const patch = one as Row;
      return patch.kind === 'addLineTable'
        ? {
            ...patch,
            // What each line is has to be said there.
            fields: (patch.fields as Row[]).map((field) =>
              field.label === 'Item' ? { ...field, required: true } : field,
            ),
          }
        : patch;
    },
  );
};
/** `sure`: whom a job is for, and in which money, has to be said. */
export const wickJobs = (sure = false): readonly unknown[] => [
  type('Wick buyer'),
  ...papersFor('Job bills', 'JB'),
  ...papersFor('Call bills', 'CB'),
  type('Wick jobs', [
    { label: 'Currency', type: 'currency', required: sure },
    { label: 'Their number', type: 'text' },
  ]),
  link('wick_jobs', 'Customer', 'wick_buyer', sure),
  stages(
    'wick_jobs',
    ['Open', 'Done', 'Finish'],
    ['Done', 'Open', 'Take back'],
    ['Done', 'Closed', 'Close'],
  ),
  lines('wick_jobs', 'Lines', [
    { label: 'Part', type: 'text' },
    MONEY,
    { label: 'Done on', type: 'date' },
  ]),
  bills('wick_jobs', 'job_bills', {
    gate: { states: ['open', 'done'].map((one) => stage('wick_jobs', one)) },
    lines: {
      copy: [
        {
          from: field('wick_jobs_lines_part'),
          to: field('job_bills_lines_item'),
        },
      ],
      lock: 'notIssued',
    },
    earned: { kind: 'field', fieldId: field('wick_jobs_lines_done_on') },
    fence: [field('wick_jobs_their_number')],
    holdStates: ['open', 'done', 'closed'].map((one) =>
      stage('wick_jobs', one),
    ),
  }),
  type('Wick calls', [{ label: 'Currency', type: 'currency', required: sure }]),
  link('wick_calls', 'Customer', 'wick_buyer', sure),
  {
    ...stages('wick_calls', ['Open', 'Off', 'Call off']),
    transitions: [
      { from: 'Open', to: 'Off', label: 'Call off', cancels: true },
    ],
  },
  lines('wick_calls', 'Lines', [{ label: 'Part', type: 'text' }, MONEY]),
  bills('wick_calls', 'call_bills', {
    lines: {
      words: {
        into: field('call_bills_lines_item'),
        own: field('wick_calls_lines_part'),
      },
      lock: 'notOnInvoice',
    },
    earned: { kind: 'pressDay' },
  }),
];
const stage = (owner: string, one: string) =>
  id(`state.custom_${owner}_${one}`);
const bills = (
  source: string,
  paper: string,
  { gate, lines: more, ...rest }: Row,
): Row => ({
  ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
  ...{ label: 'Bill it', source: entity(source), ...(gate ? { gate } : {}) },
  target: {
    kind: 'bill',
    document: entity(paper),
    counterparty: relation(`${source}_customer`),
    currency: { fieldId: field(`${source}_currency`) },
    lines: {
      kind: 'relation',
      relation: relation(`${source}_lines_parent`),
      amount: field(`${source}_lines_amount`),
      ...(more as Row),
    },
    ...rest,
  },
});

/** SAY-1: goods of a made-up trade that come in, on a record of their own with
 * its lines; `priced`: each line has its cost, and its lot or serial number. */
export const wickGoods = (priced: boolean): readonly unknown[] => [
  type('Wick orders'),
  type(
    'Wick arrivals',
    priced ? [{ label: 'Currency', type: 'currency', required: true }] : [],
  ),
  link('wick_arrivals', 'Order', 'wick_orders', true),
  {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity('wick_arrivals') },
    fieldId: field('wick_arrivals_received_at'),
    label: 'Received at',
    required: true,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
  },
  lines('wick_arrivals', 'Lines', [
    {
      ...{ label: 'Arrived', type: 'exactDecimal', required: true },
      ...{ precision: 29, scale: 9 },
    },
    { label: 'Unit', type: 'text', required: true },
    ...(priced
      ? [
          { label: 'Lot', type: 'text' },
          {
            ...{ label: 'Unit cost', type: 'exactDecimal', required: true },
            ...{ precision: 24, scale: 4 },
          },
        ]
      : []),
  ]),
  ...['item', 'location'].map((one) => ({
    kind: 'addLink',
    entity: entity('wick_arrivals_lines'),
    label: one === 'item' ? 'Ware' : 'Shelf',
    target: id(`entity.${one}`),
    required: true,
  })),
  {
    kind: 'declareLifecycle',
    entity: entity('wick_arrivals'),
    initial: 'Draft',
    states: ['Draft', 'Ready', 'Received'].map((label) => ({ label })),
    transitions: [{ label: 'Mark ready', from: 'Draft', to: 'Ready' }],
    receiveStock: {
      lines: relation('wick_arrivals_lines_parent'),
      effectiveAt: field('wick_arrivals_received_at'),
      quantity: field('wick_arrivals_lines_arrived'),
      unit: field('wick_arrivals_lines_unit'),
      item: relation('wick_arrivals_lines_ware'),
      location: relation('wick_arrivals_lines_shelf'),
      costObject: relation('wick_arrivals_order'),
      ...(priced
        ? {
            trackingNumber: field('wick_arrivals_lines_lot'),
            unitCost: field('wick_arrivals_lines_unit_cost'),
            currency: field('wick_arrivals_currency'),
          }
        : {}),
    },
  },
];

/** SAY-1-CURE: the reader's designs. The button of the jobs is there in other
 * stages, and holds what it billed in these; `more`: what else it says. */
export const jobsWith = (
  gate: readonly string[],
  hold?: readonly string[],
  more: Row = {},
): readonly unknown[] =>
  wickJobs(true).map((one) => {
    const patch = one as Row;
    return patch.kind === 'declareDocumentGeneration' &&
      patch.source === entity('wick_jobs')
      ? {
          ...patch,
          gate: { states: gate.map((at) => stage('wick_jobs', at)) },
          target: {
            ...(patch.target as Row),
            holdStates: hold?.map((at) => stage('wick_jobs', at)),
            ...more,
          },
        }
      : patch;
  });
/** Jobs whose lines say what they are by the name of the wick they choose. */
export const namedJobs = (sure: boolean): readonly unknown[] => [
  type('Wick kinds', [{ label: 'Short name', type: 'text', required: sure }]),
  ...jobsWith(['open', 'done'], ['open', 'done', 'closed']).flatMap((one) => {
    const patch = one as Row;
    if (
      patch.kind !== 'declareDocumentGeneration' ||
      patch.source !== entity('wick_jobs')
    )
      return [patch];
    const goal = patch.target as Row;
    const lines = Object.fromEntries(
      Object.entries(goal.lines as Row).filter(([key]) => key !== 'copy'),
    );
    return [
      link('wick_jobs_lines', 'Kind', 'wick_kinds'),
      {
        ...patch,
        target: {
          ...goal,
          lines: {
            ...lines,
            words: {
              into: field('job_bills_lines_item'),
              link: {
                relation: relation('wick_jobs_lines_kind'),
                name: field('wick_kinds_short_name'),
              },
            },
          },
        },
      },
    ];
  }),
];
/** A check of the company's own, that an amount is below nothing, or is not. */
export const signOf = (
  owner: string,
  box: string,
  operator: 'lessThan' | 'greaterThanOrEqual',
) =>
  check(
    owner,
    operator === 'lessThan' ? 'below_nothing' : 'nothing_or_more',
    compare(
      own(`${owner}_${box}`),
      operator,
      fixed({
        ...{ kind: 'decimal', value: '0', precision: 18, scale: 2 },
        ...{ currency: null, unit: null },
      }),
    ),
  );
/** A role with these whole rights, and nothing else but to see its company. */
export const withRightsOnly = (
  roleKey: string,
  label: string,
  rights: readonly string[],
) => {
  const one = role(roleKey, label, []);
  return {
    ...one,
    role: {
      ...one.role,
      applicationPermissions: [
        ...one.role.applicationPermissions,
        ...rights.filter(
          (right) => !one.role.applicationPermissions.includes(right),
        ),
      ],
    },
  };
};
/** The words by which the check, and the world, call whoever has a role. */
export const withRole = (label: string) => `somebody with the role “${label}”`;
