/**
 * BOOKED-STAGES-1: "records cannot be edited here", one optional setting on a
 * stage. What it writes, what it refuses in words, how it joins the limit of a
 * signature, what the approver reads, and that a release which does not keep
 * it is refused.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  declaresLockedStages,
  LOCKED_STAGE_OPERATION_READER,
} from '../../packages/canonical-model/src/locked-stages.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { lockedStageRefusal } from '../../packages/compiler/src/documents.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  renderReleaseDiff,
  type CustomizationPatch,
  type DiffDefinition,
} from '../../packages/customization/src/index.js';
import { editLimitOf } from '../../packages/customization/src/signed-terms.js';

type Row = Record<string, unknown>;
const at = (local: string) => `northstar.app:${local}`;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const ORDER = at('entity.custom_work_note');
const type = (label = 'Work note'): Row => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const lines: Row = {
  kind: 'addLineTable',
  entity: ORDER,
  label: 'Lines',
  fields: [{ label: 'Description', type: 'text', required: true }],
};
const stages = (
  edit: Row = {},
  lock: readonly string[] = ['Approved'],
): Row => ({
  kind: 'declareLifecycle',
  entity: ORDER,
  initial: 'Quote',
  states: [
    { label: 'Quote' },
    { label: 'Approved' },
    { label: 'Working' },
    { label: 'Done', role: 'success' },
  ].map((s) => ({ ...s, ...(lock.includes(s.label) && { locked: true }) })),
  transitions: [
    { label: 'Approve', from: 'Quote', to: 'Approved' },
    { label: 'Revise', from: 'Approved', to: 'Quote' },
    { label: 'Start', from: 'Approved', to: 'Working' },
    { label: 'Finish', from: 'Working', to: 'Done' },
  ],
  ...edit,
});
const set = (...patches: readonly Row[]) =>
  ({ kind: 'changeSet', patches }) as unknown as CustomizationPatch;
const applied = (...chain: readonly CustomizationPatch[]): Row => {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
};
const refused = (...patches: readonly Row[]): string => {
  const result = applyCustomizationPatches(base, [set(...patches)]);
  assert.notEqual(result.status, 'applied', 'nothing was refused');
  return (result as { message: string }).message;
};
const rows = (d: Row, key: string) => (d[key] ?? []) as Row[];
const editedIn = (d: Row) => {
  const update = rows(d, 'operations').find(
    (o) => o.operationId === at('operation.custom_work_note_update'),
  )!;
  const limit = editLimitOf(update.precondition);
  return limit.kind === 'none'
    ? null
    : (limit.states ?? []).map((s) => s.split('custom_work_note_')[1]);
};
const normalized = (d: Row) =>
  structuredClone(normalizeApplicationPackage(d)) as unknown as Row;
const said = (to: Row, from: Row = base) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(from) as unknown as DiffDefinition,
    to: normalized(to) as unknown as DiffDefinition,
    storage: [],
  }).text;

test('a locked stage stops edits there and nowhere else, and is written on the stage', () => {
  const d = applied(set(type(), stages()));
  assert.deepEqual(editedIn(d), ['quote', 'working', 'done']);
  const machine = rows(d, 'stateMachines').find(
    (m) => (m.entity as Row).targetId === ORDER,
  )!;
  assert.deepEqual(
    (machine.states as Row[]).map((s) => s.editing ?? null),
    [null, 'locked', null, null],
  );
  assert.equal(lockedStageRefusal(normalized(d) as never), null);
});

test('without the setting the design has the bytes it had, and any program reads it', () => {
  const d = applied(set(type(), stages({}, [])));
  assert.equal(editedIn(d), null);
  assert.ok(!canonicalize(d as never).includes('"editing"'));
  assert.equal(declaresLockedStages(d), false);
  assert.ok(
    !postingOperationReaderFloors(normalized(d) as never).includes(
      LOCKED_STAGE_OPERATION_READER,
    ),
  );
});

test('a program that does not know the setting is kept from such a release', () => {
  const floors = postingOperationReaderFloors(
    normalized(applied(set(type(), stages()))) as never,
  );
  assert.ok(
    floors.includes(LOCKED_STAGE_OPERATION_READER),
    'an older program would serve a stage it does not know is locked',
  );
  assert.ok(OPERATION_READER_MAXIMUM >= LOCKED_STAGE_OPERATION_READER);
});

test('a record with lines keeps its narrower limit, which covers every lock', () => {
  for (const chain of [
    [type(), lines, stages()],
    [type(), stages(), lines],
  ]) {
    const d = applied(set(...chain));
    assert.deepEqual(editedIn(d), ['quote']);
    assert.equal(lockedStageRefusal(normalized(d) as never), null);
  }
});

test('a stage added later can be edited, and the locks stay', () => {
  const more = {
    kind: 'extendLifecycle',
    entity: ORDER,
    states: [{ label: 'Paused' }],
    transitions: [{ label: 'Pause', from: 'Working', to: 'Paused' }],
  } as unknown as CustomizationPatch;
  assert.deepEqual(editedIn(applied(set(type(), stages()), more)), [
    'quote',
    'working',
    'done',
    'paused',
  ]);
});

test('what cannot be locked is refused in words', () => {
  assert.equal(
    refused(type(), stages({}, ['Quote'])),
    'A new record starts in “Quote”, so it has to be possible to edit it there. Lock a later stage.',
  );
  // No way on, and not an end the owner named.
  assert.equal(
    refused(
      type(),
      stages({
        transitions: [{ label: 'Approve', from: 'Quote', to: 'Approved' }],
      }),
    ),
    'A record in “Approved” could never be edited or finished again. Add an action that leads on from it, or, if the record ends there, give that stage the meaning Success or Blocked.',
  );
  // Two locked stages that lead only to each other are no way out either.
  assert.match(
    refused(
      type(),
      stages(
        {
          transitions: [
            { label: 'Approve', from: 'Quote', to: 'Approved' },
            { label: 'Start', from: 'Approved', to: 'Working' },
            { label: 'Stop', from: 'Working', to: 'Approved' },
          ],
        },
        ['Approved', 'Working'],
      ),
    ),
    /^A record in “Approved” could never be edited or finished again\./u,
  );
  assert.equal(
    refused(type(), lines, {
      ...stages(),
      entity: at('entity.custom_work_note_lines'),
    }),
    'Lines are edited with the record they belong to. Lock a stage of that record instead.',
  );
  assert.deepEqual(
    editedIn(applied(set(type(), stages({}, ['Approved', 'Working', 'Done'])))),
    ['quote'],
    'a named end may be locked too',
  );
});

test('a release whose locked stage can still be edited is refused', () => {
  const d = normalized(applied(set(type(), stages())));
  const update = rows(d, 'operations').find(
    (o) => o.operationId === at('operation.custom_work_note_update'),
  )!;
  const kept = update.precondition;
  update.precondition = {
    kind: 'booleanPredicate',
    schemaVersion: 'v6',
    value: true,
  };
  assert.match(
    lockedStageRefusal(d as never)?.message ?? 'admitted',
    /^Records cannot be edited while they are “Approved”/u,
  );
  // An edit that asks for approval there is an edit all the same.
  update.precondition = kept;
  update.changeApproval = {
    whileIn: [{ targetId: at('state.custom_work_note_approved') }],
  };
  assert.match(
    lockedStageRefusal(d as never)?.message ?? 'admitted',
    /^Records cannot be edited while they are “Approved”/u,
  );
});

test('the approver reads where edits stop, with lines or without', () => {
  assert.ok(
    said(applied(set(type(), stages()))).includes(
      'Work note cannot be edited while it is “Approved”.',
    ),
  );
  assert.ok(
    said(applied(set(type(), lines, stages()))).includes(
      'Work note cannot be edited while it is “Approved”, “Working” or “Done”.',
    ),
  );
});

test('the stage form of Customize offers it and writes the same member', () => {
  const form = {
    kind: 'extendRecordType',
    entity: ORDER,
    initial: 'Quote',
    state_1_label: 'Quote',
    state_2_label: 'Approved',
    state_2_locked: '1',
    transition_1_label: 'Approve',
    transition_1_from: 'Quote',
    transition_1_to: 'Approved',
    transition_2_label: 'Revise',
    transition_2_from: 'Approved',
    transition_2_to: 'Quote',
  };
  const member = patchFromForm(form as never) as Row;
  assert.deepEqual(member.states, [
    { label: 'Quote' },
    { label: 'Approved', locked: true },
  ]);
  assert.equal(parseCustomizationPatch(member).status, 'parsed');
});
