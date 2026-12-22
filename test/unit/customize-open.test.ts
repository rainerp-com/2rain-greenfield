import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizableRecordTypes,
  draftLinkedDocument,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { pairedBuilderEntity } from '../../packages/postgres-provider/src/staff-field-preview.js';

// CUSTOMIZE-OPEN-1: every form on the Customize page checks its record type
// first. Working out what every kind of change could be pointed at, for that
// one label, took 0.6 s per form with one owner-built type and 3 s with ten.

type Source = Parameters<typeof customizableRecordTypes>[0];
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;

/** The shipped application with record types an owner built on Locations. */
function company(labels: readonly string[]) {
  let authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  for (const label of labels) {
    const drafted = parseCustomizationPatch(
      draftLinkedDocument(authored, entity('location'), label, 'exactDecimal', {
        headerReference: { target: entity('party'), label: 'Customer' },
        reference: { target: entity('item'), label: 'Product' },
        linesLabel: 'Entries',
        valueLabel: 'Requested',
      }),
    );
    assert.equal(drafted.status, 'parsed');
    if (drafted.status !== 'parsed') break;
    const applied = applyCustomizationPatches(
      authored,
      [drafted.patch],
      undefined,
      true,
    );
    assert.equal(applied.status, 'applied');
    if (applied.status !== 'applied') break;
    authored = applied.authored as Record<string, unknown>;
  }
  return normalizeApplicationPackage(
    authored as unknown as Parameters<typeof normalizeApplicationPackage>[0],
  ) as VersionedNormalizedApplicationPackage;
}

/** The Builder and record page over a location's one get query. */
function locationPair(definition: VersionedNormalizedApplicationPackage) {
  const entityId = entity('location');
  for (const query of definition.queries) {
    if (query.queryType !== 'get' || query.sourceEntity.targetId !== entityId)
      continue;
    const over = definition.surfaces.filter(
      (s) => s.dataSource.targetId === query.queryId,
    );
    const builder = over.find((s) => s.archetype === 'builder');
    const record = over.find((s) => s.surfaceRole === 'record');
    if (builder && record)
      return {
        builderSurfaceId: builder.surfaceId as string,
        recordSurfaceId: record.surfaceId as string,
        queryId: query.queryId as string,
        entityId,
      };
  }
  throw new Error('No Builder page over locations');
}

/** The owner's types and line tables: id, name and what a line belongs to. */
const OWNED = [
  [entity('custom_arrival'), 'Arrival', undefined],
  [entity('custom_arrival_lines'), 'Entries', entity('custom_arrival')],
  [entity('custom_order_lines'), 'Entries', entity('custom_order')],
  [entity('custom_order'), 'Order', undefined],
];

const blank = company([]);
const built = company(['Order', 'Arrival']);

test('CUSTOMIZE-OPEN-1: the Builder checks its record type without working out every change', () => {
  // The four lists the check needs; reading any other one fails.
  const needed = new Set(['entities', 'relations', 'surfaces', 'queries']);
  const narrow = new Proxy(built, {
    get(target, key) {
      assert.ok(
        needed.has(String(key)),
        'the check of one record type read ' + String(key),
      );
      return Reflect.get(target, key) as unknown;
    },
  });
  const pair = locationPair(built);
  assert.equal(pairedBuilderEntity(narrow, pair)?.label, 'Location');
});

test('CUSTOMIZE-OPEN-1: the types a person may change are the owner-built ones and five built-in ones', () => {
  const builtIn = [
    'Item',
    'Location',
    'Party',
    'Purchase order',
    'Sales order',
  ];
  const types = (definition: VersionedNormalizedApplicationPackage) =>
    customizableRecordTypes(definition as unknown as Source);
  assert.deepEqual(
    types(blank).map((t) => t.label),
    builtIn,
  );
  const owned = types(built).filter((t) => t.tenantAuthored);
  assert.deepEqual(
    owned.map(({ entityId, label, parent }) => [
      entityId,
      label,
      parent?.entityId,
    ]),
    OWNED,
  );
  assert.equal(types(built).length, builtIn.length + owned.length);
});

test('CUSTOMIZE-OPEN-1: a built-in type nobody may change is refused by the Builder', () => {
  const pair = locationPair(built);
  const closed = entity('goods_receipt');
  assert.ok(built.entities.some((e) => e.entityId === closed));
  // The same two pages, over a type that is not open to changes.
  const over = {
    ...built,
    queries: built.queries.map((q) =>
      q.queryId === pair.queryId
        ? { ...q, sourceEntity: { ...q.sourceEntity, targetId: closed } }
        : q,
    ),
  } as unknown as VersionedNormalizedApplicationPackage;
  assert.equal(
    pairedBuilderEntity(over, { ...pair, entityId: closed }),
    null,
    'the Builder opened on a type nobody may change',
  );
  // A type the page does not show is refused too.
  assert.equal(
    pairedBuilderEntity(built, { ...pair, entityId: entity('party') }),
    null,
  );
});
