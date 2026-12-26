/**
 * PROOF-3: one company that repairs, hires out and builds, in one application:
 * the jobs, hires and sections of PROOF-2 beside each other, with what its
 * scenarios left untried. Drafts only, by the functions of Customize's forms;
 * no database. Every word and figure is a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  draftSettlement,
  lineBillingKey,
  lineBillingTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { deriveGenerationIds } from '../../packages/customization/src/document-generation.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { BILL as JOB_BILL, JOB, RATE } from './proof-jobs.js';
import {
  CHECK,
  HIRE,
  PUMP,
  RULE_STEPS,
  STOCK_STEPS,
  required,
  rule,
} from './proof-hire-stock.js';
import { N, ZONE, entity, field, relation, type Json } from './proof-names.js';
import { FEE_STEPS } from './proof2-hire-money-steps.js';
import { LATER_STEPS } from './proof2-hire-stock-steps.js';
import {
  BILL,
  CONTRACT_STEPS,
  SECTION,
  SECTION_TASK,
} from './proof2-make-contract.js';
import {
  COST,
  ordered,
  STOCK_JOB_STEPS,
  TAXED,
  taxed,
  withTax,
} from './proof2-repair-stock-steps.js';
import { opening } from './returned-unit-setup.js';
import {
  link,
  recordType,
  role,
  set,
  STEPS,
  type Step,
} from './three-in-one-setup.js';
import { shopWithPlan, type Shop } from './work-plan-shop.js';

export { BILL, COST, SECTION, SECTION_TASK, TAXED };
export const ESTIMATE = 'custom_estimates';
export const SALE = 'custom_sales_orders';
export const READY = 'custom_ready_sections';
export const KIT = `${READY}_kit`;
export const KIND = 'custom_kinds';
export const REPORT = 'custom_reports';
export const DECISION = 'custom_decisions';
export const STATION = 'custom_station';
export const TASK = 'custom_shop_task';
export const OTHER_INCOME = 'northstar.ledger:role.other_income';
export const REVENUE = 'northstar.ledger:role.revenue';
const V = 'v6';
const named = { label: 'Name', type: 'text', required: true };
const number = (label: string, scale: number, more: Json = {}) => ({
  label,
  type: 'decimal',
  scale,
  ...more,
});
const addField = (type: string, one: Json) => ({
  kind: 'addField',
  entity: entity(type),
  field: one,
});
const f = (name: string): Json => ({ kind: 'field', fieldId: field(name) });
const lit = (value: string): Json => ({ kind: 'decimalLiteral', value });
const math = (operator: string, left: Json, right: Json): Json => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const derived = (type: string, name: string, expression: Json) => ({
  kind: 'addDerivedValue',
  schemaVersion: V,
  entity: entity(type),
  value: { kind: 'derived', fieldId: field(`${type}_${name}`), expression },
});

/** An amount is worked out only in a currency that cannot change. */
const keepsCurrency = (type: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: V,
  entity: entity(type),
  value: { kind: 'createOnly', fieldId: field(`${type}_currency`) },
});

/** (a) An estimate a person accepts or refuses; a yes makes the job. */
const estimates: readonly Step[] = [
  {
    name: 'Estimates',
    draft: () =>
      set([
        recordType('Estimates', [
          named,
          { label: 'Currency', type: 'currency', required: true },
          { label: 'Reason', type: 'text' },
        ]),
        link(entity(ESTIMATE), 'Customer', entity('party')),
        {
          kind: 'declareLifecycle',
          entity: entity(ESTIMATE),
          initial: 'Draft',
          states: [
            { label: 'Draft' },
            { label: 'Accepted', role: 'success' },
            { label: 'Refused', role: 'blocked' },
          ],
          transitions: [
            { label: 'Accept', from: 'Draft', to: 'Accepted' },
            { label: 'Refuse', from: 'Draft', to: 'Refused' },
          ],
        },
      ]),
  },
];
/** (b) What an owner writes on a customer, and asks when a sale opens. */
const customers: Step = {
  name: 'A customer can have ended, and may only hire',
  draft: () =>
    set(
      ['No longer active', 'Hires only'].map((label) =>
        addField('party', { label, type: 'yesNo' }),
      ),
    ),
};
export const SALE_BOXES = ['on_hold', 'no_longer_active', 'hires_only'];
/** One rule with one sentence: a rule goes live alone, and each time takes as
 * long as the whole company. */
