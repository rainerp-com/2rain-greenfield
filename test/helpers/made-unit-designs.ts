import assert from 'node:assert/strict';
import {
  draftOpenedRecord,
  draftStockedBooking,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';
import { finishBase, finishChange, FINISHED, IDS } from './finish-designs.js';
import {
  changed,
  entity,
  field,
  JOB,
  relation,
  type Json,
} from './part-for-record-designs.js';
import { normalized } from './three-in-one-setup.js';

/**
 * MADE-UNIT-1: jobs that make something, and the records the company keeps of
 * its own units ("Equipment"), which are booked and are stock. A unit says which
 * finish and which job it came from, when, and what the job says of it. A
 * "Repair" names a unit. All of these words are this test's own data.
 */
export const UNIT = 'custom_equipment';
export const REPAIR = 'custom_repair';
const add = (base: Json, patches: readonly unknown[]): Json =>
  patches.reduce<Json>((release, patch) => changed(release, patch), base);
const text = (of: string, label: string) => ({
  kind: 'addField',
  entity: entity(of),
  field: { label, type: 'text' },
});
const linkTo = (of: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(to),
});

/** Everything but the choice itself. */
export function unitsBase(): Json {
  const jobs = add(finishBase(), [
    text(JOB, 'Colour'),
    linkTo(JOB, 'Rents out at', 'location'),
    {
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: { kind: 'tenantRecordType', recordTypeId: entity(JOB) },
      fieldId: field(`${JOB}_promised_at`),
      label: 'Promised at',
      required: false,
      zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    },
  ]);
  const making = changed(jobs, finishChange(jobs));
  const booking = draftStockedBooking(making, 'Visit', {
    record: 'Equipment',
    itemLink: 'Stock item',
    homeLink: 'Available at',
    outLink: 'Out at',
  });
  assert.ok(booking);
  return add(making, [
    booking,
    linkTo(UNIT, 'Finish', FINISHED),
    linkTo(UNIT, 'Job', JOB),
    text(UNIT, 'Colour'),
    {
      kind: 'addField',
      entity: entity(UNIT),
      field: { label: 'Made on', type: 'date' },
    },
    {
      kind: 'addField',
      entity: entity(UNIT),
      field: { label: 'Promised', type: 'date' },
    },
    {
      kind: 'addRecordType',
      label: 'Repair',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    linkTo(REPAIR, 'Unit', UNIT),
  ]);
}

/** Where each part of the unit comes from. */
export const COPIES = {
  [field(`${UNIT}_name`)]: field(`${FINISHED}_lines_lot_or_serial_number`),
  [relation(`${UNIT}_stock_item`)]: relation(`${FINISHED}_lines_item`),
  [relation(`${UNIT}_available_at`)]: relation(
    `${FINISHED}_lines_stock_location`,
  ),
  [relation(`${UNIT}_out_at`)]: relation(`${JOB}_rents_out_at`),
  [relation(`${UNIT}_job`)]: relation(`${FINISHED}_made_on`),
  [field(`${UNIT}_made_on`)]: field(`${FINISHED}_finished_at`),
  [field(`${UNIT}_promised`)]: field(`${JOB}_promised_at`),
  [field(`${UNIT}_colour`)]: field(`${JOB}_colour`),
};
export const pieceTarget = (base: Json) =>
  openedRecordTargets(normalized(base)).find(
    (t) => t.operation === IDS.finish && t.opens.id === entity(UNIT),
  );
/** The choice, as the form and the assistant draft it. */
export function unitsChange(
  base: Json,
  copies: Readonly<Record<string, string>> = COPIES,
) {
  const targets = openedRecordTargets(normalized(base));
  return draftOpenedRecord(targets, IDS.finish, {
    record: entity(UNIT),
    link: relation(`${UNIT}_finish`),
    copies: Object.entries(copies).map(([to, from]) => ({ to, from })),
  });
}
export const unitsDesign = (): Json => {
  const base = unitsBase();
  return changed(base, unitsChange(base));
};
