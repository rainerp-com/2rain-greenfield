/**
 * LOT-SERIAL-1 (ADR-0016 v2). Two pure rules of the tracking member:
 *
 *  - the canonical form of a tracking number (orchestrator ruling b), the one
 *    form stock identity and uniqueness compare;
 *  - a release declares the tracking member on item, movement and stock line
 *    together or not at all: the posting kernel refuses a partial declaration
 *    when it binds the storage target, so no posting can write a tracked
 *    movement the item or the document cannot see.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  canonicalStockTrackingNumber,
  INVENTORY_CONTRACT_V1,
} from '../../packages/domain/src/inventory/contracts.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import {
  PostgresInventoryPostingService,
  type InventoryPostingRegistrationV1,
} from '../../packages/postgres-provider/src/inventory-posting-service.js';
import { itemTrackingStorage } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { projectionPayload } from '../compiler/helpers.js';
import { enteredUnitsApplication } from '../helpers/entered-units-fixture.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';

test('LOT-SERIAL-1: one canonical form per tracking number', () => {
  for (const spelling of [
    'S-001',
    's-001',
    'S-0\u200B01',
    '\uFEFF S-001 ',
    'ｓ－００１',
    'S-001\u0007',
    // Variation selectors are invisible: one number, not two stocks.
    'S-001\uFE0F',
    'S\uFE00-001',
    'S-001\u{E0100}',
  ])
    assert.equal(canonicalStockTrackingNumber(spelling), 'S-001', spelling);
  assert.equal(canonicalStockTrackingNumber('Lot \u00A0 17'), 'LOT 17');
  for (const invisible of ['', '   ', '\u200B\u200D', '\u2060\uFEFF'])
    assert.equal(canonicalStockTrackingNumber(invisible), '');
  // A character this Unicode version does not know refuses the whole number:
  // dropping it would make the key depend on the version that read it.
  for (const unassigned of ['S-001\u0378', 'S\u{E0080}1', 'S-1\uFFFF'])
    assert.equal(canonicalStockTrackingNumber(unassigned), '', unassigned);
});

test('LOT-SERIAL-2: the canonical form is pinned, character by character', () => {
  // The key is permanent. A Node or Unicode upgrade that changes any of these
  // would split one stock into two: stop and convert, never re-pin.
  const vector: readonly (readonly [string, string])[] = [
    ['abc-123', 'ABC-123'],
    ['straße 9', 'STRASSE 9'],
    ['ﬁn-²', 'FIN-2'],
    ['e\u0301-7', '\u00C9-7'],
    ['ΐ5', '\u03AA\u03015'],
    ['ıstanbul', 'ISTANBUL'],
    ['ＬＯＴ　１７', 'LOT 17'],
    ['Ⅷ/ⅷ', 'VIII/VIII'],
    ['批次-７', '批次-7'],
    ['ك\u0640ت', 'ك\u0640ت'],
    ['№ 5', 'NO 5'],
    ['a\u00ADb', 'AB'],
  ];
  assert.deepEqual(
    vector.map(([typed]) => canonicalStockTrackingNumber(typed)),
    vector.map(([, key]) => key),
  );
  // Reading a key again never changes it.
  for (const [, key] of vector)
    assert.equal(canonicalStockTrackingNumber(key), key);
});

/** The target with one tracking column taken out of one entity. */
function withoutColumn(
  target: StorageTargetPayloadV1,
  entityLocal: string,
  fieldLocal: string,
): StorageTargetPayloadV1 {
  return {
    ...target,
    entities: target.entities.map((entity) =>
      entity.entityId.endsWith(`:entity.${entityLocal}`)
        ? {
            ...entity,
            columns: entity.columns.filter(
              (column) =>
                !column.canonicalFieldId.endsWith(`:field.${fieldLocal}`),
            ),
          }
        : entity,
    ),
  };
}

function bind(storageTarget: StorageTargetPayloadV1): unknown {
  const registration = {
    capabilityId: INVENTORY_CONTRACT_V1.capabilityId,
    capabilityVersion: 'binding-probe',
    dependencySetRoot: 'binding-probe',
    releaseContentHash: 'binding-probe',
    releaseId: 'binding-probe',
    storageTarget,
    storageTargetContentHash: 'binding-probe',
  } as unknown as InventoryPostingRegistrationV1;
  try {
    new PostgresInventoryPostingService(null as never, registration, {
      currentInstant: () => new Date().toISOString(),
    });
    return null;
  } catch (error) {
    return error;
  }
}

const partial = (error: unknown) =>
  error instanceof InventoryPostingError &&
  error.code === 'INVENTORY_POSTING_STORAGE_INVALID' &&
  error.message.includes('tracking number on only some');

test('LOT-SERIAL-1: a partial tracking declaration is refused when the kernel binds storage', async () => {
  const target = await governedStorageTarget();
  // The governed head declares all three: binding raises no tracking refusal.
  assert.equal(partial(bind(target)), false);
  for (const [entity, field] of [
    [
      'inventory_transaction_line',
      'inventory_transaction_line_tracking_number',
    ],
    ['inventory_movement', 'inventory_movement_tracking_number'],
    ['item', 'item_tracking'],
  ] as const) {
    const error = bind(withoutColumn(target, entity, field));
    assert.ok(
      partial(error),
      `partial tracking declaration (no ${field}) was not refused as storage invalid; got ${String(error)}`,
    );
  }
});

test('LOT-SERIAL-2 history: a unit conversion that names the item fixes nothing; a line that receives stock does', () => {
  const { authored, bindings } = enteredUnitsApplication();
  const compiled = compileRental(authored as never, bindings);
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    'northstar.compiler:projection-family.storage-target',
  );
  const [tracking] = itemTrackingStorage(storage);
  assert.ok(tracking?.usedSql);
  const table = (local: string) => {
    const entity = storage.entities.find(({ entityId }) =>
      entityId.endsWith(`:entity.${local}`),
    );
    assert.ok(entity, local);
    // It links the item, so only the rule decides whether it counts.
    assert.ok(
      storage.relations.some(
        (relation) =>
          relation.sourceEntityId === entity.entityId &&
          relation.targetEntityId === tracking.item.entityId,
      ),
      local,
    );
    return `"${entity.physicalTableName}"`;
  };
  assert.ok(tracking.usedSql.includes(table('custom_arrivals_lines')));
  assert.ok(!tracking.usedSql.includes(table('custom_unit_conversion')));
});
