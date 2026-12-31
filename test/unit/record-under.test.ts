/**
 * RECORD-TREE-5: which figures "with everything under it" a design offers, what
 * each rests on, and how they are added up. The types are a made-up shore's.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/index.js';
import { figureReadsWhole } from '../../packages/canonical-model/src/engine-sources.js';
import { figureAdds } from '../../packages/canonical-model/src/figure-columns.js';
import { RECORD_TREE_LEVELS } from '../../packages/canonical-model/src/record-tree.js';
import {
  UNDER_PROVIDER,
  underFigureId,
} from '../../packages/canonical-model/src/record-under-source.js';
import { sumsUp } from '../../packages/postgres-provider/src/record-under-read.js';
import type { RecordPlace } from '../../packages/postgres-provider/src/record-tree-walk.js';
import { authoredWith } from '../helpers/change-history-fixture.js';
import {
  BAY_LINKS,
  bayTypes,
  entity,
  link,
  LINKS,
  shoreTypes,
  TREE,
  WHERE_IT_IS,
} from '../helpers/record-tree-types.js';

const N = 'northstar.app:';
const field = (local: string) => `${N}field.custom_${local}`;
const list = (local: string) => `${N}query.custom_${local}_list`;
const adds = (of: string, more: Record<string, unknown>) => ({
  kind: 'addField',
  entity: entity(of),
  field: more,
});
const numbers = [
  adds('trinket', { label: 'Weight', type: 'decimal', scale: 2 }),
  adds('trinket', { label: 'Colour', type: 'text' }),
  adds('nook', { label: 'Room', type: 'decimal', scale: 1 }),
  adds('cabin', { label: 'Rent', type: 'decimal', scale: 2 }),
];
const offered = (...changes: Record<string, unknown>[]) => {
  const { figures, problems } = engineCatalogue(authoredWith(changes));
  assert.deepEqual(problems, []);
  return [...figures.values()].filter(
    ({ provider }) => provider === UNDER_PROVIDER,
  );
};

test('without a tree nothing is offered; with one, the numbers under each type', () => {
  assert.deepEqual(offered(...shoreTypes(), ...numbers), []);
  const figures = offered(...shoreTypes(), ...numbers, WHERE_IT_IS);
  assert.deepEqual(
    figures.map(({ ofTypeId, label }) => [ofTypeId, label]),
    [
      // A cabin stands in nothing of its kind, so its own rent is no sum.
      [entity('cabin'), 'Nook: Room, with everything under it'],
      [entity('cabin'), 'Trinket: Weight, with everything under it'],
      [entity('nook'), 'Room, with everything under it'],
      [entity('nook'), 'Trinket: Weight, with everything under it'],
    ],
  );
  // What is in a nook is in its cabin too: no list adds these up.
  assert.ok(
    figures.every((one) => one.known === 'every' && !figureAdds(one)),
    'a list adds up what stands in two of its records',
  );
});

test('a sum rests on every type it goes through, whole, and on no other', () => {
  const figures = offered(...shoreTypes(), ...numbers, WHERE_IT_IS);
  const rests = (of: string, what: string) =>
    figures.find(
      ({ figureId }) =>
        figureId === underFigureId(TREE, entity(of), field(what)),
    )!.rests;
  assert.deepEqual(rests('cabin', 'trinket_weight'), {
    queryIds: [list('cabin'), list('nook'), list('trinket')],
    // Whoever is kept to their own cabins sees those rows, each with its sum.
    wholeQueryIds: [list('nook'), list('trinket')],
    sharedQueryIds: [],
    fieldIds: [field('trinket_weight')],
    links: [...LINKS].sort().map((relationId) => ({
      queryId: list(relationId.includes('_nook_in') ? 'nook' : 'trinket'),
      relationId,
    })),
  });
  // A trinket says nothing of the room of a nook.
  assert.deepEqual(rests('nook', 'nook_room'), {
    queryIds: [list('nook')],
    wholeQueryIds: [list('nook')],
    sharedQueryIds: [],
    fieldIds: [field('nook_room')],
    links: [{ queryId: list('nook'), relationId: link('nook_in_nook') }],
  });
});

test('a type every company shares has them, and two trees are told apart', () => {
  const figures = offered(...shoreTypes(), ...bayTypes(), ...numbers, {
    ...WHERE_IT_IS,
    links: [...LINKS, ...BAY_LINKS],
  });
  const rent = figures.find(({ ofTypeId }) => ofTypeId === entity('bay'))!;
  assert.equal(rent.label, 'Cabin: Rent, with everything under it');
  assert.deepEqual(rent.rests.queryIds, [list('bay'), list('cabin')]);
  assert.deepEqual(rent.rests.sharedQueryIds, [list('bay')]);
  const two = offered(...shoreTypes(), ...numbers, WHERE_IT_IS, {
    ...WHERE_IT_IS,
    name: 'Put away',
    links: [link('trinket_in_nook')],
  });
  assert.deepEqual(
    two
      .filter(({ ofTypeId }) => ofTypeId === entity('nook'))
      .map(({ label }) => label)
      .sort(),
    [
      'Room, with everything under it (Where it is)',
      'Trinket: Weight, with everything under it (Put away)',
      'Trinket: Weight, with everything under it (Where it is)',
    ],
  );
});

test('a number of ours that does not say what it is in is not offered', () => {
  const party = `${N}entity.party`;
  const figures = offered(
    {
      kind: 'addRecordType',
      label: 'Coast',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    // The list of customers becomes one of the company's own design first.
    {
      kind: 'arrangeLayout',
      surface: `${N}surface.party_list`,
      relabel: [{ field: `${N}field.party_name`, label: 'Called' }],
    },
    {
      kind: 'addLink',
      entity: party,
      target: entity('coast'),
      label: 'On coast',
    },
    {
      kind: 'addField',
      entity: party,
      field: { label: 'Boats', type: 'decimal', scale: 0 },
    },
    {
      ...WHERE_IT_IS,
      links: [link('party_on_coast')],
    },
  );
  // Each customer has a limit in a currency of its own, which only the engine
  // that reads it knows; the number the company added is the company's to know.
  assert.deepEqual(
    figures.map(({ label }) => label.replace(/^.*: /u, '')),
    ['Boats, with everything under it'],
    'an amount is added up over currencies',
  );
  assert.match(figures[0]!.about!, /a number without a unit/u);
});

test('no program is handed a figure whose note it would not see', () => {
  const figures = offered(...shoreTypes(), ...numbers, WHERE_IT_IS);
  assert.ok(figures.every((one) => !figureReadsWhole(one)));
});

const place = (id: string, above: string | null): RecordPlace => ({
  id,
  above: above === null ? null : { t: 0, id: above },
  archived: false,
  value: null,
  beside: null,
});
const one = () => ({ amount: 1n, archived: 0n, currency: '', waiting: 0n });
test('added up from below, in whatever order the records come', () => {
  const tree = [
    place('a', null),
    place('b', 'a'),
    place('c', 'b'),
    place('d', 'b'),
    place('e', 'a'),
    // Its place is of a type that is not read here.
    place('f', 'elsewhere'),
  ];
  for (const all of [tree, [...tree].reverse()])
    assert.deepEqual(
      Object.fromEntries(
        [...sumsUp([all], one)![0]!].map(([id, { amount }]) => [id, amount]),
      ),
      { a: 5n, b: 3n, c: 1n, d: 1n, e: 1n, f: 1n },
    );
});

test('a loop, or more levels than a tree has, gives no sum at all', () => {
  assert.equal(sumsUp([[place('a', 'b'), place('b', 'a')]], one), null);
  const chain = (levels: number) =>
    Array.from({ length: levels }, (_, n) =>
      place(String(n), n === 0 ? null : String(n - 1)),
    );
  assert.equal(
    sumsUp([chain(RECORD_TREE_LEVELS)], one)![0]!.get('0')!.amount,
    BigInt(RECORD_TREE_LEVELS),
  );
  assert.equal(sumsUp([chain(RECORD_TREE_LEVELS + 1)], one), null);
});
