/**
 * COST-RATE-1: three record types nobody of us has heard of whose hours have a
 * rate by a field of their own or of the Kiln they link to. The words are test
 * words only, and no code names one of them.
 */
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import { releaseOf, timeBillingAuthored } from './time-billing-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const entity = (local: string) => `${NS}:entity.${local}`;
export const field = (type: string, name: string) =>
  `${NS}:field.${type}_${name}`;
export const link = (type: string, name: string) =>
  `${NS}:relation.${type}_${name}`;
export const option = (type: string, name: string, value: string) =>
  `${NS}:option.${type}_${name}_${value}`;

export const KILN = 'custom_kilns';
export const LOAD = 'custom_kiln_loads';
export const BATCH = 'custom_glaze_batches';
export const MIX = 'custom_clay_mixes';
/** A field of the kiln a record of this type links to. */
export const ofKiln = (type: string, name: string) =>
  `${link(type, 'kiln')}/${name === 'keeper' ? link(KILN, name) : field(KILN, name)}`;

export const WORK = field(LOAD, 'work');
export const SIZE = ofKiln(LOAD, 'size');
export const BY = {
  [LOAD]: [WORK, SIZE, link(LOAD, 'kiln')],
  [BATCH]: [
    field(BATCH, 'litres'),
    field(BATCH, 'toxic'),
    ofKiln(BATCH, 'shed'),
  ],
  [MIX]: [ofKiln(MIX, 'opened'), ofKiln(MIX, 'keeper')],
} as const;

const recordType = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const addLink = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const HOSTS = [LOAD, BATCH, MIX] as const;
/** What stands before any rate. */
export const BEFORE: readonly ((authored: Row) => unknown)[] = [
  () =>
    recordType('Kilns', [
      {
        label: 'Size',
        type: 'choice',
        options: ['Large', 'Small', 'Giant', 'Tiny'],
      },
      { label: 'Shed', type: 'text' },
      { label: 'Opened', type: 'date' },
    ]),
  () => addLink(KILN, 'Keeper', 'party'),
  () =>
    recordType('Kiln loads', [
      { label: 'Work', type: 'choice', options: ['Firing', 'Glazing'] },
    ]),
  () =>
    recordType('Glaze batches', [
      { label: 'Litres', type: 'decimal', scale: 2 },
      { label: 'Toxic', type: 'yesNo' },
    ]),
  () => recordType('Clay mixes', []),
  ...HOSTS.flatMap((host): ((authored: Row) => unknown)[] => [
    () => addLink(host, 'Kiln', KILN),
    (authored) => {
      const drafted = draftTimeEntries(authored as never, {
        entityId: entity(host),
      });
      return drafted.length === 1
        ? drafted[0]
        : { kind: 'changeSet', patches: drafted };
    },
    () => ({ kind: 'declareJournalCostObject', entityId: entity(host) }),
  ]),
  () => ({ kind: 'declareClockAsks', entity: entity(LOAD), atEnd: [WORK] }),
];
export const personRates = (host: string) => ({
  kind: 'declareLabourCost',
  entity: entity(host),
  worker: entity('party'),
});
export const ratesOf = (host: keyof typeof BY) => ({
  ...personRates(host),
  forWork: 'yes',
  by: [...BY[host]],
});
export const costRateAuthored = (
  more: readonly unknown[] = HOSTS.map(ratesOf),
) => timeBillingAuthored(0, [...BEFORE, ...more.map((one) => () => one)]);
let fixture: ReturnType<typeof releaseOf> | undefined;
export const costRateRelease = () =>
  (fixture ??= releaseOf(costRateAuthored().authored));
