/**
 * CHANGE-MUST, what its reader found: an older record is asked only for what
 * somebody can give it. A link that is chosen at the start alone, and a box that
 * a role does not see, would shut the record for everybody, or for that role.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DESIGN } from '../helpers/live-chance.js';
import { company } from '../helpers/live-company.js';
import {
  entity,
  id,
  type Json,
  link,
  type,
} from '../helpers/record-follows-fixture.js';
import {
  entity as made,
  field,
  hide,
  JOB,
  permission,
  roleReadsRelease,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';

const ZORBLE = entity('zorble');
const SHELF = id('relation', 'zorble_shelf');
const STUCK = /only where that link may be changed on a saved record/u;
const must: Json = { ...link('zorble', 'Shelf', 'shelf'), required: true };
const later = (change: 'yes' | 'no'): Json => ({
  kind: 'declareLinkLater',
  entity: ZORBLE,
  links: [SHELF],
  change,
});

test('an older record is asked for a link only where somebody can choose it', () => {
  const one = company(DESIGN);
  one.ship(type('Zorble', []));
  one.ship(type('Shelf', []));
  assert.match(one.save({ ...must, olderRecords: 'whenEdited' }), STUCK);
  const shelf = one.ship(link('zorble', 'Shelf', 'shelf'));
  const asked = { instead: must, old: 'whenEdited' };
  assert.match(one.ends(shelf, asked), STUCK);
  const change = one.ship(later('yes'));
  assert.equal(one.ends(shelf, asked), 'live');
  const row = one
    .rows('relations')
    .find(({ relationId }) => relationId === SHELF);
  assert.equal(row?.olderMayLack, 'whenEdited');
  // And it stays changeable for as long as it is asked.
  assert.match(one.ends(change), STUCK);
});

test('a box that a role does not see is not asked of it when it edits', () => {
  type Row = Record<string, unknown>;
  const CREATE = permission(`${JOB}_create`);
  const release = (older: 'newOnly' | 'whenEdited') =>
    roleReadsRelease(
      {
        kind: 'addField',
        entity: made(JOB),
        field: {
          label: 'Code',
          type: 'text',
          required: true,
          olderRecords: older,
        },
      },
      (authored: Row) => ({
        kind: 'saveStaffRole',
        role: {
          roleKey: TECHNICIAN,
          label: 'Technician',
          applicationPermissions: (authored.permissions as Row[])
            .map((one) => String(one.permissionId))
            .filter(
              (one) => one.includes(':permission.custom_') && one !== CREATE,
            ),
        },
      }),
      hide(JOB, field(`${JOB}_code`)),
    );
  assert.throws(
    () => release('whenEdited'),
    /“Code” cannot be hidden from “Technician”.*when somebody edits it/u,
  );
  release('newOnly');
});
