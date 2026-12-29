import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  canonicalAuthoredProjection,
  canonicalize,
  COMPILE_WORK,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  catalogDefinition,
  customizableRecordTypes,
  draftLinkedDocument,
  heldReferenceTargets,
  lineStockTargets,
  parseCustomizationPatch,
  priceRuleTargets,
  recordAdditionOffers,
  refundReferenceTargets,
  releaseAuthored,
  staffLineReferenceTargets,
  staffSettlementTargets,
} from '../../packages/customization/src/index.js';
import { pairedBuilderEntity } from '../../packages/postgres-provider/src/staff-field-preview.js';
import {
  applyChain,
  hostChange,
  lineStockMember,
} from '../helpers/line-stock-fixture.js';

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
const other = company(['Visit']);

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

/** Everything the page works out from a definition, from this projection. */
function offeredFrom(authored: unknown) {
  const references = staffLineReferenceTargets(authored);
  return {
    references,
    settlements: staffSettlementTargets(authored, references),
    refunds: refundReferenceTargets(authored),
    held: heldReferenceTargets(authored),
    additions: references.map(({ target }) =>
      recordAdditionOffers(authored, target),
    ),
    rules: priceRuleTargets(
      authored,
      new Set(references.map(({ target }) => target)),
    ),
  };
}
const stored = (definition: VersionedNormalizedApplicationPackage) =>
  Buffer.from(canonicalize(definition));
const offered = (bytes: Uint8Array) =>
  offeredFrom(releaseAuthored(parseNormalizedApplicationPackageJson(bytes)));
const typesIn = (bytes: Uint8Array) =>
  offered(bytes)
    .references.map(({ label }) => label)
    .filter((label) => ['Order', 'Arrival', 'Visit'].includes(label));

test('CUSTOMIZE-OPEN-1: what is kept is what would be worked out again, for three companies', () => {
  for (const definition of [blank, built, other]) {
    const parsed = parseNormalizedApplicationPackageJson(stored(definition));
    const fresh = offeredFrom(
      structuredClone(canonicalAuthoredProjection(parsed)),
    );
    const first = offeredFrom(releaseAuthored(parsed));
    assert.equal(JSON.stringify(first), JSON.stringify(fresh));
    const before = COMPILE_WORK.normalizations + COMPILE_WORK.normalizedParses;
    const again = offeredFrom(releaseAuthored(parsed));
    assert.equal(JSON.stringify(again), JSON.stringify(fresh));
    assert.equal(
      COMPILE_WORK.normalizations + COMPILE_WORK.normalizedParses,
      before,
      'a second opening worked the definition out again',
    );
    assert.equal(again.additions[0], first.additions[0]);
    assert.ok(Object.isFrozen(releaseAuthored(parsed).entities));
  }
});

test('CUSTOMIZE-OPEN-1: a go-live is seen at once', () => {
  assert.deepEqual(typesIn(stored(blank)), []);
  assert.deepEqual(
    typesIn(stored(built)),
    ['Arrival', 'Order'],
    'the page offers what was live before the go-live',
  );
});

test('CUSTOMIZE-OPEN-1: a rollback is seen at once', () => {
  assert.deepEqual(typesIn(stored(built)), ['Arrival', 'Order']);
  assert.deepEqual(
    typesIn(stored(blank)),
    [],
    'the page offers what the rollback took away',
  );
  assert.deepEqual(typesIn(stored(built)), ['Arrival', 'Order']);
});

test('CUSTOMIZE-OPEN-1: a second company never sees the first one’s offers', () => {
  // The definition every form's choices are read from, kept as a whole.
  const owned = (bytes: Uint8Array) =>
    catalogDefinition(
      releaseAuthored(parseNormalizedApplicationPackageJson(bytes)),
    )
      .entities.map(({ label }) => label)
      .filter((label) => ['Order', 'Arrival', 'Visit'].includes(label))
      .sort();
  assert.deepEqual(owned(stored(built)), ['Arrival', 'Order']);
  assert.deepEqual(
    owned(stored(other)),
    ['Visit'],
    'one company was offered another company’s record types',
  );
});

test('CUSTOMIZE-OPEN-1: a definition still being changed is never kept', () => {
  const draft = structuredClone(
    canonicalAuthoredProjection(built),
  ) as unknown as { entities: { entityId: string; label: string }[] };
  const order = () =>
    recordAdditionOffers(draft, entity('custom_order'))?.label;
  assert.equal(order(), 'Order');
  draft.entities.find((e) => e.entityId === entity('custom_order'))!.label =
    'Renamed';
  assert.equal(order(), 'Renamed');
});

test('CUSTOMIZE-OPEN-1: what is kept goes when its release leaves the parse', () => {
  const bytes = stored(built);
  const first = releaseAuthored(parseNormalizedApplicationPackageJson(bytes));
  assert.equal(
    releaseAuthored(parseNormalizedApplicationPackageJson(bytes)),
    first,
  );
  // Eight other releases of the same company, each under its own version.
  for (let i = 0; i < 8; i += 1)
    parseNormalizedApplicationPackageJson(
      stored(
        normalizeApplicationPackage({
          ...(canonicalAuthoredProjection(blank) as unknown as Record<
            string,
            unknown
          >),
          package: {
            ...canonicalAuthoredProjection(blank).package,
            version: '9.0.' + String(i),
          },
        } as unknown as Parameters<typeof normalizeApplicationPackage>[0]),
      ),
    );
  assert.notEqual(
    releaseAuthored(parseNormalizedApplicationPackageJson(bytes)),
    first,
  );
});

test('CUSTOMIZE-OPEN-1: the stock choices of one type are the ones among every type’s', () => {
  const authored = releaseAuthored(built);
  const all = lineStockTargets(authored);
  assert.ok(all.length > 0, 'no owner-built lines can take stock here');
  for (const { entityId } of built.entities)
    assert.deepEqual(
      lineStockTargets(authored, entityId),
      all.filter((target) => target.recordType === entityId),
    );
});

test('BATCH-257: the box "Part of a slip can come back" is kept with its definition: gone after the go-live, still there for a second company', () => {
  const kept = (chain: readonly unknown[]) => {
    const applied = applyChain(chain);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return stored(
      normalizeApplicationPackage(
        applied.authored as unknown as Parameters<
          typeof normalizeApplicationPackage
        >[0],
      ) as VersionedNormalizedApplicationPackage,
    );
  };
  const chain = [hostChange(), lineStockMember({ noun: 'parts' })];
  const whole = kept(chain);
  const parts = kept([
    ...chain,
    lineStockMember({ noun: 'parts' }, { partReturns: true }),
  ]);
  const order = entity('custom_repair_order');
  const page = (bytes: Uint8Array) =>
    releaseAuthored(parseNormalizedApplicationPackageJson(bytes));
  const box = (bytes: Uint8Array) =>
    recordAdditionOffers(page(bytes), order)?.partReturns?.state;
  assert.equal(box(whole), 'offered');
  assert.equal(box(whole), 'offered');
  assert.equal(box(parts), 'present');
  assert.equal(box(whole), 'offered');
  // The one-type path, for a type whose lines already take stock.
  for (const bytes of [whole, parts]) {
    const all = lineStockTargets(page(bytes));
    assert.equal(
      all.some(({ adds }) => adds === 'partReturns'),
      bytes === whole,
    );
    assert.deepEqual(
      lineStockTargets(page(bytes), order),
      all.filter((target) => target.recordType === order),
    );
  }
});
