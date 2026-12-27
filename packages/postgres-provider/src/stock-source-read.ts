/**
 * BOOKS-REPORT-1: the stock engine's own half of what it lists, as relations
 * over its movements. What a lot is worth and what is free come from the
 * engine's own two places for them (`lotValue`, `freeAtIdentities`); nothing is
 * worked out a second way. It writes nothing, and it knows no report.
 */
import {
  MOVED_FOR,
  STOCK_AT_DAY_SOURCE,
  STOCK_COLUMNS as C,
  STOCK_FREE_SOURCE,
  STOCK_LOTS_SOURCE,
  STOCK_MOVEMENTS_SOURCE,
  STOCK_PROVIDER,
  STOCK_TO_TAKE_SOURCE,
} from '../../canonical-model/src/stock-sources.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAt,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import {
  fulfillmentColumn,
  fulfillmentOption,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
  stockHoldBinding,
} from './fulfillment.js';
import { freeAtIdentities } from './fulfillment-lifecycle.js';
import { itemWorths, lotValue } from './item-worth.js';
import { moduleRead } from './stock-numbers-read.js';
import { recordNameSql } from './record-name-sql.js';
import { toTake, toTakeAt, toTakeSays } from './to-take-source.js';

const standing = (lot: string) =>
  `CASE WHEN ${lot}.expires_on IS NULL THEN 'none' WHEN ${lot}.expired THEN 'over' ELSE 'good' END`;

/** The movements of the company, with the names of what they move. */
function base(at: Omit<EngineReadAt, 'client'>) {
  const movement = at.storage.entities.find((e) =>
    e.entityId.endsWith(':entity.inventory_movement'),
  );
  if (!movement?.legalEntity) throw new Error('There is no stock here');
  const ns = movement.entityId.split(':')[0]!;
  const m = (name: string) =>
    `m.${q(fulfillmentColumn(movement, `inventory_movement_${name}`))}`;
  const values: unknown[] = [at.company];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const item = recordNameSql(at.view, at.storage, `${ns}:entity.item`, 'i');
  const place = recordNameSql(
    at.view,
    at.storage,
    `${ns}:entity.location`,
    'p',
  );
  if (!item || !place) throw new Error('Items or places are not stored');
  const unit = `coalesce(i.${q(fulfillmentColumn(item.entity, 'item_base_unit'))}::text,'')`;
  /** The company's own day of a moment. */
  const day = (moment: string) => {
    if (!at.calendar) throw new Error('The company has no calendar');
    return `((${moment} AT TIME ZONE ${bind(at.calendar.zone)}::text)-(${bind(at.calendar.boundary)}::time-time '00:00'))::date`;
  };
  return {
    ns,
    movement,
    m,
    values,
    bind,
    item,
    place,
    unit,
    day,
    from: `${fulfillmentTable(movement)} m`,
    mine: `m.tenant_id=north_star_internal.trusted_tenant_id()
      AND m.environment_id=north_star_internal.trusted_environment_id()
      AND m.${q(movement.legalEntity.column)}=$1::uuid AND m.archived_at IS NULL`,
    names: `${item.on('h.item_id', '$1')} ${place.on('h.place_id', '$1')}`,
    named: `${item.id} AS item,${item.sql} AS item_name,${item.code ?? 'NULL::text'} AS item_code,${place.sql} AS place,${unit} AS unit`,
  };
}
const NAMED = {
  item: C.item,
  item_name: C.itemName,
  item_code: C.code,
  place: C.place,
  unit: C.unit,
};

function movements(at: EngineReadAt): EngineRelation {
  if (!at.period) throw new Error('Movements are of a period');
  const s = base(at);
  const slip = at.storage.relations.find(
    (r) => r.relationId === `${s.ns}:relation.inventory_movement_transaction`,
  );
  const paper = at.storage.entities.find(
    (e) => e.entityId === slip?.targetEntityId,
  );
  if (!slip || !paper) throw new Error('A movement stands on no slip');
  const role = (name: string) =>
    `WHEN ${s.bind(fulfillmentOption(s.movement, 'inventory_movement_posting_role', name))}::text THEN '${name}'`;
  const day = s.day(s.m('effective_at'));
  return {
    kind: 'statement',
    text: `SELECT h.*,${s.named} FROM (
        SELECT m.record_id::text AS row_id,${day} AS day,
          coalesce(t.${q(fulfillmentColumn(paper, 'inventory_transaction_number'))}::text,m.record_id::text) AS slip,
          ${s.m('item_id')} AS item_id,${s.m('location_id')} AS place_id,${s.m('tracking_number')}::text AS number,
          ${s.m('quantity_delta')} AS quantity,
          CASE ${s.m('posting_role')}::text ${Object.keys(MOVED_FOR).map(role).join(' ')} END AS for_what,
          nullif(btrim(${s.m('reason_narrative')}::text),'') AS reason,
          CASE WHEN ${s.m('reversal_of_movement_id')} IS NOT NULL THEN 'yes' ELSE 'no' END AS takes_back
        FROM ${s.from} LEFT JOIN north_star_module.${q(paper.physicalTableName)} t
          ON t.tenant_id=m.tenant_id AND t.environment_id=m.environment_id
         AND t.${q(paper.recordIdentity.column)}=m.${q(slip.relationColumn.physicalName)}
        WHERE ${s.mine}) h ${s.names}
      WHERE h.day BETWEEN ${s.bind(at.period.from)}::date AND ${s.bind(at.period.to)}::date`,
    values: s.values,
    columns: {
      ...NAMED,
      day: C.day,
      slip: C.slip,
      number: C.number,
      quantity: C.quantity,
      for_what: C.forWhat,
      reason: C.reason,
      takes_back: C.takesBack,
    },
  };
}

