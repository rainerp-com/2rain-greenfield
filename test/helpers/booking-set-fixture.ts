import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftBookingSet,
  draftBookingSlot,
  draftResourceBlock,
  draftResourceRowsRevision,
  type BookingSetPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  bookingSlotIds,
  slotRevision,
} from '../../packages/customization/src/booking-slot.js';
import {
  DELIVERY,
  RENTAL,
  TECHNICIAN,
  TRUCK,
  readBase,
  rolesChain,
  slotOf,
} from './resource-rows-fixture.js';

/**
 * X17-S4b1: the worked example built only by Customize members. A Delivery
 * work order books Truck, Technician and (for revisions) a Helper technician;
 * its calendar shows all three; "Delivery crew" books Truck + Technician.
 */
type Row = Record<string, unknown>;
export const CREW = 'northstar.app:set.custom_delivery_work_order_crew';
export const TRUCK_SLOT = slotOf(DELIVERY, 'truck');
export const TECH_SLOT = slotOf(DELIVERY, 'technician');
export const HELPER_SLOT = slotOf(DELIVERY, 'helper');

export function applied(
  patches: readonly CustomizationPatch[],
  from: Row = readBase(),
) {
  const result = applyCustomizationPatches(from, patches);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result).slice(0, 600),
  );
  return (result as { authored: Row }).authored;
}

export const declare = (
  authored: Row,
  slotIds: readonly string[],
  extra: { ownerEntityId?: string; setKey?: string; setLabel?: string } = {},
): BookingSetPatch =>
  draftBookingSet(authored, {
    kind: 'declareBookingSet',
    bookingSet: {
      action: 'declare',
      ownerEntityId: extra.ownerEntityId ?? DELIVERY,
      setKey: extra.setKey ?? 'crew',
      setLabel: extra.setLabel ?? 'Delivery crew',
      slotIds: [...slotIds],
    },
  });
export const addRoles = (authored: Row, slotIds: readonly string[]) =>
  draftBookingSet(authored, {
    kind: 'declareBookingSet',
    bookingSet: { action: 'addRoles', setId: CREW, slotIds: [...slotIds] },
  });
export const retireSet = (authored: Row, setId = CREW) =>
  draftBookingSet(authored, {
    kind: 'declareBookingSet',
    bookingSet: { action: 'retire', setId },
  });

/** Types, resources, roles (Helper added), the calendar, then the set. */
export function setFixture(base: Row = readBase()) {
  const roles = rolesChain(base);
  const typed = applied(roles, base);
  const targets = customizationTargets(typed as never);
  const helper = draftBookingSlot(
    targets.bookableResources!,
    targets.bookingOwners!,
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: DELIVERY,
        resourceEntityId: TECHNICIAN,
        role: 'helper',
        roleLabel: 'Helper',
      },
    },
  );
  const chain = [...roles, helper];
  const withRoles = applied(chain, base);
  const calendar = draftResourceRowsRevision(withRoles, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day',
    entity: DELIVERY,
  });
  const viewed = applied([...chain, calendar], base);
  const crew = declare(viewed, [TRUCK_SLOT, TECH_SLOT]);
  let published: Row | undefined;
  return {
    base,
    chain,
    withRoles,
    calendar,
    viewed,
    crew,
    /** Lazy: the gated apply runs only for the tests that read it, so a
     * control's mutation reaches a test's named assertion first. */
    get published(): Row {
      return (published ??= applied([...chain, calendar, crew], base));
    },
  };
}
export { DELIVERY, RENTAL, slotOf };

/** H6: Delivery with 20 roles, a calendar of all 20 and a set of all 20.
 * A Customize page holds 24 actions (8 roles with Hold, Confirm and Cancel
 * buttons), so the 17 roles after Truck, Technician and Helper are declared as
 * `booking.slot/v1` members, which write no page buttons; they alternate
 * Truck and Technician. */