export const NO_SALE =
  'This customer is on hold, is no longer active, or may only hire.';
const saleRule = rule('sale_customer', SALE, ['action_open'], 'name', NO_SALE, {
  schemaVersion: V,
  kind: 'all',
  terms: [
    required(field(`${SALE}_name`)),
    ...SALE_BOXES.map((box) => ({
      schemaVersion: V,
      kind: 'comparison',
      operator: 'equal',
      left: {
        schemaVersion: V,
        kind: 'path',
        relationIds: [relation(`${SALE}_customer`)],
        fieldId: field(`custom_party_${box}`),
      },
      right: {
        schemaVersion: V,
        kind: 'literal',
        scalar: { kind: 'boolean', value: false },
      },
    })),
  ],
});

/** (c) A ready-made section, and a section that starts from one. */
export const SECTION_KIT = `${SECTION}_kit`;
const inCurrency = (label: string): Json => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
/** No amount is copied from a ready-made kit ("Fill cannot write a money ...
 * field"), so a section has prices of its own that a person types. */
const kitTable = (type: string, prices: readonly Json[] = []) => [
  {
    kind: 'addLineTable',
    entity: entity(type),
    label: 'Kit',
    fields: [
      { label: 'What', type: 'text', required: true },
      number('Quantity', 2, { required: true }),
      ...prices,
    ],
  },
  link(entity(`${type}_kit`), 'Product', entity('item')),
];
/** The first table of a record type is its lines. */
const OF_READY = { tasks: `${READY}_lines`, kit: KIT } as const;
const fill = (
  sourceLink: string,
  table: 'tasks' | 'kit',
  columns: readonly (readonly [name: string, scaled: boolean])[],
  links: readonly string[] = [],
) => ({
  kind: 'declareLineFill',
  schemaVersion: V,
  recordType: entity(SECTION),
  lines: relation(`${SECTION}_${table}_parent`),
  sourceLink: relation(`${SECTION}_${sourceLink}`),
  sourceLines: relation(`${OF_READY[table]}_parent`),
  quantity: field(`${SECTION}_how_many`),
  map: [
    ...columns.map(([name, scaled]) => ({
      from: field(`${OF_READY[table]}_${name}`),
      to: field(`${SECTION}_${table}_${name}`),
      scaled,
    })),
    ...links.map((name) => ({
      from: relation(`${OF_READY[table]}_${name}`),
      to: relation(`${SECTION}_${table}_${name}`),
      scaled: false,
    })),
  ],
  states: [`${N}state.${SECTION}_new`],
});
const starts = (name: string): Step => ({
  name: `A section starts with the ${name.replaceAll('_', ' ')} of the ready-made one`,
  draft: () => ({
    kind: 'declareStartingValue',
    entity: entity(SECTION),
    fieldId: field(`${SECTION}_${name}`),
    from: `${relation(`${SECTION}_ready_made`)} ${field(`${READY}_${name}`)}`,
  }),
});
const HEADER = [
  number('Crew', 0),
  number('Days', 0),
  { label: 'Machine', type: 'text' },
  number('Outside cost', 2),
];
const ready: readonly Step[] = [
  {
    name: 'Ready-made sections',
    draft: () =>
      set([
        recordType('Ready sections', [named, ...HEADER]),
        {
          kind: 'addLineTable',
          entity: entity(READY),
          label: 'Tasks',
          fields: [
            { label: 'Task', type: 'text', required: true },
            number('Planned', 2),
          ],
        },
        ...kitTable(READY),
      ]),
  },
  {
    name: 'A section is made from a ready-made one',
    draft: () =>
      set([
        ...HEADER.map((one) => addField(SECTION, one)),
        addField(SECTION, number('How many', 0)),
        link(entity(SECTION), 'Ready made', entity(READY), false),
        link(entity(SECTION), 'Kit of', entity(READY), false),
        link(entity(SECTION), 'Location', entity('location'), false),
        ...kitTable(SECTION, ['Price', 'Charge'].map(inCurrency)),
      ]),
  },
  ...['crew', 'days', 'machine', 'outside_cost'].map(starts),
  {
    name: 'Its tasks come from the ready-made one',
    draft: () =>
      fill('ready_made', 'tasks', [
        ['line_number', false],
        ['task', false],
        ['planned', true],
      ]),
  },
  {
    name: 'Its kit comes from the ready-made one',
    draft: () =>
      fill(
        'kit_of',
        'kit',
        [
          ['line_number', false],
          ['what', false],
          ['quantity', true],
        ],
        ['product'],
      ),
  },
  {
    name: 'A section makes a job that needs its kit',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: V,
      label: 'Make job',
      source: entity(SECTION),
      target: {
        kind: 'create',
        entity: entity(JOB),
        backLink: relation(`${JOB}_section`),
        header: [
          { from: field(`${SECTION}_name`), to: field(`${JOB}_name`) },
          { from: field(`${SECTION}_currency`), to: field(`${JOB}_currency`) },
          {
            from: relation(`${SECTION}_customer`),
            to: relation(`${JOB}_customer`),
          },
          {
            from: relation(`${SECTION}_location`),
            to: relation(`${JOB}_location`),
          },
        ],
        lines: {
          from: relation(`${SECTION_KIT}_parent`),
          to: relation(`${JOB}_lines_parent`),
          map: [
            ...(
              [
                ['what', 'description'],
                ['quantity', 'needed'],
                ['price', 'price'],
                ['charge', 'charge'],
              ] as const
            ).map(([from, to]) => ({
              from: field(`${SECTION_KIT}_${from}`),
              to: field(`${JOB}_lines_${to}`),
            })),
            {
              from: relation(`${SECTION_KIT}_product`),
              to: relation(`${JOB}_lines_product`),
            },
          ],
        },
        repeat: 'once',
      },
    }),
  },
];
const jobOfSection: Step = {
  name: 'A job says which section it is for',
  draft: () => link(entity(JOB), 'Section', entity(SECTION), false),
};

