import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const id = (local: string) => 'northstar.app:' + local;
export const equipmentId = id('entity.custom_equipment');
export const holdId = id('operation.custom_visit_equipment_hold');
export const statusId = id('field.custom_equipment_status');
export const zoneId = id('field.custom_equipment_zone');
export const workZoneId = id('field.custom_visit_zone');
export const alternateId = id('field.custom_visit_alternate');
export const lineZoneId = id('field.custom_equipment_lines_zone');
export const linesQuery = id('query.custom_equipment_lines_list');
export const parentId = id('relation.custom_equipment_lines_parent');
export const statusValue = (name: string) =>
  id('option.custom_equipment_status_' + name);
export const bookingRuleDrafts = {
  RB01: {
    kind: 'declareResourceBlock',
    resourceBlock: {
      action: 'declare',
      resourceEntity: equipmentId,
      fieldId: statusId,
      values: [statusValue('down')],
    },
  },
  RB02: {
    kind: 'declareResourceBlock',
    resourceBlock: {
      action: 'declare',
      resourceEntity: equipmentId,
      fieldId: statusId,
      values: [statusValue('down'), statusValue('held')],
    },
  },
  RE01: {
    kind: 'declareResourceEligibility',
    eligibility: {
      action: 'declare',
      holdOperationId: holdId,
      condition: {
        source: 'candidate',
        required: true,
        fieldId: zoneId,
        workFields: [workZoneId, alternateId],
      },
    },
  },
  RE02: {
    kind: 'declareResourceEligibility',
    eligibility: {
      action: 'declare',
      holdOperationId: holdId,
      condition: {
        source: 'related',
        required: false,
        fieldId: lineZoneId,
        workFields: [workZoneId],
        relationId: parentId,
        queryId: linesQuery,
      },
    },
  },
} as const;

type Row = Record<string, unknown>;
export const visitId = id('entity.custom_visit');
const records = [
  {
    kind: 'addRecordType',
    label: 'Equipment',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      {
        label: 'Status',
        type: 'choice',
        required: true,
        options: ['Ready', 'Down', 'Held'],
      },
      { label: 'Zone', type: 'text' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: equipmentId,
    label: 'Qualifications',
    fields: [{ label: 'Zone', type: 'text' }],
  },
  {
    kind: 'addRecordType',
    label: 'Visit',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Zone', type: 'text' },
      { label: 'Alternate', type: 'text' },
    ],
  },
] as unknown as CustomizationPatch[];

/** BOOKING-SLOT-1: the Visit -> Equipment slot, drafted through the members. */
export function bookingRuleChain(base: Row): CustomizationPatch[] {
  const types = applyCustomizationPatches(base, records);
  assert.equal(types.status, 'applied');
  const resources = bookableResourceTargets(types.authored as never);
  const resource = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: equipmentId },
  });
  const slot = draftBookingSlot(
    resources,
    bookingOwnerTargets(types.authored as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: visitId,
        resourceEntityId: equipmentId,
        role: 'equipment',
        roleLabel: 'Equipment',
      },
    },
    [resource],
  );
  return [...records, resource, slot];
}

/** A released unit reservation, its scoped availability query, and a related list.
 * The tests add and remove both predicates through the ordinary tenant editor. */
export function bookingRuleBase(base: Row) {
  const result = applyCustomizationPatches(base, bookingRuleChain(base));
  assert.equal(result.status, 'applied');
  const d = result.authored;
  d.package = base.package;
  return d;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
export function bookingRuleRelease() {
  if (!fixture) {
    const authored = bookingRuleBase(
      JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    );
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
