/**
 * BOOKS-REPORT-1: the stock engine's own half of what it lists, as relations
 * over its movements. What a lot is worth and what is free come from the
 * engine's own two places for them (`lotValue`, `freeAtIdentities`); nothing is
 * worked out a second way. It writes nothing, and it knows no report.
 */
import {
  MOVED_BY_ROLE,
  STOCK_CAME_IN_SOURCE,
  STOCK_AT_DAY_SOURCE,
  STOCK_COLUMNS as C,
  STOCK_FREE_SOURCE,
  STOCK_HOLDS_SOURCE,
  STOCK_LOTS_SOURCE,
  STOCK_MOVEMENTS_SOURCE,
  STOCK_PROVIDER,
  STOCK_TO_TAKE_SOURCE,
  STOCK_TRACE_SOURCE,
} from '../../canonical-model/src/stock-sources.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineReadAt,
  type EngineRelation,
  type EngineRow,
  type EngineShownAt,
} from './engine-source-reads.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
  stockHoldBinding,
} from './fulfillment.js';
import { freeAtIdentities } from './fulfillment-lifecycle.js';
import { itemWorths, lotValue } from './item-worth.js';
import { moduleRead } from './stock-numbers-read.js';
import { recordNameSql } from './record-name-sql.js';
import { traceRows } from './stock-trace.js';
import { heldThingKey, whoCountsOn, type HeldThing } from './held-needed.js';
import { heldNumberKey, placesAround, standingHolds } from './held-stock.js';
import { toTake } from './to-take-source.js';
import { companyDays } from './condition-sql.js';
import { storageOf } from './charge-so-far.js';
import { withTrustedRequestRead } from './request-context.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

const standing = (lot: string) =>
  `CASE WHEN ${lot}.expires_on IS NULL THEN 'none' WHEN ${lot}.expired THEN 'over' ELSE 'good' END`;

/** The movements of the company, with the names of what they move. */
function base(at: Pick<EngineReadAt, 'view' | 'storage' | 'companies'>) {
  const movement = at.storage.entities.find((e) =>
    e.entityId.endsWith(':entity.inventory_movement'),
  );
  if (!movement?.legalEntity) throw new Error('There is no stock here');
  const ns = movement.entityId.split(':')[0]!;
  const m = (name: string) =>
    `m.${q(fulfillmentColumn(movement, `inventory_movement_${name}`))}`;
  const [now] = at.companies;
  if (!now) throw new Error('Stock is read for one company');
  const values: unknown[] = [now.company];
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
    return `((${moment} AT TIME ZONE ${bind(now.zone)}::text)-(${bind(now.boundary)}::time-time '00:00'))::date`;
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
    named: `'${item.entity.entityId} '||${item.id} AS item,${item.sql} AS item_name,${item.code ?? 'NULL::text'} AS item_code,${item.name ?? 'NULL::text'} AS item_alone,${place.sql} AS place,'${place.entity.entityId} '||${place.id} AS place_itself,${place.name ?? 'NULL::text'} AS place_name,${place.code ?? 'NULL::text'} AS place_code,${unit} AS unit`,
  };
}
const NAMED = {
  item: C.item,
  item_name: C.itemName,
  item_code: C.code,
  item_alone: C.itemNameAlone,
  place: C.place,
  place_itself: C.placeItself,
  place_name: C.placeName,
  place_code: C.placeCode,
  unit: C.unit,
};

