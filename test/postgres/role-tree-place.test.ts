// postgres-suite: postgres-880 (estimate 100 s)
/**
 * RECORD-TREE-6 on PostgreSQL: the place of a booked record's stock leads up in
 * a tree as well. An engine is in a piece of equipment, the equipment at a
 * location, the location in a yard, and a role keeps yards. Whoever puts the
 * place right reads who loses the engine and who gets it, before the yes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  type keptAtDesign,
  PLACE,
  withKeptAt,
} from '../helpers/kept-at-world.js';

const N = 'northstar.app:';
const entity = (local: string) => `${N}entity.${local}`;
const link = (local: string) => `${N}relation.${local}`;
const named = (label: string, companyOwnership: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const leads = (from: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(target),
  label,
  required: false,
});
const TREE = `${N}record_tree.custom_in_the_yard`;
type Authored = ReturnType<typeof keptAtDesign>;
const IN_THE_YARD = [
  () => ({
    kind: 'changeSet',
    patches: [
      named('Yard', 'tenantShared'),
      named('Engine', 'entityOwned'),
      leads('custom_yard', 'party', 'Keeper'),
      leads('location', 'custom_yard', 'In yard'),
      leads('custom_engine', 'custom_equipment', 'In equipment'),
    ],
  }),
  () => ({
    kind: 'declareRecordTree',
    stands: 'yes',
    name: 'In the yard',
    links: [
      link('custom_location_in_yard'),
      PLACE,
      link('custom_engine_in_equipment'),
    ],
  }),
  (authored: Authored) => ({
    kind: 'saveStaffRole',
    role: {
      roleKey: 'warden',
      label: 'Warden',
      applicationPermissions: (
        authored as unknown as {
          permissions: readonly { permissionId: string }[];
        }
      ).permissions
        .map(({ permissionId }) => permissionId)
        .filter((id) => /:permission\.custom_(?:yard|engine)_/u.test(id)),
    },
  }),
  () => ({
    kind: 'declareRoleReads',
    roleKey: 'warden',
    entity: entity('custom_yard'),
    hiddenFields: [],
    ownBy: link('custom_yard_keeper'),
  }),
  () => ({
    kind: 'declareRoleReads',
    roleKey: 'warden',
    entity: entity('custom_engine'),
    hiddenFields: [],
    ownUnder: TREE,
  }),
] as const;

test(
  'who changes the place of a booked record reads who may open what stands under it',
  { timeout: 900_000 },
  async () =>
    withKeptAt(
      'role-tree-place',
      async (w) => {
        const y = await w.yard(1);
        const [pump] = y.units as [string];
        await y.transfer(y.main, y.second);
        const [status, , asked] = await w.pageOf(pump).choose(y.second);
        assert.match(asked, /No stock moves/u);
        assert.match(
          asked,
          /Who may open this equipment, or what stands under it, goes by available at: whoever sees only their own records may lose them or get them with this change, and may do with them what their role lets them do with their own\. There may be others under it that you may not open\./u,
        );
        assert.equal(status, 200);
        assert.equal(await w.keptAtOf(pump), y.second);
      },
      IN_THE_YARD,
    ),
);
