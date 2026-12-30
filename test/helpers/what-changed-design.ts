/**
 * EXPLAIN-1: record types that no code names, made for its tests alone: a cider
 * house that counts what each cellar pressed, by the grower who brought it, in
 * litres and without any money, and the slips of the carrier beside it.
 */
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
export const ledTo = (local: string) => `${NS}:led_to.relation.custom_${local}`;
export const ROLE = 'mechanic-driver';

const type = (label: string, ...fields: readonly Json[]): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const litres = { label: 'Litres', type: 'quantity', unit: 'l', scale: 2 };
export const TYPES: readonly Json[] = [
  type('Orchard'),
  type(
    'Pressing',
    { label: 'Cellar', type: 'text' },
    { label: 'Day', type: 'date' },
    { label: 'Apple', type: 'text' },
    litres,
  ),
  {
    kind: 'addLink',
    entity: entity('pressing'),
    target: entity('orchard'),
    label: 'Orchard',
    required: false,
  },
  type(
    'Carrier slip',
    { label: 'Where', type: 'text' },
    { label: 'Day', type: 'date' },
    { label: 'Fruit', type: 'text' },
    litres,
  ),
];
const designed = booksChain(TYPES);
if (designed.status !== 'applied') throw new Error(JSON.stringify(designed));
export const AUTHORED = {
  ...(designed.authored as Json),
  package: baseAuthored().package,
};
const LIMIT = {
  explain: 'on',
  'limit0.more': '100 l',
  'limit0.percent': '10',
};
/** Two months of one list, by cellar. By what a line is taken apart is what the
 * form proposes by itself. */
export const PRESSED = sourceReportPatch(
  AUTHORED,
  list('pressing'),
  { reads: records('pressing') },
  {
    label: 'Pressed by cellar',
    'by0.column': field('pressing_cellar'),
    'by0.label': 'Cellar',
    'figure0.column': field('pressing_litres'),
    'figure0.label': 'Pressed',
    day: field('pressing_day'),
    compare: 'before',
    causesMost: '2',
    ...LIMIT,
  },
);
/** Ours beside the carrier's, by cellar and taken apart by the apple. */
export const CARRIED = sourceReportPatch(
  AUTHORED,
  list('pressing'),
  { reads: records('pressing'), beside: records('carrier_slip') },
  {
    label: 'Pressed and carried',
    'by0.column': field('pressing_cellar'),
    'by0.label': 'Cellar',
    'figure0.column': field('pressing_litres'),
    'figure0.label': 'Pressed',
    day: field('pressing_day'),
    ours: 'Our cellars',
    theirs: 'The carrier',
    'on0.column': field('carrier_slip_where'),
    besideDay: field('carrier_slip_day'),
    'pair0.column': field('carrier_slip_litres'),
    'pair0.label': 'Carried',
    'pair0.difference': 'Difference',
    causesMost: '5',
    'cause0.column': field('pressing_apple'),
    'cause0.on': field('carrier_slip_fruit'),
    'cause0.loose': 'on',
    ...Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [`cause${String(i + 1)}.column`, '']),
    ),
    ...LIMIT,
  },
);
/** One role may not see which apple it was. */
export const HIDDEN: Json = {
  kind: 'declareRoleReads',
  roleKey: ROLE,
  entity: entity('pressing'),
  hiddenFields: [field('pressing_apple')],
};
export const whatChangedRelease = () =>
  historyRelease([...TYPES, PRESSED, CARRIED, HIDDEN]);
