/**
 * UNIT-STOCK-1 slice 1: a compiled fixture release whose Visit books one
 * Equipment unit in a tracked "Rental unit" role, and that unit is also stock.
 * The role and both record types come from the Customize members; the stock
 * declaration is authored here because its form and drafter are slice 2.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
  visitId,
} from './booking-rule-fixture.js';
import type { Authored } from './open-item-fixture.js';

const id = (kind: string, local: string) => `northstar.app:${kind}.${local}`;
export const START = id('operation', 'custom_visit_rental_start');
export const RETURN = id('operation', 'custom_visit_rental_return');
export const MOVE = id('operation', 'custom_equipment_move_stock');
export const MOVE_PERMISSION = id('permission', 'custom_equipment_move_stock');
export const UNIT_LINKS = {
  item: id('relation', 'custom_equipment_stock_item'),
  location: id('relation', 'custom_equipment_available_at'),
  outLocation: id('relation', 'custom_equipment_out_at'),
} as const;

/** The authored definition, before any mutation a compile test makes. */
export function unitStockDefinition(linked = true): Authored {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored;
  const chain = bookingRuleChain(base);
  const before = applyCustomizationPatches(base, chain);
  assert.equal(before.status, 'applied');
  const a = before.authored as never;
  const slot = draftBookingSlot(
    bookableResourceTargets(a),
    bookingOwnerTargets(a),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: visitId,
        resourceEntityId: equipmentId,
        role: 'rental',
        roleLabel: 'Rental unit',
        fulfilment: 'tracked',
        maxBackdateDays: 1,
      },
    },
    [chain.at(-2)],
  );
  const result = applyCustomizationPatches(base, [
    ...chain,
    slot,
  ] as CustomizationPatch[]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
  const app = result.authored as Authored;
  app.package = base.package;
  const find = (collection: string, key: string, value: string): Authored => {
    const found = (app[collection] as Authored[]).find((r) => r[key] === value);
    assert.ok(found, value);
    return found;
  };
  const pattern = (app.relations as Authored[]).find(
    (r) => r.ownership === 'reference' && r.required === true,
  )!;
  for (const [index, [role, relationId]] of Object.entries(
    UNIT_LINKS,
  ).entries())
    app.relations.push({
      ...structuredClone(pattern),
      relationId,
      orderKey: 700 + index,
      sourceEntity: { ...pattern.sourceEntity, targetId: equipmentId },
      targetEntity: {
        ...pattern.targetEntity,
        targetId: id('entity', role === 'item' ? 'item' : 'location'),
      },
    });
  // The unit's editor has no picker for the three links (slice 2 adds them).
  for (const surface of app.surfaces as Authored[])
    if (surface.documentEditor?.parentRelationId?.includes('custom_equipment'))
      delete surface.documentEditor;
  if (!linked) return app;
  const start = find('operations', 'operationId', START);
  const back = find('operations', 'operationId', RETURN);
  const post = find(
    'operations',
    'operationId',
    id('operation', 'inventory_transaction_post'),
  );
  app.permissions.push({
    ...structuredClone(
      find(
        'permissions',
        'permissionId',
        id('permission', 'inventory_transaction_post'),
      ),
    ),
    permissionId: MOVE_PERMISSION,
    label: 'Move equipment stock',
    resource: { ...pattern.targetEntity, targetId: equipmentId },
  });
  // The unit has no lifecycle state to compare: its booking is the guard.
  const { precondition: _state, ...pressed } = structuredClone(post);
  void _state;
  app.operations.push({
    ...pressed,
    operationId: MOVE,
    module: structuredClone(start.module),
    permission: { ...post.permission, targetId: MOVE_PERMISSION },
    label: 'Move equipment stock',
    readBack: {
      ...post.readBack,
      targetId: id('query', 'custom_equipment_get'),
    },
    documentPosting: {
      bindingVersion: 'documentStock/v6',
      engine: 'northstar.inventory:capability.posting',
      effect: 'transfer',
      costing: 'quantityOnly',
      header: { entity: equipmentId },
      roles: { ...UNIT_LINKS },
      options: {},
      custody: {
        slotId: start.booking.slotId,
        out: START,
        back: RETURN,
      },
    },
  });
  start.booking.stock = { operationId: MOVE };
  back.booking.stock = { operationId: MOVE };
  return app;
}

export function unitStockRelease(app = unitStockDefinition()) {
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    app,
    customPermissionBindings(app),
  );
}
