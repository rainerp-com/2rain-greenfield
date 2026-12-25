/**
 * PROOF-2, SCENARIOS-REPAIR.md: the records of a workshop without its stock:
 * machines with their meters and services, estimates that become jobs, tasks
 * of people, and prices worked out from a cost. Every change is one a
 * Customize form sends; nothing here is known to the program (rule 17).
 */
import { type Json, N, entity, field, relation } from './proof-names.js';
import { rule } from './proof-hire-stock-steps.js';
import { opening } from './returned-unit-setup.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const KIND = 'custom_machine_types';
export const MACHINE = 'custom_machines';
export const READING = 'custom_readings';
export const SERVICE = 'custom_services';
export const ESTIMATE = 'custom_estimates';
export const JOB = 'custom_jobs';
export const VISIT = 'custom_visits';
export const TASK = 'custom_tasks';
export const PRICED = 'custom_priced_jobs';
const V = 'v6';
const named = { label: 'Name', type: 'text', required: true };
const text = (label: string) => ({ label, type: 'text' });
const day = (label: string) => ({ label, type: 'date' });
const number = (label: string, scale: number) => ({
  label,
  type: 'decimal',
  scale,
});
const f = (fieldId: string): Json => ({
  kind: 'field',
  fieldId: field(fieldId),
});
const lit = (value: string): Json => ({ kind: 'decimalLiteral', value });
const math = (operator: string, left: Json, right: Json): Json => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const round = (operand: Json, scale: number): Json => ({
  kind: 'round',
  operand,
  scale,
  rounding: 'halfAwayFromZero',
});
const when = (
  operator: string,
  left: Json,
  right: Json,
  then: Json,
  otherwise: Json,
): Json => ({
  kind: 'conditional',
  when: { kind: 'compare', operator, left, right },
  then,
  else: otherwise,
});
const above = (line: string, fieldId: string): Json => ({
  kind: 'path',
  relationIds: [relation(`${line}_parent`)],
  fieldId: field(fieldId),
});
const derived = (
  type: string,
  fieldId: string,
  expression: Json,
  absent: Readonly<Record<string, string>> = {},
): Json => ({
  kind: 'addDerivedValue',
  schemaVersion: V,
  entity: entity(type),
  value: {
    kind: 'derived',
    fieldId: field(fieldId),
    expression,
    ...(Object.keys(absent).length && {
      absentAs: Object.entries(absent).map(([one, value]) => ({
        fieldId: field(one),
        value,
      })),
    }),
  },
});
const lifecycle = (
  type: string,
  states: readonly (readonly [string, string?])[],
  moves: readonly (readonly [string, string, string, true?])[],
): Json => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: states[0]![0],
  states: states.map(([label, role]) => ({ label, ...(role && { role }) })),
  transitions: moves.map(([label, from, to, cancels]) => ({
    label,
    from,
    to,
    ...(cancels && { cancels }),
  })),
});
const given = (operand: Json): Json => ({
  schemaVersion: V,
  kind: 'required',
  operand: { schemaVersion: V, ...operand },
});
const own = (fieldId: string) => ({
  kind: 'field',
  fieldId: field(fieldId),
  select: 'value',
});
const any = (...terms: Json[]): Json => ({
  schemaVersion: V,
  kind: 'any',
  terms,
});
/** A field of the one record this one links to. */
const to = (linkId: string, fieldId: string): Json => ({
  kind: 'path',
  relationIds: [relation(linkId)],
  fieldId: field(fieldId),
});
const compare = (operator: string, left: Json, right: Json): Json => ({
  schemaVersion: V,
  kind: 'comparison',
  operator,
  left: { schemaVersion: V, ...left },
  right: { schemaVersion: V, ...right },
});