/** (d) The plan: tasks of the shop on a station. */
const SHOP: Shop = {
  work: 'Shop task',
  resource: 'Station',
  stages: {
    quoted: 'Quote',
    agreed: 'Ordered',
    started: 'In progress',
    done: 'Finished',
    none: 'Cancelled',
  },
};
/** The plan's own surface, as its form made it; read by the plan's page. */
export const drawn: { revision?: ReturnType<typeof shopWithPlan>['revision'] } =
  {};
const plan: readonly Step[] = [
  {
    name: 'The plan of the shop',
    draft: (authored) => {
      const made = shopWithPlan(authored, SHOP, { clock: true });
      drawn.revision = made.revision;
      return set(
        made.chain.flatMap((one) =>
          (one as unknown as Json).kind === 'changeSet'
            ? ((one as unknown as Json).patches as Json[])
            : [one],
        ),
      );
    },
  },
  {
    name: 'A finished task is opened again',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(TASK),
      states: [],
      transitions: [
        { label: 'Open again', from: 'Finished', to: 'In progress' },
      ],
    }),
  },
];

/** (e) People clock on a task of a job, beside the clock of the job itself. */
export const JOB_TASK = 'custom_job_tasks';
const taskClock: Step = {
  name: 'People clock in on a task of a job',
  draft: (authored) =>
    timeEntriesChange(authored as never, { entityId: entity(JOB_TASK) }),
};
/** (c) An extra is asked only with a price. */
export const NO_PRICE = 'Give the extra a price before the customer is asked.';
const askPrice = rule(
  'ask_price',
  SECTION,
  ['action_ask', 'action_ask_again', 'action_back_to_waiting'],
  'price',
  NO_PRICE,
  {
    schemaVersion: V,
    kind: 'comparison',
    operator: 'greaterThan',
    left: {
      schemaVersion: V,
      kind: 'field',
      fieldId: field(`${SECTION}_price`),
      select: 'value',
    },
    right: {
      schemaVersion: V,
      kind: 'literal',
      scalar: {
        kind: 'decimal',
        value: '0',
        precision: 38,
        scale: 2,
        currency: null,
        unit: null,
      },
    },
  },
);