function movements(at: EngineReadAt, cameIn = false): EngineRelation {
  if (!cameIn && !at.period) throw new Error('Movements are of a period');
  const s = base(at);
  const slip = at.storage.relations.find(
    (r) => r.relationId === `${s.ns}:relation.inventory_movement_transaction`,
  );
  const paper = at.storage.entities.find(
    (e) => e.entityId === slip?.targetEntityId,
  );
  if (!slip || !paper) throw new Error('A movement stands on no slip');
  // Every role this release has, by its whole name: a company's own documents
  // bring roles of their own (`receive`, `issue`), another release has none.
  const roles = (
    s.movement.columns.find(
      (c) =>
        c.canonicalFieldId === `${s.ns}:field.inventory_movement_posting_role`,
    )?.fieldContract.enumOptionIds ?? []
  ).flatMap((optionId) => {
    const why =
      MOVED_BY_ROLE[optionId.split(':option.inventory_posting_role_')[1] ?? ''];
    return why ? [`WHEN ${s.bind(optionId)}::text THEN '${why}'`] : [];
  });
  const day = s.day(s.m('effective_at'));
  return {
    kind: 'statement',
    text: `SELECT h.*,${s.named}${cameIn ? `,'${s.movement.entityId} '||h.row_id AS movement,concat_ws(', ',${s.item.sql},h.number) AS arrived` : ''} FROM (
        SELECT m.record_id::text AS row_id,${day} AS day,
          coalesce(t.${q(fulfillmentColumn(paper, 'inventory_transaction_number'))}::text,m.record_id::text) AS slip,
          ${s.m('item_id')} AS item_id,${s.m('location_id')} AS place_id,${s.m('tracking_number')}::text AS number,
          ${s.m('quantity_delta')} AS quantity,
          CASE ${s.m('posting_role')}::text ${roles.join(' ')} END AS for_what,
          nullif(btrim(${s.m('reason_narrative')}::text),'') AS reason,
          CASE WHEN ${s.m('reversal_of_movement_id')} IS NOT NULL THEN 'yes' ELSE 'no' END AS takes_back
        FROM ${s.from} LEFT JOIN north_star_module.${q(paper.physicalTableName)} t
          ON t.tenant_id=m.tenant_id AND t.environment_id=m.environment_id
         AND t.${q(paper.recordIdentity.column)}=m.${q(slip.relationColumn.physicalName)}
        WHERE ${s.mine}${cameIn ? ` AND btrim(${s.m('tracking_number')}::text)<>'' AND ${s.m('quantity_delta')}>0` : ''}) h ${s.names}
      ${at.period && !cameIn ? `WHERE h.day BETWEEN ${s.bind(at.period.from)}::date AND ${s.bind(at.period.to)}::date` : ''}`,
    values: s.values,
    columns: {
      ...NAMED,
      day: C.day,
      slip: C.slip,
      number: C.number,
      quantity: C.quantity,
      for_what: C.forWhat,
      ...(cameIn
        ? { movement: C.movement, arrived: C.arrived }
        : { reason: C.reason, takes_back: C.takesBack }),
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

/** What so many of an item are worth has one place; it is asked for each
 * quantity that stands, as the item's own page says it to this person. So the
 * rows are worked out in a step of their own. */
async function lotsNow(ask: EnginePrepareAsk): Promise<EngineRelation> {
  const { pool, view, company, declared } = ask;
  const wants = (columnId: string) =>
    !declared || declared.columns.some((c) => c.columnId === columnId);
  const storage = await storageOf(pool, view);
  const companies = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) => companyDays(client, [company]),
  );
  const found = await moduleRead(pool, view, async (client) => {
    const s = base({ view, storage, companies });
    const there = `SELECT ${s.m('item_id')} AS item_id,${s.m('location_id')} AS place_id,${s.m('tracking_number')}::text AS number,
        sum(${s.m('quantity_delta')}) AS quantity
      FROM ${s.from} WHERE ${s.mine} GROUP BY 1,2,3 HAVING sum(${s.m('quantity_delta')})>0`;
    const { rows } = await client.query<LotRow>(
      `SELECT h.item_id::text AS item_id,h.place_id::text AS place_id,h.number,trim_scale(h.quantity)::text AS quantity,${s.named},
          d.expires_on::text AS good_until,${standing('d')} AS standing,
          h.number IS NOT NULL AND d.lot IS NULL
            AND h.item_id::uuid IN (SELECT north_star_internal.stock_dated_items($1::uuid)) AS undated
        FROM (${there}) h ${s.names}
        LEFT JOIN north_star_internal.stock_lot_dates_of($1::uuid,NULL,${s.bind(companies[0]!.day)}::date) d
          ON d.item_id=h.item_id::uuid AND d.lot=h.number LIMIT ${String(MOST_ROWS + 1)}`,
      s.values,
    );
    const stand = await standingHolds(client, company);
    const around = stand.places.size
      ? await placesAround(
          client,
          storage,
          rows.map((row) => row.place_id),
        )
      : new Map<string, readonly string[]>();
    return rows.map((row) => ({
      ...row,
      held:
        (row.number !== null &&
          stand.numbers.has(heldNumberKey(row.item_id, row.number))) ||
        (around.get(row.place_id) ?? []).some((one) => stand.places.has(one)),
    }));
  });
  if (found.length > MOST_ROWS) return { kind: 'tooMany' };
  const worth = wants(C.value)
    ? await itemWorths(
        ask.queryGateway,
        view,
        company,
        new Set(found.map((row) => row.item_id)),
      )
    : null;
  // A list by days leaves them out, so it is said how many there are.
  const undated = new Set(
    found.flatMap((row) =>
      row.undated ? [`${row.item_id} ${row.number!}`] : [],
    ),
  ).size;
  // A value that is kept from this person is not told as no value.
  const kept =
    wants(C.value) &&
    found.length > 0 &&
    (worth === null || [...worth.values()].some((one) => one.kept));
  return {
    kind: 'rows',
    ...(kept && { partly: true as const }),
    rows: found.map((row) => {
      const [currency, value] =
        lotValue(worth?.get(row.item_id), row.quantity)?.split(' ') ?? [];
      return {
        rowId: `${row.item_id}/${row.place_id}/${row.number ?? ''}`,
        values: {
          ...Object.fromEntries(
            Object.entries(NAMED).map(([name, columnId]) => [
              columnId,
              row[name as keyof typeof NAMED],
            ]),
          ),
          [C.number]: row.number,
          [C.quantity]: row.quantity,
          [C.until]: row.good_until,
          [C.standing]: row.standing,
          [C.isHeld]: row.held ? 'yes' : 'no',
          [C.currency]: currency ?? null,
          [C.value]: value ?? null,
        },
      };
    }),
    said:
      undated && wants(C.until)
        ? [
            `${String(undated)} ${undated === 1 ? 'lot that is there has' : 'lots that are there have'} no last day: a list by days does not show ${undated === 1 ? 'it' : 'them'}.`,
          ]
        : [],
  };
}
/** Lots and shelves one read works out. */
const MOST_ROWS = 20_000;
type LotRow = Readonly<Record<keyof typeof NAMED, string | null>> & {
  readonly item_id: string;
  readonly place_id: string;
  readonly number: string | null;
  readonly quantity: string;
  readonly good_until: string | null;
  readonly standing: string;
  readonly undated: boolean;
};

async function freeNow(at: EngineReadAt): Promise<EngineRelation> {
  const s = base(at);
  const binding = stockHoldBinding(at.storage);
  if (!binding) return { kind: 'refused' };
  const { rows } = await at.client.query<
    Readonly<Record<keyof typeof NAMED, string | null>> & {
      item_id: string;
      place_id: string;
      quantity: string;
    }
  >(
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
        at.companies[0]!.company,
        rows.map((row) => ({ item: row.item_id, location: row.place_id })),
      )
    ).map((one) => [`${one.item}/${one.location}`, one]),
  );
  return {
    kind: 'statement',
    text: `SELECT row_id,${Object.keys(NAMED).join(',')},quantity,quantity-free-on_hold AS held,on_hold,free
      FROM jsonb_to_recordset($1::jsonb) AS f(row_id text,${Object.keys(NAMED)
        .map((name) => `${name} text`)
        .join(',')},quantity numeric,free numeric,on_hold numeric)`,
    values: [
      JSON.stringify(
        rows.map(({ item_id, place_id, ...row }) => ({
          ...row,
          row_id: `${item_id}/${place_id}`,
          free: free.get(`${item_id}/${place_id}`)?.free ?? row.quantity,
          on_hold: free.get(`${item_id}/${place_id}`)?.onHold ?? '0',
        })),
      ),
    ],
    columns: {
      ...NAMED,
      quantity: C.quantity,
      held: C.held,
      on_hold: C.onHold,
      free: C.free,
    },
  };
}

