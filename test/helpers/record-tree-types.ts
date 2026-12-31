/**
 * RECORD-TREE-1: a made-up shore's cabins, nooks and trinkets, which no line of
 * the program names. A nook is in a cabin or in another nook, a trinket in a
 * nook or in a cabin.
 */
const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.custom_${local}`;
export const link = (local: string) => `${N}relation.custom_${local}`;
export const TREE = `${N}record_tree.custom_where_it_is`;

const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const stands = (of: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(target),
  label,
});
export const LINKS = [
  link('nook_in_nook'),
  link('nook_in_cabin'),
  link('trinket_in_nook'),
  link('trinket_in_cabin'),
];
export const shoreTypes = (): Record<string, unknown>[] => [
  type('Cabin'),
  type('Nook'),
  type('Trinket'),
  stands('nook', 'nook', 'In nook'),
  stands('nook', 'cabin', 'In cabin'),
  stands('trinket', 'nook', 'In nook'),
  stands('trinket', 'cabin', 'In cabin'),
  ...(['nook', 'trinket'] as const).map((of) => ({
    kind: 'declareLinkLater',
    entity: entity(of),
    links: [link(`${of}_in_nook`), link(`${of}_in_cabin`)],
    change: 'yes',
  })),
];
/** Bays every company shares: a bay in a bay, and cabins on one. */
export const bayTypes = (): Record<string, unknown>[] => [
  { ...type('Bay'), companyOwnership: 'tenantShared' },
  stands('bay', 'bay', 'In bay'),
  stands('cabin', 'bay', 'On bay'),
  {
    kind: 'declareLinkLater',
    entity: entity('bay'),
    links: [link('bay_in_bay')],
    change: 'yes',
  },
];
export const BAY_LINKS = [link('bay_in_bay'), link('cabin_on_bay')];
export const WHERE_IT_IS = {
  kind: 'declareRecordTree',
  stands: 'yes',
  name: 'Where it is',
  links: LINKS,
};
