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
  STOCK_LOTS_SOURCE,
  STOCK_MOVEMENTS_SOURCE,
  STOCK_PROVIDER,
  STOCK_SET_COSTS_SOURCE,
  STOCK_SETS_SOURCE,
  STOCK_TO_TAKE_SOURCE,
} from '../../canonical-model/src/stock-sources.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
  stockHoldBinding,
} from './fulfillment.js';
import { freeAtIdentities } from './fulfillment-lifecycle.js';
import { itemWorths, lotValue } from './item-worth.js';
import {
  decimalFraction,
  structureBindings,
} from '../../canonical-model/src/structure.js';
import { LineStockStorage } from './line-stock-guard.js';
import {
  partsOfThing,
  readOpened,
  SetPartsRefusal,
  setsRules,
} from './set-parts.js';
import { moduleRead } from './stock-numbers-read.js';
import { recordNameSql } from './record-name-sql.js';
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
    named: `'${item.entity.entityId} '||${item.id} AS item,${item.sql} AS item_name,${item.code ?? 'NULL::text'} AS item_code,${place.sql} AS place,${unit} AS unit`,
  };
}
const NAMED = {
  item: C.item,
  item_name: C.itemName,
  item_code: C.code,
  place: C.place,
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
    return rows;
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
      readonly item_id: string;
      readonly place_id: string;
      readonly quantity: string;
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

/** SETS-1: more parts lists than this are not opened for one list. */
const MOST_LISTS = 1_000;

/**
 * SETS-1: how many whole sets of each parts list the free stock of each place
 * makes. Worked out from the same figure "What is free" gives, at each read;
 * a list that cannot be opened stands there with its reason and no figure.
 */
async function wholeSets(at: EngineReadAt): Promise<EngineRelation> {
  const binding = stockHoldBinding(at.storage);
  if (!binding) return { kind: 'refused' };
  const { client, storage } = at;
  const company = at.companies[0]!.company;
  const catalog = at.view.projections.operation.payload;
  const itemType = base(at).item.entity.entityId;
  const lists: {
    readonly entityId: string;
    readonly recordId: string;
    readonly name: string;
    readonly makes: string | null;
  }[] = [];
  for (const { binding: structure } of structureBindings(catalog)) {
    if (!structure.item) continue;
    const s = new LineStockStorage(storage);
    const type = s.entity(structure.entity);
    const { rows } = await client.query<{
      id: string;
      name: string | null;
      makes: string | null;
    }>(
      `SELECT l.${s.id(type)}::text AS id, l.${s.column(type, structure.title)}::text AS name,
              ${structure.makes ? `l.${s.relation(type, structure.makes)}::text` : 'NULL::text'} AS makes
         FROM ${s.table(type)} l
        WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
          AND l.environment_id=north_star_internal.trusted_environment_id()
          AND l.${s.company(type)}=$1::uuid AND l.${s.archived(type)} IS NULL
        ORDER BY 1 LIMIT ${String(MOST_LISTS + 1)}`,
      [company],
    );
    lists.push(
      ...rows.map(({ id, name, makes }) => ({
        entityId: structure.entity,
        recordId: id,
        name: name?.trim() || 'A parts list',
        makes,
      })),
    );
    if (lists.length > MOST_LISTS) return { kind: 'tooMany' };
  }
  // It refuses only what is more than it opens at once.
  const read = await readOpened(
    client,
    storage,
    catalog,
    { entity: itemType },
    lists,
    company,
  ).catch((error: unknown) => {
    if (error instanceof SetPartsRefusal) return null;
    throw error;
  });
  if (!read) return { kind: 'tooMany' };
  const opened = lists.map((list) => {
    try {
      return {
        ...list,
        parts: partsOfThing(read, list, { entity: itemType }),
        why: null,
      };
    } catch (error) {
      if (!(error instanceof SetPartsRefusal)) throw error;
      return { ...list, parts: [], why: error.message };
    }
  });
  const s = base(at);
  const wanted = [
    ...new Set(opened.flatMap(({ parts }) => parts.map((p) => p.itemId))),
  ];
  const stands = (
    await client.query<{ item: string; place_id: string; place: string }>(
      `SELECT h.item_id::text AS item,h.place_id::text AS place_id,${s.place.sql} AS place FROM (
          SELECT ${s.m('item_id')} AS item_id,${s.m('location_id')} AS place_id
          FROM ${s.from} WHERE ${s.mine} AND ${s.m('item_id')}::text=ANY(${s.bind(wanted)}::text[])
          GROUP BY 1,2 HAVING sum(${s.m('quantity_delta')})>0) h ${s.names} LIMIT 20001`,
      s.values,
    )
  ).rows;
  if (stands.length > 20_000) return { kind: 'tooMany' };
  const free = new Map(
    (
      await freeAtIdentities(
        client,
        binding,
        { tenantId: at.view.tenantId, environmentId: at.view.environmentId },
        company,
        stands.map((one) => ({ item: one.item, location: one.place_id })),
      )
    ).map((one) => [`${one.item}/${one.location}`, decimalFraction(one.free)]),
  );
  const places = Map.groupBy(stands, ({ item }) => item);
  const rows = opened.flatMap(({ parts, why, ...list }) => {
    const row = (
      place: { readonly id: string; readonly name: string } | null,
      sets: string | null,
      stops: string | null,
    ) => ({
      row_id: `${list.recordId}/${place?.id ?? ''}`,
      list: `${list.entityId} ${list.recordId}`,
      list_name: list.name,
      makes: list.makes,
      place: place?.name ?? null,
      sets,
      stops,
    });
    const needed = parts.filter(({ each }) => each.n > 0n);
    if (why !== null) return [row(null, null, why)];
    if (!needed.length)
      return [row(null, null, 'Nothing on it is kept in stock.')];
    const here = new Map(
      needed.flatMap(({ itemId }) =>
        (places.get(itemId) ?? []).map((one) => [one.place_id, one.place]),
      ),
    );
    if (!here.size) return [row(null, '0', needed[0]!.sku)];
    return [...here].map(([id, name]) => {
      let least: { readonly sets: bigint; readonly sku: string | null } | null =
        null;
      for (const { itemId, sku, each } of needed) {
        const there = free.get(`${itemId}/${id}`) ?? { n: 0n, d: 1n };
        // Whole ones only: what is free, divided by what one needs.
        const sets =
          there.n <= 0n ? 0n : (there.n * each.d) / (there.d * each.n);
        if (!least || sets < least.sets) least = { sets, sku };
      }
      return row({ id, name }, String(least!.sets), least!.sku);
    });
  });
  const named = s.item;
  return {
    kind: 'statement',
    text: `SELECT f.row_id,f.list,f.list_name,CASE WHEN ${named.id} IS NULL THEN NULL ELSE '${itemType} '||${named.id} END AS item,
        CASE WHEN ${named.id} IS NULL THEN NULL ELSE ${named.sql} END AS called,${named.code ?? 'NULL::text'} AS item_code,f.place,f.sets,f.stops
      FROM jsonb_to_recordset($2::jsonb) AS f(row_id text,list text,list_name text,makes text,place text,sets numeric,stops text)
      ${named.on('f.makes', '$1')} WHERE $1::uuid IS NOT NULL`,
    values: [company, JSON.stringify(rows)],
    columns: {
      list: C.list,
      list_name: C.listName,
      item: C.item,
      called: C.itemName,
      item_code: C.code,
      place: C.place,
      sets: C.sets,
      stops: C.stops,
    },
  };
}

/** SETS-1: more records with sets than this are not read for one list. */
const MOST_SOLD = 2_000;

/**
 * SETS-1: what the parts of each line that stands for a set cost. The books'
 * own answer for each record (`line_cost_read`, as its page shows it), by the
 * line that was sold; nothing is worked out a second way.
 */
async function setCosts(at: EngineReadAt): Promise<EngineRelation> {
  const { client, storage, view } = at;
  const company = at.companies[0]!.company;
  const s = new LineStockStorage(storage);
  const told: Record<string, string | null>[] = [];
  let left = MOST_SOLD;
  for (const { host, from } of setsRules(
    storage,
    view.projections.operation.payload,
  )) {
    if (host.costFor?.relation !== host.sets.of) continue;
    const [record, line] = [s.entity(host.entity), s.entity(from)];
    const name = recordNameSql(view, storage, host.entity, 'h')!;
    const parent = s.relation(line, host.sets.lines);
    const number = s.column(
      line,
      `${from.replace(':entity.', ':field.')}_line_number`,
    );
    const { amount, currency } = host.sets;
    const sold = amount ? `l.${s.column(line, amount)}::numeric::text` : 'NULL';
    const own = line.columns.some((c) => c.canonicalFieldId === currency);
    const stands = !currency?.includes(':')
      ? `'${currency ?? ''}'::text`
      : own
        ? `l.${s.column(line, currency)}::text`
        : `r.${s.column(record, currency)}::text`;
    const { rows } = await client.query<{
      id: string;
      name: string;
      lines: Readonly<
        Record<
          string,
          {
            readonly n: string;
            readonly for: string | null;
            readonly in: string | null;
          }
        >
      >;
      told: {
        readonly status: string;
        readonly partsWaiting?: number;
        readonly taken?: readonly {
          readonly record: string | null;
          readonly currency: string;
          readonly amount: string;
        }[];
      } | null;
    }>(
      `SELECT h.${s.id(record)}::text AS id, ${name.sql} AS name, sold.lines,
              north_star_internal.line_cost_read($2::uuid,$3::text,h.${s.id(record)},$1::uuid) AS told
         FROM ${s.table(record)} h
         JOIN (SELECT l.${parent} AS id, jsonb_object_agg(l.${s.id(line)}::text, jsonb_build_object('n', l.${number}::text, 'for', ${sold}, 'in', ${sold === 'NULL' ? 'NULL' : stands})) AS lines
                 FROM ${s.table(line)} l JOIN ${s.table(record)} r ON r.tenant_id=l.tenant_id AND r.environment_id=l.environment_id AND r.${s.id(record)}=l.${parent}
                WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
                  AND l.environment_id=north_star_internal.trusted_environment_id()
                  AND l.${s.company(line)}=$1::uuid AND l.${s.relation(line, host.sets.thing)} IS NOT NULL
                GROUP BY 1) sold ON sold.id=h.${s.id(record)}
        WHERE h.tenant_id=north_star_internal.trusted_tenant_id()
          AND h.environment_id=north_star_internal.trusted_environment_id()
          AND h.${s.company(record)}=$1::uuid
        ORDER BY 1 LIMIT ${String(left + 1)}`,
      [company, view.release.releaseId, host.entity],
    );
    left -= rows.length;
    if (left < 0) return { kind: 'tooMany' };
    for (const one of rows) {
      if (one.told?.status === 'withheld') return { kind: 'refused' };
      for (const { record: of, currency, amount } of one.told?.taken ?? [])
        if (of !== null && one.lines[of] !== undefined)
          told.push({
            row_id: `${of}/${currency}`,
            line: `${from} ${of}`,
            line_name: `${one.name}, line ${one.lines[of].n}`,
            for_record: `${host.entity} ${one.id}`,
            for_name: one.name,
            currency,
            parts_cost: amount,
            sold_for: one.lines[of].for,
            sold_in: one.lines[of].for && one.lines[of].in,
            waits: one.told!.partsWaiting ? 'yes' : 'no',
          });
    }
  }
  return {
    kind: 'statement',
    text: `SELECT f.*,CASE WHEN f.sold_in=f.currency THEN f.sold_for-f.parts_cost END AS sold_margin FROM jsonb_to_recordset($1::jsonb) AS f(sold_for numeric,sold_in text,row_id text,line text,line_name text,for_record text,for_name text,currency text,parts_cost numeric,waits text)`,
    values: [JSON.stringify(told)],
    columns: {
      line: C.line,
      line_name: C.lineName,
      for_record: C.forRecord,
      for_name: C.forName,
      currency: C.currency,
      parts_cost: C.partsCost,
      sold_for: C.soldFor,
      sold_in: C.soldIn,
      sold_margin: C.margin,
      waits: C.waits,
    },
  };
}

registerEngineSourceReader({
  provider: STOCK_PROVIDER,
  prepare: (ask) =>
    ask.sourceId === STOCK_LOTS_SOURCE
      ? lotsNow(ask)
      : ask.sourceId === STOCK_TO_TAKE_SOURCE
        ? toTake(ask)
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
      case STOCK_SETS_SOURCE:
        return wholeSets(at);
      case STOCK_SET_COSTS_SOURCE:
        return setCosts(at);
      default:
        throw new Error(`The stock engine does not list ${sourceId}`);
    }
  },
});
