/**
 * LOT-SERIAL-1 (ADR-0016 v2, Proposed). Two pure rules of the tracking member:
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
import { governedStorageTarget } from '../helpers/governed-storage-target.js';

test('LOT-SERIAL-1: one canonical form per tracking number', () => {
  for (const spelling of [
    'S-001',
    's-001',
    'S-0\u200B01',
    '\uFEFF S-001 ',
    'ｓ－００１',
    'S-001\u0007',
  ])
    assert.equal(canonicalStockTrackingNumber(spelling), 'S-001', spelling);
  assert.equal(canonicalStockTrackingNumber('Lot \u00A0 17'), 'LOT 17');
  for (const invisible of ['', '   ', '\u200B\u200D', '\u2060\uFEFF'])
    assert.equal(canonicalStockTrackingNumber(invisible), '');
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
