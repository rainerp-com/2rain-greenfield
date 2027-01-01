/**
 * CHANGE-JOIN-1: the musts of two readers, without a database, on record types
 * that no code names. A link that an older record is asked for in an edit can be
 * chosen by whoever edits it; a closed part is closed alone as well; whoever
 * approves reads who writes a box from today.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '@north-star/canonical-model';
import { olderLinksProblem } from '../../packages/canonical-model/src/older-links.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import {
  openedKinds,
  partWaits,
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
  STAFF_PARTS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { DESIGN } from '../helpers/live-chance.js';
import { entity, id, life } from '../helpers/record-follows-fixture.js';
import {
  entity as roleEntity,
  field as roleField,
  hide,
  JOB,
  permission,
  roleReadsRelease,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const ZORBLE = entity('zorble');
const SHELF = id('relation', 'zorble_shelf');
const NOTE = id('field', 'zorble_note');
const type = (label: string): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Note', type: 'text' },
  ],
});
const shelf = (more: Json = {}): Json => ({
  kind: 'addLink',
  entity: ZORBLE,
  label: 'Shelf',
  target: entity('shelf'),
  ...more,
});
const ASKED = { required: true, olderRecords: 'whenEdited' };
const later = (change: 'yes' | 'no', more: Json = {}): Json => ({
  kind: 'declareLinkLater',
  entity: ZORBLE,
  links: [SHELF],
  change,
  ...more,
});
const made = (...changes: readonly Json[]) =>
  applyCustomizationPatches(
    DESIGN,
    [type('Shelf'), type('Zorble'), ...changes].map((one) =>
      CustomizationPatchSchema.parse(one),
    ),
  );
const said = (...changes: readonly Json[]): string => {
  const done = made(...changes);
  return done.status === 'applied'
    ? 'applied'
    : String((done as unknown as Json).message);
};
const applied = (...changes: readonly Json[]) => {
  const done = made(...changes);
  assert.ok(done.status === 'applied', JSON.stringify(done));
  return normalizeApplicationPackage(done.authored as never);
};
const told = (from: readonly Json[], to: readonly Json[]) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    storage: [],
    from: applied(...from) as never,
    to: applied(...from, ...to) as never,
  }).text;

test('a link is asked of an older record only where whoever edits it can choose it', () => {
  assert.match(
    said(shelf(ASKED)),
    /“Shelf” of Zorble cannot be asked of an older record when it is edited: it cannot be chosen on a saved record/u,
  );
  assert.equal(said(shelf({ ...ASKED, olderRecords: 'newOnly' })), 'applied');
  // Said in one set with it: whichever of the two came last.
  const both: Json = {
    kind: 'changeSet',
    patches: [shelf(ASKED), later('yes')],
  };
  assert.equal(said(both), 'applied');
  // Not taken off while it is asked.
  assert.match(
    said(both, later('no')),
    /cannot be asked of an older record when it is edited/u,
  );
});

test('a link that is chosen in some stages only is not asked in the others', () => {
  const stages = life(
    'zorble',
    [{ label: 'Open' }, { label: 'Ready' }, { label: 'Closed' }],
    [
      { label: 'Prepare', from: 'Open', to: 'Ready' },
      { label: 'Close', from: 'Ready', to: 'Closed' },
    ],
  );
  const states = (
    applied(stages) as unknown as {
      stateMachines: { entity: { targetId: string }; states: Json[] }[];
    }
  ).stateMachines.find((one) => one.entity.targetId === ZORBLE)!.states;
  const open = String(states.find(({ label }) => label === 'Open')!.stateId);
  const set = (more: Json): Json => ({
    kind: 'changeSet',
    patches: [shelf(ASKED), later('yes', more)],
  });
  assert.match(said(stages, set({ stages: [open] })), /in some stages only/u);
  assert.equal(said(stages, set({})), 'applied');
});

test('the links of lines are chosen at the start, so they are never asked later', () => {
  const lines: Json = {
    kind: 'addLineTable',
    entity: ZORBLE,
    label: 'Parts',
    fields: [{ label: 'What', type: 'text' }],
  };
  const line = (applied(lines).entities as unknown as Json[])
    .map(({ entityId }) => String(entityId))
    .find((one) => one.startsWith(`${ZORBLE}_`))!;
  assert.match(
    said(lines, { ...shelf(ASKED), entity: line }),
    /cannot be chosen on a saved record/u,
  );
});

test('a design without such a link is asked nothing', () => {
  assert.equal(
    olderLinksProblem({ relations: [], operations: [] }, String),
    null,
  );
});

test('the approver reads one thing about the older records, not two', () => {
  const now = told([], [shelf({ required: true, olderRecords: 'newOnly' })]);
  assert.match(now, /may have nothing in it and stay as they are/u);
  assert.doesNotMatch(now, /cannot be given it yet/u);
  assert.match(told([], [shelf()]), /cannot be given it yet/u);
});

test('the approver reads who writes a box that an action asks for from today', () => {
  const stages = life(
    'zorble',
    [{ label: 'Open' }, { label: 'Closed' }],
    [{ label: 'Close', from: 'Open', to: 'Closed' }],
  );
  const asking = (asks: readonly string[]): Json => ({
    kind: 'extendLifecycle',
    entity: ZORBLE,
    states: [],
    transitions: [],
    asking: [{ action: 'Close', asks }],
  });
  const before = [stages, shelf(), later('yes')];
  assert.match(
    told(before, [asking([NOTE])]),
    /whoever may do “Close” writes “Note” with it, also over what is there already, without the right to edit Zorble/u,
  );
  // A link is filled in by whoever may change it, and never written over.
  assert.doesNotMatch(
    told(before, [asking([SHELF])]),
    /without the right to edit/u,
  );
  // What was asked for already is no news.
  assert.doesNotMatch(
    told([...before, asking([NOTE])], [asking([])]),
    /without the right to edit/u,
  );
});

test('a box that is asked in an edit is not hidden from who edits and never adds', () => {
  const CODE = roleField(`${JOB}_code`);
  const design = (olderRecords: string, edits: boolean) =>
    roleReadsRelease(
      {
        kind: 'addField',
        entity: roleEntity(JOB),
        field: { label: 'Code', type: 'text', required: true, olderRecords },
      },
      (authored: Json) => ({
        kind: 'saveStaffRole',
        role: {
          roleKey: TECHNICIAN,
          label: 'Technician',
          applicationPermissions: (authored.permissions as Json[])
            .map((one) => String(one.permissionId))
            .filter(
              (one) =>
                one.includes(':permission.custom_') &&
                one !== permission(`${JOB}_create`) &&
                (edits || one !== permission(`${JOB}_update`)),
            ),
        },
      }),
      hide(JOB, CODE),
    );
  assert.throws(
    () => design('whenEdited', true),
    /“Code” cannot be hidden from “Technician”: it is asked for when somebody edits/u,
  );
  for (const [older, edits] of [
    ['newOnly', true],
    ['whenEdited', false],
  ] as const)
    assert.doesNotThrow(
      () => design(older, edits),
      `${older} ${String(edits)}`,
    );
});

test('a part that is closed is closed alone, also of a kind that needs no yes', () => {
  const everything = openedKinds([
    ...STAFF_KINDS_OPENABLE,
    ...STAFF_KINDS_AFTER_OWN_REVIEW,
    ...STAFF_PARTS_OPENABLE,
  ]);
  const box = (more: Json = {}) => ({
    kind: 'addField',
    entity: ZORBLE,
    field: { label: 'Colour', type: 'text', required: true, ...more },
  });
  const approval = (more: Json = {}) => ({
    kind: 'requireApproval',
    entity: ZORBLE,
    action: 'Close',
    ...more,
  });
  for (const opened of [openedKinds(null), everything]) {
    assert.equal(partWaits(box(), opened), false);
    assert.equal(partWaits(box({ olderRecords: 'whenEdited' }), opened), true);
    assert.equal(partWaits(approval(), opened), false);
    assert.equal(partWaits(approval({ argumentFields: [NOTE] }), opened), true);
  }
});
