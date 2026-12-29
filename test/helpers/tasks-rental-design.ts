/**
 * TASKS-RENTAL: the company of the ten rental tasks (FORTY-TASKS.md), as its
 * owner sets it up from blank. Drafts only, by the functions of Customize's
 * own forms; no database. Machines, hires and yard places are the text's own
 * words and a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import { PREPARED_DRAFTS_SOURCE } from '../../packages/canonical-model/src/prepared-source.js';
import { slotPauseMember } from '../../packages/customization/src/booking-slot-pause.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import {
  draftBookedRecord,
  draftLinkedStep,
  draftPriceRule,
  draftSettlement,
  linkedStepTargets,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import {
  dimensionChoices,
  measureChoices,
} from '../../apps/web/src/customize-report.js';
import { mayChange } from './link-later-change.js';
import { ZONE, entity, field, relation, type Json } from './proof-names.js';
import { readyList } from './source-lists.js';
import {
  link,
  recordType,
  role,
  set,
  type Step,
} from './three-in-one-setup.js';

const N = 'northstar.app:';
export const HIRE = 'custom_hires';
export const MACHINE = 'custom_machines';
export const INVOICE = 'custom_hire_invoice';
/** The yard's own invoice, so that hire income is a list of its own. */
export const YARD_INVOICE = 'custom_yard_invoice';
export const BILL = 'custom_supplier_bills';
export const BILL_PAYMENT = 'custom_supplier_payments';
export const PAYMENT = 'custom_customer_payments';
export const HELD = 'custom_deposits_held';
export const REFUND = 'custom_money_given_back';
export const JOB = 'custom_delivery_jobs';
export const YARD = 'custom_yard_places';
export const INVOICE_STATE = `${N}derived_state_field.machine.${INVOICE}`;
export const SLOT = `${N}slot.${HIRE}_machines`;
export const YARD_PDF = `${N}template.custom_yard_invoice_pdf`;
export const RENT = 'Hire price';
export const FEE = 'Hire fee';
export const YARD_RENT = 'Yard rent';
export const EQUIPMENT = 'northstar.ledger:role.fixed_asset';
export const EXPENSE = 'northstar.ledger:role.expense';

const drafted = <T>(value: T | null, what: string): T => {
  assert.ok(value, `${what}: the form refused these choices`);
  return value;
};

/** Task 5: a bill whose lines choose between a cost and equipment. */
const bills: readonly Step[] = [
  {
    name: 'Supplier bills',
    draft: () => {
      const made = openDocument(
        entity(BILL),
        'Supplier bills',
        entity('party'),
        'SB',
        'debit',
        'payable',
      ) as unknown as Json[];
      return set([
        ...made.slice(0, -1),
        {
          ...made.at(-1),
          allowedRoleIds: [EXPENSE, EQUIPMENT],
          lineChoosesAccount: true,
        },
      ]);
    },
  },
  {
    name: 'Supplier payments',
    draft: (authored) =>
      drafted(
        draftSettlement(authored, 'Supplier payments', {
          target: entity(BILL),
          applicationLabel: 'Bills paid',
          prefix: 'SP',
        }),
        'Supplier payments',
      ),
  },
];

