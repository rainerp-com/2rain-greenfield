import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BOOKING_AVAILABILITY_BINDING,
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_CAPABILITY,
} from '../../packages/canonical-model/src/index.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';

const id = (local: string) => 'northstar.app:' + local;
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
export const equipmentId = id('entity.custom_equipment');
export const holdId = id('operation.custom_reserve_equipment');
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
/** A released unit reservation, its scoped availability query, and a related list.
 * The tests add and remove both predicates through the ordinary tenant editor. */
export function bookingRuleBase(base: Row) {
  const result = applyCustomizationPatches(base, [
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
  ]);
  assert.equal(result.status, 'applied');
  const d = result.authored;
  d.package = base.package;
  const entity = (d.entities as Row[]).find(
    (e) => e.entityId === id('entity.custom_visit'),
  )!;
  const ops = d.operations as Row[];
  for (const command of ['hold', 'cancel', 'confirm'])
    ops.push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      tier: 'o1',
      operationId:
        command === 'hold'
          ? holdId
          : id('operation.custom_equipment_' + command),
      module: entity.module,
      permission: ref(
        'permissionReference',
        id('permission.custom_visit_update'),
      ),
      readBack: ref('queryReference', id('query.custom_visit_get')),
      confirmation: command === 'hold' ? 'none' : 'humanRequired',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', BOOKING_CAPABILITY),
      },
      booking: {
        bindingVersion: 'booking.commitment/v1',
        operation: command,
        slotId: id('slot.custom_visit_equipment'),
        slotRevision: id('revision.custom_visit_equipment'),
        declarationRevision: id('revision.custom_equipment'),
        ownerEntity: entity.entityId,
        resourceEntity: equipmentId,
        ownerReadPermission: id('permission.custom_visit_read'),
        resourceReadPermission: id('permission.custom_equipment_read'),
        kind: 'unit',
        fulfilmentMode: 'scheduled',
        holdSeconds: 900,
        maxBackdateDays: 0,
        unit: 'each',
        scale: 0,
      },
    });
  for (const [capabilityId, effect] of [
    [BOOKING_CAPABILITY, 'appendFact'],
    [BOOKING_AVAILABILITY_CAPABILITY, 'read'],
  ])
    (d.capabilityRequirements as Row[]).push({
      kind: 'capabilityRequirement',
      schemaVersion: 'v6',
      capabilityId,
      capabilityVersion: 1,
      supportStatus: 'supported',
      declaredEffects: [effect],
      requiredProjections: ['operation', 'policy', 'query', 'storage'],
    });
  const qs = d.queries as Row[];
  const detail = qs.find(
    (q) => q.queryId === id('query.custom_equipment_get'),
  )!;
  const permissions = d.permissions as Row[],
    permissionId = id('permission.custom_equipment_availability');
  permissions.push({
    ...permissions.find(
      (p) => p.permissionId === id('permission.custom_equipment_read'),
    ),
    permissionId,
  });
  qs.push({
    ...detail,
    tier: 'q2',
    queryId: id('query.custom_equipment_availability'),
    permission: ref('permissionReference', permissionId),
    selections: (detail.selections as Row[]).map((s, i) => ({
      ...s,
      selectionId: id('selection.custom_equipment_avail_' + i),
    })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_AVAILABILITY_CAPABILITY),
      binding: BOOKING_AVAILABILITY_BINDING,
      queries: { resource: ref('queryReference', String(detail.queryId)) },
      resultFields: {
        availability: id('metric.custom_equipment_availability'),
      },
    },
  });
  return d;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
export function bookingRuleRelease() {
  if (!fixture) {
    const authored = bookingRuleBase(
      JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    );
    fixture = nextPlatformRelease(
      JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
