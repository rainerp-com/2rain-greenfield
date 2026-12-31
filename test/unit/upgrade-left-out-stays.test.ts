/**
 * UPGRADE-REPAIR-1: what stays of a change that is left out, because records can
 * stand at it: a stage with its way on, a choice. In the place of the change, so
 * that a later change finds it by its name. And a record type is put away whole.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  parseSerializedRelease,
  serializeRelease,
} from '../../packages/customization/src/release-envelope.js';
import { putAway } from '../../packages/customization/src/put-away.js';
import { compileChain } from '../../packages/customization/src/sandbox-chain.js';
import { authoredOfStored } from '../../packages/customization/src/stored-design.js';
import { upgradeAsks } from '../../packages/customization/src/upgrade-asks.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { answeredChain, leaves } from '../helpers/answered-chain.js';
import { text } from '../helpers/bakery.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { withOurs } from '../helpers/shipped-version.js';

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

test('stages that were left out can be declared again: the old ones come back, for records stand at them', () => {
  const [type, stages] = (
    oven as unknown as { patches: unknown[] }
  ).patches.map(parsed);
  const again = (initial: string) =>
    parsed({
      kind: 'declareLifecycle',
      entity: OVEN,
      initial,
      states: [
        { label: initial, role: 'inProgress' },
        { label: 'Done', role: 'success' },
      ],
      transitions: [{ from: initial, to: 'Done', label: 'Finish' }],
    });
  const { base, chain, patchIds, origins } = answeredChain(
    firstPartyAuthored as Json,
    [type, stages],
  );
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    'apps/web/release/app.authored.json',
    'northstar.app:package.application',
  );
  const sandbox = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 90_000,
  } as const;
  const compile = (
    parent: Parameters<typeof compileCustomizationCandidate>[0]['parent'],
    all: Parameters<typeof leaves>[0][],
  ) => {
    const made = compileCustomizationCandidate({
      acknowledgement,
      base,
      chain,
      origins,
      parent,
      sandbox,
      upgradeReplay: true,
      ...(all.length && {
        answers: { live: [], all: all.map((one) => leaves(one)) },
      }),
    });
    assert.ok(made.status === 'compiled', JSON.stringify(made).slice(0, 900));
    return made;
  };
  const live = compile(
    parseCompiledApplication(
      readCompiledRelease('apps/web/release/app.compiled') as unknown,
    ).application,
    [],
  );
  const without = compile(live, [{ patchId: patchIds[1]!, member: 0 }]);
  const next = (change: CustomizationPatch) =>
    compileChain(
      {
        acknowledgement,
        base: 'tip',
        chain: [chain[0]!, change],
        startAt: 1,
        tip: serializeRelease(without),
        origins: origins.map((one) => ({ ...one, differentBase: false })),
      },
      sandbox,
    );
  // The compiler takes them on top of the design without stages, saved ones
  // and all: a record that stands at “Hot” still does.
  const back = next(again('Cold'));
  assert.ok(back.status === 'compiled', JSON.stringify(back).slice(0, 900));
  const design = JSON.parse(
    new TextDecoder().decode(
      parseSerializedRelease(back.steps[0]!.release).normalizedDefinitionBytes,
    ),
  ) as Json;
  const machine = rows(design, 'stateMachines').find(({ machineId }) =>
    String(machineId).includes('custom_oven'),
  );
  assert.deepEqual(
    (machine!.states as Json[]).map(({ label }) => label),
    ['Cold', 'Hot', 'Done'],
  );
  // The column starts a new record where it always did: said in plain words.
  const other = next(again('New'));
  assert.ok(other.status === 'unsupported');
  assert.match(other.message, /choose “Cold” as the first stage/u);

  // They add a step out of the old stage, and one more version of ours comes.
  const further = [
    again('Cold'),
    parsed({
      kind: 'extendLifecycle',
      entity: OVEN,
      states: [],
      transitions: [{ from: 'Hot', to: 'Done', label: 'Cool' }],
    }),
    parsed(text('Crate count')),
    // It names a stage that was away by its ID.
    parsed({
      kind: 'declareStepDeadline',
      entity: OVEN,
      state: `${NS}state.custom_oven_cold`,
      days: '2',
    }),
  ];
  const lived = compileChain(
    {
      acknowledgement,
      base: 'tip',
      chain: [chain[0]!, ...further],
      startAt: 1,
      tip: serializeRelease(without),
      origins: [0, 2, 3, 4, 5].map((index) => ({
        patchId: later(index),
        differentBase: false,
      })),
    },
    sandbox,
  );
  assert.ok(lived.status === 'compiled', JSON.stringify(lived).slice(0, 900));
  function later(index: number) {
    return patchIds[index] ?? `00000000-0000-4000-8000-00000000000${index}`;
  }
  const whole = [...chain, ...further];
  const from = whole.map((_, index) => ({
    patchId: later(index),
    differentBase: true,
    ...(index === 0 && { parent: base }),
    ...(index === 2 && {
      parent: authoredOfStored(without.normalizedDefinitionBytes),
    }),
  }));
  const answers = [leaves({ patchId: patchIds[1]!, member: 0 })];
  const made = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: whole,
    origins: from,
    parent: parseSerializedRelease(lived.steps.at(-1)!.release),
    sandbox,
    upgradeReplay: true,
    answers: { live: answers, all: answers },
  });
  assert.ok(made.status === 'compiled', JSON.stringify(made).slice(0, 900));
  const ovens = (bytes: Uint8Array) => {
    const found = rows(
      JSON.parse(new TextDecoder().decode(bytes)),
      'stateMachines',
    ).find(({ machineId }) => String(machineId).includes('custom_oven'))!;
    return {
      stages: (found.states as Json[]).map(({ label }) => label),
      steps: (found.transitions as Json[]).map(({ label }) => label).toSorted(),
    };
  };
  assert.deepEqual(ovens(made.normalizedDefinitionBytes), {
    stages: ['Cold', 'Hot', 'Done'],
    steps: ['Cool', 'Finish'],
  });
  // Ours has a "Crate count" of its own then: the company is asked, and only
  // about that.
  const asks = upgradeAsks({
    base: withOurs([{ label: 'Crate count' }], '1.1.0') as never,
    retained: base as never,
    chain: whole,
    origins: from,
    activeRoleKeys: undefined,
    live: answers,
  });
  assert.deepEqual(
    asks?.map(({ place }) => place.patchId),
    [later(4)],
  );
});

test('a link that may be empty today is no must again because the change that let it be empty is left out', () => {
  const link = (relationId: string, required: boolean) => ({
    relationId,
    required,
    sourceEntity: { targetId: OVEN },
    targetEntity: { targetId: `${NS}entity.item` },
  });
  const theirs = `${NS}relation.custom_oven_item`;
  const ours = `${NS}relation.item_location`;
  const design = {
    entities: [{ entityId: OVEN }],
    relations: [link(theirs, true), link(ours, true)],
  } as Json;
  const live = {
    ...design,
    relations: [link(theirs, false), link(ours, false)],
  };
  putAway(design, live, live);
  assert.deepEqual(
    rows(design, 'relations').map(({ required }) => required),
    // What ours asks is ours to say.
    [false, true],
  );
});
