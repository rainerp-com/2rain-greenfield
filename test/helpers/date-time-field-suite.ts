import { NS } from '../agent/agent-world.js';

export const equipment = `${NS}:entity.custom_equipment`;
export const appointment = {
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: equipment },
  fieldId: `${NS}:field.custom_equipment_service_at`,
  label: 'Service appointment',
  required: false,
  zoneSource: { kind: 'perRecordIana', version: 'v1' },
} as const;
export const due = {
  ...appointment,
  fieldId: `${NS}:field.custom_equipment_due_at`,
  label: 'Due',
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
} as const;
export const value = (civil: string, extra: Record<string, unknown> = {}) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
  ...extra,
});

export // The preceding production tree: re-pinned to main's tip at merge time.
const previousReader = '8e811d817c0b1d23044e53b832d683eb4bf8b45a';
