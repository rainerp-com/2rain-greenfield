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
  draftBookableResource,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
  visitId,
} from './booking-rule-fixture.js';
import { addFullReturn, addValuedIssue } from './document-stock-fixture.js';
import { parse } from './line-stock-fixture.js';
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

/**
 * The Visit also takes stock on its own lines ("Take from stock" and "Put
 * back") and holds it from Start on: the one record both sides of a lock order
 * race on the same item.
 */
export const VISIT_LINES = 'custom_visit_lines';
const visitTakesStock = (): CustomizationPatch[] =>
  [
    {
      kind: 'addLineTable',
      entity: visitId,
      label: 'Lines',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Qty', type: 'decimal', scale: 2 },
      ],
    },
    ...[
      { label: 'Item', target: id('entity', 'item') },
      { label: 'Take from', target: id('entity', 'location') },
    ].map((link) => ({
      kind: 'addLink',
      entity: id('entity', VISIT_LINES),
      ...link,
    })),
    {
      kind: 'declareLifecycle',
      entity: visitId,
      initial: 'Planned',
      states: [
        { label: 'Planned' },
        { label: 'Started', role: 'inProgress' },
        { label: 'Cancelled', role: 'blocked' },
      ],
      transitions: [
        { label: 'Begin', from: 'Planned', to: 'Started' },
        { label: 'Cancel', from: 'Started', to: 'Cancelled' },
      ],
    },
    {
      kind: 'declareLineStock',
      schemaVersion: 'v6',
      recordType: visitId,
      lines: id('relation', `${VISIT_LINES}_parent`),
      noun: 'parts',
      item: id('relation', `${VISIT_LINES}_item`),
      quantity: id('field', `${VISIT_LINES}_qty`),
      location: {
        on: 'line',
        link: id('relation', `${VISIT_LINES}_take_from`),
      },
      take: { when: 'button' },
      costing: 'quantityOnly',
      hold: {
        on: [id('operation', 'custom_visit_action_begin')],
        releaseOn: [id('operation', 'custom_visit_action_cancel')],
      },
    },
  ].map(parse);

/** The authored definition, before any mutation a compile test makes. */
export function unitStockDefinition(
  linked = true,
  itemRole = false,
  takesStock = false,
  /** BATCH-266: more choices on the unit's role, made with it. */
  more: readonly CustomizationPatch[] = [],
): Authored {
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
  // The stocked item is itself bookable, by the same record, in a role that is
  // tracked as the unit's is and linked to no stock.
  const items = () => {
    const resource = draftBookableResource(bookableResourceTargets(a), {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: id('entity', 'item') },
    });
    return [
      resource,
      draftBookingSlot(
        bookableResourceTargets(a),
        bookingOwnerTargets(a),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: visitId,
            resourceEntityId: id('entity', 'item'),
            role: 'spare',
            roleLabel: 'Spare part',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
          },
        },
        [resource],
      ),
    ];
  };
  const result = applyCustomizationPatches(base, [
    ...chain,
    slot,
    ...more,
    ...(itemRole ? items() : []),
    ...(takesStock ? visitTakesStock() : []),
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

export function unitStockRelease(
  app = unitStockDefinition(),
  previous: unknown = readCompiledRelease('apps/web/release/app.compiled'),
) {
  return nextPlatformRelease(previous, app, customPermissionBindings(app));
}

/**
 * The same link beside a costed "take from stock" and its full return, with the
 * item itself bookable by the same record, whose own lines also take stock.
 * `after` is the release that follows:
 * the same application with the unit's role no longer linked to stock.
 */
export function costedUnitStock(books?: (app: Authored) => Authored) {
  const definition = (linked: boolean, places = false) => {
    const app = unitStockDefinition(linked, true, true);
    // UNIT-STOCK-2: the supplied receipt also books its cost, as a company in
    // stock accounting needs (`withReceiptBooks`, given by the caller: its
    // file starts databases and this one is also read by a unit test);
    // `places` swaps the unit's two locations.
    if (books) app.operations = books(app).operations;
    if (places) {
      const { roles } = app.operations.find(
        (o: Authored) => o.operationId === MOVE,
      ).documentPosting;
      [roles.location, roles.outLocation] = [roles.outLocation, roles.location];
    }
    const take = addValuedIssue(app);
    const back = addFullReturn(
      { app, block: take.block, operation: take.operation },
      take.name,
    );
    back.block.bindingVersion = 'documentStock/v3';
    back.block.costing = 'movingAverage';
    return { app, take, back };
  };
  const { app, take, back } = definition(true);
  const release = unitStockRelease(app);
  const after = () => unitStockRelease(definition(false).app, release);
  const swapped = () => unitStockRelease(definition(true, true).app, release);
  return { app, release, after, swapped, take, back };
}