/** LOT-TRACE-1: the holds of the company, and the places that are marked as not
 * usable and hold nothing back. */
function holds(at: EngineReadAt): EngineRelation {
  const s = base(at);
  const itemType = s.item.entity.entityId;
  const place = s.place.entity;
  const status = place.columns.find((c) =>
    c.canonicalFieldId?.endsWith(':field.location_status'),
  );
  const why = place.columns.find((c) =>
    c.canonicalFieldId?.endsWith(':field.location_status_reason'),
  );
  const when = place.columns.find((c) =>
    c.canonicalFieldId?.endsWith(':field.location_status_changed_at'),
  );
  const marked =
    status && why && when
      ? `UNION ALL SELECT 'place~'||l.record_id::text,'marked',NULL,l.record_id::text,NULL,NULL,
            nullif(btrim(l.${q(why.physicalName)}::text),''),NULL,l.${q(when.physicalName)}::timestamptz,NULL,NULL,NULL,NULL,'false'
          FROM ${fulfillmentTable(place)} l
         WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
           AND l.environment_id=north_star_internal.trusted_environment_id() AND l.archived_at IS NULL
           AND l.${q(status.physicalName)}::text<>${s.bind(`${s.ns}:option.location_status_usable`)}::text
           AND NOT EXISTS (SELECT FROM north_star_internal.stock_holds_of($1::uuid,false) x WHERE x.place_id=l.record_id)`
      : '';
  return {
    kind: 'statement',
    text: `SELECT h.row_id,h.hold,h.number,h.reason,h.held_by,h.since,h.to_supplier,h.end_reason,h.ended_by,h.ended,h.can,h.there,
        CASE WHEN h.item_id IS NOT NULL THEN '${itemType} '||h.item_id ELSE '${place.entityId} '||h.place_id END AS what,
        coalesce(CASE WHEN h.item_id IS NOT NULL THEN ${s.item.sql} ELSE ${s.place.sql} END,'') AS what_name,
        CASE WHEN h.item_id IS NOT NULL THEN ${s.unit} END AS unit FROM (
        SELECT o.hold_id::text AS row_id,CASE WHEN o.released_at IS NULL THEN 'held' ELSE 'released' END AS hold,
            o.item_id::text AS item_id,o.place_id::text AS place_id,o.lot AS number,
            CASE WHEN o.lot IS NOT NULL THEN coalesce(lies.quantity,0) END AS there,
            o.reason,o.held_by,o.held_at AS since,CASE WHEN o.to_supplier THEN 'yes' ELSE 'no' END AS to_supplier,
            o.release_reason AS end_reason,o.released_by AS ended_by,o.released_at AS ended,(o.released_at IS NULL)::text AS can
          FROM north_star_internal.stock_holds_of($1::uuid,true) o
          LEFT JOIN (SELECT ${s.m('item_id')}::uuid AS item,${s.m('tracking_number')} AS lot,sum(${s.m('quantity_delta')}) AS quantity
              FROM ${s.from} WHERE ${s.mine} AND ${s.m('tracking_number')} IN (SELECT x.lot FROM north_star_internal.stock_holds_of($1::uuid,true) x)
             GROUP BY 1,2) lies ON (lies.item,lies.lot)=(o.item_id,o.lot) ${marked}) h ${s.names}`,
    values: s.values,
    columns: {
      hold: C.hold,
      what: C.what,
      what_name: C.whatName,
      number: C.number,
      unit: C.unit,
      there: C.there,
      reason: C.reason,
      held_by: C.heldBy,
      since: C.since,
      to_supplier: C.toSupplier,
      end_reason: C.endReason,
      ended_by: C.endedBy,
      ended: C.ended,
      can: C.can,
    },
  };
}

