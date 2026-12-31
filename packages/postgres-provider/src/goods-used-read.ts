/**
 * GOODS-ODD-1: the reading half of "Goods used on a record". The database puts
 * the rows together and tells amounts only to whoever may see what goods cost
 * (`goods_used_of`); the names of the records and the items are joined here, by
 * the design and never by a type this file knows.
 */
import { stockedTypeBeside } from './inventory-write-invariants.js';
import { frozenLineStockBindings } from './line-stock-guard.js';
import type { EngineOnly } from '../../canonical-model/src/engine-sources.js';
import type { EngineReadAt, EngineRelation } from './engine-source-reads.js';
import { recordNameSql } from './record-name-sql.js';
import { STOCK_COLUMNS as C } from '../../canonical-model/src/stock-sources.js';

export async function goodsUsed(
  at: EngineReadAt,
  only?: EngineOnly,
): Promise<EngineRelation> {
  const [now] = at.companies;
  if (!now) throw new Error('Goods used are read for one company');
  const types = [
    ...new Set(
      frozenLineStockBindings(at.view.projections.operation.payload).map(
        ({ binding }) => binding.host.entity,
      ),
    ),
  ].sort();
  const item =
    types[0] &&
    recordNameSql(at.view, at.storage, stockedTypeBeside(types[0]), 'i');
  const names = types.map((type, k) => ({
    type,
    name: recordNameSql(at.view, at.storage, type, `r${String(k)}`),
  }));
  if (!item || names.some(({ name }) => !name)) return { kind: 'refused' };
  // Of one record its own rows alone are put together, not the whole company's.
  const named = new Set(
    only?.by?.columnId === C.forRecord
      ? only.by.values.map((one) => one.split(' ')[1])
      : [],
  );
  const record = named.size === 1 ? [...named][0] : null;
  const values: unknown[] = [now.company, at.view.release.releaseId, record];
  const each = (
    sql: (name: (typeof names)[number]['name'], at: string) => string,
  ) =>
    `CASE h.entity_id ${names
      .map(({ type, name }) => {
        const bound = `$${String(values.push(type))}::text`;
        return `WHEN ${bound} THEN ${sql(name, bound)}`;
      })
      .join(' ')} END`;
  const called = each((name) => name!.sql);
  return {
    kind: 'statement',
    text: `SELECT h.row_id,h.entity_id||' '||h.record_id AS for_record,${called} AS for_name,
        '${item.entity.entityId} '||${item.id} AS item,${item.sql} AS item_title,${item.code ?? 'NULL::text'} AS item_code,${item.name ?? 'NULL::text'} AS item_alone,
        h.unit,h.quantity,CASE WHEN h.source='stock' THEN 'stock' ELSE h.state END AS used_how,
        h.currency,h.books AS books_cost,h.counts AS record_cost,h.unit_counts AS one_counts,(h.changed='yes')::text AS cost_changed,
        h.reason,h.by_name AS said_by,h.day,(h.quantity>0)::text AS can
      FROM north_star_internal.goods_used_of($1::uuid,$2::uuid,$3::uuid,NULL) h
      ${item.on('h.item_id', '$1')} ${names.map(({ name }) => name!.on('h.record_id', '$1')).join(' ')}
      WHERE h.entity_id=ANY($${String(values.push(types))}::text[])`,
    values,
    columns: {
      for_record: C.forRecord,
      for_name: C.forName,
      item: C.item,
      item_title: C.title,
      item_code: C.code,
      item_alone: C.titleAlone,
      unit: C.unit,
      quantity: C.quantity,
      used_how: C.usedHow,
      currency: C.currency,
      books_cost: C.booksCost,
      record_cost: C.recordCost,
      one_counts: C.oneCounts,
      cost_changed: C.costChanged,
      reason: C.reason,
      said_by: C.saidBy,
      day: C.day,
      can: C.can,
    },
  };
}
