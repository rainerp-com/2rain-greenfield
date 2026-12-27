/**
 * PRICE-LIST-ANY-1: the closest price, in SQL, once: for a document that
 * declares its own prices (`readResolvedValue`), for a line that starts from a
 * price list, and for what a supplier asks for an item.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  sameStartingValue,
  startingValueOf,
  StartingValueRefusal,
  type StartingValue,
} from '../../canonical-model/src/starting-value.js';
import type {
  CompiledStartingValue,
  StartingPrices,
} from '../../canonical-model/src/starting-value-schema.js';

type Entity = StorageTargetPayloadV1['entities'][number];
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** How a statement writes the tables of this release, in one company. */
export interface PriceSql {
  readonly live: (entity: Entity, alias: string) => string;
  readonly column: (entity: Entity, fieldId: string) => string;
  readonly table: (entity: Entity) => string;
  readonly key: (entity: Entity) => string;
  /** The column of a link. */
  readonly link: (relationId: string) => string;
}
interface DateRange {
  readonly fromFieldId: string;
  readonly toFieldId: string;
}

/**
 * Of the lists that are for this customer the one with the highest priority,
 * in it the largest quantity break at or below the quantity, and of two such
 * the one that starts last. Two that are equal in all of it come back both,
 * and the caller refuses. Goods that come back are a quantity below zero: -2
 * are priced as 2 are, by their size and never by their sign.
 */
export function rankedPriceSql({
  sql: { live, column, table, key, link },
  rows,
  valueFieldId,
  minimumFieldId,
  isItem,
  quantity,
  dated,
  list,
  select = [],
}: {
  readonly sql: PriceSql;
  readonly rows: Entity;
  readonly valueFieldId: string;
  readonly minimumFieldId: string;
  /** Whether row `r` is for the item (and, without a list, from the party). */
  readonly isItem: string;
  readonly quantity: string;
  readonly dated?: { readonly asOf: string; readonly range: DateRange };
  readonly list?: {
    readonly entity: Entity;
    readonly relationId: string;
    readonly rankFieldId: string;
    readonly matches: readonly string[];
    readonly assigned: Entity;
    readonly assignedRelationId: string;
    readonly isAssigned: string;
    readonly assignedRange?: DateRange;
  };
  readonly select?: readonly string[];
}): string {
  const inRange = (entity: Entity, alias: string, range: DateRange) =>
    `AND ${dated!.asOf} BETWEEN COALESCE(${alias}.${column(entity, range.fromFieldId)},'-infinity'::date)
      AND COALESCE(${alias}.${column(entity, range.toFieldId)},'infinity'::date)`;
  const minimum = `r.${column(rows, minimumFieldId)}`;
  const value = `r.${column(rows, valueFieldId)}`;
  const rank = list ? [`t.${column(list.entity, list.rankFieldId)} DESC`] : [];
  const ordering = dated
    ? `${[...rank, `${minimum} DESC`, `r.${column(rows, dated.range.fromFieldId)} DESC NULLS LAST`].join(', ')} FETCH FIRST 1 ROW WITH TIES`
    : `${[...rank, ...(list ? [`t.${key(list.entity)}`] : []), `${minimum} DESC`, value, `r.${key(rows)}`].join(', ')} LIMIT 1`;
  return `SELECT ${[
    `${value} AS value`,
    `r.${key(rows)} AS source_id`,
    `r.${quoted(rows.optimisticRevision.column)}::text AS source_revision`,
    `${list ? `t.${key(list.entity)}` : 'NULL::uuid'} AS table_id`,
    ...select,
  ].join(', ')}
          FROM ${list ? `${table(list.entity)} t JOIN ${table(rows)} r ON r.${link(list.relationId)} = t.${key(list.entity)}` : `${table(rows)} r`}
         WHERE ${[...(list ? [live(list.entity, 't')] : []), live(rows, 'r')].join(' AND ')}
           ${(list?.matches ?? []).map((m) => 'AND ' + m).join(' ')}
           AND ${isItem}
           AND ${minimum} <= abs(${quantity})
           ${dated ? inRange(rows, 'r', dated.range) : ''}
           ${
             list
               ? `AND EXISTS (SELECT 1 FROM ${table(list.assigned)} a WHERE ${live(list.assigned, 'a')}
                 ${list.assignedRange ? inRange(list.assigned, 'a', list.assignedRange) : ''}
                 AND a.${link(list.assignedRelationId)} = t.${key(list.entity)}
                 AND ${list.isAssigned})`
               : ''
           }
         ORDER BY ${ordering}`;
}

