/**
 * RECORD-TREE-3: the tree as a form of a source, and the built-in types under
 * their own kind, as Customize and the compiler see them. The types are a
 * made-up shore's; no line of the program names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  engineCatalogue,
  sourcesByRecordType,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  isTreeSource,
  treeSourceId,
} from '../../packages/canonical-model/src/record-tree-level-source.js';
import '../../packages/canonical-model/src/index.js';
import {
  holdsFormParts,
  TREE_PART_SURFACE_READER,
} from '../../packages/canonical-model/src/record-parts.js';
import {
  applyLinkLater,
  linkLaterHosts,
} from '../../packages/customization/src/apply/declare-link-later.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { resolveLegalEntityRelationSemantics } from '../../packages/compiler/src/conformance.js';
import { offeredForms } from '../../packages/customization/src/offered-forms.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import {
  applyChain,
  authoredWith,
  historyRelease,
} from '../helpers/change-history-fixture.js';
import {
  entity,
  shoreTypes,
  TREE,
  WHERE_IT_IS,
} from '../helpers/record-tree-types.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';
const ITEM = `${N}entity.item`;
const INSIDE = `${N}relation.custom_item_inside`;
const itemInItem = {
  kind: 'addLink',
  entity: ITEM,
  target: ITEM,
  label: 'Inside',
};
const later = (type: string, ...links: string[]) => ({
  kind: 'declareLinkLater',
  entity: type,
  links,
  change: 'yes',
});
const refusal = (...chain: Json[]) => {
  const outcome = applyChain(chain);
  assert.notEqual(outcome.status, 'applied', JSON.stringify(chain));
  return JSON.stringify(outcome);
};

test('each tree is a source of the page of what others can stand in', () => {
  const plain = engineCatalogue(authoredWith(shoreTypes()));
  assert.ok(![...plain.sources.keys()].some(isTreeSource));
  const catalogue = engineCatalogue(
    authoredWith([...shoreTypes(), WHERE_IT_IS]),
  );
  assert.deepEqual(catalogue.problems, []);
  const source = catalogue.sources.get(treeSourceId(TREE))!;
  assert.equal(source.form?.kind, 'tree');
  assert.equal(source.ofOneRecord, true);
  const of = sourcesByRecordType(catalogue);
  const has = (local: string) =>
    (of.get(entity(local)) ?? []).some(({ sourceId }) =>
      isTreeSource(sourceId),
    );
  // Nothing stands in a trinket.
  assert.deepEqual(['cabin', 'nook', 'trinket'].map(has), [true, true, false]);
});

test('it is offered without a door, and only to be shown as a tree', () => {
  const design = authoredWith([...shoreTypes(), WHERE_IT_IS]);
  const known = offeredForms(
    customizationTargets(design as never),
    design,
    () => false,
  ).layouts!.find(
    ({ body }) =>
      body.surfaceId === `${N}surface.custom_nook_detail` &&
      body.mode === 'detail',
  )!.known!;
  assert.equal(
    known.sources.find(({ sourceId }) => isTreeSource(sourceId))!.form,
    'tree',
  );
  const page = (show: string) => [
    { layouts: [{ body: { parts: [{ entries: [{ show }] }] } }] },
  ];
  assert.equal(holdsFormParts(page('tree'), 'tree'), true);
  assert.equal(holdsFormParts(page('talk'), 'tree'), false);
  assert.ok(TREE_PART_SURFACE_READER > 0);
});

test('a built-in type links to its own kind, optionally, and moves', () => {
  const on = authoredWith([itemInItem, later(ITEM, INSIDE)]);
  const host = linkLaterHosts(on).find(({ entityId }) => entityId === ITEM)!;
  assert.ok(host.links.find(({ value }) => value === INSIDE)!.now);
  const tree = authoredWith([
    itemInItem,
    later(ITEM, INSIDE),
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Inside each other',
      links: [INSIDE],
    },
  ]);
  assert.equal((tree.recordTrees as unknown[]).length, 1);
  assert.match(
    refusal({ ...itemInItem, target: `${N}entity.location` }),
    /points to a record type you built, or to another/u,
  );
  assert.match(
    refusal({ ...itemInItem, required: true }),
    /optional|required/u,
  );
});

test('a built-in type stands in its own kind, within its own company', () => {
  const { artifacts } = historyRelease([itemInItem] as never)
    .application as unknown as {
    artifacts: { canonicalBytesBase64: string }[];
  };
  const { relations } = artifacts
    .map(
      ({ canonicalBytesBase64 }) =>
        JSON.parse(
          Buffer.from(canonicalBytesBase64, 'base64').toString('utf8'),
        ) as StorageTargetPayloadV1 & { kind?: string },
    )
    .find(({ kind }) => kind === 'storageTargetPayload')!;
  // An item is of all companies.
  assert.deepEqual(
    relations.find(({ relationId }) => relationId === INSIDE)!.foreignKey
      .sourceColumns.length,
    3,
  );
  // An order is of one, and stands in another of that one only.
  const own = (local: string, companyOwnership?: 'entityOwned') => {
    const one = {
      entityId: `${N}entity.${local}`,
      ...(companyOwnership && { companyOwnership }),
    };
    return resolveLegalEntityRelationSemantics(
      `${N}package.app`,
      one as never,
      one as never,
    );
  };
  assert.deepEqual(
    ['item', 'party', 'sales_order', 'purchase_order'].map((one) => own(one)),
    ['crossEntityAllowed', 'crossEntityAllowed', 'sameEntity', 'sameEntity'],
  );
  // Only what a company may extend: no line, and nothing that is posted.
  assert.equal(own('sales_order_lines'), null);
});

test('the links our modules go by do not change later', () => {
  const design = authoredWith(shoreTypes());
  for (const { entityId, links } of linkLaterHosts(design))
    if (!entityId.includes(':entity.custom_'))
      for (const { value } of links)
        assert.equal(
          value,
          `${N}relation.${entityId.split('.').at(-1)!}_parent`,
        );
  // An item that is of somebody, by a link our own module would go by.
  const relations = design.relations as Json[];
  const like = relations.find(
    ({ relationId }) => relationId === `${N}relation.location_parent`,
  )!;
  const ours = `${N}relation.item_of`;
  const to = (targetId: string) => ({
    ...(like.sourceEntity as Json),
    targetId,
  });
  relations.push({
    ...like,
    relationId: ours,
    sourceEntity: to(ITEM),
    targetEntity: to(`${N}entity.party`),
  });
  const refused = applyLinkLater(design, later(ITEM, ours) as never);
  assert.match(
    JSON.stringify(refused),
    /is a link of ours and cannot change later/u,
  );
});
