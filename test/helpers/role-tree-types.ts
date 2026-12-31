/**
 * RECORD-TREE-6: a made-up shore. A cabin has a keeper and a host, a nook is in a
 * cabin or in a nook and may have a minder, a trinket is in either and names
 * nobody. A cabin stands on a dune, which all companies share. No line of the
 * program names one of them.
 */
import { shopOf } from './role-reads-fixture.js';
import {
  entity,
  link,
  LINKS,
  shoreTypes,
  TREE,
  WHERE_IT_IS,
} from './record-tree-types.js';

type Row = Record<string, unknown>;
export const CABIN = 'custom_cabin';
export const NOOK = 'custom_nook';
export const TRINKET = 'custom_trinket';
export const DUNE = 'custom_dune';
export const PIECES = `${TRINKET}_lines`;
export const PRICE = `northstar.app:field.${TRINKET}_price`;
export const SECRET = `northstar.app:field.${NOOK}_secret`;
/** Two roles a company made; the test says what each is kept from. */
export const WARDEN = 'warden';
export const PORTER = 'porter';

const toPerson = (of: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: 'northstar.app:entity.party',
  label,
  required: false,
});
const later = (of: string, ...links: readonly string[]) => ({
  kind: 'declareLinkLater',
  entity: entity(of),
  links: links.map((one) => link(`${of}_${one}`)),
  change: 'yes',
});
export const SHORE: readonly unknown[] = [
  {
    kind: 'changeSet',
    patches: [
      ...shoreTypes(),
      {
        kind: 'addRecordType',
        label: 'Dune',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: entity('cabin'),
        target: entity('dune'),
        label: 'On dune',
        required: false,
      },
      toPerson('cabin', 'Keeper'),
      toPerson('cabin', 'Host'),
      toPerson('nook', 'Minder'),
      later('cabin', 'on_dune', 'keeper'),
      {
        kind: 'addField',
        entity: entity('trinket'),
        field: { label: 'Price', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addField',
        entity: entity('nook'),
        field: { label: 'Secret', type: 'text' },
      },
      {
        kind: 'addLineTable',
        entity: entity('trinket'),
        label: 'Pieces',
        fields: [{ label: 'What', type: 'text', required: true }],
      },
    ],
  },
  { ...WHERE_IT_IS, links: [...LINKS, link('cabin_on_dune')] },
];

/** A role that may do everything with the shore's types. */
const roleOf =
  (roleKey: string, label: string) =>
  (authored: Row): unknown => ({
    kind: 'saveStaffRole',
    role: {
      roleKey,
      label,
      applicationPermissions: (authored.permissions as Row[])
        .map((one) => String(one.permissionId))
        .filter((id) => id.includes(':permission.custom_')),
    },
  });
/** What one role is kept from on one type. */
export const keeps = (
  roleKey: string,
  of: string,
  {
    by,
    under = false,
    hidden = [],
  }: {
    readonly by?: string;
    readonly under?: boolean;
    readonly hidden?: readonly string[];
  },
) => ({
  kind: 'declareRoleReads',
  roleKey,
  entity: entity(of),
  hiddenFields: hidden,
  ...(by && { ownBy: link(`${of}_${by}`) }),
  ...(under && { ownUnder: TREE }),
});
export const shore = (...changes: readonly unknown[]) =>
  shopOf(
    [],
    // As Save writes it, with the buttons it brings.
    ...SHORE,
    roleOf(WARDEN, 'Warden'),
    roleOf(PORTER, 'Porter'),
    ...changes,
  );
