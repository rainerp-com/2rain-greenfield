/**
 * RECORD-TREE-1: links that make a tree, as Customize, the compiler and the
 * drafter see it. Without the part a design is what it was. The types are a
 * made-up shore's; the block knows none by name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindRecordTrees,
  RECORD_TREE_OPERATION_READER,
  recordTreeProblem,
} from '../../packages/canonical-model/src/record-tree.js';
import {
  recordTreeKind,
  recordTreeOffers,
  recordTreeSentences,
} from '../../packages/customization/src/change-kinds/declare-record-tree.js';
import * as customization from '../../packages/customization/src/index.js';
import { applyChain, authoredWith } from '../helpers/change-history-fixture.js';
import {
  entity,
  link,
  LINKS,
  shoreTypes,
  TREE,
  WHERE_IT_IS,
} from '../helpers/record-tree-types.js';

type Json = Record<string, unknown>;
const OFF = { kind: 'declareRecordTree', tree: TREE, stands: 'no' };
const refused = (...chain: Json[]) => {
  const outcome = applyChain([...shoreTypes(), ...chain]);
  assert.equal(
    outcome.status,
    'refused',
    JSON.stringify(outcome).slice(0, 200),
  );
  return outcome as { code: string; message: string };
};
const LOCATION = 'northstar.app:entity.location';
const LOCATION_PARENT = 'northstar.app:relation.location_parent';

test('links become a tree, change, and are plain links again without a trace', () => {
  const before = authoredWith(shoreTypes());
  const on = authoredWith([...shoreTypes(), WHERE_IT_IS]);
  assert.deepEqual(on.recordTrees, [
    { treeId: TREE, label: 'Where it is', links: LINKS },
  ]);
  const rest = { ...on };
  delete rest.recordTrees;
  assert.deepEqual(rest, before, 'no permission, action or field is written');
  const renamed = authoredWith([
    ...shoreTypes(),
    WHERE_IT_IS,
    { kind: 'declareRecordTree', tree: TREE, stands: 'yes', name: 'Places' },
  ]).recordTrees;
  assert.deepEqual(renamed, [{ treeId: TREE, label: 'Places', links: LINKS }]);
  assert.deepEqual(authoredWith([...shoreTypes(), WHERE_IT_IS, OFF]), before);
  const floors = (source: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(!floors(before).includes(RECORD_TREE_OPERATION_READER));
  assert.ok(floors(on).includes(RECORD_TREE_OPERATION_READER));
});

test('a built-in type stands in a tree by the link it has', () => {
  const own = {
    kind: 'declareRecordTree',
    stands: 'yes',
    name: 'Locations',
    links: [LOCATION_PARENT],
  };
  const authored = authoredWith([...shoreTypes(), own]);
  const [tree] = bindRecordTrees(authored);
  assert.deepEqual(
    tree!.links.map(({ from, to }) => [from, to]),
    [[LOCATION, LOCATION]],
  );
  // And as the place a company's own type stands in, in the same tree.
  const mixed = authoredWith([
    ...shoreTypes(),
    {
      kind: 'addLink',
      entity: entity('cabin'),
      target: LOCATION,
      label: 'On',
    },
    { ...own, links: [LOCATION_PARENT, link('cabin_on'), ...LINKS] },
  ]);
  assert.equal(bindRecordTrees(mixed)[0]!.links.length, 6);
});

test('what makes no tree is refused in words', () => {
  const no = (patch: Json, words: RegExp) => {
    const { code, message } = refused(WHERE_IT_IS, patch);
    assert.equal(code, 'CUSTOMIZE_RECORD_TREE_INVALID');
    assert.match(message, words);
  };
  no(WHERE_IT_IS, /There is a tree “Where it is” already/u);
  no(
    { ...WHERE_IT_IS, tree: TREE },
    /The tree “Where it is” is exactly this already/u,
  );
  no({ ...OFF, name: 'X' }, /needs no name and no links/u);
  no(
    { ...OFF, tree: 'northstar.app:record_tree.custom_none' },
    /There is no such tree/u,
  );
  no({ ...WHERE_IT_IS, name: 'Two', links: undefined }, /at least one link/u);
  no(
    { ...WHERE_IT_IS, name: 'Two', links: [entity('nook')] },
    /cannot lead up in a tree/u,
  );
});

test('a record of a company stands in one all companies share, never the other way', () => {
  const shared = [
    {
      kind: 'addRecordType',
      label: 'Reef',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: entity('reef'),
      target: entity('reef'),
      label: 'Part of',
    },
    {
      kind: 'addLink',
      entity: entity('cabin'),
      target: entity('reef'),
      label: 'By',
    },
  ];
  const tree = (links: string[]) => ({ ...WHERE_IT_IS, name: 'Sea', links });
  const all = [link('reef_part_of'), link('cabin_by'), ...LINKS];
  const authored = authoredWith([...shoreTypes(), ...shared, tree(all)]);
  assert.equal(bindRecordTrees(authored)[0]!.links.length, 6);
  // The other way round no design can link at all; were it so, it is refused.
  const turned = {
    ...authored,
    relations: (authored.relations as Json[]).map((one) =>
      one.relationId === link('cabin_by')
        ? {
            ...one,
            sourceEntity: one.targetEntity,
            targetEntity: one.sourceEntity,
          }
        : one,
    ),
  };
  assert.match(recordTreeProblem(turned)!.message, /cannot lead up/u);
});

test('a design that no longer has a link of a tree is refused by the compiler', () => {
  const authored = authoredWith([...shoreTypes(), WHERE_IT_IS]);
  assert.equal(recordTreeProblem(authored), null);
  const without = {
    ...authored,
    relations: (authored.relations as Json[]).filter(
      (one) => one.relationId !== LINKS[0],
    ),
  };
  assert.deepEqual(recordTreeProblem(without)?.treeId, TREE);
});

test('the approver reads what stands in what, and that nobody gets a right', () => {
  const plain = authoredWith(shoreTypes());
  const on = authoredWith([...shoreTypes(), WHERE_IT_IS]);
  const [said] = recordTreeSentences(plain, on);
  assert.match(said!, /Nook stands in Cabin \(In cabin\)/u);
  assert.match(said!, /Trinket stands in Nook \(In nook\)/u);
  assert.match(said!, /Nobody gets a new right/u);
  assert.match(recordTreeSentences(on, plain)[0]!, /is taken off/u);
  assert.deepEqual(recordTreeSentences(on, on), []);
});

test('the form and the drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(
    structuredClone(authoredWith(shoreTypes())) as never,
  );
  const targets = customization.customizationTargets(definition as never);
  const offers = customization.changeKindOffers(recordTreeKind, targets);
  assert.deepEqual(offers, recordTreeOffers(definition as never));
  const input = customization.changeKindFormInput(recordTreeKind, offers[0], {
    name: 'Where it is',
    ...Object.fromEntries(LINKS.map((id) => [`links:${id}`, 'yes'])),
  });
  assert.deepEqual(
    { ...input, links: [...(input.links as string[])].sort() },
    { ...WHERE_IT_IS, links: [...LINKS].sort() },
  );
  const [built] = customization.changeKindMembers(
    recordTreeKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareRecordTree'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let turn = 0;
  const model: customization.DraftingModel = {
    modelId: 'declare-record-tree',
    next() {
      const answer = answers[turn];
      turn += 1;
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(turn)}`, ...answer }] : [],
      });
    },
  };
  const drafted = await customization.draftPatchFromRequest(
    model,
    'Trinkets are in nooks and nooks in cabins',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 400),
  );
  assert.deepEqual(drafted.patch, built);
});