/** (f) What an agreed hire leads to, and where it is signed. */
export const PAPER = `${N}template.custom_hire_paper`;
export const paper = (
  type: string,
  label: string,
  fields: readonly (readonly [label: string, fieldId: string])[],
  table?: Json,
) => ({
  kind: 'addDocumentTemplateRevision',
  schemaVersion: 'northstar.document-template-revision/v1',
  templateId: `${N}template.${type}_paper`,
  revisionId: `${N}revision.${type}_paper_1`,
  previousRevisionId: null,
  entityId: entity(type),
  label,
  documentKind: 'quote',
  headerQueryId: `${N}query.${type}_get`,
  identityFieldId: field(`${type}_name`),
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
    { kind: 'heading', text: label },
    ...fields.map(([one, fieldId]) => ({
      kind: 'field',
      label: one,
      fieldId,
    })),
    ...(table ? [table] : []),
  ],
  pageNumbers: true,
});
/** Who reads or signs is a contact named by a link made for it. */
const contact = (type: string, label: string) => ({
  ...link(entity(type), label, entity('party'), false),
  recipientScope: 'tenantShared',
});
const agreed: readonly Step[] = [
  opening({
    from: HIRE,
    action: 'Agree',
    opens: CHECK,
    copies: { Name: 'Name' },
  }),
  {
    name: 'The customer signs the hire',
    draft: () =>
      set([
        contact(HIRE, 'Signer'),
        paper(HIRE, 'Hire contract', [['Hire', field(`${HIRE}_name`)]]),
        {
          kind: 'addDocumentField',
          schemaVersion: 'northstar.document-field/v1',
          type: 'signature',
          entityId: entity(HIRE),
          fieldId: field(`${HIRE}_customer_signature`),
          label: 'Customer signature',
          source: {
            kind: 'template',
            templateId: `${N}template.${HIRE}_paper`,
          },
          consent: {
            consentId: `${N}consent.${HIRE}`,
            revision: 1,
            locale: 'en-CA',
            title: 'Hire consent',
            text: 'By typing my name and pressing Sign I agree to the attached document.',
          },
          order: 'sequential',
          signers: [
            {
              position: 1,
              roleId: `${N}signer.${HIRE}_customer`,
              label: 'Customer',
              party: {
                kind: 'contact',
                relationId: relation(`${HIRE}_signer`),
              },
              capacityLabel: 'Customer',
            },
          ],
          completion: { kind: 'none' },
        },
      ]),
  },
];
/** (g) A technician reports, the office decides who pays. */
const breakdown: readonly Step[] = [
  {
    name: 'Kinds of pumps',
    draft: () =>
      set([
        recordType('Kinds', [named]),
        link(entity(PUMP), 'Kind', entity(KIND), false),
      ]),
  },
  {
    name: 'A report of a technician, and what the office decides on it',
    draft: () =>
      set([
        recordType('Reports', [
          named,
          { label: 'Rent', type: 'text' },
          { label: 'What happened', type: 'text' },
        ]),
        link(entity(REPORT), 'Hire', entity(HIRE)),
        recordType('Decisions', [named, { label: 'Rent', type: 'text' }]),
        link(entity(DECISION), 'Report', entity(REPORT)),
      ]),
  },
  {
    name: 'A decision starts as the report says',
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(DECISION),
      fieldId: field(`${DECISION}_rent`),
      from: `${relation(`${DECISION}_report`)} ${field(`${REPORT}_rent`)}`,
    }),
  },
];
/** (h) A check asks for photos. */
export const PHOTOS = field(`custom_${CHECK}_photos`);
const photos: Step = {
  name: 'A check has photos',
  draft: () =>
    set(
      documentFieldMembers(entity(CHECK), 'Photos', {
        maxCount: 2,
        accepted: 'images',
      }),
    ),
};
/** A published photo is what the rule asks for. Its patch is taken by the
 * service; the form of a rule lists no photo field. */
