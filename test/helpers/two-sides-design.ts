/**
 * REPORT-TWO-1: record types that no code names, made for its tests alone: a
 * ferry firm that counts its own ropes and gets a slip from an outside loft,
 * and plans a voyage that later costs something.
 */
import { linkedColumnId } from '../../packages/canonical-model/src/record-sources.js';
import { historyRelease, NS } from './change-history-fixture.js';
import {
  baseAuthored,
  booksChain,
  type Json,
} from './monthly-books-designs.js';
import { sourceReportPatch } from './source-report-designs.js';

export const field = (local: string) => `${NS}:field.custom_${local}`;
export const entity = (local: string) => `${NS}:entity.custom_${local}`;
export const list = (local: string) => `${NS}:surface.custom_${local}_list`;
export const records = (local: string) =>
  `${NS}:source.records_of_custom_${local}_list`;
export const itself = (local: string) => `${NS}:itself.entity.custom_${local}`;
export const ledTo = (local: string) => `${NS}:led_to.relation.custom_${local}`;
export const ROLE = 'mechanic-driver';

const type = (label: string, ...fields: readonly Json[]): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const link = (from: string, to: string, label: string): Json => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(to),
  label,
  required: false,
});
export const TYPES: readonly Json[] = [
  type('Rope'),
  type(
    'Own tally',
    { label: 'Quay', type: 'text' },
    { label: 'Coils', type: 'quantity', unit: 'coil', scale: 0 },
  ),
  link('own_tally', 'rope', 'Rope'),
  type(
    'Loft slip',
    { label: 'What', type: 'text' },
    { label: 'Where', type: 'text' },
    { label: 'Counted', type: 'quantity', unit: 'coil', scale: 0 },
  ),
  type('Voyage', money('Planned')),
  type('Voyage cost', { label: 'Day', type: 'date' }, money('Paid')),
  link('voyage_cost', 'voyage', 'Voyage'),
];
const designed = booksChain(TYPES);
if (designed.status !== 'applied') throw new Error(JSON.stringify(designed));
export const AUTHORED = {
  ...(designed.authored as Json),
  package: baseAuthored().package,
};

/** Ours against the slip, by the name of the rope and the quay. */
export const COUNTED = sourceReportPatch(
  AUTHORED,
  list('own_tally'),
  { reads: records('own_tally'), beside: records('loft_slip') },
  {
    label: 'Ropes, ours and the loft',
    'by0.column': ledTo('own_tally_rope'),
    'by0.label': 'Rope',
    'by1.column': field('own_tally_quay'),
    'figure0.column': field('own_tally_coils'),
    'figure0.label': 'We have',
    ours: 'Our tally',
    theirs: 'The loft',
    'on0.column': field('loft_slip_what'),
    'on0.by': 'name',
    'on1.column': field('loft_slip_where'),
    'on1.loose': 'on',
    'pair0.column': field('loft_slip_counted'),
    'pair0.label': 'They counted',
    'pair0.difference': 'Difference',
    'pair0.ofTheirs': 'Percent',
  },
);
/** Planned and paid, by the voyage itself and never by its name. */
export const PLANNED = sourceReportPatch(
  AUTHORED,
  list('voyage'),
  { reads: records('voyage'), beside: records('voyage_cost') },
  {
    label: 'Planned and paid',
    'by0.column': itself('voyage'),
    'by0.label': 'Voyage',
    'by0.none': 'No voyage',
    'figure0.column': field('voyage_planned'),
    'figure0.label': 'Planned',
    ours: 'Plan',
    theirs: 'Paid costs',
    'on0.column': ledTo('voyage_cost_voyage'),
    besideDay: field('voyage_cost_day'),
    'pair0.column': field('voyage_cost_paid'),
    'pair0.label': 'Paid',
    'pair0.difference': 'Left',
    'pair0.ofOurs': 'Left in percent',
    chart: 'difference',
  },
);
/** One role may not see what a voyage was planned to cost. */
export const HIDDEN: Json = {
  kind: 'declareRoleReads',
  roleKey: ROLE,
  entity: entity('voyage'),
  hiddenFields: [field('voyage_planned')],
};
export const twoSidesRelease = () =>
  historyRelease([...TYPES, COUNTED, PLANNED, HIDDEN]);
export const nameOf = (local: string) =>
  linkedColumnId([`${NS}:relation.custom_own_tally_rope`], field(local));
