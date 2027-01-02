/**
 * CHANGE-ACT, without a database: what an action that is live asks for from
 * today, and what of it has to be filled in. What the change writes, what it
 * leaves alone, what whoever approves it reads, what is refused in either order,
 * and how the other doors know that it is a must.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '@north-star/canonical-model';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { givenTextProblem } from '../../packages/canonical-model/src/given-text.js';
import {
  ASKED_VALUE_OPERATION_READER,
  compiledMoveConditions,
  declaresAskedValue,
  moveConditionProblem,
  mustFillOf,
} from '../../packages/canonical-model/src/move-condition.js';
import {
  outsideAsks,
  outsideStanding,
} from '../../packages/canonical-model/src/outside-form.js';
import { asksChangedWords } from '../../packages/runtime/src/record-approvals.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import {
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  actionAskingSentence,
  askingOf,
  draftActionAsking,
} from '../../packages/customization/src/lifecycle-action.js';
import {
  askZibbet,
  companyWith,
  entity as zoneEntity,
  field as zoneField,
  formOf,
} from '../helpers/outside-form-design.js';

type Row = Record<string, unknown>;
const N = 'northstar.app';
const WUG = `${N}:entity.custom_wug`;
const f = (name: string) => `${N}:field.custom_wug_${name}`;
const OWNER = `${N}:relation.custom_wug_owner`;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const SETUP = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Blick',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addRecordType',
      label: 'Wug',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Note', type: 'text' },
        { label: 'Day', type: 'date' },
        { label: 'Safe', type: 'yesNo' },
        { label: 'Loss', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: WUG,
      label: 'Owner',
      target: `${N}:entity.custom_blick`,
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: WUG,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Shut' }, { label: 'Gone' }],
      transitions: [
        { label: 'Shut it', from: 'Open', to: 'Shut' },
        { label: 'Drop', from: 'Open', to: 'Gone' },
        { label: 'Leave', from: 'Shut', to: 'Gone' },
      ],
    },
  ],
};
const LATER = {
  kind: 'declareLinkLater',
  entity: WUG,
  links: [OWNER],
  change: 'yes',
};
const YES = { kind: 'requireApproval', entity: WUG, action: 'Shut it' };
const asking = (
  asks: readonly string[],
  mustFill?: readonly string[],
  action = 'Shut it',
) => ({
  kind: 'extendLifecycle',
  entity: WUG,
  states: [],
  transitions: [],
  asking: [{ action, asks, ...(mustFill && { mustFill }) }],
});
const guard = (field: string, more: Row = {}) => ({
  kind: 'guardMove',
  entity: WUG,
  action: 'Shut it',
  requires: { kind: 'textGiven', field },
  ...more,
});
const member = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.ok(result.status === 'parsed', JSON.stringify(result));
  return result.patch;
};
const after = (...changes: readonly unknown[]) =>
  applyCustomizationPatches(base, [SETUP, ...changes].map(member));
const applied = (...changes: readonly unknown[]) => {
  const outcome = after(...changes);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Row;
};
const refused = (...changes: readonly unknown[]) => {
  const outcome = after(...changes);
  assert.notEqual(outcome.status, 'applied', 'the change was accepted');
  return (outcome as { message: string }).message;
};
const machineOf = (design: unknown) =>
  ((design as Row).stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === WUG,
  )!;
const moveOf = (design: unknown, label = 'Shut it') =>
  (machineOf(design).transitions as Row[]).find((t) => t.label === label)!;

test('it says all that the action asks for, and touches no other action', () => {
  const plain = applied();
  const asked = applied(asking([f('note'), f('safe')], [f('safe')]));
  assert.deepEqual(askingOf(moveOf(asked)), {
    asks: [f('note'), f('safe')],
    mustFill: [f('safe')],
  });
  for (const other of ['Drop', 'Leave'])
    assert.deepEqual(moveOf(asked, other), moveOf(plain, other));
  // Said again it is all of it: what is not named goes, with its must.
  const other = applied(
    asking([f('note'), f('safe')], [f('safe')]),
    asking([f('day')]),
  );
  assert.deepEqual(askingOf(moveOf(other)), { asks: [f('day')], mustFill: [] });
  // And to the byte what it was, when it asks for nothing any more.
  assert.deepEqual(
    applied(asking([f('note')], [f('note')]), asking([])),
    plain,
  );
  assert.match(refused(asking([])), /ask for exactly this already/u);
});

test('a check that something is filled in is the same word; every other check stands', () => {
  const both = applied(guard(f('note')), asking([f('note')]));
  assert.deepEqual(askingOf(moveOf(both)), {
    asks: [f('note')],
    mustFill: [],
  });
  // One on a field the action never asked for is no part of it.
  const beside = applied(guard(f('note')), asking([f('day')], [f('day')]));
  assert.deepEqual(
    (moveOf(beside).conditions as Row[]).map((c) => c.fieldId),
    [f('note'), f('day')],
  );
  const gone = applied(
    guard(f('note')),
    asking([f('day')], [f('day')]),
    asking([]),
  );
  assert.deepEqual(
    (moveOf(gone).conditions as Row[]).map((c) => c.fieldId),
    [f('note')],
  );
});

test('what cannot be asked is refused in words', () => {
  assert.match(
    refused(asking([f('note')], [f('day')])),
    /is something that “Shut it” asks for/u,
  );
  assert.match(
    refused(asking([f('note'), f('note')])),
    /only for fields of its own record/u,
  );
  assert.match(
    refused(asking([`${N}:field.custom_blick_name`])),
    /only for fields of its own record/u,
  );
  assert.match(refused(asking([f('note')], undefined, 'Fly')), /Fly/u);
  assert.match(
    refused(asking([OWNER])),
    /“Owner” once that link may be filled in on a saved record/u,
  );
});

const every = (design: unknown) =>
  new Set(
    ((design as Row).stateMachines as Row[]).map((m) => String(m.machineId)),
  );
const problemOf = (design: Row) => {
  const whole = normalizeApplicationPackage(design as never);
  return (
    moveConditionProblem(whole, every(whole))?.rule ??
    givenTextProblem(whole)?.rule ??
    null
  );
};

test('a link is asked for where it can be filled in, whichever change came last', () => {
  assert.equal(problemOf(applied(LATER, asking([OWNER], [OWNER]))), null);
  assert.match(
    refused(LATER, YES, asking([OWNER])),
    /needs a yes first.*“Owner” with an action before it/u,
  );
  // The approval came afterwards: the design is refused all the same.
  assert.match(
    String(problemOf(applied(LATER, asking([OWNER]), YES))),
    /needs a yes cannot ask for a link/u,
  );
  // The link may not change any more: the action could never be made.
  assert.match(
    String(
      problemOf(
        applied(LATER, asking([OWNER], [OWNER]), { ...LATER, change: 'no' }),
      ),
    ),
    /asks for a link of its own record that may be changed/u,
  );
});

test('a runtime before this one refuses such a design, and no other', () => {
  const floors = (design: Row) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(design as never) as never,
    );
  const asked = applied(asking([f('note')], [f('note')]));
  assert.ok(declaresAskedValue(normalizeApplicationPackage(asked as never)));
  assert.ok(floors(asked).includes(ASKED_VALUE_OPERATION_READER));
  // Asked without a must, or a text that a check wants, is what it was before.
  for (const older of [applied(asking([f('note')])), applied(guard(f('note')))])
    assert.ok(!floors(older).includes(ASKED_VALUE_OPERATION_READER));
});

test('every door reads the same must', () => {
  const design = normalizeApplicationPackage(
    applied(
      LATER,
      asking([f('note'), f('loss'), OWNER], [f('loss'), OWNER]),
    ) as never,
  );
  const conditions = compiledMoveConditions(
    design,
    machineOf(design) as never,
    moveOf(design) as never,
  )!;
  assert.deepEqual([...mustFillOf({ conditions })].sort(), [f('loss'), OWNER]);
  const owner = conditions.find((c) => 'link' in c && c.link) as Row;
  assert.equal(owner.fieldLabel, 'Owner');
});

test('whoever approves it reads what changes, and once', () => {
  const name = (id: string) => id.split('_').at(-1)!;
  const nothing = { asks: [], mustFill: [] };
  const now = { asks: [f('note'), f('day')], mustFill: [f('day')] };
  assert.equal(
    actionAskingSentence('Wug', 'Shut it', name, nothing, now, true),
    'From today “Shut it” on Wug asks for “note” and “day”. “day” has to be filled in: without it “Shut it” is refused, wherever it is made. What the record has already counts. “note” may stay empty. Access change: whoever may do “Shut it” writes “note” and “day” with it, also over what is there already, without the right to edit Wug. Requests for a yes to “Shut it” that wait, and a yes that nobody used yet, are taken back when this goes live. Whoever asked reads it on the record and asks again.',
  );
  assert.equal(
    actionAskingSentence('Wug', 'Shut it', name, now, nothing, false),
    'From today “Shut it” on Wug asks for nothing. It asks for “note” or “day” no more; what was filled in stays on the records.',
  );
  assert.equal(
    actionAskingSentence('Wug', 'Shut it', name, now, now, false),
    '',
  );
  // Whoever does it may edit the record as well: nobody writes more than before.
  assert.doesNotMatch(
    actionAskingSentence('Wug', 'Shut it', name, nothing, now, true, true),
    /right to edit/u,
  );
  assert.deepEqual(
    moveConditionLines(
      normalizeApplicationPackage(applied() as never) as never,
      normalizeApplicationPackage(
        applied(asking([f('note')], [f('note')])) as never,
      ) as never,
    ),
    [],
    'the same is said a second time',
  );
});

test('whoever asked for a yes reads what the action asks for since', () => {
  const none = {
    asks: [],
    asksNoMore: [],
    must: [],
    mustNoMore: [],
    ended: 0,
    added: 0,
  };
  assert.equal(asksChangedWords(none), '');
  assert.equal(
    asksChangedWords({
      ...none,
      asks: ['Slip', 'Day'],
      must: ['Slip', 'Note'],
      asksNoMore: ['Hue'],
      ended: 2,
    }),
    'It asks for “Slip” now, and it has to be filled in. It asks for “Day” now. “Note” has to be filled in now. It asks for “Hue” no more. Something that was checked before it is not checked any more.',
  );
});

test('the form of Customize drafts the change that the assistant drafts', () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(
      applied(LATER, asking([f('note')], [f('note')])) as never,
    ) as never,
  ).lifecycleActions!;
  const wug = targets.find(({ entity }) => entity === WUG)!;
  assert.deepEqual(wug.fields.map(({ label }) => label).sort(), [
    'Day',
    'Loss',
    'Name',
    'Note',
    'Owner',
    'Safe',
  ]);
  assert.deepEqual(
    wug.actions!.find(({ label }) => label === 'Shut it'),
    {
      label: 'Shut it',
      asks: [f('note')],
      mustFill: [f('note')],
    },
  );
  // A must that was ticked alone is asked for as well.
  assert.deepEqual(
    member(
      draftActionAsking(targets, {
        entity: WUG,
        action: 'Shut it',
        asks: [f('note')],
        mustFill: [OWNER],
      }),
    ),
    member(asking([f('note'), OWNER], [OWNER])),
  );
  assert.throws(
    () =>
      draftActionAsking(targets, {
        entity: WUG,
        action: 'Fly',
        asks: [],
        mustFill: [],
      }),
    /Choose a listed action/u,
  );
});

test('a form for people outside asks for the must of its action', () => {
  const must = (asks: string[], mustFill: string[]) => ({
    kind: 'extendLifecycle',
    entity: zoneEntity('zibbet'),
    states: [],
    transitions: [],
    asking: [{ action: 'Take it on', asks, mustFill }],
  });
  const note = zoneField('zibbet_note');
  const { design, said } = companyWith(
    askZibbet({ step: `${N}:operation.custom_zibbet_action_take_it_on` }),
    must([note], [note]),
  );
  assert.equal(said, null);
  const asks = outsideAsks(design, formOf(design, 'Ask for a gadget'));
  assert.deepEqual(
    asks.map(({ kind, brought, about }) => [kind, brought, about]),
    [['textGiven', 'filledIn', note]],
  );
  // What a member of staff would be asked at the press, they are asked here.
  const stands = (state: 'press' | 'met') =>
    outsideStanding(asks, [{ key: asks[0]!.key, asked: 'yes', state }]).missing;
  assert.deepEqual(
    stands('press').map(({ about }) => about),
    [note],
  );
  assert.deepEqual(stands('met'), []);
});

test('a rule judged before the action writes, and the value it looks at, do not go together', () => {
  const press = `${N}:operation.custom_wug_action_shut_it`;
  const rule = (field: string) => ({
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion: 'v6',
      ruleId: `${N}:rule.custom_wug_small`,
      targetId: WUG,
      boundOperationIds: [press],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'Bring slip S-1.',
      fieldAnchors: [field],
      predicate: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'equal',
        left: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field,
          select: 'value',
        },
        right: {
          kind: 'literal',
          schemaVersion: 'v6',
          scalar: { kind: 'text', value: 'S-1' },
        },
      },
    },
  });
  const wrong =
    /“Shut it” has a rule that looks at “Note” before the action writes it down: “Bring slip S-1\.”/u;
  assert.match(refused(rule(f('note')), asking([f('note')])), wrong);
  assert.match(
    refused(rule(f('note')), asking([f('note')], [f('note')])),
    wrong,
  );
  assert.match(
    refused(asking([f('note')], [f('note')]), rule(f('note'))),
    wrong,
  );
  // Anything else it may ask for, and another action asks for the same value.
  applied(rule(f('note')), asking([f('day')], [f('day')]));
  applied(rule(f('note')), asking([f('note')], [f('note')], 'Drop'));
});