export const NO_PHOTO = 'Take the photos before the check is in order.';
const asksPhotos: Step = {
  name: 'Rule: a check needs its photos',
  draft: (authored) => {
    const made = rule(
      'check_photos',
      CHECK,
      ['action_in_order'],
      'note',
      NO_PHOTO,
      required(PHOTOS),
    ).draft(authored) as { rule: Json };
    return { ...made, rule: { ...made.rule, fieldAnchors: [PHOTOS] } };
  },
};
/** (i) Other costs by quantity and price. */
const costs: Step = {
  name: 'Another cost is so many times a price',
  draft: () =>
    set([
      {
        kind: 'addLineTable',
        entity: entity(JOB),
        label: 'Other costs',
        fields: [
          { label: 'Cost', type: 'text', required: true },
          number('Paid', 2, { required: true }),
          number('Quantity', 2),
          ...['Price each', 'Sold at'].map((label) => ({
            label,
            type: 'money',
            currency: { kind: 'stored', fieldId: field(`${JOB}_currency`) },
          })),
        ],
      },
      keepsCurrency(JOB),
      derived(
        COST,
        'sold_at',
        math('multiply', f(`${COST}_quantity`), f(`${COST}_price_each`)),
      ),
    ]),
};
/** Two amounts stand on such a cost; the owner picks the one worked out. */
const billsCosts: Step = {
  name: 'Other costs are billed onto the job invoice',
  draft: (authored) => {
    const offers = lineBillingTargets(authored).filter(
      (one) =>
        one.source === entity(JOB) &&
        one.document === entity(JOB_BILL) &&
        one.amount === field(`${COST}_sold_at`) &&
        !one.share,
    );
    assert.equal(offers.length, 1, 'one way to bill another cost');
    const { member } = draftLineBilling(
      offers,
      lineBillingKey(offers[0]!),
      'Bill costs',
    );
    // Its IDs are given beside the first button's, as Save gives them.
    const taken = new Set(
      (authored.operations as { operationId: string }[]).map(
        ({ operationId }) => operationId,
      ),
    );
    return {
      ...member,
      ids: deriveGenerationIds(member as never, (id) => taken.has(id)),
    };
  },
};
/** A line of the taxed bill: its full price less a percent. */
const lessTen: Step = {
  name: 'A line less a percent',
  draft: () => {
    const line = `${TAXED}_lines`;
    return set([
      addField(line, {
        label: 'Full price',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      }),
      addField(line, number('Percent off', 2)),
      derived(
        line,
        'amount',
        math(
          'divide',
          math(
            'multiply',
            f(`${line}_full_price`),
            math('subtract', lit('100'), f(`${line}_percent_off`)),
          ),
          lit('100'),
        ),
      ),
    ]);
  },
};
const lined = (type: string, label: string, prefix: string, posts: Json) => {
  const patches = openDocument(
    entity(type),
    label,
    entity('party'),
    prefix,
  ) as unknown as Json[];
  return set([...patches.slice(0, -1), { ...patches.at(-1), ...posts }]);
};
/** The bill of the sections has an income account of its own. A bill whose
 * lines choose between two is not offered for shares (`proof3-refusals`). */
const sectionBill = (step: Step): Step =>
  step.name === 'Bills'
    ? {
        name: step.name,
        draft: () =>
          lined(BILL, 'Bill', 'B', {
            defaultRoleId: OTHER_INCOME,
            allowedRoleIds: [OTHER_INCOME],
          }),
      }
    : step;
/** Another bill, whose lines choose one of two income accounts, and the only
 * credit note its form offers: against one account. */
export const MIXED = 'custom_mixed_bill';
export const MIXED_CREDIT = 'custom_mixed_credits';
export const mixed: readonly Step[] = [
  {
    name: 'A bill of two accounts',
    draft: () =>
      lined(MIXED, 'Mixed bill', 'MB', {
        allowedRoleIds: [OTHER_INCOME, REVENUE],
        lineChoosesAccount: true,
      }),
  },
  {
    name: 'A credit of it, against one account',
    draft: (authored) => {
      const made = draftSettlement(authored, 'Mixed credits', {
        target: entity(MIXED),
        applicationLabel: 'Mixed credit uses',
        prefix: 'MC',
        creditRole: REVENUE,
      });
      assert.ok(made, 'the credit is not offered');
      return made;
    },
  },
];
const readBill: Step = {
  name: 'A bill on paper',
  draft: () =>
    set([
      contact(BILL, 'Reader'),
      paper(
        BILL,
        'Bill',
        [
          ['Bill', field(`${BILL}_name`)],
          ['Total', field(`${BILL}_total`)],
        ],
        {
          kind: 'table',
          label: 'Lines',
          queryId: `${N}query.${BILL}_lines_list`,
          parentRelationId: relation(`${BILL}_lines_parent`),
          currencyFieldId: null,
          columns: [
            { fieldId: field(`${BILL}_lines_item`), label: 'Item' },
            { fieldId: field(`${BILL}_lines_amount`), label: 'Amount' },
          ],
        },
      ),
    ]),
};

