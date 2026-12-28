/**
 * TIME-RULES-1: the application of time-corrections-fixture.ts with what a
 * company asks of clocked time, on a record type nobody of us has heard of
 * (Glaze firings: it asks for everything), on Visits (sold as clocked: breaks
 * and weeks that are approved) and on Jobs (costed at a pay rate: a break by the
 * rule). The words are test words only.
 */
import { correctionSteps, DAY } from './time-corrections-fixture.js';
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import {
  JOB,
  releaseOf,
  timeBillingAuthored,
  VISIT,
} from './time-billing-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const FIRING = 'custom_glaze_firings';
const entity = (local: string) => `${NS}:entity.${local}`;
export const field = (local: string, name: string) =>
  `${NS}:field.${local}_${name}`;
export const PHOTO = field(FIRING, 'kiln_picture');
export const DONE = field(FIRING, 'what_came_out');
export const RESULT = field(FIRING, 'glaze');
export const RESULT_OF = (name: string) =>
  `${NS}:option.${FIRING}_glaze_${name}`;

export const FIRING_ASKS = {
  kind: 'declareClockAsks',
  entity: entity(FIRING),
  atEnd: [DONE, RESULT, PHOTO],
  breakName: 'Tea',
  breakPressed: 'yes',
  breakAfter: '5.00',
  breakOff: '0.50',
  lateAfter: '07:00',
  lateWords: 'What kept you?',
  overField: field(FIRING, 'planned_hours'),
  approveEvery: 'week',
  approveFrom: '2025-01-06',
} as const;

/** The type itself, before anything is asked of its time. */
export const FIRING_STEPS: readonly ((authored: Row) => unknown)[] = [
  () => ({
    kind: 'addRecordType',
    label: 'Glaze firings',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Planned hours', type: 'decimal', scale: 2 },
      { label: 'What came out', type: 'text' },
      { label: 'Glaze', type: 'choice', options: ['Even', 'Cracked'] },
    ],
  }),
  () => ({
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'files',
    entityId: entity(FIRING),
    fieldId: PHOTO,
    label: 'Kiln picture',
    maxCount: 5,
    required: false,
    allowedCategoryIds: [],
  }),
  (authored) =>
    draftTimeEntries(authored as never, { entityId: entity(FIRING) })[0],
  () => ({ kind: 'declareTimeCorrections', entity: entity(FIRING) }),
];
export const RULE_STEPS: readonly ((authored: Row) => unknown)[] = [
  () => FIRING_ASKS,
  () => ({
    kind: 'declareClockAsks',
    entity: entity(VISIT),
    breakPressed: 'yes',
    breakAfter: '5.00',
    breakOff: '0.50',
    approveEvery: 'week',
    approveFrom: '2025-01-06',
  }),
  () => ({
    kind: 'declareClockAsks',
    entity: entity(JOB),
    breakAfter: '5.00',
    breakOff: '0.50',
  }),
];
export const beforeRules = () =>
  timeBillingAuthored(undefined, [...correctionSteps, ...FIRING_STEPS]);
export const rulesAuthored = () =>
  timeBillingAuthored(undefined, [
    ...correctionSteps,
    ...FIRING_STEPS,
    ...RULE_STEPS,
  ]);
let fixture: ReturnType<typeof releaseOf> | undefined;
export const rulesRelease = () =>
  (fixture ??= releaseOf(rulesAuthored().authored));
export { DAY };
