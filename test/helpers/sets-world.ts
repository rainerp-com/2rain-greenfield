/**
 * SETS-1 on PostgreSQL: the design of `sets-design.ts`, shipped through the
 * Customize service, and the presses a person makes on its records.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { prepareLineStockWorld } from './line-stock-world.js';
import {
  editableChange,
  ent,
  fld,
  holdChange,
  NS,
  OFFERS,
  ORDER,
  orderChange,
  PIECES,
  QUIB,
  quibChange,
  rel,
  setsChange,
  STOCK,
  stockChange,
} from './sets-design.js';

export const ISSUE = `${NS}operation.custom_${STOCK}_slip_take`;
export const RETURN = `${NS}operation.custom_${STOCK}_return_put_back`;
export const SLIP = ent(`${STOCK}_slip`);

const { stock: held } = holdChange;
/** Held when it is agreed, changeable then, and by which link a line stands. */
export const following = (by: 'quib' | 'thing') => ({
  ...editableChange,
  stock: { ...held, sets: setsChange(by).stock.sets },
});

export type SetsWorld = Awaited<ReturnType<typeof setsWorld>>;
export async function setsWorld(
  connection: Parameters<typeof prepareLineStockWorld>[0],
  pool: Pool,
  slug: string,
  by: 'quib' | 'thing' = 'quib',
) {
  const w = await prepareLineStockWorld(connection, pool, slug, {
    host: false,
    lineStock: false,
    before: [
      {
        kind: 'changeSet',
        patches: [
          ...quibChange.patches,
          ...orderChange.patches,
          stockChange(),
          following(by),
        ],
      },
    ],
  });
  await w.reloadPlan();
  type Links = Readonly<Record<string, string>>;
  const invoke = (
    local: string,
    input: Record<string, unknown>,
    on = w.world,
  ) => on.invoke(local, input as Record<string, ImmutableJsonValue>);
  const makes = async (
    type: string,
    values: Links,
    links: Links = {},
    company: string = COMPANY,
    on = w.world,
  ) => {
    const recordId = randomUUID();
    w.succeeded(
      await invoke(
        `custom_${type}_create`,
        {
          recordId,
          legalEntityId: company,
          values: Object.fromEntries(
            Object.entries(values).map(([k, v]) => [fld(`${type}_${k}`), v]),
          ),
          relations: Object.fromEntries(
            Object.entries(links).map(([k, v]) => [rel(`${type}_${k}`), v]),
          ),
        },
        on,
      ),
    );
    return recordId;
  };
  /** A parts list: `[how many, item or list]` for each line. */
  const quib = async (
    name: string,
    lines: readonly {
      readonly qty: string;
      readonly item?: string;
      readonly list?: string;
    }[],
    more: { readonly makes?: string; readonly item?: string } = {},
  ) => {
    const recordId = await makes(
      QUIB,
      { name, ...(more.makes && { makes: more.makes }) },
      more.item ? { makes_item: more.item } : {},
    );
    for (const [at, { qty, item, list }] of lines.entries())
      await makes(
        `${QUIB}_lines`,
        { line_number: String(at + 1), qty },
        {
          parent: recordId,
          ...(item && { item }),
          ...(list && { sub_list: list }),
        },
      );
    return recordId;
  };
  const wimble = (name: string) => makes(ORDER, { name }, { take_from: w.van });
  const offer = (
    order: string,
    line: number,
    howMany: string,
    thing: Links,
    price = '100',
  ) =>
    makes(
      OFFERS,
      { line_number: String(line), words: 'Set', how_many: howMany, price },
      { parent: order, ...thing },
    );
  const revision = async (type: string, recordId: string) =>
    Number(
      (
        await pool.query<{ revision: string }>(
          `SELECT revision::text AS revision FROM ${w.table(ent(type))} WHERE record_id = $1`,
          [recordId],
        )
      ).rows[0]!.revision,
    );
  const change = async (
    type: string,
    recordId: string,
    values: Readonly<Record<string, string>>,
  ) =>
    invoke(`custom_${type}_update`, {
      recordId,
      expectedRevision: await revision(type, recordId),
      patch: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [fld(`${type}_${k}`), v]),
      ),
    });
  const act = async (type: string, action: string, recordId: string) =>
    invoke(`custom_${type}_${action}`, {
      recordId,
      expectedRevision: await revision(type, recordId),
    });
  /** The live parts of a record: `[item, how many, line they stand for]`. */
  const pieces = async (order: string) =>
    (
      await pool.query<{ item: string; qty: string; of: string | null }>(
        `SELECT ${w.relation(rel(`${PIECES}_item`))}::text AS item,
                trim_scale(${w.column(ent(PIECES), fld(`${PIECES}_pieces`))})::text AS qty,
                ${w.relation(rel(`${PIECES}_part_of`))}::text AS of
           FROM ${w.table(ent(PIECES))}
          WHERE ${w.relation(rel(`${PIECES}_parent`))} = $1 AND archived_at IS NULL
          ORDER BY ${w.column(ent(PIECES), fld(`${PIECES}_line_number`))}`,
        [order],
      )
    ).rows.map(({ item, qty, of }) => [item, qty, of] as const);
  const slips = async (order: string) =>
    (
      await pool.query<{ id: string; state: string }>(
        `SELECT record_id::text AS id,
                ${w.column(SLIP, `${NS}derived_state_field.machine.custom_${STOCK}_slip`)}::text AS state
           FROM ${w.table(SLIP)}
          WHERE ${w.relation(rel(`${STOCK}_slip_wimble`))} = $1
          ORDER BY record_id`,
        [order],
      )
    ).rows;
  const take = (order: string, on = w.world) =>
    invoke(`custom_${STOCK}_draft_take`, { recordId: order }, on);
  /** Take, read and say yes: what leaves the stock. */
  const takeAll = async (order: string) => {
    w.succeeded(await take(order));
    const slip = (await slips(order)).find(({ state }) =>
      state.endsWith('_ready'),
    )!.id;
    w.succeeded(await w.post(await w.review(slip, ISSUE), ISSUE));
    return slip;
  };
  /** The sentence a press was refused with. */
  const refused = async (press: Promise<unknown>): Promise<string> => {
    try {
      const result = (await press) as { outcome?: string };
      assert.notEqual(result.outcome, 'succeeded', 'it was not refused');
      return JSON.stringify(result);
    } catch (error) {
      const words: string[] = [];
      for (let e: unknown = error; e; e = (e as { cause?: unknown }).cause)
        words.push(String((e as Error).message ?? e));
      return words.join(' | ');
    }
  };
  const elsewhere = async () => {
    const company = randomUUID();
    w.succeeded(
      await w.world.invoke('legal_entity_create', {
        recordId: company,
        relations: {},
        values: {
          [`${NS}field.legal_entity_name`]: 'Second company',
          [`${NS}field.legal_entity_code`]: 'SECOND',
          [`${NS}field.legal_entity_is_default`]: false,
          [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
        },
      }),
    );
    return {
      company,
      world: worldOver(
        w.app.runtime,
        w.world.databaseName,
        '',
        w.world.tenantSlug,
        company,
      ),
    };
  };
  return {
    ...w,
    invoke,
    makes,
    quib,
    wimble,
    offer,
    change,
    act,
    pieces,
    slips,
    takeSlip: take,
    takeAll,
    refused,
    elsewhere,
  };
}
