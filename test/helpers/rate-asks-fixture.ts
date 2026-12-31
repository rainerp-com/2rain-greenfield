/**
 * MADE-COST-1: pay rates on a record type nobody of us has heard of (Kiln
 * loads): its clock asks at the end what was done, it links to a Kiln (a type
 * of the test too) and to the Potter whose load it is, a person. A rate may
 * name each of the three. The words are test words only.
 */
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import { arrangedBefore } from './arranged-before.js';
import { releaseOf, timeBillingAuthored } from './time-billing-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const LOAD = 'custom_kiln_loads';
export const KILN = 'custom_kilns';
const entity = (local: string) => `${NS}:entity.${local}`;
export const WORK = `${NS}:field.${LOAD}_work`;
export const WORK_OF = (name: string) => `${NS}:option.${LOAD}_work_${name}`;
export const KILN_LINK = `${NS}:relation.${LOAD}_kiln`;
export const POTTER_LINK = `${NS}:relation.${LOAD}_potter`;

const recordType = (label: string, fields: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(LOAD),
  label,
  target: entity(target),
  required: false,
});
/** What stands before any rate may be for work. */
export const LOAD_STEPS: readonly ((authored: Row) => unknown)[] = [
  () => recordType('Kilns'),
  () =>
    recordType('Kiln loads', [
      { label: 'Work', type: 'choice', options: ['Firing', 'Glazing'] },
    ]),
  () => link('Kiln', KILN),
  () => link('Potter', 'party'),
  // The first clock of an application brings its time rules along.
  (authored) => ({
    kind: 'changeSet',
    patches: draftTimeEntries(authored as never, { entityId: entity(LOAD) }),
  }),
  () => ({ kind: 'declareJournalCostObject', entityId: entity(LOAD) }),
  () => ({ kind: 'declareClockAsks', entity: entity(LOAD), atEnd: [WORK] }),
];
export const RATES = {
  kind: 'declareLabourCost',
  entity: entity(LOAD),
  worker: entity('party'),
} as const;
export const RATES_FOR_WORK = {
  ...RATES,
  forWork: 'yes',
  by: [WORK, KILN_LINK, POTTER_LINK],
} as const;
export const loadsAuthored = (more: readonly unknown[] = [RATES_FOR_WORK]) =>
  timeBillingAuthored(0, [...LOAD_STEPS, ...more.map((one) => () => one)]);
/** The page of a load as its company arranged it before the notices and the pay
 * rates of a page were parts. */
const arranged = () =>
  timeBillingAuthored(0, [
    ...LOAD_STEPS,
    () => RATES_FOR_WORK,
    (authored) => arrangedBefore(authored, `${NS}:surface.${LOAD}_detail`),
  ]);
let fixture: ReturnType<typeof releaseOf> | undefined;
export const loadsRelease = () => (fixture ??= releaseOf(arranged().authored));
