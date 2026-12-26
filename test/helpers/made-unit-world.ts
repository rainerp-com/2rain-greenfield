import type { Pool, PoolConfig } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { type finishSteps, finishWorld } from './finish-world.js';
import { UNIT, unitsDesign } from './made-unit-designs.js';
import {
  entity,
  field,
  ns,
  relation,
  type Json,
} from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';

export * from './made-unit-designs.js';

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
