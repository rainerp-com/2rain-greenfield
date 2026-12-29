/**
 * BULK-1: the release its tests run on: record types a company made itself,
 * one of them with a field of every kind. No runtime code knows these words.
 */
import { patch } from './line-host-fixture.js';
import { tickedButton } from './ticked-buttons.js';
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
    // The company's own button over its list, made as Customize makes it.
    (authored: Record<string, unknown>) =>
      patch({
        ...tickedButton(authored, {
          list: at(`surface.${BOX}_list`),
          label: 'Reprice',
          action: at(`operation.${BOX}_update`),
          together: 'each',
          askOnce: [boxField('price'), boxField('day')],
        } as never),
        // The same release each time it is made.
        actionId: at('action.custom_reprice'),
        revisionId: 'b0ca0000-0000-4000-8000-000000000002',
      }),
  );
