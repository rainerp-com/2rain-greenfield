import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftBookableResource,
  draftBookingSlot,
  draftResourceRowsRevision,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

/**
 * X17-S4a: a dispatch base built only by Customize members. A Delivery work
 * order books a Truck and a Technician (scheduled); a Site visit books a
 * Technician; a Rental order books its Equipment (tracked) and a Delivery
 * truck (scheduled). Everything here is a member patch; nothing is hand-built.
 */
type Row = Record<string, unknown>;
export const NS = 'northstar.app';
export const ent = (local: string) => `${NS}:entity.custom_${local}`;
export const DELIVERY = ent('delivery_work_order');
export const TRUCK = ent('truck');
export const TECHNICIAN = ent('technician');
export const VISIT = ent('site_visit');
export const RENTAL = ent('rental_order');
export const EQUIPMENT = ent('equipment');
export const slotOf = (owner: string, role: string) =>
  owner.replace(':entity.', ':slot.') + '_' + role;

const resource = (label: string) => ({
  kind: 'addRecordType' as const,
  label,
  fields: [{ label: 'Name', type: 'text' as const, required: true }],
});
const owner = (label: string) => ({
  kind: 'addRecordType' as const,
  label,
  companyOwnership: 'entityOwned' as const,
  fields: [
    { label: 'Name', type: 'text' as const, required: true },
    { label: 'Notes', type: 'text' as const },
  ],
});
export const TYPES: CustomizationPatch[] = [
  owner('Delivery work order'),
  owner('Site visit'),
  owner('Rental order'),
  resource('Truck'),
  resource('Technician'),
  resource('Equipment'),
];

export function readBase(): Row {
  return JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
}

function apply(base: Row, chain: readonly CustomizationPatch[]): Row {
  const applied = applyCustomizationPatches(base, chain);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied),
  );
  return applied.authored;
}

/** Resources and roles, drafted on the types. */
export function rolesChain(base: Row = readBase()): CustomizationPatch[] {
  const typed = apply(base, TYPES);
  const targets = customizationTargets(typed as never);
  const resources = [TRUCK, TECHNICIAN, EQUIPMENT].map((entityId) =>
    draftBookableResource(targets.bookableResources!, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId },
    }),
  );
  const slot = (
    ownerEntityId: string,
    resourceEntityId: string,
    role: string,
    roleLabel: string,
    fulfilment: 'scheduled' | 'tracked' = 'scheduled',
  ) =>
    draftBookingSlot(
      targets.bookableResources!,
      targets.bookingOwners!,
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId,
          resourceEntityId,
          role,
          roleLabel,
          fulfilment,
        },
      },
      resources,
    );
  return [
    ...TYPES,
    ...resources,
    slot(DELIVERY, TRUCK, 'truck', 'Truck'),
    slot(DELIVERY, TECHNICIAN, 'technician', 'Technician'),
    slot(VISIT, TECHNICIAN, 'installer', 'Installer'),
    slot(RENTAL, EQUIPMENT, 'equipment', 'Equipment', 'tracked'),
    slot(RENTAL, TRUCK, 'delivery_truck', 'Delivery truck'),
  ];
}

/** The roles chain applied, plus a drafted Delivery calendar over it. */
export function rowsFixture(base: Row = readBase()) {
  const chain = rolesChain(base);
  const roles = apply(base, chain);
  const calendar = draftResourceRowsRevision(roles, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day',
    entity: DELIVERY,
  });
  return { base, chain, roles, calendar, apply };
}
