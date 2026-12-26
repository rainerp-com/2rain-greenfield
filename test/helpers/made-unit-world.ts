import assert from 'node:assert/strict';
import type { Pool, PoolConfig } from 'pg';
import {
  draftOpenedRecord,
  draftStockedBooking,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  finishBase,
  finishChange,
  FINISHED,
  type finishSteps,
  finishWorld,
  IDS,
} from './finish-world.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  relation,
  type Json,
} from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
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

/** The steps of a finish, with units and numbers. */
export async function unitsSteps<W extends PartForRecordWorld>(
  w: Awaited<ReturnType<typeof finishSteps<W>>>,
  pool: Pool,
) {
  const [tenantId, environmentId] = w.scope as [string, string];
  const scope = { tenantId, environmentId };
  await switchStockTracking(
    pool,
    scope,
    await seatStaffAccount(pool, scope, 'staff-owner'),
    COMPANY,
  );
  const set = await w.item('SET');
  const out = await w.place('OUT');
  const byUnit = (sku: string) =>
    w.item(sku, { tracking: `${ns}option.item_tracking_unit` });
  await w.shelf([[set, '40', '80']]);
  /** A job for `count` of `item`, its parts taken: 80.00 for each. */
  const job = async (name: string, item: string, count: string) => {
    const { recordId } = await w.making(name, item, count, [[set, count]], {
      values: {
        colour: 'Red',
        // The last minute of a day: in another zone it is the next one.
        promised_at: {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: '2027-03-04T23:59',
        },
      },
      links: { rents_out_at: out },
    });
    await w.take(recordId);
    return recordId;
  };
  const u = w.table(entity(UNIT));
  /** Every unit, archived ones too, by its number. */
  const units = async () =>
    (
      await pool.query<{
        id: string;
        name: string;
        item: string;
        place: string;
        job: string;
        finish: string;
        made: string;
        promised: string | null;
        colour: string | null;
        live: boolean;
        company: string;
        revision: number;
      }>(
        `SELECT record_id::text AS id,${u.column(field(`${UNIT}_name`))} AS name,
                ${u.link(relation(`${UNIT}_stock_item`))}::text AS item,
                ${u.link(relation(`${UNIT}_available_at`))}::text AS place,
                ${u.link(relation(`${UNIT}_job`))}::text AS job,
                ${u.link(relation(`${UNIT}_finish`))}::text AS finish,
                ${u.column(field(`${UNIT}_made_on`))}::text AS made,
                ${u.column(field(`${UNIT}_promised`))}::text AS promised,
                ${u.column(field(`${UNIT}_colour`))} AS colour,
                archived_at IS NULL AS live, legal_entity_id::text AS company,revision::int AS revision
           FROM ${u.name}
          WHERE ${u.link(relation(`${UNIT}_finish`))} IS NOT NULL
            -- What the check of a release made and archived.
            AND ${u.column(field(`${UNIT}_name`))} NOT LIKE 'V-%'
          ORDER BY 2,1`,
      )
    ).rows;
  const names = async () =>
    (await units()).filter((one) => one.live).map((one) => one.name);
  /** A finish of one piece, ready; not yet in stock. */
  const piece = (of: string, item: string, serial?: string) =>
    w.finished(of, item, '1', serial === undefined ? {} : { serial });
  const archive = async (type: string, id: string) =>
    w.succeeded(
      await w.world.invoke(`${type}_archive`, {
        recordId: id,
        expectedRevision: (await w.world.read(type, id)).revision,
      }),
    );
  return {
    ...w,
    tenantScope: scope,
    set,
    out,
    byUnit,
    job,
    units,
    names,
    piece,
    archive,
  };
}

export async function unitsWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  authored: Json = unitsDesign(),
) {
  return unitsSteps(await finishWorld(slug, connection, pool, authored), pool);
}
export type UnitsWorld = Awaited<ReturnType<typeof unitsWorld>>;