function atDay(at: EngineReadAt): EngineRelation {
  if (at.day === undefined) throw new Error('Stock stands at a day');
  const s = base(at);
  return {
    kind: 'statement',
    text: `SELECT h.item_id||'/'||h.place_id||'/'||coalesce(h.number,'') AS row_id,h.number,h.quantity,${s.named} FROM (
        SELECT ${s.m('item_id')} AS item_id,${s.m('location_id')} AS place_id,${s.m('tracking_number')}::text AS number,
          sum(${s.m('quantity_delta')}) AS quantity
        FROM ${s.from} WHERE ${s.mine} AND ${s.day(s.m('effective_at'))}<=${s.bind(at.day)}::date
        GROUP BY 1,2,3 HAVING sum(${s.m('quantity_delta')})<>0) h ${s.names}`,
    values: s.values,
    columns: { ...NAMED, number: C.number, quantity: C.quantity },
  };
}

const wants = (at: Pick<EngineReadAt, 'declared'>, columnId: string) =>
  !at.declared || at.declared.columns.some((c) => c.columnId === columnId);

/** What stands at each place now, by lot or number. */
const thereNow = (s: ReturnType<typeof base>) =>
  `SELECT ${s.m('item_id')} AS item_id,${s.m('location_id')} AS place_id,${s.m('tracking_number')}::text AS number,
      sum(${s.m('quantity_delta')}) AS quantity
    FROM ${s.from} WHERE ${s.mine} GROUP BY 1,2,3 HAVING sum(${s.m('quantity_delta')})>0`;
interface LotWorth {
  readonly item: string;
  readonly quantity: string;
  readonly currency: string;
  readonly value: string;
}
/** What a part of an item is worth has one place; it is asked for each quantity
 * that stands, as the item's own page says it to this person. */
async function worthNow(at: EnginePrepareAt): Promise<readonly LotWorth[]> {
  if (!wants(at, C.value)) return [];
  const { rows } = await moduleRead(at.pool, at.view, (client) =>
    client.query<{ item: string; quantity: string }>(
      `SELECT DISTINCT h.item_id::text AS item,trim_scale(h.quantity)::text AS quantity FROM (${thereNow(base(at))}) h`,
      [at.company],
    ),
  );
  const items = await itemWorths(
    at.queries,
    at.view,
    at.company,
    new Set(rows.map((row) => row.item)),
  );
  return rows.flatMap((row) => {
    const [currency, value] =
      lotValue(items?.get(row.item), row.quantity)?.split(' ') ?? [];
    return currency && value ? [{ ...row, currency, value }] : [];
  });
}

function lotsNow(at: EngineReadAt): EngineRelation {
  const s = base(at);
  const worth = (at.prepared ?? []) as readonly LotWorth[];
  return {
    kind: 'statement',
    text: `SELECT h.item_id||'/'||h.place_id||'/'||coalesce(h.number,'') AS row_id,h.number,h.quantity,${s.named},
        d.expires_on AS good_until,${standing('d')} AS standing,w.currency,w.value::numeric AS value
      FROM (${thereNow(s)}) h ${s.names}
      LEFT JOIN north_star_internal.stock_lot_dates_of($1::uuid,NULL,${s.bind(at.today)}::date) d
        ON d.item_id=h.item_id::uuid AND d.lot=h.number
      LEFT JOIN jsonb_to_recordset(${s.bind(JSON.stringify(worth))}::jsonb) AS w(item text,quantity numeric,currency text,value text)
        ON w.item=h.item_id::text AND w.quantity=h.quantity`,
    values: s.values,
    columns: {
      ...NAMED,
      number: C.number,
      quantity: C.quantity,
      good_until: C.until,
      standing: C.standing,
      currency: C.currency,
      value: C.value,
    },
  };
}

