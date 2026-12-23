/**
 * SERVICE-DUE-1 test fixture (rule 17: a test case only, no business word in
 * code): a machine with plan lines ("what, how often"), jobs that do them,
 * and a small Reading record. The job and the reading both read the machine's
 * Hours. A second rule is due on the machine itself, by time only.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { rentalApplication } from './line-totals-fixture.js';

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

/** Types, readings, the button, then the rule; each its own change. */
export const dueChain = (): Json[] => [
  { kind: 'changeSet', patches: dueTypes() },
  { kind: 'changeSet', patches: [jobReading(), plainReading()] },
  createJob(),
  serviceDue(),
];

const base = () =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;

export function applyDueChain(chain: readonly Json[], from: Json = base()) {
  return applyCustomizationPatches(
    from,
    chain.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      if (parsed.status !== 'parsed') throw new Error(JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
}
export function dueAuthored(chain: readonly Json[] = dueChain()): Json {
  const applied = applyDueChain(chain);
  if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
  return applied.authored as Json;
}
export const dueDefinition = (chain?: readonly Json[]) =>
  normalizeApplicationPackage(dueAuthored(chain));

/** The compiled application an owner's changes give, ready to install. */
export function dueRelease(chain: readonly Json[] = dueChain()) {
  const authored = dueAuthored(chain);
  authored.package = base().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}