/** Task 6: the machines, the hire with its stages, approval and contract. */
const hires: readonly Step[] = [
  {
    name: 'Machines and hires',
    draft: (authored) =>
      draftBookedRecord(
        authored,
        {
          label: 'Hires',
          customer: { target: entity('party'), label: 'Customer' },
          booked: { newLabel: 'Machines' },
          stages: true,
          approval: {},
          // What was agreed, typed by the desk and printed on the contract.
          amounts: ['Agreed price'],
          contract: {
            title: 'Hire contract',
            text: 'We hire out the machine named here at the prices named here.',
            fields: [
              'Name',
              'Starts at',
              'Ends at',
              'Agreed price',
              'Currency',
            ],
            number: null,
            signsAs: 'Customer',
            consentTitle: 'Hire contract consent',
            consentText: 'I agree to the terms of this hire contract.',
            slotName: 'Customer signature',
            action: 'Contract',
          },
          exchange: true,
          corrections: true,
        },
        1,
      ),
  },
  {
    name: 'A machine that is down is written on the hire',
    draft: () => slotPauseMember(SLOT, true),
  },
  {
    name: 'The customer of a hire may be changed later',
    draft: () => mayChange(HIRE, ['customer']),
  },
];
const priced = (
  type: string,
  name: string,
  more: Partial<PriceRuleChoice> & Pick<PriceRuleChoice, 'unit' | 'schedule'>,
): Step => ({
  name,
  draft: (authored) =>
    draftPriceRule(authored, {
      record: entity(type),
      name,
      currency: 'CAD',
      customer: relation(`${type}_customer`),
      currencyField: field(`${type}_currency`),
      start: field(`${type}_starts_at`),
      end: field(`${type}_ends_at`),
      zone: ZONE,
      invoice: { target: entity(INVOICE) },
      ...more,
    }),
});
const prices: readonly Step[] = [
  priced(HIRE, RENT, {
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule: 'days28Reached',
    slot: SLOT,
    early: 'actualEnd',
    invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
  }),
  // 30.00 once for each hire, on the first bill of its rent (FEE-AT-28-1).
  priced(HIRE, FEE, {
    unit: 'atStart',
    schedule: 'withTime',
    slot: SLOT,
    early: 'actualEnd',
  }),
];

/** Tasks 10 and 14: money of a customer, held against a hire and given back. */
const moneyOut = (
  label: string,
  applicationLabel: string,
  prefix: string,
  heldFor?: string,
): Step => ({
  name: label,
  draft: (authored) => {
    const made = draftCustomerCreditRefund(authored, label, {
      credit: entity(PAYMENT),
      applicationLabel,
      prefix,
      ...(heldFor && { heldFor }),
    });
    assert.equal(made.status, 'drafted', JSON.stringify(made));
    return (made as { change: unknown }).change;
  },
});
const money: readonly Step[] = [
  {
    name: 'Customer payments',
    draft: (authored) =>
      drafted(
        draftSettlement(authored, 'Customer payments', {
          target: entity(INVOICE),
          applicationLabel: 'Payment uses',
          prefix: 'CP',
        }),
        'Customer payments',
      ),
  },
  moneyOut('Deposits held', 'Deposit uses', 'DH', entity(HIRE)),
  moneyOut('Money given back', 'Refund uses', 'RF'),
];

/** Task 18: the driver's job hands the machine of its hire over. */
const deliveries: readonly Step[] = [
  {
    name: 'Delivery jobs',
    draft: () =>
      set([
        recordType('Delivery jobs', [
          { label: 'Name', type: 'text', required: true },
        ]),
        link(entity(JOB), 'Hire', entity(HIRE)),
        {
          kind: 'declareLifecycle',
          entity: entity(JOB),
          initial: 'To do',
          states: [
            { label: 'To do' },
            { label: 'Done', role: 'success' },
            { label: 'Cancelled', role: 'blocked' },
          ],
          transitions: [
            { label: 'Delivered', from: 'To do', to: 'Done' },
            {
              label: 'Call off',
              from: 'To do',
              to: 'Cancelled',
              cancels: true,
            },
          ],
        },
      ]),
  },
  {
    name: 'Delivered hands the machine over',
    draft: (authored) =>
      draftLinkedStep(linkedStepTargets(authored), {
        kind: 'addLinkedStep',
        entity: entity(JOB),
        action: 'Delivered',
        link: relation(`${JOB}_hire`),
        operation: `${N}operation.${HIRE}_machines_start`,
      }),
  },
];

