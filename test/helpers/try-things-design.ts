/**
 * OUTSIDE-1-B3: record types whose rules price by something: by the booked one
 * and its kind, with and without filled gaps, by a linked one and its kind, and
 * by a kind alone; and pages that ask what their time comes to. It starts no
 * database, so a unit test may use it. Types are a test case only (rule 17).
 */
import { draftPriceRule } from '../../packages/customization/src/index.js';
import {
  VISITS,
  ZONE,
  type DesignChange,
  type HireRule,
} from './hire-design.js';
import { pagesThatAsk } from './try-price-design.js';

const N = 'northstar.app:';
export const CAVILS = {
  local: 'custom_cavils',
  label: 'Cavils',
  tools: 'Cavs',
  kinds: 'Cavsorts',
  schedule: 'end',
  rule: 'Rule of cavils',
  units: ['day', 'week'],
  prices: ['70', '300'],
} as const satisfies HireRule;
export const DORSALS = {
  local: 'custom_dorsals',
  label: 'Dorsals',
  tools: 'Dorsaltools',
  kinds: 'Dorsorts',
  schedule: 'days7',
  rule: 'Rule of dorsals',
  units: ['day', 'week'],
  prices: ['50', '210'],
  fillGaps: true,
} as const satisfies HireRule;
/** Nothing is booked: it is linked to what it is priced by. */
export const LOANS = { local: 'custom_loans', tools: '' } as const;
export const CRATE_OF = `${N}relation.${LOANS.local}_crate`;
export const WORK_OF = `${N}relation.${VISITS.local}_kind_of_work`;

const type = (label: string, more: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const link = (from: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: `${N}entity.custom_${from}`,
  label,
  target: `${N}entity.${target}`,
  required: true,
});
/** A type with links to what it is priced by, and nothing booked. */
const linked = (local: string, label: string, links: readonly string[]) => ({
  kind: 'changeSet',
  patches: [
    type(label, [{ label: 'Currency', type: 'currency', required: true }]),
    link(local, 'Customer', 'party'),
    ...links.map((one) => link(local, one, 'custom_crates')),
    ...['starts_at', 'ends_at'].map((at) => ({
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: {
        kind: 'tenantRecordType',
        recordTypeId: `${N}entity.custom_${local}`,
      },
      fieldId: `${N}field.custom_${local}_${at}`,
      label: at === 'starts_at' ? 'Starts at' : 'Ends at',
      required: true,
      zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    })),
  ],
});
const crates = {
  kind: 'changeSet',
  patches: [
    type('Cratesorts'),
    type('Crates'),
    link('crates', 'Kind', 'custom_cratesorts'),
  ],
};
const ruleBy =
  (
    local: string,
    name: string,
    by: string,
    unit: 'day' | 'atStart' = 'day',
  ): DesignChange =>
  (authored) =>
    draftPriceRule(authored, {
      record: `${N}entity.${local}`,
      name,
      unit,
      schedule: 'end',
      currency: 'CAD',
      customer: `${N}relation.${local}_customer`,
      currencyField: `${N}field.${local}_currency`,
      start: `${N}field.${local}_starts_at`,
      end: `${N}field.${local}_ends_at`,
      zone: ZONE,
      pricedBy: {
        item: { link: by },
        group: `${N}relation.custom_crates_kind`,
      },
      invoice: { target: `${N}entity.custom_hire_invoice` },
    });
/** Two things of one type on one record, and a rule for each: a price per day by
 * the front one, and one amount by the rear one. */
export const PAIRS = { local: 'custom_pairs', tools: '' } as const;
export const PAIR_RULES = {
  [`${N}relation.${PAIRS.local}_front`]: 'Rule of fronts',
  [`${N}relation.${PAIRS.local}_rear`]: 'Rule of rears',
} as const;
/** A second rule of the same record, which prices by nothing. */
export const SET_UP = 'Set up of cavils';
const setUp: DesignChange = (authored) =>
  draftPriceRule(authored, {
    record: `${N}entity.${CAVILS.local}`,
    name: SET_UP,
    unit: 'atStart',
    schedule: 'end',
    early: 'actualEnd',
    currency: 'CAD',
    customer: `${N}relation.${CAVILS.local}_customer`,
    currencyField: `${N}field.${CAVILS.local}_currency`,
    start: `${N}field.${CAVILS.local}_starts_at`,
    end: `${N}field.${CAVILS.local}_ends_at`,
    zone: ZONE,
    slot: `${N}slot.${CAVILS.local}_cavs`,
    invoice: { target: `${N}entity.custom_hire_invoice` },
  });
export const THING_TYPES: readonly HireRule[] = [CAVILS, DORSALS];
export const THING_OPTIONS = {
  visits: true,
  more: [
    setUp,
    crates,
    linked('loans', 'Loans', ['Crate']),
    ruleBy(LOANS.local, 'Rule of loans', CRATE_OF),
    linked('pairs', 'Pairs', ['Front', 'Rear']),
    ...Object.entries(PAIR_RULES).map(([by, name]) =>
      ruleBy(PAIRS.local, name, by, by.endsWith('_rear') ? 'atStart' : 'day'),
    ),
  ] as DesignChange[],
  last: pagesThatAsk([CAVILS, DORSALS, LOANS, VISITS, PAIRS]),
};
