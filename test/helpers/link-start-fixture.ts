/**
 * LINK-START-1: two trades. A hire contract that starts with the salesperson,
 * the terms and the address of its customer; a repair job whose lead comes
 * from its customer, otherwise from its site, otherwise from the customer of
 * that site. Test words only: no runtime code knows them. All names are
 * invented.
 */
import { CUSTOM_FIELD_TYPES } from '../../packages/canonical-model/src/record-members.js';
import {
  changeSet,
  entity,
  field,
  relation,
} from './starting-values-fixture.js';

export { changeSet, entity, field, relation };
export const PEOPLE = 'custom_people';
export const SITES = 'custom_sites';
export const CONTRACTS = 'custom_contracts';
export const JOBS = 'custom_jobs';

/** One field of every kind the form "Add fields" knows. */
export const EVERY_KIND: Readonly<
  Record<(typeof CUSTOM_FIELD_TYPES)[number], Record<string, unknown>>
> = {
  text: { label: 'Access note' },
  number: { label: 'Days to pay' },
  date: { label: 'Valid until' },
  yesNo: { label: 'Needs a call first' },
  choice: { label: 'Terms', options: ['Weekly', 'Monthly'] },
  decimal: { label: 'Discount', scale: 2 },
  money: { label: 'Day price', currency: { kind: 'fixed', code: 'CAD' } },
  quantity: { label: 'Usual load', unit: 'kg', scale: 1 },
  longText: { label: 'Directions' },
  currency: { label: 'Paid in' },
};
export const kindFields = (over: Record<string, unknown> = {}) =>
  CUSTOM_FIELD_TYPES.map((type) => ({
    type,
    ...EVERY_KIND[type],
    ...(over[type] as object | undefined),
  }));
export const localOfKind = (type: keyof typeof EVERY_KIND) =>
  String(EVERY_KIND[type].label).toLowerCase().replaceAll(' ', '_');

const type = (
  label: string,
  fields: readonly unknown[] = [],
  companyOwnership = 'entityOwned',
) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
export const link = (
  of: string,
  to: string,
  label: string,
  required = false,
) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(to),
  label,
  required,
});
const moment = (of: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(of) },
  fieldId: field(`${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
  label,
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const address = (of: string, label: string) => ({
  kind: 'addAddressField',
  schemaVersion: 'v6',
  entity: entity(of),
  fieldId: field(`${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
  label,
  required: false,
});

/** The built-in customers take a link once they have a field of their own: a
 * change of its own, before. */
export const CUSTOMER_FIELD = {
  kind: 'addField',
  entity: entity('party'),
  field: { label: 'Phone at night', type: 'text' },
};
/** People, customers with a salesperson, sites, contracts and jobs. A contract
 * has more choices than a site has. */
export const LINK_START_TYPES = changeSet([
  type('People', [], 'tenantShared'),
  link('party', PEOPLE, 'Salesperson'),
  type('Sites', kindFields()),
  link(SITES, 'party', 'Owner'),
  link(SITES, PEOPLE, 'Keyholder'),
  moment(SITES, 'Opens'),
  address(SITES, 'Gate'),
  type(
    'Contracts',
    kindFields({ choice: { options: ['Monthly', 'By the job', 'weekly'] } }),
  ),
  link(CONTRACTS, 'party', 'Customer'),
  link(CONTRACTS, SITES, 'Site'),
  link(CONTRACTS, PEOPLE, 'Salesperson'),
  moment(CONTRACTS, 'Opens'),
  address(CONTRACTS, 'Gate'),
  type('Jobs', [{ label: 'Note', type: 'text' }]),
  link(JOBS, 'party', 'Customer'),
  link(JOBS, SITES, 'Site'),
  link(JOBS, PEOPLE, 'Lead'),
]);
export const SALESPERSON = relation(`${CONTRACTS}_salesperson`);
export const LEAD = relation(`${JOBS}_lead`);
const OF_CUSTOMER = relation('custom_party_salesperson');

export const salesRule = {
  kind: 'declareStartingValue',
  entity: entity(CONTRACTS),
  fieldId: SALESPERSON,
  from: `${relation(`${CONTRACTS}_customer`)} ${OF_CUSTOMER}`,
};
/** From the customer, otherwise the site, otherwise the owner of the site. */
export const leadRule = {
  kind: 'declareStartingValue',
  entity: entity(JOBS),
  fieldId: LEAD,
  from: `${relation(`${JOBS}_customer`)} ${OF_CUSTOMER}`,
  otherwise: `${relation(`${JOBS}_site`)} ${relation(`${SITES}_keyholder`)}`,
  otherwiseNext: `${relation(`${JOBS}_site`)} ${relation(`${SITES}_owner`)} ${OF_CUSTOMER}`,
};
/** Every field of a contract that is no link, from the same field of its site. */
export const fromSite = (local: string) => ({
  kind: 'declareStartingValue',
  entity: entity(CONTRACTS),
  fieldId: field(`${CONTRACTS}_${local}`),
  from: `${relation(`${CONTRACTS}_site`)} ${field(`${SITES}_${local}`)}`,
});
export const EVERY_LOCAL = [
  ...CUSTOM_FIELD_TYPES.map(localOfKind),
  'opens',
  'gate',
];
