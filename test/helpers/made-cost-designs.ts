/**
 * MADE-COST-1: the jobs of finish-designs.ts whose people clock on them, with
 * cost rates for a kind of work, and with hours, an amount an hour, a
 * percentage and an amount of the job itself in the cost of what they make.
 * Names are test cases only.
 */
import {
  draftTimeEntries,
  withEngineButtons,
} from '../../packages/customization/src/index.js';
import { finishDesign } from './finish-designs.js';
import {
  changed,
  entity,
  field,
  JOB,
  type Json,
} from './part-for-record-designs.js';

export const WORK = field(`${JOB}_work`);
export const SETUP = field(`${JOB}_setup_cost`);
export const COST_LINE = (suffix: string) =>
  `northstar.app:cost_line.${JOB}_${suffix}`;
export const LINES = {
  parts: 'parts',
  hours: COST_LINE('hours'),
  overhead: COST_LINE('per_hour'),
  percent: COST_LINE('percent'),
  setup: COST_LINE(`field_${JOB}_setup_cost`),
} as const;

export const COST_LINES: Json = {
  kind: 'declareCostLines',
  entity: entity(JOB),
  hours: 'yes',
  perHour: 'Overhead',
  percent: 'Small material',
  percentOf: ['parts'],
  fields: [SETUP],
};
/** As a saved change: the buttons it brings are written into it. */
export const withButtons = (authored: Json, patch: Json): Json =>
  changed(
    authored,
    withEngineButtons(patch as never, authored, changed(authored, patch)),
  );

/** The jobs with clocked hours and rates of work, and no cost line yet. */
export const clockedJobs = (application?: unknown): Json =>
  withClocks(finishDesign(application));
/** The same added to a company that makes things already. */
export function withClocks(made: Json, by: readonly string[] = []): Json {
  let design = made;
  for (const patch of [
    {
      kind: 'addField',
      entity: entity(JOB),
      field: {
        label: 'Work',
        type: 'choice',
        options: ['Welding', 'Helping'],
      },
    },
    {
      kind: 'addField',
      entity: entity(JOB),
      field: { label: 'Setup cost', type: 'decimal', scale: 2 },
    },
  ])
    design = changed(design, patch);
  const clocks = draftTimeEntries(design as never, { entityId: entity(JOB) });
  design = changed(
    design,
    clocks.length === 1 ? clocks[0] : { kind: 'changeSet', patches: clocks },
  );
  return changed(design, {
    kind: 'declareLabourCost',
    entity: entity(JOB),
    worker: entity('party'),
    forWork: 'yes',
    by: [WORK, ...by],
  });
}
export const madeCostDesign = (application?: unknown): Json =>
  withButtons(clockedJobs(application), COST_LINES);
