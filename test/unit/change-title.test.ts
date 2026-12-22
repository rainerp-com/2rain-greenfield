import assert from 'node:assert/strict';
import test from 'node:test';

import {
  customizeChangeTitle,
  customizeChangeTitleFromPayload,
} from '../../packages/postgres-provider/src/change-title.js';
import { customizeDecisionTitle } from '../../apps/api/src/staff-identity.js';

// OWNER-JOURNEYS-5 review round (ruling 4, F3): a saved design is named by the
// record type and what changes, the same on Customize (the owner's or the
// assistant's request line) and on Decisions (the owner's or a second
// approver's row), from the change's own payload.
const design = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Outgoing funds',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    { kind: 'addLink', entity: 'e', target: 't', label: 'Supplier' },
    { kind: 'addLineTable', entity: 'e', label: 'Allocate funds', fields: [] },
  ],
};

test('a design is named by its record type and "new record type", and counts the rest', () => {
  assert.equal(
    customizeChangeTitle(design),
    'Outgoing funds: new record type and 2 more changes',
  );
  // Whatever order its members come in.
  assert.equal(
    customizeChangeTitle({ ...design, patches: [...design.patches].reverse() }),
    'Outgoing funds: new record type and 2 more changes',
  );
  assert.equal(
    customizeChangeTitle({ kind: 'changeSet', patches: [design.patches[0]] }),
    'Outgoing funds: new record type',
  );
});

// BATCH-250B (review R7): every record type a set creates is named (the
// first three, then "and N more"), and a staff role or any other change in
// the same set is counted, never hidden under the first record type's name.
test('a set creating several record types names each of them', () => {
  const type = (label: string) => ({ kind: 'addRecordType', label });
  assert.equal(
    customizeChangeTitle({
      kind: 'changeSet',
      patches: [
        type('Dispatch orders'),
        { kind: 'addLink', label: 'Customer' },
        type('Customer bill'),
      ],
    }),
    'Dispatch orders and Customer bill: new record types and 1 more change',
  );
  assert.equal(
    customizeChangeTitle({
      kind: 'changeSet',
      patches: [type('A'), type('B'), type('C')],
    }),
    'A, B and C: new record types',
  );
  assert.equal(
    customizeChangeTitle({
      kind: 'changeSet',
      patches: [
        type('A'),
        type('B'),
        type('C'),
        type('D'),
        { kind: 'saveStaffRole', role: { label: 'Picker' } },
      ],
    }),
    'A and 3 more: new record types and 1 more change',
  );
});

test('Customize and Decisions say the same words for the same change', () => {
  const payload = Buffer.from(JSON.stringify(design));
  // Decisions: the terms the person's review shows (one patch, its change).
  const terms = {
    targets: [
      {
        diff: 'Entries of "Outgoing funds" count toward …',
        patches: [{ patch: 'p', change: design }],
      },
    ],
  };
  assert.equal(
    customizeDecisionTitle(terms),
    customizeChangeTitleFromPayload(payload),
  );
  assert.equal(
    customizeDecisionTitle(terms),
    'Outgoing funds: new record type and 2 more changes',
  );
  // An upgrade's several patches read as one change set.
  assert.equal(
    customizeDecisionTitle({
      targets: [
        {
          patches: [
            { change: design.patches[1] },
            { change: design.patches[0] },
          ],
        },
      ],
    }),
    'Outgoing funds: new record type and 1 more change',
  );
  // Terms naming no patch leave the database's label in place.
  assert.equal(customizeDecisionTitle({ targets: [{ diff: 'x' }] }), undefined);
});

test('single changes keep their words; nothing reads "Linked change"', () => {
  assert.equal(
    customizeChangeTitle({ kind: 'addField', field: { label: 'Dock <note>' } }),
    'New field Dock <note>',
  );
  assert.equal(
    customizeChangeTitle({ kind: 'saveStaffRole', role: { label: 'Picker' } }),
    'Staff role Picker',
  );
  assert.equal(
    customizeChangeTitle({ kind: 'addLink', label: 'Supplier' }),
    'Supplier: new link',
  );
  assert.equal(
    customizeChangeTitle({
      kind: 'changeSet',
      patches: [
        { kind: 'addLink', label: 'Supplier' },
        { kind: 'addLineTable', label: 'Entries' },
      ],
    }),
    'Supplier: new link and 1 more change',
  );
  assert.equal(
    customizeChangeTitle({
      kind: 'changeSet',
      patches: [{ kind: 'narrowPermission' }],
    }),
    '1 change together',
  );
  assert.equal(
    customizeChangeTitle({ kind: 'narrowPermission' }),
    'A change to the application',
  );
  assert.equal(
    customizeChangeTitleFromPayload('not json'),
    'A change to the application',
  );
  // A label is one line of at most 80 characters.
  assert.equal(
    customizeChangeTitle({
      kind: 'addRecordType',
      label: 'A\n' + 'b'.repeat(100),
    }),
    ('A ' + 'b'.repeat(100)).slice(0, 80) + ': new record type',
  );
});

// MENU-VISIBILITY-1: the payload names lists by ID, so the title counts them.
test('a menu change says how many lists it hides and shows again', () => {
  const menu = (hide: string[], show: string[]) =>
    customizeChangeTitle({ kind: 'saveMenuVisibility', hide, show });
  assert.equal(menu(['a'], []), 'Menu: 1 list hidden');
  assert.equal(menu([], ['a', 'b']), 'Menu: 2 lists shown again');
  assert.equal(
    menu(['a', 'b'], ['c']),
    'Menu: 2 lists hidden, 1 list shown again',
  );
});