/** What a price is asked for. Every one of them is known. */
export interface PriceAsk {
  readonly itemId: string;
  /** The customer or supplier; null: nobody is named yet. */
  readonly partyId: string | null;
  readonly currency: string;
  readonly day: string;
  readonly quantity: string;
  readonly company: string | null;
}

/** A price as it was found: exact, unrounded, and where it stands in words. */
interface FoundPrice {
  readonly value: string;
  readonly basis: string;
}

const plain = (value: string) =>
  value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
const cut = (value: string, most: number) =>
  value.length > most ? `${value.slice(0, most - 1).trimEnd()}…` : value;

/** What there is to say of one row: from how many, and since when. */
const breakWords = (minimum: string, from: string | null) =>
  [
    ...(Number(minimum) > 1 ? [`from ${plain(minimum)}`] : []),
    ...(from ? [`since ${from}`] : []),
  ].join(', ');

const TWICE =
  'Two prices for this item are equally close, so it is not clear which one applies. Give one of the lists another priority, or one of the prices other days or another quantity, or type the price yourself.';

/**
 * The one statement of a starting price, in the writer's company and snapshot:
 * list, customers, price and the item's own price are read as they stood at
 * one instant, whatever somebody else is saving.
 */
export async function findStartingPrice(
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  rule: Pick<CompiledStartingValue, 'sourceFieldId' | 'relationId'>,
  { source }: Pick<StartingPrices, 'source'>,
  ask: PriceAsk,
): Promise<FoundPrice | { readonly none: string }> {
  const unreadable = (id: string) =>
    new Error(`a price source is not in this release: ${id}`);
  const relation = (id: string) => {
    const found = storage.relations.find((one) => one.relationId === id);
    if (!found) throw unreadable(id);
    return found;
  };
  const entity = (id: string) => {
    const found = storage.entities.find((one) => one.entityId === id);
    if (!found) throw unreadable(id);
    return found;
  };
  const params: unknown[] = [];
  const bind = (value: unknown) => `$${String(params.push(value))}`;
  const sql: PriceSql = {
    column: (of, id) => {
      const found = of.columns.find((one) => one.canonicalFieldId === id);
      if (!found) throw unreadable(id);
      return quoted(found.physicalName);
    },
    table: (of) => `north_star_module.${quoted(of.physicalTableName)}`,
    key: (of) => quoted(of.recordIdentity.column),
    link: (id) => quoted(relation(id).relationColumn.physicalName),
    live: (of, alias) =>
      [
        `${alias}.tenant_id = north_star_internal.trusted_tenant_id()`,
        `${alias}.environment_id = north_star_internal.trusted_environment_id()`,
        `${alias}.${quoted(of.archive.archivedAtColumn)} IS NULL`,
        // Nobody's company reads no company's prices.
        ...(of.legalEntity
          ? [
              `${alias}.${quoted(of.legalEntity.column)} = ${bind(ask.company)}::uuid`,
            ]
          : []),
      ].join(' AND '),
  };
  const { column, table, key, link, live } = sql;
  const day = `${bind(ask.day)}::date`;
  const quantity = `${bind(ask.quantity)}::numeric`;
  const item = entity(relation(rule.relationId!).targetEntityId);

  if (source.kind === 'offers') {
    if (ask.partyId === null) return { none: 'No supplier yet, so no price' };
    const rows = entity(relation(source.itemRelationId).sourceEntityId);
    const { rows: found } = await client.query<{
      value: string;
      minimum: string;
      since: string | null;
      number: string | null;
      days: string | null;
    }>(
      `SELECT p.value::text AS value, p.minimum, p.since, p.number, p.days
         FROM (${rankedPriceSql({
           sql,
           rows,
           valueFieldId: rule.sourceFieldId,
           minimumFieldId: source.minimumFieldId,
           isItem: [
             `r.${link(source.itemRelationId)} = ${bind(ask.itemId)}::uuid`,
             `r.${link(source.partyRelationId)} = ${bind(ask.partyId)}::uuid`,
             `r.${column(rows, source.currencyFieldId)} = ${bind(ask.currency)}`,
           ].join(' AND '),
           quantity,
           dated: { asOf: day, range: source.range },
           select: [
             `r.${column(rows, source.minimumFieldId)}::text AS minimum`,
             `r.${column(rows, source.range.fromFieldId)}::text AS since`,
             `r.${column(rows, source.numberFieldId)}::text AS number`,
             `r.${column(rows, source.daysFieldId)}::text AS days`,
           ],
         })}) p LIMIT 2`,
      params,
    );
    if (found.length > 1) throw new StartingValueRefusal(TWICE);
    const [row] = found;
    if (!row) return { none: `No price of this supplier in ${ask.currency}` };
    const words = [
      breakWords(row.minimum, row.since),
      ...(row.number ? [`their number ${cut(row.number, 60)}`] : []),
      ...(row.days === null
        ? []
        : [`${row.days} ${row.days === '1' ? 'day' : 'days'} to deliver`]),
    ].filter(Boolean);
    return {
      value: row.value,
      basis: ['Price of this supplier', ...words].join(', '),
    };
  }

  const list = entity(relation(source.relationId).targetEntityId);
  const rows = entity(relation(source.relationId).sourceEntityId);
  const assigned = entity(
    relation(source.assignment.relationId).sourceEntityId,
  );
  const owner = entity(source.onlyLists.entityId);
  const { rows: found } = await client.query<{
    listed: string | null;
    own: string | null;
    only: boolean | null;
    name: string | null;
    minimum: string | null;
    since: string | null;
  }>(
    `SELECT p.value::text AS listed, p.name, p.minimum, p.since,
            (CASE ${bind(ask.currency)}::text ${source.own
              .map(
                ({ code, fieldId }) =>
                  `WHEN ${bind(code)} THEN f.${column(item, fieldId)}`,
              )
              .join(' ')} END)::text AS own,
            (SELECT c.${column(owner, source.onlyLists.fieldId)} FROM ${table(owner)} c
              WHERE ${live(owner, 'c')} AND c.${key(owner)} = ${bind(ask.company)}::uuid) AS only
       FROM ${table(item)} f
       LEFT JOIN LATERAL (${rankedPriceSql({
         sql,
         rows,
         valueFieldId: rule.sourceFieldId,
         minimumFieldId: source.minimumFieldId,
         isItem: `r.${column(rows, source.itemFieldId)} = f.${key(item)}::text`,
         quantity,
         dated: { asOf: day, range: source.range },
         list: {
           entity: list,
           relationId: source.relationId,
           rankFieldId: source.rankFieldId,
           matches: [
             `t.${column(list, source.currencyFieldId)} = ${bind(ask.currency)}`,
             ...source.match.map(
               ({ fieldId, value }) =>
                 `t.${column(list, fieldId)} = ${bind(value)}`,
             ),
           ],
           assigned,
           assignedRelationId: source.assignment.relationId,
           isAssigned: `a.${column(assigned, source.assignment.partyFieldId)} = ${bind(ask.partyId)}::text`,
           assignedRange: source.assignment.range,
         },
         select: [
           `t.${column(list, source.nameFieldId)}::text AS name`,
           `r.${column(rows, source.minimumFieldId)}::text AS minimum`,
           `r.${column(rows, source.range.fromFieldId)}::text AS since`,
         ],
       })}) p ON true
      WHERE ${live(item, 'f')} AND f.${key(item)} = ${bind(ask.itemId)}::uuid
      LIMIT 2`,
    params,
  );
  if (found.length > 1) throw new StartingValueRefusal(TWICE);
  const [row] = found;
  if (row?.listed != null) {
    const words = breakWords(row.minimum!, row.since);
    return {
      value: row.listed,
      basis: `Price list “${cut(row.name ?? '', 100)}”${words ? `, ${words}` : ''}`,
    };
  }
  if (row?.only)
    return {
      none: `No price list has one in ${ask.currency}, and this company sells at list prices only`,
    };
  return row?.own != null
    ? { value: row.own, basis: `The item’s own price in ${ask.currency}` }
    : { none: `No price in ${ask.currency}` };
}

/** A value found, and what `mustBeFilled` says of it where its own words tell
 * the price. */
export interface StartingFound extends StartingValue {
  readonly refusal?: string;
}

/** Said where a field that must be filled stays empty. Whoever presses reads
 * it, also somebody from whom the price is hidden: it tells neither a figure
 * nor the list it stands on. */
export const mustBeFilled = (found: {
  readonly basis: string | null;
  readonly refusal?: string;
}): string =>
  `${found.refusal ?? found.basis ?? 'Nothing was found'}, and this field must be filled. Type the value yourself.`;

/** The price, where its field keeps all of its places. It is never rounded: at
 * 0.125 a thousand are 125.00, and 130.00 is somebody's money. */
export function startingPriceOf(
  rule: CompiledStartingValue,
  found: FoundPrice | { readonly none: string },
): StartingFound {
  if ('none' in found) return { value: null, basis: found.none };
  const { value } = startingValueOf(rule, { source: found.value });
  return sameStartingValue(value, found.value)
    ? { value, basis: found.basis }
    : {
        value: null,
        basis: `The price is ${plain(found.value)}, more decimal places than this field keeps, so type it: ${found.basis}`,
        refusal: 'The price has more decimal places than this field keeps',
      };
}