/** Task 31: a place in the yard at a fixed amount each month. */
const yard: readonly Step[] = [
  {
    name: 'Yard places',
    draft: () =>
      set([
        recordType('Yard places', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(entity(YARD), 'Customer', entity('party')),
        ...['Starts at', 'Ends at'].map((label) => ({
          kind: 'addDateTimeField',
          schemaVersion: 'northstar.date-time-field/v1',
          target: { kind: 'tenantRecordType', recordTypeId: entity(YARD) },
          fieldId: field(`${YARD}_${label.toLowerCase().replace(' ', '_')}`),
          label,
          required: true,
          zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        })),
      ]),
  },
  priced(YARD, YARD_RENT, {
    unit: 'eachMonth',
    schedule: 'month',
    prepared: true,
    invoice: { newLabel: 'Yard invoice', prefix: 'YI' },
  }),
];
const email: readonly Step[] = [
  {
    name: 'A customer has an email address',
    draft: () => ({
      kind: 'addField',
      entity: entity('party'),
      field: { label: 'Email', type: 'text' },
    }),
  },
  {
    name: 'A yard invoice on paper',
    draft: () => ({
      kind: 'addDocumentTemplateRevision',
      schemaVersion: 'northstar.document-template-revision/v1',
      templateId: YARD_PDF,
      revisionId: `${N}revision.custom_yard_invoice_pdf_1`,
      previousRevisionId: null,
      entityId: entity(YARD_INVOICE),
      label: 'Invoice PDF',
      documentKind: 'invoice',
      headerQueryId: `${N}query.${YARD_INVOICE}_get`,
      identityFieldId: field(`${YARD_INVOICE}_number`),
      currencyFieldId: null,
      format: {
        locale: 'en-CA',
        timeZone: ZONE,
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
      },
      layout: [
        { kind: 'heading', text: 'Invoice' },
        {
          kind: 'field',
          label: 'Total',
          fieldId: field(`${YARD_INVOICE}_total`),
        },
      ],
      pageNumbers: true,
    }),
  },
  {
    name: 'A yard invoice goes by email',
    draft: () => ({
      kind: 'declareDocumentEmail',
      entity: entity(YARD_INVOICE),
      template: YARD_PDF,
      customer: relation(`${YARD_INVOICE}_customer`),
      address: field('custom_party_email'),
      subject: 'Invoice {number}',
      words:
        'Hello {customer},\n\nInvoice {number} is attached. The total is {total}.',
    }),
  },
];

/**
 * Task 37: the desk types the machine on the draft invoice, and Nora's report
 * adds the invoices of a month up by it, with bars: what is paid and what is
 * still owed. A figure opens the invoices behind it.
 */
export const REPORT = 'Hire income by machine';
const PAID = `${N}measure.custom_hire_paid`;
const sum = (measureId: string, label: string, name: string) => ({
  kind: 'inline',
  measureId,
  label,
  operator: { kind: 'sum', fieldId: field(`${INVOICE}_${name}`) },
});
const reportOn = (definition: unknown, filters: readonly Json[] = []) => {
  const target = reportTargets(definition as never).find(
    (one) => one.source.entityId === entity(INVOICE),
  );
  assert.ok(target, 'no report is offered on the hire invoices');
  return draftReport(target, REPORT, {
    dimensions: [{ kind: 'direct', fieldId: field(`${INVOICE}_machine`) }],
    filters: [
      { kind: 'dateRange', fieldId: field(`${INVOICE}_document_date`) },
      ...filters,
    ],
    measures: [
      sum(PAID, 'Paid', 'applied'),
      sum(`${N}measure.custom_hire_owed`, 'Still owed', 'balance'),
    ],
    outputs: [
      { kind: 'table' },
      { kind: 'chart', shape: 'bars', measureId: PAID },
    ],
  } as never);
};
/** The same report over the issued invoices only, as its form offers it. */
export const stateReport = (definition: unknown) =>
  reportOn(definition, [{ kind: 'membership', fieldId: INVOICE_STATE }]);
/** The same income by the machine that was booked, which nobody types: bars of
 * what was billed, and a figure opens its invoices (REPORT-OPENS-1). */
export const BOOKED_REPORT = 'Hire income by booked machine';
export const billedBy = (name: string, group: string): Step => ({
  name,
  draft: (authored) => {
    const target = reportTargets(catalogDefinition(authored)).find(
      (one) => one.source.entityId === entity(INVOICE),
    );
    assert.ok(target, 'no report is offered on the hire invoices');
    const pick = <T extends { label: string }>(
      all: readonly T[],
      label: string,
    ) =>
      drafted(
        all.find((one) => one.label === label) ?? null,
        `${label}, of ${all.map((one) => one.label).join(', ')}`,
      );
    const total = pick(measureChoices(target), 'Sum Total').value;
    return draftReport(target, name, {
      dimensions: [pick(dimensionChoices(target, ''), group).value],
      filters: [
        { kind: 'dateRange', fieldId: field(`${INVOICE}_document_date`) },
      ],
      measures: [total],
      outputs: [
        { kind: 'table' },
        {
          kind: 'chart',
          shape: 'bars',
          measureId: (total as { measureId: string }).measureId,
        },
      ],
    } as never);
  },
});
const earned: readonly Step[] = [
  {
    name: 'An invoice says which machine it is for',
    draft: () => ({
      kind: 'addField',
      entity: entity(INVOICE),
      field: { label: 'Machine', type: 'text' },
    }),
  },
  { name: REPORT, draft: (authored) => reportOn(catalogDefinition(authored)) },
  billedBy(
    BOOKED_REPORT,
    'Raised from Hires › Machines (booked) (linked record)',
  ),
];

/** Task 31: what was prepared by itself waits in a list the company adds: its
 * own “Ready to check”, over every invoice type it prepares. */
export const READY = 'Ready to check';
const ready: readonly Step[] = [
  { name: READY, draft: readyList(PREPARED_DRAFTS_SOURCE) },
];

export const RENTAL_STEPS: readonly Step[] = [
  ...bills,
  ...hires,
  ...prices,
  ...money,
  ...deliveries,
  ...yard,
  ...email,
  ...earned,
  ...ready,
];

/** Theo runs the hire desk: he quotes, books, bills and takes money. He does
 * not approve, buy, set a price or read the books. */
const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `${N}permission.${type}_${one}`);
const document = (type: string) =>
  may(type, 'read', 'create', 'update', 'action_issue', 'action_void');