/** (a) The two roles, by the words and IDs the role screen offers. */
const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `${N}permission.${type}_${one}`);
const SHARED = ['legal_entity', 'party', 'item', 'location'].flatMap((one) =>
  may(one, 'read'),
);
export const OFFICE = {
  name: 'Office',
  permissions: [
    ...SHARED,
    ...may(ESTIMATE, 'read', 'create', 'update', 'action_accept'),
    ...may(ESTIMATE, 'action_refuse'),
    ...may(JOB, 'read', 'create', 'update', 'action_open', 'action_complete'),
    ...may(`${JOB}_lines`, 'read', 'create', 'update'),
    ...may(JOB, 'time_entries'),
    ...may(RATE, 'read'),
  ],
} as const;
export const TECHNICIAN = {
  name: 'Technician',
  permissions: [
    ...SHARED,
    ...may(ESTIMATE, 'read'),
    ...may(JOB, 'read', 'clock', 'time_entries', 'action_complete'),
    ...may(`${JOB}_lines`, 'read'),
  ],
} as const;

/**
 * An application holds 4 MiB of design, a change 100 members, and each change
 * is approved in one to two minutes here: what these days do not use is left
 * out, so that the company goes live in three changes.
 */
const NOT_NEEDED =
  /paper|What was agreed stays|What a project comes to|[Ww]ork order|^Payments$|^Deposits held|^Credit notes|^A filled-in credit|^The bill of another shop|says why it was closed|^The dates of a hire|^Down time|^The rent can stop|^The price rule|^Delivered |^Collected |^A collection job|^An invoice says|^Collect charges|^Repairs$|^Rule: |^Damaged opens/u;
const needed = (steps: readonly Step[]) =>
  steps.filter(({ name }) => !/ waits: /u.test(name) && !NOT_NEEDED.test(name));
/** Without the lists nobody writes in here. */
const without = (step: Step, table: string): Step => ({
  name: step.name,
  draft: (authored) => {
    const { patches } = step.draft(authored) as { patches: Json[] };
    return set(patches.filter(({ label }) => label !== table));
  },
});
const ownCosts = (step: Step) =>
  step.name === 'A job has a list of other costs'
    ? costs
    : step.name === 'Other costs are billed onto the same invoice'
      ? billsCosts
      : step.name === 'Tasks and a checklist'
        ? without(step, 'Checklist')
        : step;
const rest = RULE_STEPS.slice(STOCK_STEPS.length);
const onHold = rest.find(({ name }) => name === 'A customer can be on hold')!;
export const COMPANY_STEPS: readonly Step[] = [
  ...needed(STOCK_JOB_STEPS).map(ownCosts),
  ordered,
  {
    name: 'Correct time',
    draft: () => ({ kind: 'declareTimeCorrections', entity: entity(JOB) }),
  },
  // Small ones first, so that two changes of at most 100 members hold all.
  ...estimates,
  onHold,
  customers,
  taskClock,
  taxed,
  lessTen,
  withTax,
  ...STEPS.slice(4, 5),
  ...needed(LATER_STEPS.filter((step) => !FEE_STEPS.includes(step))),
  ...needed(rest.filter((step) => step !== onHold)),
  ...needed(CONTRACT_STEPS)
    .map(sectionBill)
    .map((step) =>
      step.name === 'Projects' ? without(step, 'On paper') : step,
    ),
  jobOfSection,
  ...ready,
  ...plan,
  ...agreed,
  ...breakdown,
  photos,
  readBill,
  ...mixed,
  saleRule,
];
/** Saved by the service and not made live: each would take as long again. */
export const SAVED_ONLY: readonly Step[] = [
  askPrice,
  asksPhotos,
  role(OFFICE),
  role(TECHNICIAN),
];
