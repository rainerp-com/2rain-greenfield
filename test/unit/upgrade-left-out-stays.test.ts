/**
 * UPGRADE-REPAIR-1: what stays of a change that is left out, because records can
 * stand at it: a stage with its way on, a choice. In the place of the change, so
 * that a later change finds it by its name. And a record type is put away whole.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { answeredChain, leaves } from '../helpers/answered-chain.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
const OVEN = `${NS}entity.custom_oven`;
const parsed = (change: unknown) => {
  const made = parseCustomizationPatch(change);
  assert.ok(made.status === 'parsed', JSON.stringify(made).slice(0, 600));
  return made.patch;
};
const rows = (design: unknown, table: string) =>
  ((design as Json)[table] ?? []) as Json[];

const oven = parsed({
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Oven',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Fuel', type: 'choice', options: ['Gas', 'Wood'] },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: OVEN,
      initial: 'Cold',
      states: [
        { label: 'Cold', role: 'inProgress' },
        { label: 'Hot', role: 'success' },
      ],
      transitions: [{ from: 'Cold', to: 'Hot', label: 'Heat' }],
    },
  ],
});

/** The chain on its own version, without the change at `gone`. */
function without(changes: readonly CustomizationPatch[], gone: number) {
  const { base, chain, patchIds, origins } = answeredChain(
    firstPartyAuthored as Json,
    changes,
  );
  return replayCustomizationPatches(base, chain, origins, undefined, {
    live: [],
    liveChanges: 0,
    all: [leaves({ patchId: patchIds[gone]!, member: 0 })],
  });
}

test('a stage that is left out stays with its way on, and a later change that names it stands', () => {
  const cooling = parsed({
    kind: 'extendLifecycle',
    entity: OVEN,
    states: [{ label: 'Cooling', role: 'attention' }],
    transitions: [
      { from: 'Hot', to: 'Cooling', label: 'Let it cool' },
      { from: 'Cooling', to: 'Cold', label: 'Cooled' },
    ],
  });
  const later = parsed({
    kind: 'extendLifecycle',
    entity: OVEN,
    states: [],
    transitions: [{ from: 'Cooling', to: 'Hot', label: 'Heat again' }],
  });
  const made = without([oven, cooling, later], 1);
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 900));
  const machine = rows(made.authored, 'stateMachines').find(({ states }) =>
    (states as Json[]).some(({ label }) => label === 'Cooling'),
  );
  assert.ok(machine, 'the stage is gone, and a record can stand at it');
  assert.deepEqual(
    (machine.states as Json[]).map(({ label }) => label),
    ['Cold', 'Hot', 'Cooling'],
  );
  assert.deepEqual(
    (machine.transitions as Json[]).map(({ label }) => label).toSorted(),
    ['Cooled', 'Heat', 'Heat again'],
    'the step into the stage goes, every step out of it stays',
  );
});

test('a choice that is left out can still be picked, and is not added a second time', () => {
  const pellets = parsed({
    kind: 'addChoice',
    enumField: `${NS}field.custom_oven_fuel`,
    option: 'Pellets',
  });
  const made = without([oven, pellets], 1);
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 900));
  const options = (design: unknown) =>
    (
      rows(design, 'fields').find(
        ({ fieldId }) => fieldId === `${NS}field.custom_oven_fuel`,
      )!.fieldType as { options: Json[] }
    ).options.map(({ label }) => label);
  assert.deepEqual(options(made.authored), ['Gas', 'Wood', 'Pellets']);
  // Whoever adds it once more reads that it is there.
  const again = applyCustomizationPatches(made.authored, [pellets]);
  assert.notEqual(again.status, 'applied');
  // It is the same choice as before, by its ID: what is saved is found.
  const before = applyCustomizationPatches(firstPartyAuthored as Json, [
    oven,
    pellets,
  ]);
  assert.ok(before.status === 'applied');
  assert.deepEqual(
    rows(made.authored, 'fields'),
    rows(before.authored, 'fields'),
  );
});

test('a record type under another name keeps its identity beside the first record type of a newer version', () => {
  const type = (label: string) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  });
  const theirs = parsed(type('Bay'));
  const { base, chain, patchIds, origins } = answeredChain(
    firstPartyAuthored as Json,
    [theirs],
  );
  const ours = applyCustomizationPatches(base, [theirs]);
  assert.ok(ours.status === 'applied');
  const next = JSON.parse(
    JSON.stringify(ours.authored).replaceAll('custom_bay', 'custom_our_bay'),
  ) as Json;
  const made = replayCustomizationPatches(next, chain, origins, undefined, {
    live: [],
    liveChanges: 0,
    all: [
      {
        ...leaves({ patchId: patchIds[0]!, member: 0 }),
        answer: { do: 'change', to: type('Berth') },
      },
    ],
  });
  // The menu of all record types came with theirs, and stands in ours already.
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 900));
  assert.equal(
    rows(made.authored, 'entities').find(
      ({ entityId }) => entityId === `${NS}entity.custom_bay`,
    )?.label,
    'Berth',
  );
});