export const DESK = {
  name: 'Hire desk',
  /** He is shown customers and suppliers (ROLE-CHOICES-1), makes the papers of
   * what he reads whole (ROLE-PDF-1) and sends them (ROLE-SEND-1). */
  ticks: ['customers', 'makePapers', 'sendPapers'],
  permissions: [
    ...may('legal_entity', 'read'),
    ...may('party', 'read', 'create'),
    ...may(MACHINE, 'read', 'availability'),
    ...may(HIRE, 'read', 'create', 'update', 'bookings', 'action_revise'),
    ...may(HIRE, 'action_approve', 'action_contract', 'action_close'),
    ...may(HIRE, 'action_cancel_quote', 'action_cancel_contract'),
    ...may(HIRE, 'action_change_the_contract', 'machines_exchange'),
    ...may(HIRE, 'hire_price_billing_quote', 'hire_fee_billing_quote'),
    ...may(HIRE, 'billing_generate', 'booking_steward'),
    ...document(INVOICE),
    ...may(`${INVOICE}_lines`, 'read', 'create', 'update'),
    ...document(YARD_INVOICE),
    ...may(`${YARD_INVOICE}_lines`, 'read', 'create', 'update'),
    ...document(PAYMENT),
    ...document(HELD),
    ...document(REFUND),
    ...['payment', 'deposit', 'refund'].flatMap((uses) =>
      may(`custom_${uses}_uses`, 'read', 'create', 'update', 'archive'),
    ),
    ...may(JOB, 'read', 'create', 'action_delivered', 'action_call_off'),
    ...may(YARD, 'read', 'create', 'yard_rent_billing_quote'),
    ...may(YARD, 'billing_generate'),
  ],
} as const;
/** Taken by the form of a role, as Nora makes it. */
export const DESK_ROLE: Step = role(DESK);