const machines: Step = {
  name: 'Machines, known by one of five things',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity('party'),
        field: number('Account number', 0),
      },
      recordType('Machine types', [named, number('Every hours', 0)]),
      // The program makes the first field the name every record needs.
      recordType('Machines', [
        text('Number'),
        { ...text('Serial'), unique: 'company' },
        text('Second serial'),
        text('Plate'),
        text('Make and model'),
        { label: 'One of ours', type: 'yesNo' },
        number('Owner number', 0),
        number('Own hours', 0),
        number('Service hours', 0),
        number('Type hours', 0),
        day('Last service'),
        number('Hours at last service', 0),
      ]),
      link(entity(MACHINE), 'Customer', entity('party'), false),
      link(entity(MACHINE), 'Kind', entity(KIND), false),
      recordType('Readings', [
        named,
        day('Read on'),
        number('Hours', 1),
        text('Reason'),
      ]),
      link(entity(READING), 'Machine', entity(MACHINE)),
      recordType('Services', [
        named,
        day('Done on'),
        number('Hours', 1),
        text('Reason'),
      ]),
      link(entity(SERVICE), 'Machine', entity(MACHINE)),
      lifecycle(
        SERVICE,
        [['Open'], ['Done', 'success']],
        [
          ['Finish', 'Open', 'Done'],
          ['Reopen', 'Done', 'Open'],
        ],
      ),
    ]),
};
/** S40: a machine's own figure, else its type's. */
const interval: Step = {
  name: 'The closest interval counts',
  draft: () =>
    set([
      derived(
        MACHINE,
        `${MACHINE}_type_hours`,
        {
          kind: 'path',
          relationIds: [relation(`${MACHINE}_kind`)],
          fieldId: field(`${KIND}_every_hours`),
        },
        {},
      ),
      derived(
        MACHINE,
        `${MACHINE}_service_hours`,
        when(
          'greaterThan',
          f(`${MACHINE}_own_hours`),
          lit('0'),
          f(`${MACHINE}_own_hours`),
          f(`${MACHINE}_type_hours`),
        ),
        { [`${MACHINE}_own_hours`]: '0', [`${MACHINE}_type_hours`]: '0' },
      ),
    ]),
};
const reading = (type: string, dayField: string): Json => ({
  kind: 'addMeterReading',
  entity: entity(type),
  meter: 'Hours',
  link: relation(`${type}_machine`),
  dayField: field(`${type}_${dayField}`),
  readingField: field(`${type}_hours`),
  reasonField: field(`${type}_reason`),
});
const service: Step = {
  name: 'A machine is due for service',
  draft: () =>
    set([
      reading(READING, 'read_on'),
      reading(SERVICE, 'done_on'),
      {
        kind: 'declareDue',
        entity: entity(MACHINE),
        followUp: relation(`${SERVICE}_machine`),
        label: 'Service',
        every: '4',
        unit: 'month',
        soonDays: '14',
        meter: 'Hours',
        useField: field(`${MACHINE}_service_hours`),
        useSoon: '20',
        doneStates: [`${N}state.${SERVICE}_done`],
        doneDay: field(`${SERVICE}_done_on`),
        startDay: field(`${MACHINE}_last_service`),
        startReading: field(`${MACHINE}_hours_at_last_service`),
      },
    ]),
};
const LINE_FIELDS = [
  { label: 'Work', type: 'text', required: true },
  number('Quantity', 2),
  { ...number('Hours', 2), required: true },
  number('Unit price', 3),
  { ...number('Amount', 2), required: true },
];
const papers: Step = {
  name: 'Estimates and jobs',
  draft: () =>
    set([
      ...(
        [
          ['Estimates', ESTIMATE],
          ['Jobs', JOB],
        ] as const
      ).flatMap(([label, type]) => [
        recordType(label, [
          named,
          { label: 'For ourselves', type: 'yesNo' },
          number('Agreed amount', 2),
          number('Quoted hours', 2),
          number('Account', 0),
          text('Reason'),
        ]),
        link(entity(type), 'Customer', entity('party'), false),
        link(entity(type), 'Machine', entity(MACHINE), false),
        {
          kind: 'addLineTable',
          entity: entity(type),
          label: 'Lines',
          fields: LINE_FIELDS,
        },
      ]),
      // A typed amount for some: the price of one, to a tenth of a cent.
      derived(
        `${ESTIMATE}_lines`,
        `${ESTIMATE}_lines_unit_price`,
        round(
          math(
            'divide',
            f(`${ESTIMATE}_lines_amount`),
            f(`${ESTIMATE}_lines_quantity`),
          ),
          3,
        ),
      ),
      ...(
        [
          ['Total', 'amount', 'agreed_amount'],
          ['Hours of the lines', 'hours', 'quoted_hours'],
        ] as const
      ).flatMap(([label, of, kept]) => [
        {
          kind: 'addDerivedValue',
          schemaVersion: V,
          entity: entity(ESTIMATE),
          value: {
            kind: 'total',
            label,
            relationId: relation(`${ESTIMATE}_lines_parent`),
            operator: 'sum',
            aggregandFieldId: field(`${ESTIMATE}_lines_${of}`),
          },
        },
        // Kept with the estimate, so that a yes can copy it.
        derived(ESTIMATE, `${ESTIMATE}_${kept}`, { kind: 'value', label }),
      ]),
      link(entity(JOB), 'Estimate', entity(ESTIMATE), false),
      lifecycle(
        ESTIMATE,
        [['Draft'], ['Accepted', 'success'], ['Rejected', 'blocked']],
        [
          ['Accept', 'Draft', 'Accepted'],
          ['Reject', 'Draft', 'Rejected'],
        ],
      ),
      lifecycle(
        JOB,
        [
          ['Draft'],
          ['Open', 'inProgress'],
          ['Completed', 'success'],
          ['Cancelled', 'blocked'],
        ],
        [
          ['Open job', 'Draft', 'Open'],
          ['Complete', 'Open', 'Completed'],
          ['Cancel', 'Draft', 'Cancelled', true],
        ],
      ),
    ]),
};
const accepted = opening({
  from: ESTIMATE,
  action: 'Accept',
  opens: JOB,
  copies: {
    Name: 'Name',
    Customer: 'Customer',
    'Agreed amount': 'Agreed amount',
    'Quoted hours': 'Quoted hours',
    Account: 'Account',
  },
  lines: {
    table: /^Lines/u,
    copies: {
      Work: 'Work',
      Quantity: 'Quantity',
      Hours: 'Hours',
      'Unit price': 'Unit price',
      Amount: 'Amount',
    },
  },
});
const rejected: Step = {
  name: 'Reject asks why',
  draft: () => ({
    kind: 'guardMove',
    entity: entity(ESTIMATE),
    action: 'Reject',
    requires: { kind: 'textGiven', field: field(`${ESTIMATE}_reason`) },
  }),
};
const visits: Step = {
  name: 'Visits to a machine of a customer',
  draft: () =>
    set([
      recordType('Visits', [
        named,
        { ...number('Account', 0), required: true },
      ]),
      link(entity(VISIT), 'Customer', entity('party')),
      link(entity(VISIT), 'Machine', entity(MACHINE)),
    ]),
};
const tasks: Step = {
  name: 'Tasks of people',
  draft: () =>
    set([
      recordType('Tasks', [
        named,
        day('Day'),
        { label: 'Order', type: 'decimal', scale: 0 },
      ]),
      link(entity(TASK), 'Job', entity(JOB)),
      link(entity(TASK), 'Person', entity('party')),
      lifecycle(
        TASK,
        [['Open'], ['Done', 'success']],
        [
          ['Finish', 'Open', 'Done'],
          ['Open again', 'Done', 'Open'],
        ],
      ),
    ]),
};
/** S20: "mine, not finished, by day and order", kept as a list. */
const mine: Step = {
  name: 'A list of my open tasks',
  draft: () => ({
    kind: 'saveListView',
    surface: `${N}surface.${TASK}_list`,
    label: 'My open tasks',
    columns: ['name', 'day', 'order'].map(
      (one) => `${N}list_column.${TASK}_list_${one}`,
    ),
    sort: ['day', 'order'].map((one) => ({
      column: `${N}list_column.${TASK}_list_${one}`,
      direction: 'ascending',
    })),
    filters: [
      { field: relation(`${TASK}_person`), viewer: 'linkedRecord' },
      {
        field: `${N}derived_state_field.machine.${TASK}`,
        value: `${N}state.${TASK}_open`,
      },
    ],
  }),
};
/** S10: the bands and rates of the general list, copied onto the job. */
const bands: Step = {
  name: 'Prices worked out from cost',
  draft: () => {
    const line = `${PRICED}_lines`;
    const cost = f(`${line}_cost`);
    return set([
      recordType('Priced jobs', [
        named,
        number('First band', 2),
        number('Second band', 2),
        number('Third band', 2),
      ]),
      {
        kind: 'addLineTable',
        entity: entity(PRICED),
        label: 'Parts',
        fields: [
          { label: 'Part', type: 'text', required: true },
          number('Quantity', 2),
          number('Cost', 2),
          number('List price', 2),
          number('Typed price', 3),
          number('Band', 2),
          number('From cost', 3),
          number('Unit price', 3),
          number('Amount', 2),
        ],
      },
      derived(
        line,
        `${line}_band`,
        when(
          'lessThan',
          cost,
          lit('20'),
          above(line, `${PRICED}_first_band`),
          when(
            'lessThan',
            cost,
            lit('80'),
            above(line, `${PRICED}_second_band`),
            above(line, `${PRICED}_third_band`),
          ),
        ),
      ),
      derived(
        line,
        `${line}_from_cost`,
        round(math('multiply', cost, f(`${line}_band`)), 3),
      ),
      derived(
        line,
        `${line}_unit_price`,
        when(
          'greaterThanOrEqual',
          f(`${line}_typed_price`),
          lit('0'),
          f(`${line}_typed_price`),
          {
            kind: 'greatest',
            left: f(`${line}_from_cost`),
            right: f(`${line}_list_price`),
          },
        ),
        { [`${line}_typed_price`]: '-1', [`${line}_list_price`]: '0' },
      ),
      derived(
        line,
        `${line}_amount`,
        round(
          math('multiply', f(`${line}_quantity`), f(`${line}_unit_price`)),
          2,
        ),
      ),
    ]);
  },
};