/** Who still counts on what is held, for the holds of one page that stand. */
async function countedOn(
  at: EngineShownAt,
  rows: readonly { readonly rowId: string; readonly values: EngineRow }[],
): Promise<ReadonlyMap<string, EngineRow>> {
  const things = rows.flatMap(({ rowId, values }) => {
    const id = values[C.what]?.split(' ')[1];
    if (values[C.hold] === 'released' || !id) return [];
    const number = values[C.number];
    const thing: HeldThing = number ? { itemId: id, number } : { placeId: id };
    return [{ rowId, thing }];
  });
  const said = await whoCountsOn(
    at,
    at.view,
    at.company,
    things.map(({ thing }) => thing),
  );
  return new Map(
    things.map(({ rowId, thing }) => [
      rowId,
      { [C.neededBy]: said.get(heldThingKey(thing)) ?? null },
    ]),
  );
}

registerEngineSourceReader({
  provider: STOCK_PROVIDER,
  shown: (at, sourceId, rows) =>
    sourceId === STOCK_HOLDS_SOURCE
      ? countedOn(at, rows)
      : Promise.resolve(new Map()),
  prepare: (ask) =>
    ask.sourceId === STOCK_LOTS_SOURCE
      ? lotsNow(ask)
      : ask.sourceId === STOCK_TO_TAKE_SOURCE
        ? toTake(ask)
        : ask.sourceId === STOCK_TRACE_SOURCE
          ? traceRows(ask)
          : null,
  source(at, sourceId): Promise<EngineRelation> {
    switch (sourceId) {
      case STOCK_MOVEMENTS_SOURCE:
        return Promise.resolve(movements(at));
      case STOCK_CAME_IN_SOURCE:
        return Promise.resolve(movements(at, true));
      case STOCK_AT_DAY_SOURCE:
        return Promise.resolve(atDay(at));
      case STOCK_FREE_SOURCE:
        return freeNow(at);
      case STOCK_HOLDS_SOURCE:
        return Promise.resolve(holds(at));
      default:
        throw new Error(`The stock engine does not list ${sourceId}`);
    }
  },
});