async function freeNow(at: EngineReadAt): Promise<EngineRelation> {
  const s = base(at);
  const binding = stockHoldBinding(at.storage);
  if (!binding) return { kind: 'hidden' };
  const { rows } = await at.client.query<{
    item_id: string;
    place_id: string;
    quantity: string;
    item: string | null;
    item_name: string | null;
    item_code: string | null;
    place: string | null;
    unit: string;
  }>(
    `SELECT h.item_id::text AS item_id,h.place_id::text AS place_id,trim_scale(h.quantity)::text AS quantity,${s.named} FROM (
        SELECT ${s.m('item_id')} AS item_id,${s.m('location_id')} AS place_id,sum(${s.m('quantity_delta')}) AS quantity
        FROM ${s.from} WHERE ${s.mine} GROUP BY 1,2 HAVING sum(${s.m('quantity_delta')})<>0) h ${s.names} LIMIT 20001`,
    s.values,
  );
  if (rows.length > 20_000) return { kind: 'tooMany' };
  const free = new Map(
    (
      await freeAtIdentities(
        at.client,
        binding,
        { tenantId: at.view.tenantId, environmentId: at.view.environmentId },
        at.company,
        rows.map((row) => ({ item: row.item_id, location: row.place_id })),
      )
    ).map((one) => [`${one.item}/${one.location}`, one.free]),
  );
  return {
    kind: 'statement',
    text: `SELECT row_id,item,item_name,item_code,place,unit,quantity,quantity-free AS held,free
      FROM jsonb_to_recordset($1::jsonb) AS f(row_id text,item text,item_name text,item_code text,place text,unit text,quantity numeric,free numeric)`,
    values: [
      JSON.stringify(
        rows.map(({ item_id, place_id, ...row }) => ({
          ...row,
          row_id: `${item_id}/${place_id}`,
          free: free.get(`${item_id}/${place_id}`) ?? row.quantity,
        })),
      ),
    ],
    columns: { ...NAMED, quantity: C.quantity, held: C.held, free: C.free },
  };
}

registerEngineSourceReader({
  provider: STOCK_PROVIDER,
  prepare: async (at, sourceId) =>
    sourceId === STOCK_LOTS_SOURCE
      ? worthNow(at)
      : sourceId === STOCK_TO_TAKE_SOURCE
        ? toTakeAt(at)
        : undefined,
  source(at, sourceId): Promise<EngineRelation> {
    switch (sourceId) {
      case STOCK_MOVEMENTS_SOURCE:
        return Promise.resolve(movements(at));
      case STOCK_AT_DAY_SOURCE:
        return Promise.resolve(atDay(at));
      case STOCK_LOTS_SOURCE:
        return Promise.resolve(lotsNow(at));
      case STOCK_TO_TAKE_SOURCE:
        return Promise.resolve(toTake(at.prepared));
      case STOCK_FREE_SOURCE:
        return freeNow(at);
      default:
        throw new Error(`The stock engine does not list ${sourceId}`);
    }
  },
  /** Lots without a day, of items whose lots have one: a list by days leaves them
   * out, so it is said how many there are. */
  async says(at, sourceId) {
    if (sourceId === STOCK_TO_TAKE_SOURCE) return toTakeSays(at.prepared);
    if (sourceId !== STOCK_LOTS_SOURCE || !wants(at, C.until)) return [];
    const s = base(at);
    const { rows } = await at.client.query<{ n: number }>(
      `SELECT count(DISTINCT (h.item_id,h.number))::int AS n FROM (
          SELECT ${s.m('item_id')} AS item_id,${s.m('tracking_number')}::text AS number FROM ${s.from}
          WHERE ${s.mine} AND ${s.m('tracking_number')} IS NOT NULL GROUP BY 1,2 HAVING sum(${s.m('quantity_delta')})>0) h
        WHERE h.item_id::uuid IN (SELECT north_star_internal.stock_dated_items($1::uuid))
          AND NOT EXISTS (SELECT FROM north_star_internal.stock_lot_dates_of($1::uuid,NULL,NULL) d WHERE d.item_id=h.item_id::uuid AND d.lot=h.number)`,
      s.values,
    );
    const n = rows[0]!.n;
    return n
      ? [
          `${String(n)} ${n === 1 ? 'lot that is there has' : 'lots that are there have'} no last day: a list by days does not show ${n === 1 ? 'it' : 'them'}.`,
        ]
      : [];
  },
});
