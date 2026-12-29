/**
 * SHARED-NAMES-1: what a shared name is, and the one box on a role that opens
 * it: the change, its words for the author and the reviewer, the version it
 * makes, and the drafter's schema. The definition is the released application.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  SHARED_NAMES_OPERATION_READER,
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
  VersionedNormalizedApplicationPackageSchema,
  hasSharedName,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  sharedNameFieldIds,
  sharedNameTypes,
} from '../../packages/canonical-model/src/index.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { renderSharedNames } from '../../apps/web/src/component-registry.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { DRAFTER_KINDS } from '../../packages/customization/src/ai-draft-kinds.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/patch.js';
import {
  sharedNamesOpens,
  sharedReadsWithoutNames,
} from '../../packages/customization/src/shared-name-words.js';
import { composeStaffRole } from '../../packages/customization/src/staff-role-selection.js';

const ns = 'northstar.app:';
const authored = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Record<string, unknown>;
const definition = normalizeApplicationPackage(authored);
const read = (type: string) => `${ns}permission.${type}_read`;
const names = (type: string) =>
  [...sharedNameFieldIds(`${ns}entity.${type}`)].map((id) =>
    id.slice(`${ns}field.`.length),
  );

test('a shared name is the name, the code and the unit, by a closed list', () => {
  assert.deepEqual(names('party'), ['party_number', 'party_name']);
  assert.deepEqual(names('item'), ['item_sku', 'item_name', 'item_base_unit']);
  assert.deepEqual(names('location'), ['location_code', 'location_name']);
  // Every one is a declared text field, never a figure or a choice.
  const kinds = new Map<string, string>(
    definition.fields.map((f) => [f.fieldId, f.fieldType.kind] as const),
  );
  for (const type of [
    'item',
    'item_alias',
    'location',
    'party',
    'price_list',
    'tax_code',
  ])
    for (const field of names(type))
      assert.equal(kinds.get(`${ns}field.${field}`), 'textFieldType', field);
  for (const type of [
    'legal_entity',
    'party_address',
    'party_role',
    'price_list_assignment',
    'price_list_entry',
    'sales_order',
  ]) {
    assert.equal(hasSharedName(`${ns}entity.${type}`), false, type);
    assert.deepEqual(names(type), [], type);
  }
  // An owner-built type has none: its title can be anything the owner made it.
  assert.equal(hasSharedName(`${ns}entity.custom_bay`), false);
  assert.deepEqual(names('custom_bay'), []);
});

test('a record type the owner built, and its line table, opens nothing, and the words say so', () => {
  const built = applyCustomizationPatches(
    authored,
    [
      {
        kind: 'addRecordType',
        label: 'Job site',
        fields: [
          { label: 'Address', type: 'text', required: true },
          { label: 'Access code', type: 'text' },
        ],
      },
      {
        kind: 'addLineTable',
        entity: `${ns}entity.custom_job_site`,
        label: 'People',
        fields: [
          { label: 'Order', type: 'number' },
          { label: 'Phone', type: 'text' },
        ],
      },
    ].map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(built.status === 'applied', JSON.stringify(built));
  const own = normalizeApplicationPackage(built.authored);
  const mine = [read('custom_job_site'), read('custom_job_site_lines')];
  for (const id of mine)
    assert.ok(
      own.permissions.some((permission) => permission.permissionId === id),
      id,
    );
  assert.deepEqual(sharedNameTypes(own, mine), []);
  const both = sharedNamesOpens(own, [read('party'), ...mine]);
  assert.match(both, /Record types you built stay hidden/u);
  assert.match(both, /“Job site”/u);
  assert.match(both, /“People”/u);
  assert.doesNotMatch(both.split('Every other field')[0]!, /Job site|People/u);
  const alone = sharedNamesOpens(own, mine);
  assert.match(alone, /it opens nothing/u);
  assert.match(alone, /Record types you built stay hidden/u);
  // Beside an unticked box: ticking it would not help either.
  const without = sharedReadsWithoutNames(own, mine)!;
  assert.match(without, /“Job site”/u);
  assert.doesNotMatch(without, /until you tick/u);
});

test('what stays hidden is true for a role that opens item lists of its company', () => {
  // The read of an item opens these lists in the role's company, whole, with
  // the box or without it (test/postgres/shared-names-owner-built.test.ts).
  const item = sharedNamesOpens(definition, [read('item'), read('party')]);
  assert.match(item, /except on “Buying worklist” and “Stock by item”: /u);
  assert.match(item, /with this box or without it/u);
  assert.doesNotMatch(
    sharedNamesOpens(definition, [read('party'), read('location')]),
    /except on/u,
  );
});

test('the words name each type, other companies’ customers, and what stays hidden', () => {
  assert.deepEqual(
    sharedNameTypes(definition, [
      read('party'),
      read('sales_order'),
      read('party_address'),
      `${ns}permission.item_update`,
    ]).map((type) => type.entityId),
    [`${ns}entity.party`],
  );
  const party = sharedNamesOpens(definition, [read('party')]);
  assert.match(
    party,
    /also the names of your other companies' customers and suppliers/u,
  );
  assert.match(
    party,
    /credit limits and holds, costs, prices, addresses, phone numbers and notes/u,
  );
  const item = sharedNamesOpens(definition, [read('item')]);
  assert.doesNotMatch(item, /customers/u);
  assert.match(item, /the unit of each item/u);
  assert.match(
    sharedNamesOpens(definition, [read('sales_order')]),
    /it opens nothing/u,
  );
  assert.equal(
    sharedReadsWithoutNames(definition, [read('sales_order')]),
    null,
  );
  assert.match(
    sharedReadsWithoutNames(definition, [read('item')])!,
    /has no effect on the records every company shares until you tick/u,
  );
});

test('the box is part of the change only when ticked, and gives and takes the names', () => {
  const held = new Set([read('item'), read('party')]);
  const compose = (from: typeof definition, sharedNames?: boolean) =>
    composeStaffRole(from, held, {
      label: 'Bench hand',
      permissionIds: [...held],
      ...(sharedNames === undefined ? {} : { sharedNames }),
    });
  const plain = compose(definition);
  assert.ok(plain.status === 'proposed');
  assert.ok(!('sharedNames' in plain.change.role));
  assert.deepEqual(compose(definition, false), plain);
  const marked = compose(definition, true);
  assert.ok(marked.status === 'proposed');
  assert.equal(marked.change.role.sharedNames, true);
  assert.equal(marked.terms.sharedNames?.on, true);

  const saved = (change: unknown, onto = authored) => {
    const result = applyCustomizationPatches(onto, [
      CustomizationPatchSchema.parse(change),
    ]);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    return result.status === 'applied' ? result.authored : {};
  };
  const withBox = saved(marked.change);
  const live = normalizeApplicationPackage(withBox);
  const again = compose(live, true);
  assert.equal(again.status === 'refused' && again.reason, 'role.unchanged');
  const taken = compose(live);
  assert.ok(taken.status === 'proposed');
  assert.equal(taken.terms.revises?.sharedNames, 'removed');
  assert.deepEqual(taken.terms.revises?.removed, []);
  const back = normalizeApplicationPackage(saved(taken.change, withBox));
  assert.deepEqual(
    back,
    normalizeApplicationPackage(saved(plain.change)),
    'a role without the box keeps no trace of it',
  );
  assert.equal(
    postingOperationReaderFloors(live)[0],
    Math.max(
      SHARED_NAMES_OPERATION_READER,
      postingOperationReaderFloors(back)[0] ?? 0,
    ),
  );
  assert.ok(OPERATION_READER_MAXIMUM >= SHARED_NAMES_OPERATION_READER);
});

test('all permissions with the box is refused, and the drafter can draft the box', () => {
  const everything = {
    ...definition,
    staffRoles: [
      {
        roleKey: 'admin',
        label: 'Admin',
        applicationPermissions: 'all',
        manageStaff: true,
        sharedNames: true,
      },
    ],
  };
  assert.equal(
    VersionedNormalizedApplicationPackageSchema.safeParse(everything).success,
    false,
  );
  const change = {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'bench-hand',
      label: 'Bench hand',
      applicationPermissions: [read('item')],
      sharedNames: true,
    },
  };
  assert.ok(CustomizationPatchSchema.safeParse(change).success);
  assert.ok(
    !CustomizationPatchSchema.safeParse({
      ...change,
      role: { ...change.role, sharedNames: false },
    }).success,
  );
  assert.match(
    JSON.stringify(DRAFTER_KINDS.saveStaffRole),
    /role\.sharedNames/u,
  );
  assert.equal(SHARED_NAMES_PERMISSION_ID.split(':')[0], 'northstar.runtime');
  assert.equal(SHARED_NAMES_RESOURCE_ID.split(':')[0], 'northstar.runtime');
});

test('the names page says when more records exist than it lists', () => {
  const html = (page: number, more: boolean, total: number) =>
    renderSharedNames(
      'Contacts',
      {
        kind: 'list',
        fields: [{ fieldId: 'name', shown: true }],
        rows: [{ recordId: 'a', values: ['Customer A'] }],
        search: '',
        page,
        more,
        total,
      },
      new URL('http://localhost/?surface=x'),
      () => 'Name',
      () => null,
    );
  const stops = /This list stops here\. Search to find the other records\./u;
  assert.match(html(20, false, 1001), stops);
  assert.doesNotMatch(html(20, false, 1000), stops);
  assert.doesNotMatch(html(1, true, 1001), stops);
});
