/**
 * SERVICE-DUE-1 test fixture (rule 17: a test case only, no business word in
 * code): a machine with plan lines ("what, how often"), jobs that do them,
 * and a small Reading record. The job and the reading both read the machine's
 * Hours. A second rule is due on the machine itself, by time only.
 */

type Json = Record<string, unknown>;
export const DUE_NS = 'northstar.app';
const id = (kind: string, local: string) => `${DUE_NS}:${kind}.custom_${local}`;
export const DUE = {
  machine: id('entity', 'machine'),
  plan: id('entity', 'plan'),
  job: id('entity', 'job'),
  reading: id('entity', 'reading'),
  field: (local: string) => id('field', local),
  relation: (local: string) => id('relation', local),
  state: (local: string) => id('state', local),
  button: id('operation', 'plan_job_generate'),
  service: 'Service',
  yearly: 'Yearly check',
} as const;

const type = (label: string, fields: readonly Json[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (entity: string, label: string, target: string) => ({
  kind: 'addLink',
  entity,
  label,
  target,
  required: false,
});

export function dueTypes(): Json[] {
  return [
    type('Machine', [{ label: 'Last checked', type: 'date' }]),
    type('Plan', [
      { label: 'Months', type: 'number' },
      { label: 'Every hours', type: 'decimal', scale: 1 },
      { label: 'Last done', type: 'date' },
      { label: 'Last hours', type: 'decimal', scale: 1 },
    ]),
    type('Job', [
      { label: 'Done on', type: 'date' },
      { label: 'Hours', type: 'decimal', scale: 1 },
      { label: 'Reason', type: 'text' },
      { label: 'New meter', type: 'yesNo' },
    ]),
    type('Reading', [
      { label: 'Read on', type: 'date' },
      { label: 'Hours', type: 'decimal', scale: 1 },
      { label: 'Reason', type: 'text' },
      { label: 'New meter', type: 'yesNo' },
    ]),
    link(DUE.plan, 'Machine', DUE.machine),
    link(DUE.job, 'Plan', DUE.plan),
    link(DUE.job, 'Machine', DUE.machine),
    link(DUE.reading, 'Machine', DUE.machine),
    {
      kind: 'declareLifecycle',
      entity: DUE.job,
      initial: 'Open',
      states: [
        { label: 'Open' },
        { label: 'Working' },
        { label: 'Done', role: 'success' },
        { label: 'Cancelled' },
      ],
      transitions: [
        { label: 'Start', from: 'Open', to: 'Working' },
        { label: 'Finish', from: 'Working', to: 'Done' },
        { label: 'Cancel', from: 'Open', to: 'Cancelled' },
      ],
    },
  ];
}

export const jobReading = (): Json => ({
  kind: 'addMeterReading',
  entity: DUE.job,
  meter: 'Hours',
  link: DUE.relation('job_machine'),
  dayField: DUE.field('job_done_on'),
  readingField: DUE.field('job_hours'),
  reasonField: DUE.field('job_reason'),
  newMeterField: DUE.field('job_new_meter'),
});
export const plainReading = (): Json => ({
  kind: 'addMeterReading',
  entity: DUE.reading,
  meter: 'Hours',
  link: DUE.relation('reading_machine'),
  dayField: DUE.field('reading_read_on'),
  readingField: DUE.field('reading_hours'),
  reasonField: DUE.field('reading_reason'),
  newMeterField: DUE.field('reading_new_meter'),
});
export const createJob = (repeat = 'eachPress'): Json => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Create job',
  source: DUE.plan,
  target: {
    kind: 'create',
    entity: DUE.job,
    backLink: DUE.relation('job_plan'),
    header: [
      { from: DUE.field('plan_name'), to: DUE.field('job_name') },
      { from: DUE.relation('plan_machine'), to: DUE.relation('job_machine') },
    ],
    repeat,
  },
});
/** Every so many hours or months, as each plan line says. */
export const serviceDue = (extra: Json = {}): Json => ({
  kind: 'declareDue',
  entity: DUE.plan,
  followUp: DUE.relation('job_plan'),
  label: DUE.service,
  about: DUE.relation('plan_machine'),
  everyField: DUE.field('plan_months'),
  unit: 'month',
  soonDays: '14',
  meter: 'Hours',
  useField: DUE.field('plan_every_hours'),
  useSoon: '25',
  doneStates: [DUE.state('job_done')],
  doneDay: DUE.field('job_done_on'),
  startDay: DUE.field('plan_last_done'),
  startReading: DUE.field('plan_last_hours'),
  ...extra,
});

/** A machine itself, every so many days or hours, said as numbers. */
export const checkDue = (): Json => ({
  kind: 'declareDue',
  entity: DUE.machine,
  followUp: DUE.relation('job_machine'),
  label: DUE.yearly,
  every: '365',
  unit: 'day',
  soonDays: '30',
  meter: 'Hours',
  useAmount: '500.5',
  useSoon: '10',
  doneStates: [DUE.state('job_done')],
  doneDay: DUE.field('job_done_on'),
  startDay: DUE.field('machine_last_checked'),
});

/** A machine that is due by the hours of its engine, a record of its own. */
export const engineDue = (): Json[] => [
  {
    kind: 'changeSet',
    patches: [
      type('Engine', []),
      type('Overhaul', [
        { label: 'Done on', type: 'date' },
        { label: 'Engine hours', type: 'decimal', scale: 1 },
        { label: 'Reason', type: 'text' },
      ]),
      link(DUE.machine, 'Engine', id('entity', 'engine')),
      link(id('entity', 'overhaul'), 'Machine', DUE.machine),
      link(id('entity', 'overhaul'), 'Engine', id('entity', 'engine')),
      {
        kind: 'declareLifecycle',
        entity: id('entity', 'overhaul'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      },
    ],
  },
  {
    kind: 'addMeterReading',
    entity: id('entity', 'overhaul'),
    meter: 'Hours',
    link: DUE.relation('overhaul_engine'),
    dayField: DUE.field('overhaul_done_on'),
    readingField: DUE.field('overhaul_engine_hours'),
    reasonField: DUE.field('overhaul_reason'),
  },
  {
    kind: 'declareDue',
    entity: DUE.machine,
    followUp: DUE.relation('overhaul_machine'),
    label: 'Engine overhaul',
    about: DUE.relation('machine_engine'),
    meter: 'Hours',
    useAmount: '250',
    useSoon: '25',
    doneStates: [DUE.state('overhaul_done')],
    doneDay: DUE.field('overhaul_done_on'),
  },
];

/** Types, readings, the button, then the rule; each its own change. */
export const dueChain = (): Json[] => [
  { kind: 'changeSet', patches: dueTypes() },
  { kind: 'changeSet', patches: [jobReading(), plainReading()] },
  createJob(),
  serviceDue(),
];