export function wideFixture(base: Row = readBase()) {
  const f = setFixture(base);
  const slotPatches = flat(f.chain).filter(
    (p): p is Extract<CustomizationPatch, { kind: 'declareBookingSlot' }> =>
      p.kind === 'declareBookingSlot' && p.choices.owner.entityId === DELIVERY,
  );
  const like = (resource: string) =>
    slotPatches.find((p) => p.choices.resource.entityId === resource)!.choices;
  const extra = Array.from({ length: 17 }, (_, i) => {
    const c = like(i % 2 === 0 ? TRUCK : TECHNICIAN);
    const role = 'position_' + String(i + 4);
    const ids = bookingSlotIds(DELIVERY, role);
    const choices = {
      owner: c.owner,
      resource: c.resource,
      role,
      roleLabel: 'Position ' + String(i + 4),
      fulfilment: 'scheduled' as const,
      maxBackdateDays: 0 as const,
      operationIds: ids.operationIds,
      steward: null,
    };
    return {
      kind: 'declareBookingSlot' as const,
      slotId: ids.slotId,
      slotRevision: slotRevision(ids.slotId, choices),
      choices,
    };
  });
  const chain = [...f.chain, ...extra];
  const calendar = draftResourceRowsRevision(applied(chain, base), {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day',
    entity: DELIVERY,
  });
  const viewed = applied([...chain, calendar], base);
  const slots = [
    TRUCK_SLOT,
    TECH_SLOT,
    HELPER_SLOT,
    ...extra.map((s) => s.slotId),
  ];
  const crew = declare(viewed, slots);
  const published = applied([...chain, calendar, crew], base);
  /** The resource type each position books, in set order. */
  const kinds = [
    TRUCK,
    TECHNICIAN,
    TECHNICIAN,
    ...extra.map((s) => s.choices.resource.entityId),
  ];
  return { chain, calendar, crew, published, slots, kinds };
}
const flat = (c: readonly CustomizationPatch[]) =>
  c.flatMap((p) => (p.kind === 'changeSet' ? p.patches : [p]));

export const CONDITION = (type: 'truck' | 'technician') =>
  `northstar.app:field.custom_${type}_condition`;
export const OPTION = (type: 'truck' | 'technician', value: string) =>
  `northstar.app:option.custom_${type}_condition_${value}`;
/** H16: Truck and Technician carry a required Condition; the Truck block is
 * declared before the set (block-then-set). */
export function blockFixture(base: Row = readBase()) {
  const conditions: CustomizationPatch[] = (
    ['Truck', 'Technician'] as const
  ).map((label) => ({
    kind: 'addField',
    entity: label === 'Truck' ? TRUCK : TECHNICIAN,
    screens: 'record',
    field: {
      label: 'Condition',
      type: 'choice',
      required: true,
      options: ['Ready', 'Offline'],
    },
  }));
  const f = setFixture(base);
  const roles = [...f.chain, ...conditions];
  const block = (on: 'truck' | 'technician', authored: Row) =>
    draftResourceBlock(customizationTargets(authored as never).bookingRules!, {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: on === 'truck' ? TRUCK : TECHNICIAN,
        fieldId: CONDITION(on),
        values: [OPTION(on, 'offline')],
      },
    });
  const truckBlock = block('truck', applied(roles, base));
  const calendar = draftResourceRowsRevision(
    applied([...roles, truckBlock], base),
    {
      kind: 'addCalendarResourceRowsRevision',
      label: 'Dispatch day',
      entity: DELIVERY,
    },
  );
  const viewed = applied([...roles, truckBlock, calendar], base);
  const crew = declare(viewed, [TRUCK_SLOT, TECH_SLOT]);
  const published = applied([...roles, truckBlock, calendar, crew], base);
  const technicianBlock = block('technician', published);
  const blocked = applied(
    [...roles, truckBlock, calendar, crew, technicianBlock],
    base,
  );
  return {
    chain: [...roles, truckBlock, calendar, crew],
    published,
    technicianBlock,
    blocked,
    retire: retireSet(blocked),
  };
}
