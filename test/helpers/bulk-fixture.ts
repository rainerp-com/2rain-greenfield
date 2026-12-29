/**
 * BULK-1: the release its tests run on: record types a company made itself,
 * one of them with a field of every kind. No runtime code knows these words.
 */
import { patch } from './line-host-fixture.js';
import { hide, ownJobs, roleReadsRelease } from './role-reads-fixture.js';
import {
  at,
  BILL,
  entityOf,
  fieldOf,
  LEFT,
  types,
} from './view-condition-fixture.js';

export const BOX = 'custom_sample_box';
export const BOX_AT = at(`field.${BOX}_at`);
export const BOX_OPENS = at(`field.${BOX}_opens`);
export const boxField = (field: string) => fieldOf(BOX, field);

const moment = (fieldId: string, label: string, kind: string) =>
  patch({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entityOf(BOX) },
    fieldId,
    label,
    required: false,
    zoneSource: { kind, version: 'v1' },
  } as never);

export const bulkRelease = () =>
  roleReadsRelease(
    ...types,
    ownJobs,
    hide(BILL, LEFT),
    patch({
      kind: 'addRecordType',
      label: 'Sample box',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Count', type: 'decimal', scale: 0 },
        { label: 'Weight', type: 'quantity', scale: 2, unit: 'kg' },
        { label: 'Size', type: 'decimal', scale: 3 },
        {
          label: 'Price',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Kept', type: 'yesNo' },
        { label: 'Kind', type: 'choice', options: ['Wood', 'Steel'] },
        { label: 'Day', type: 'date' },
      ],
    } as never),
    moment(BOX_AT, 'At', 'perRecordIana'),
    moment(BOX_OPENS, 'Opens', 'companyBusinessCalendar'),
  );
