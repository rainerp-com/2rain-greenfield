/**
 * RECORD-TREE-6: what is a role's own passes down a tree of records. What the
 * company chooses, what the approver reads, what is refused, and when two roles
 * have the same rule. The types are a made-up shore's.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { linkIsMoreThanAName } from '../../packages/canonical-model/src/link-start.js';
import {
  compiledRoleReads,
  ownRule,
  type CompiledRoleRead,
  type OwnRecordsPlan,
} from '../../packages/canonical-model/src/role-reads.js';
import { ROLE_TREE_OPERATION_READER } from '../../packages/canonical-model/src/role-reads-schema.js';
import {
  roleReadsKind,
  roleReadsOffers,
} from '../../packages/customization/src/change-kinds/declare-role-reads.js';
import { roleReadLines } from '../../packages/customization/src/role-read-words.js';
import { holdsClosedPart } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { ownStart } from '../../apps/web/src/own-record-words.js';
import {
  readsOthersRecords,
  rolesShowPrice,
} from '../../packages/runtime/src/role-reads.js';
import { entity, link, TREE } from '../helpers/record-tree-types.js';
import {
  keeps,
  PIECES,
  PORTER,
  PRICE,
  shore,
  WARDEN,
} from '../helpers/role-tree-types.js';

type Row = Record<string, unknown>;
const normal = (authored: Row) =>
  normalizeApplicationPackage(structuredClone(authored) as never) as never;
const made = (...changes: readonly unknown[]) => {
  const { authored, said } = shore(...changes);
  assert.equal(said, null);
  return authored;
};
const own = (authored: Row, roleKey: string, of: string) =>
  compiledRoleReads(normal(authored))!.find(
    (one) => one.roleKey === roleKey && one.entityId === entity(of),
  )!.own!;
const cabins = keeps(WARDEN, 'cabin', { by: 'keeper' });
const trinkets = keeps(WARDEN, 'trinket', { under: true });

test('off by default; on, the rule holds the tree and the role’s own links above', () => {
  const plain = made(keeps(WARDEN, 'nook', { by: 'minder' }));
  assert.deepEqual(own(plain, WARDEN, 'nook'), {
    kind: 'ownRecordsPlan',
    entityId: entity('nook'),
    relationId: link('nook_minder'),
  });
  const on = made(cabins, trinkets);
  assert.ok(
    postingOperationReaderFloors(normal(on)).includes(
      ROLE_TREE_OPERATION_READER,
    ),
  );
  const plan = own(on, WARDEN, 'trinket');
  assert.equal(plan.relationId, undefined, 'a trinket names nobody');
  assert.equal(plan.tree!.treeId, TREE);
  assert.deepEqual(plan.tree!.own, [
    { entityId: entity('cabin'), relationId: link('cabin_keeper') },
  ]);
  assert.deepEqual(
    plan.tree!.links.map(({ relationId }) => relationId).sort(),
    [
      link('cabin_on_dune'),
      link('nook_in_cabin'),
      link('nook_in_nook'),
      link('trinket_in_cabin'),
      link('trinket_in_nook'),
    ],
  );
  // Its pieces go with it, by the very same rule.
  const pieces = compiledRoleReads(normal(on))!.find(
    (one) => one.entityId === entity(PIECES.replace('custom_', '')),
  )!.own!;
  assert.equal(ownRule(pieces), ownRule(plan));
  assert.ok(pieces.parentRelationId);
  // Another role's links above are never this role's.
  const two = made(
    cabins,
    trinkets,
    keeps(PORTER, 'cabin', { by: 'host' }),
    keeps(PORTER, 'trinket', { under: true }),
  );
  assert.deepEqual(own(two, PORTER, 'trinket').tree!.own, [
    { entityId: entity('cabin'), relationId: link('cabin_host') },
  ]);
  assert.notEqual(
    ownRule(own(two, PORTER, 'trinket')),
    ownRule(own(two, WARDEN, 'trinket')),
    'the same words, other records',
  );
});

test('it is refused where nothing would be the role’s own, and while something rests on it', () => {
  assert.match(
    shore(trinkets).said!,
    /Nothing above Trinket in the tree “Where it is” is “Warden”’s own, so it would see no Trinket by it/u,
  );
  // An own link on the type itself is not above it, where it leads to no other of its kind.
  assert.match(
    shore(keeps(WARDEN, 'cabin', { by: 'keeper', under: true })).said!,
    /Nothing above Cabin in the tree/u,
  );
  // A nook stands in a nook, so its own minder is one above.
  assert.equal(
    shore(keeps(WARDEN, 'nook', { by: 'minder', under: true })).said,
    null,
  );
  assert.match(
    shore(cabins, trinkets, keeps(WARDEN, 'cabin', {})).said!,
    /Nothing above Trinket in the tree/u,
  );
  assert.match(
    shore(cabins, trinkets, {
      kind: 'declareRecordTree',
      tree: TREE,
      stands: 'no',
    }).said!,
    /“Warden” sees Trinket by what stands above it in a tree of records, and Trinket stands in nothing there any more/u,
  );
  assert.match(
    shore(cabins, { ...trinkets, ownUnder: `${TREE}_other` }).said!,
    /There is no such tree of records/u,
  );
});

test('the approver reads what it opens, by which links, and that acts go with it', () => {
  const before = made(cabins);
  const words = roleReadLines(before, made(cabins, trinkets)).join('\n');
  assert.match(
    words,
    /“Warden” sees only those records of Trinket, with their lines, that stand, up to 20 levels down, under a record that is its own in the tree “Where it is” \(Cabin by “Keeper”\)\./u,
  );
  assert.match(
    words,
    /it may then do with all of these too: change them, archive them/u,
  );
  // The link above changes: the trinkets are others, though their own choice stays.
  assert.match(
    roleReadLines(
      made(cabins, trinkets),
      made(cabins, trinkets, keeps(WARDEN, 'cabin', { by: 'host' })),
    ).join('\n'),
    /“Warden” sees other records of Trinket than before, because the tree or a link above it changes: now those that stand, .* \(Cabin by “Host”\)/u,
  );
  assert.match(
    roleReadLines(made(cabins, trinkets), before).join('\n'),
    /“Warden” sees all records of Trinket again/u,
  );
});

test('the form offers the trees a type stands in, and says that acts go with it', () => {
  const offers = roleReadsOffers(made(cabins, trinkets)).filter(
    ({ roleKey }) => roleKey === WARDEN,
  );
  const of = (local: string) =>
    offers.find((one) => one.entity === entity(local))!;
  assert.deepEqual(of('trinket').trees, [{ id: TREE, label: 'Where it is' }]);
  assert.equal(of('trinket').ownUnder, TREE);
  assert.deepEqual(of('trinket').people, []);
  assert.deepEqual(of('dune')?.trees ?? [], [], 'a dune stands in nothing');
  const field = roleReadsKind.builder.fields!.find(
    ({ name }) => name === 'ownUnder',
  )!;
  assert.match(JSON.stringify(field), /change or archive them/u);
});

test('it waits for a review of its own, beside the kind it is a part of', () => {
  assert.equal(holdsClosedPart(trinkets as never), true);
  assert.equal(holdsClosedPart(cabins as never), false);
});

test('a new record’s page says in which two ways it may be theirs', async () => {
  const own = (relationId?: string): OwnRecordsPlan => ({
    kind: 'ownRecordsPlan',
    entityId: 'x',
    ...(relationId && { relationId }),
    tree: { treeId: TREE, entityId: 'x', links: [], own: [] },
  });
  const says = async (rule: OwnRecordsPlan, recordId: string | null = 'me') =>
    (await ownStart(
      {
        projections: {
          surface: {
            payload: {
              recordTrees: [{ treeId: TREE, label: 'Where it is', links: [] }],
            },
          },
        },
      } as never,
      {
        previewOwnStart: () =>
          Promise.resolve({
            relationIds: rule.relationId ? [rule.relationId] : [],
            rules: [rule],
            recordId,
          }),
      },
      'query',
      [],
      () => 'Minder',
    ))!.sentence;
  assert.match(
    await says(own('minder')),
    /only the records that name you as “Minder” or stand under one of yours in “Where it is”\. If that does not hold/u,
  );
  assert.match(
    await says(own(), null),
    /only the records that stand under one of yours in “Where it is”, and your sign-in is linked to no person yet/u,
  );
});

test('a link of such a tree is filled in by a person alone', () => {
  const id = link('trinket_in_cabin');
  assert.equal(linkIsMoreThanAName(made(cabins), id), null);
  assert.match(
    linkIsMoreThanAName(made(cabins, trinkets), id)!,
    /it decides whose records a role sees/u,
  );
});

test('an older runtime does not serve a record moved into one that is kept from who moves it', () => {
  const asks = (...changes: readonly unknown[]) =>
    postingOperationReaderFloors(normal(made(...changes))).includes(
      ROLE_TREE_OPERATION_READER,
    );
  // A nook may be moved into another cabin, and a role sees only its own cabins.
  assert.equal(asks(cabins), true);
  // Nothing is moved into a trinket.
  assert.equal(
    asks({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addLink',
          entity: entity('trinket'),
          target: 'northstar.app:entity.party',
          label: 'Finder',
          required: false,
        },
        keeps(WARDEN, 'trinket', { by: 'finder' }),
      ],
    }),
    false,
  );
});

test('a link to a kept type is not suggested from another record, so none goes along unseen', () => {
  const { said } = shore(
    cabins,
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addLink',
          entity: entity('dune'),
          target: 'northstar.app:entity.party',
          label: 'Guide',
          required: false,
        },
        {
          kind: 'addLink',
          entity: entity('trinket'),
          target: entity('cabin'),
          label: 'Seen to from',
          required: false,
        },
      ],
    },
    {
      kind: 'declareStartingValue',
      entity: entity('trinket'),
      fieldId: link('trinket_seen_to_from'),
      from: `${link('trinket_in_nook')} ${link('nook_in_cabin')}`,
      suggest: 'yes',
    },
  );
  assert.match(
    said!,
    /“Warden” cannot be kept to its own records of Cabin: a price or value looked up on another record/u,
  );
});

test('two roles are compared by the whole rule', () => {
  const plan = (tree: boolean, by = 'keeper'): OwnRecordsPlan => ({
    kind: 'ownRecordsPlan',
    entityId: 'x',
    relationId: 'minder',
    ...(tree && {
      tree: {
        treeId: 't',
        entityId: 'x',
        links: [{ relationId: 'in', from: 'x', to: 'y' }],
        own: [{ entityId: 'y', relationId: by }],
      },
    }),
  });
  const role = (
    roleKey: string,
    own: OwnRecordsPlan,
    shown = false,
  ): CompiledRoleRead => ({
    roleKey,
    entityId: 'x',
    hiddenFieldIds: [],
    ...(shown && { shownFieldIds: [PRICE] }),
    own,
  });
  const shows = (a: OwnRecordsPlan, b: OwnRecordsPlan) =>
    rolesShowPrice([role('a', a, true), role('b', b)], PRICE, ['a', 'b']);
  assert.equal(shows(plan(false), plan(false)), true);
  assert.equal(shows(plan(true), plan(true)), true);
  assert.equal(shows(plan(false), plan(true)), false, 'one passes down');
  assert.equal(shows(plan(true), plan(true, 'host')), false, 'other links');

  // Lines of another type under the same words are not this record's lines.
  const lines = (about: string): OwnRecordsPlan => {
    const { relationId, ...one } = plan(true);
    void relationId;
    return {
      ...one,
      entityId: 'lines',
      parentRelationId: 'parent',
      tree: { ...one.tree!, entityId: about },
    };
  };
  const outer = lines('x');
  const theirs = (about: string) =>
    readsOthersRecords(
      new Map([
        ['x', [outer]],
        ['lines', [lines(about)]],
      ]),
      'x',
      'lines',
    );
  assert.equal(theirs('x'), false);
  assert.equal(theirs('z'), true);
});
