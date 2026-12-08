import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftBookingSet,
  draftBookingSlot,
  draftResourceRowsRevision,
  type BookingSetPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  DELIVERY,
  RENTAL,
  TECHNICIAN,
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
  const published = applied([...chain, calendar, crew], base);
  return { base, chain, withRoles, calendar, viewed, crew, published };
}
export { DELIVERY, RENTAL, slotOf };
