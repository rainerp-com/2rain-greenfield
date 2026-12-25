import type { partForRecordService } from './part-for-record-world.js';
import { DUE, LIST, NEEDED_ON, SALE } from './made-plan.js';
import {
  entity,
  field,
  JOB,
  relation,
  type Json,
} from './part-for-record-designs.js';

type World = Awaited<ReturnType<typeof partForRecordService>>;
const short = (id: string, type: string) => id.slice(field(`${type}_`).length);

/** MADE-PLAN-1: a person's steps in a business that makes things. */
export function madeSteps(w: World) {
  const { world, main, customer } = w;
  /** A parts list of an item: [part, quantity], or a list built inside it. */
  const partsList = async (
    name: string,
    makes: string | null,
    parts: readonly (readonly [string, string])[],
    more: Json = {},
  ) => {
    const { recordId } = await world.create(
      LIST,
      { name, ...more },
      makes ? { makes_item: makes } : {},
    );
    for (const [item, qty] of parts)
      await world.create(
        `${LIST}_lines`,
        { line_number: String(parts.findIndex((p) => p[0] === item) + 1), qty },
        { parent: recordId, item },
      );
    return recordId;
  };
  /** A customer's open order. */
  const sale = async (
    name: string,
    goods: readonly (readonly [string, string])[],
    day?: string,
    draft = false,
  ) => {
    const { recordId } = await world.create(
      SALE,
      { name, ...(day && { [short(NEEDED_ON, SALE)]: day }) },
      { customer, location: main },
    );
    for (const [k, [product, sold]] of goods.entries())
      await world.create(
        `${SALE}_lines`,
        { line_number: String(k + 1), description: 'Goods', sold },
        { parent: recordId, product },
      );
    if (!draft) await w.move(SALE, recordId, 'open');
    return recordId;
  };
  /** Some of an item on the shelf, through an order that arrived. */
  const stock = async (item: string, quantity: string, cost = '1') => {
    const name = `Stock ${item.slice(0, 8)} ${quantity}`;
    const { recordId, lines } = await w.order(name, [
      { item, quantity, rate: cost },
    ]);
    await w.receive(
      await w.arrival(`Truck ${name}`, recordId, [
        { item, quantity, origin: lines[0]!, cost },
      ]),
    );
    await w.move('custom_orders', recordId, 'close');
  };
  /** Every record that makes something, with its lines, as stored. */
  const jobs = async (pool: {
    query: (sql: string) => Promise<{ rows: Json[] }>;
  }) => {
    const h = w.table(entity(JOB));
    const l = w.table(entity(`${JOB}_lines`));
    const { rows } = await pool.query(
      `SELECT h.record_id::text AS id, h.${h.column(field(`${JOB}_name`))} AS name,
              h.${h.link(relation(`${JOB}_makes`))}::text AS makes,
              trim_scale(h.${h.column(field(`${JOB}_how_many`))})::text AS many,
              h.${h.column(DUE)}::text AS due,
              h.${h.link(relation(`${JOB}_list`))}::text AS list,
              (SELECT coalesce(json_agg(json_build_array(l.${l.link(relation(`${JOB}_lines_product`))}::text,
                        trim_scale(l.${l.column(field(`${JOB}_lines_needed`))})::text) ORDER BY l.${l.column(field(`${JOB}_lines_line_number`))}), '[]')
                 FROM ${l.name} l WHERE l.${l.link(relation(`${JOB}_lines_parent`))} = h.record_id AND l.archived_at IS NULL) AS parts
         FROM ${h.name} h WHERE h.archived_at IS NULL ORDER BY name`,
    );
    return rows;
  };
  return { partsList, sale, stock, jobs };
}
