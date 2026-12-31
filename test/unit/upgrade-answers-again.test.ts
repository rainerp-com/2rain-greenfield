import assert from 'node:assert/strict';
import test from 'node:test';

import {
  answerKept,
  answersNew,
  parseCustomizationPatch,
  withAnswers,
  type UpgradeAnswer,
} from '../../packages/customization/src/index.js';
import {
  answered,
  answeredMembers,
  answersKnownTo,
} from '../../packages/customization/src/upgrade-answers.js';
import { putAway } from '../../packages/customization/src/put-away.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import {
  leftOpen,
  upgradeStandsOf,
} from '../../packages/customization/src/upgrade-stands.js';
import { leaves } from '../helpers/answered-chain.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';

/** UPGRADE-REPAIR-1: one place answered in more than one version of ours. Each
 * later change of the company speaks of a stage by the name it had when that
 * change was made. */
const OVEN = 'northstar.app:entity.custom_oven';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`;
const parsed = (change: unknown) => {
  const made = parseCustomizationPatch(change);
  assert.ok(made.status === 'parsed', JSON.stringify(made));
  return made.patch;
};
const stages = (label: string) => ({
  kind: 'extendLifecycle',
  entity: OVEN,
  states: [{ label }],
  transitions: [{ from: 'Hot', to: label, label: `To ${label}` }],
});
const step = (from: string, label: string) => ({
  kind: 'extendLifecycle',
  entity: OVEN,
  states: [],
  transitions: [{ from, to: 'Hot', label }],
});
const answer = (label: string): UpgradeAnswer => ({
  patchId: id(0),
  member: 0,
  findings: [{ code: 'ID_COLLISION', subject: 'x' }],
  from: 'a'.repeat(64),
  answer: { do: 'change', to: stages(label) },
});
const froms = (
  chain: readonly unknown[],
  answers: readonly UpgradeAnswer[],
): unknown[] =>
  answeredMembers(
    chain.map(parsed),
    chain.map((_, index) => id(index)),
    answered(answers),
  )
    .slice(1)
    .map(
      ([patch]) =>
        (patch as ReturnType<typeof step> & object).transitions[0]!.from,
    );

test('a place that is answered again in a later version is new, and every later change means what it said', () => {
  // "Ready" is made, and a step from it. A new version brings its own: it is
  // called "Packed" now, and the next step is drafted from "Packed".
  const first = answerKept(answer('Packed'), [], 2);
  const live = withAnswers([], [first]);
  const chain = [
    stages('Ready'),
    step('Ready', 'Back'),
    step('Packed', 'Undo'),
  ];
  assert.deepEqual(froms(chain, live), ['Packed', 'Packed']);
  // The company makes a stage "Ready" of its own later: that is another one.
  assert.deepEqual(
    froms([...chain, step('Ready', 'Again')], live),
    ['Packed', 'Packed', 'Ready'],
    'a later change was read as if it were older than the answer',
  );

  // The next version brings "Packed" as well, and the same place is answered.
  const second = answerKept(answer('Wrapped'), live, 3);
  const now = withAnswers(live, [second]);
  assert.equal(now.length, live.length);
  assert.deepEqual(
    answersNew(now, live),
    [second],
    'the second answer to one place is not seen',
  );
  assert.deepEqual(answersNew(live, live), []);
  assert.deepEqual(froms(chain, now), ['Wrapped', 'Wrapped']);
  assert.deepEqual(
    froms([...chain, step('Wrapped', 'Later'), step('Packed', 'Own')], now),
    ['Wrapped', 'Wrapped', 'Wrapped', 'Packed'],
  );
  // What a change with this number knew of it.
  const known = (index: number) =>
    answersKnownTo(index, now).map(({ answer: one }) =>
      one.do === 'change'
        ? (one.to as ReturnType<typeof stages>).states[0]!.label
        : null,
    );
  assert.deepEqual([1, 2, 3].map(known), [[], ['Packed'], ['Wrapped']]);
});

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
const base = firstPartyAuthored as Json;
const entity = (name: string) => `${NS}entity.custom_${name}`;
const type = (label: string, fields: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }, ...fields],
});
const link = (label: string, to: string) => ({
  kind: 'addLink',
  entity: entity('delivery'),
  label,
  target: entity(to),
});
const instead = (n: number, to: unknown, changes: number): UpgradeAnswer => ({
  ...answer(''),
  patchId: id(n),
  changes,
  answer: { do: 'change', to: to as Json },
});
/** A version of ours: with these record types of its own. */
const version = (...types: readonly string[]): Json => {
  const made = replayCustomizationPatches(
    base,
    types.map((label) => parsed(type(label))),
  );
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 900));
  return { ...(made.authored as Json), package: base.package };
};
/** The changes on a version of ours; `parents`: what they were drafted on. */
const on = (
  design: Json,
  chain: readonly unknown[],
  parents: Readonly<Record<number, Json>>,
  live: readonly UpgradeAnswer[],
  all: readonly UpgradeAnswer[],
): Json => {
  const made = replayCustomizationPatches(
    design,
    chain.map(parsed),
    chain.map((_, index) => ({
      patchId: id(index),
      differentBase: true,
      ...(parents[index] && { parent: parents[index] }),
    })),
    undefined,
    { live, all },
  );
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 1_500));
  return made.authored as Json;
};
const row = (design: Json, table: string, key: string, name: string) =>
  (design[table] as Json[]).find((one) => one[key] === `${NS}${name}`);

test('a link is led elsewhere a second time, and what named it after the first time follows', () => {
  const [oven, furnace, boiler] = [
    version('Oven'),
    version('Furnace'),
    version('Boiler'),
  ];
  const chain = [
    type('Delivery'),
    link('Goes to', 'oven'),
    {
      kind: 'declareLinkLater',
      entity: entity('delivery'),
      links: [`${NS}relation.custom_delivery_goes_to_furnace`],
      change: 'yes',
    },
  ];
  const first = [instead(1, link('Goes to', 'furnace'), 2)];
  const lived = on(furnace, chain.slice(0, 2), { 0: oven }, [], first);
  assert.ok(
    row(
      lived,
      'relations',
      'relationId',
      'relation.custom_delivery_goes_to_furnace',
    ),
  );
  const second = answerKept(
    instead(1, link('Goes to', 'boiler'), 3),
    first,
    chain.length,
  );
  // The live design keeps the old link put away, as every upgrade does.
  putAway(lived, on(oven, chain.slice(0, 2), { 0: oven }, [], []), {} as never);
  const made = on(boiler, chain, { 0: oven, 2: lived }, first, [second]);
  const to = JSON.stringify(made);
  assert.match(to, /custom_delivery_goes_to_boiler/u);
  assert.doesNotMatch(
    to,
    /custom_delivery_goes_to_furnace/u,
    'the later change speaks of the part that is gone',
  );
});

test('a choice under another name, left out in a later version, stays under that name', () => {
  const choice = (option: string) => ({
    kind: 'addChoice',
    enumField: `${NS}field.custom_delivery_way`,
    option,
  });
  const chain = [
    type('Delivery', [
      { label: 'Way', type: 'choice', options: ['Van', 'Post'] },
    ]),
    choice('Rush'),
  ];
  const first = [instead(1, choice('Express'), 2)];
  const second = answerKept(
    leaves({ patchId: id(1), member: 0 }),
    first,
    chain.length,
  );
  const made = on(base, chain, { 0: base }, first, [second]);
  const field = row(made, 'fields', 'fieldId', 'field.custom_delivery_way')!;
  assert.deepEqual(
    (field.fieldType as { options: Json[] }).options.map(
      ({ optionId, label }) => [String(optionId).split('_').at(-1), label],
    ),
    [
      ['van', 'Van'],
      ['post', 'Post'],
      ['rush', 'Express'],
    ],
  );
});

test('a list that is left out and made again under its name can be counted on a card in every later version', () => {
  const surface = `${NS}surface.custom_delivery_list`;
  const list = {
    kind: 'saveListView',
    surface,
    label: 'Due today',
    columns: [`${NS}list_column.custom_delivery_list_name`],
    sort: [],
    filters: [],
  };
  const chain: unknown[] = [type('Delivery'), list, list];
  const first = [answerKept(leaves({ patchId: id(1), member: 0 }), [], 2)];
  const lived = on(base, chain.slice(0, 2), { 0: base }, [], first);
  assert.doesNotMatch(JSON.stringify(lived), /Due today/u);
  const card = {
    kind: 'addMetricCard',
    surface,
    label: 'Deliveries due',
    view: /"viewId":"([^"]*due[^"]*)"/u.exec(
      JSON.stringify(on(base, chain, { 0: base, 2: lived }, first, first)),
    )![1],
  };
  const made = on(base, [...chain, card], { 0: base, 2: lived }, first, first);
  assert.match(JSON.stringify(made), /Deliveries due/u);

  // A report that only has changes which rest on another one asks as well.
  const report = replayCustomizationPatches(
    base,
    [type('Delivery'), list, card].map(parsed),
    [0, 1, 2].map((index) => ({
      patchId: id(index),
      differentBase: true,
      ...(index === 0 && { parent: base }),
    })),
    undefined,
    { live: [], all: [leaves({ patchId: id(1), member: 0 })] },
  );
  assert.ok(report.status === 'replayConflict');
  assert.deepEqual(report.findings, []);
  assert.deepEqual(
    leftOpen(report).map(({ patchId }) => patchId),
    [id(2)],
  );
  assert.deepEqual(upgradeStandsOf({ told: { report } }), {
    state: 'asks',
    answers: 1,
  });
});