export const ONE_THING = 'Give a number, a serial, a plate or make and model.';
export const WHOSE = 'A job for a customer names the customer.';
export const NOT_THEIRS = 'This machine belongs to another customer.';
export const HOURS_NEEDED = 'Type the hours and the day of the service.';
/** S3, for a unit test: one of several texts has to be there. */
/** One of a machine's texts, from the first on; its Number is always filled. */
export const oneThing = (count: number, from = 0) => {
  const texts = [
    'number',
    'serial',
    'second_serial',
    'plate',
    'make_and_model',
  ].slice(from, count);
  return rule(
    'machine_one_thing',
    MACHINE,
    ['create', 'update'],
    texts[0]!,
    ONE_THING,
    any(...texts.map((one) => given(own(`${MACHINE}_${one}`)))),
  );
};
const rules: readonly Step[] = [
  rule(
    'job_whose',
    JOB,
    ['create', 'update'],
    'account',
    WHOSE,
    any(
      compare('equal', own(`${JOB}_for_ourselves`), {
        kind: 'literal',
        scalar: { kind: 'boolean', value: true },
      }),
      given(own(`${JOB}_account`)),
    ),
  ),
  // S5: two links are not compared, but a number typed beside them is.
  ...(
    [
      ['customer', 'custom_party_account_number'],
      ['machine', `${MACHINE}_owner_number`],
    ] as const
  ).map(([one, number]) =>
    rule(
      `visit_${one}_agrees`,
      VISIT,
      ['create', 'update'],
      'account',
      NOT_THEIRS,
      compare('equal', own(`${VISIT}_account`), to(`${VISIT}_${one}`, number)),
    ),
  ),
  rule('service_hours', SERVICE, ['action_finish'], 'hours', HOURS_NEEDED, {
    schemaVersion: V,
    kind: 'all',
    terms: ['hours', 'done_on'].map((one) => given(own(`${SERVICE}_${one}`))),
  }),
];
export const RECORD_STEPS: readonly Step[] = [
  machines,
  interval,
  service,
  papers,
  accepted,
  rejected,
  visits,
  tasks,
  mine,
  bands,
  ...rules,
];

/** S8: estimates and jobs give themselves a number. */
export const NUMBERED: readonly Step[] = [
  [ESTIMATE, 'Estimate number', 'E'] as const,
  [JOB, 'Job number', 'J'] as const,
].map(([type, label, prefix]) => ({
  name: `${label}s`,
  draft: () => ({
    kind: 'declareNumbering',
    entity: entity(type),
    label,
    prefix,
    start: '0001',
    earlier: 'inOrder',
  }),
}));
