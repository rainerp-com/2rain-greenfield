/**
 * LOT-TRACE-1: a lot or serial number followed both ways through whatever was
 * made of it. Forward: the records it was taken for, what was finished on them,
 * and who got any of it. Back: what went into it, down to who delivered that.
 *
 * It reads the stored facts of each posting (0403, `stock_trace_facts`) and the
 * movements themselves, never today's design, so a record type that was taken
 * off since is still followed. Two questions for each step, however many
 * numbers there are. It writes nothing and names no record type.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  STOCK_COLUMNS as C,
  TRACE_ROWS,
  TRACE_STEPS,
  type TRACE_HAPPENED,
  type TRACE_WAY,
} from '../../canonical-model/src/stock-sources.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { storageOf } from './charge-so-far.js';
import type {
  EnginePrepareAsk,
  EngineRelation,
} from './engine-source-reads.js';
import {
  fulfillmentColumn,
  fulfillmentDecimal,
  fulfillmentQuantity,
  fulfillmentTable,
  optionalColumn,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import {
  heldNumberKey,
  placesAround,
  standingHolds,
  type StandingHolds,
} from './held-stock.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { moduleRead } from './stock-numbers-read.js';
import { targetsOfRecords } from './stock-number-trace.js';

type Way = keyof typeof TRACE_WAY;
type Happened = keyof typeof TRACE_HAPPENED;
interface Found {
  readonly entityId: string;
  readonly recordId: string;
}
const keyOf = ({ entityId, recordId }: Found) => `${entityId} ${recordId}`;

/** One stored movement, with what its posting said of it. */
interface Moved {
  readonly id: string;
  readonly item: string;
  readonly number: string | null;
  readonly quantity: bigint;
  readonly day: string;
  readonly role: string;
  readonly paper: Found | null;
  /** The record it was taken for, finished on or bought for. */
  readonly record: Found | null;
  /** That record finished it. */
  readonly made: boolean;
}
export interface TracedStep {
  readonly way: Way;
  readonly step: number;
  readonly happened: Happened;
  readonly move: Moved;
  readonly party: Found | null;
}
export interface TracedGoods {
  readonly itemId: string;
  readonly number: string;
}
export interface Trace {
  readonly steps: readonly TracedStep[];
  /** What was asked for: one for each item that has the number. */
  readonly asked: readonly TracedGoods[];
  readonly there: ReadonlyMap<string, bigint>;
  readonly held: ReadonlyMap<string, 'yes' | 'part'>;
  readonly cut: boolean;
}

/** Of a set of rows, those of the named goods. */
type Goods = readonly TracedGoods[];
const goodsKey = ({ itemId, number }: TracedGoods) =>
  heldNumberKey(itemId, number);

function movementReader(client: PoolClient, storage: StorageTargetPayloadV1) {
  const movement = storage.entities.find((e) => e.factStorage);
  const tracking =
    movement && optionalColumn(movement, 'inventory_movement_tracking_number');
  if (!movement?.legalEntity || !tracking) return null;
  const ns = movement.entityId.split(':')[0]!;
  const m = (name: string) =>
    `m.${q(fulfillmentColumn(movement, `inventory_movement_${name}`))}`;
  const papers: Readonly<Record<string, string>> = {
    goodsReceipt: 'goods_receipt',
    shipment: 'shipment',
    stockCount: 'stock_count',
  };
  /** The movements a condition keeps, each less what was put back of it: one
   * that was taken back whole did not happen. */
  const read = async (
    company: string,
    where: string,
    values: readonly unknown[],
  ): Promise<readonly Omit<Moved, 'record' | 'made'>[]> => {
    const { rows } = await client.query<{
      id: string;
      item: string;
      number: string | null;
      quantity: string;
      day: string;
      role: string;
      source_type: string;
      source_id: string;
    }>(
      `SELECT m.record_id::text AS id,${m('item_id')}::text AS item,m.${q(tracking)} AS number,
              trim_scale(${m('quantity_delta')}+coalesce(b.back,0))::text AS quantity,
              north_star_internal.inventory_business_period(m.tenant_id,${m('effective_at')})::text AS day,
              ${m('posting_role')}::text AS role,${m('source_type')}::text AS source_type,${m('source_id')}::text AS source_id
         FROM ${fulfillmentTable(movement)} m
         LEFT JOIN LATERAL (SELECT sum(r.${q(fulfillmentColumn(movement, 'inventory_movement_quantity_delta'))}) AS back
             FROM ${fulfillmentTable(movement)} r
            WHERE r.tenant_id=m.tenant_id AND r.environment_id=m.environment_id
              AND r.${q(movement.legalEntity!.column)}=m.${q(movement.legalEntity!.column)}
              AND r.${q(fulfillmentColumn(movement, 'inventory_movement_item_id'))}=${m('item_id')}
              AND r.${q(fulfillmentColumn(movement, 'inventory_movement_reversal_of_movement_id'))}::text=m.record_id::text
              AND r.archived_at IS NULL) b ON true
        WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
          AND m.environment_id=north_star_internal.trusted_environment_id()
          AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.archived_at IS NULL
          AND ${m('reversal_of_movement_id')} IS NULL AND ${where}
        ORDER BY ${m('effective_at')},m.record_id LIMIT ${String(TRACE_ROWS * 2 + 1)}`,
      [company, ...values],
    );
    return rows.flatMap((row) => {
      const quantity = fulfillmentQuantity(row.quantity);
      return quantity === 0n
        ? []
        : [
            {
              id: row.id,
              item: row.item,
              number: row.number,
              quantity,
              day: row.day,
              role: row.role.split('_role_').at(-1)!,
              paper:
                row.source_type === 'documentStock'
                  ? null
                  : {
                      entityId: `${ns}:entity.${papers[row.source_type] ?? 'inventory_transaction'}`,
                      recordId: row.source_id,
                    },
            },
          ];
    });
  };
  const factsOf = async (
    company: string,
    moves: readonly string[],
    records: readonly string[],
  ) =>
    new Map(
      (
        await client.query<{
          id: string;
          effect: string;
          made: boolean;
          paper_type: string;
          paper_id: string;
          for_type: string | null;
          for_id: string | null;
        }>(
          `SELECT movement_id::text AS id,effect,made,paper_type,paper_id::text AS paper_id,for_type,for_id::text AS for_id
             FROM north_star_internal.stock_trace_facts($1::uuid,$2::uuid[],$3::uuid[])`,
          [company, moves, records],
        )
      ).rows.map((row) => [row.id, row] as const),
    );
  const told = (
    rows: Awaited<ReturnType<typeof read>>,
    facts: Awaited<ReturnType<typeof factsOf>>,
  ): readonly Moved[] =>
    rows.map((row) => {
      const fact = facts.get(row.id);
      return {
        ...row,
        paper: fact
          ? { entityId: fact.paper_type, recordId: fact.paper_id }
          : row.paper,
        record:
          fact?.for_type && fact.for_id
            ? { entityId: fact.for_type, recordId: fact.for_id }
            : null,
        made: fact?.made === true,
      };
    });
  return {
    /** Every item that ever had this number here. */
    async asked(company: string, number: string): Promise<Goods> {
      const { rows } = await client.query<{ item: string }>(
        `SELECT DISTINCT ${m('item_id')}::text AS item FROM ${fulfillmentTable(movement)} m
          WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
            AND m.environment_id=north_star_internal.trusted_environment_id()
            AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.${q(tracking)}=$2
            AND m.archived_at IS NULL ORDER BY 1`,
        [company, number],
      );
      return rows.map(({ item }) => ({ itemId: item, number }));
    },
    /** All that happened to these goods. */
    async ofGoods(company: string, goods: Goods): Promise<readonly Moved[]> {
      const rows = await read(
        company,
        `(${m('item_id')}::uuid,m.${q(tracking)}) IN (SELECT * FROM unnest($2::uuid[],$3::text[]))`,
        [goods.map(({ itemId }) => itemId), goods.map(({ number }) => number)],
      );
      return told(
        rows,
        await factsOf(
          company,
          rows.map(({ id }) => id),
          [],
        ),
      );
    },
    /** All that was taken for these records or finished on them. */
    async ofRecords(
      company: string,
      records: readonly Found[],
    ): Promise<readonly Moved[]> {
      if (!records.length) return [];
      const facts = await factsOf(
        company,
        [],
        records.map(({ recordId }) => recordId),
      );
      const wanted = new Set(records.map(keyOf));
      const ids = [...facts.values()].flatMap((fact) =>
        fact.for_id &&
        wanted.has(`${fact.for_type!} ${fact.for_id}`) &&
        (fact.made || fact.effect === 'issue')
          ? [fact.id]
          : [],
      );
      return ids.length
        ? told(await read(company, 'm.record_id=ANY($2::uuid[])', [ids]), facts)
        : [];
    },
    /** What lies where of these goods, now. */
    async there(company: string, goods: Goods) {
      const { rows } = await client.query<{
        item: string;
        number: string;
        place: string;
        quantity: string;
      }>(
        `SELECT ${m('item_id')}::text AS item,m.${q(tracking)} AS number,${m('location_id')}::text AS place,
                trim_scale(sum(${m('quantity_delta')}))::text AS quantity
           FROM ${fulfillmentTable(movement)} m
          WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
            AND m.environment_id=north_star_internal.trusted_environment_id()
            AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.archived_at IS NULL
            AND (${m('item_id')}::uuid,m.${q(tracking)}) IN (SELECT * FROM unnest($2::uuid[],$3::text[]))
          GROUP BY 1,2,3 HAVING sum(${m('quantity_delta')})>0`,
        [
          company,
          goods.map(({ itemId }) => itemId),
          goods.map(({ number }) => number),
        ],
      );
      return rows;
    },
  };
}

/** Where a movement leads, seen from the goods it moved. `finished`: the record
 * it was taken for has finished something. */
function happenedTo(
  move: Moved,
  way: Way,
  party: Found | null,
  finished: boolean,
): Happened | null {
  const out = move.quantity < 0n;
  // Only the place changed, unless somebody else has it now.
  if (move.role === 'transfer')
    return way === 'forward' && out && party ? 'handed' : null;
  const isBack = move.role === 'shipment' || move.role === 'return';
  if (way === 'forward') {
    if (!out) return isBack ? 'came_back' : null;
    if (move.record) return party && !finished ? 'for_partner' : 'taken';
    if (move.role === 'supplier_return') return 'returned';
    return party && move.role === 'shipment' ? 'went' : 'left';
  }
  if (out || isBack) return null;
  if (move.made) return 'made_on';
  return party ? 'came' : 'entered';
}

/** Follows some goods of one company both ways; `ways` says which. */
export async function traceGoods(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  asked: Goods,
  ways: readonly Exclude<Way, 'asked'>[] = ['forward', 'back'],
): Promise<Trace> {
  const reader = movementReader(client, storage);
  const steps: TracedStep[] = [];
  let cut = false;
  const everything = new Map(asked.map((one) => [goodsKey(one), one]));
  if (reader)
    for (const way of ways) {
      // A number is opened once: what was made of itself ends there.
      const opened = new Set(asked.map(goodsKey));
      const records = new Set<string>();
      let front: Goods = asked;
      for (let step = 1; front.length; step += 1) {
        if (step > TRACE_STEPS || steps.length > TRACE_ROWS) {
          cut = true;
          break;
        }
        const moves = await reader.ofGoods(company, front);
        if (moves.length > TRACE_ROWS * 2) cut = true;
        // The records these goods went into, or came out of.
        const through = new Map(
          moves.flatMap((move) =>
            move.record &&
            (way === 'forward'
              ? move.quantity < 0n && !move.made
              : move.quantity > 0n && move.made)
              ? [[keyOf(move.record), move.record] as const]
              : [],
          ),
        );
        const all = (
          await reader.ofRecords(company, [...through.values()])
        ).filter((move) =>
          way === 'forward'
            ? move.made && move.quantity > 0n
            : !move.made && move.quantity < 0n,
        );
        const finished = new Set(
          all.flatMap(({ made, record }) =>
            made && record ? [keyOf(record)] : [],
          ),
        );
        const parties = await partiesOf(client, storage, company, moves);
        for (const move of moves) {
          const party = parties(move);
          const happened = happenedTo(
            move,
            way,
            party,
            move.record !== null && finished.has(keyOf(move.record)),
          );
          if (happened) steps.push({ way, step, happened, move, party });
        }
        // What a record has to tell is told once.
        const beside = all.filter(
          ({ record }) => record && !records.has(keyOf(record)),
        );
        for (const key of through.keys()) records.add(key);
        const next = new Map<string, TracedGoods>();
        for (const move of beside) {
          steps.push({
            way,
            step: step + 1,
            happened: way === 'forward' ? 'made' : 'part',
            move,
            party: null,
          });
          if (move.number === null) continue;
          const goods = { itemId: move.item, number: move.number };
          const key = goodsKey(goods);
          everything.set(key, goods);
          if (!opened.has(key)) next.set(key, goods);
          opened.add(key);
        }
        front = [...next.values()];
      }
    }
  if (steps.length > TRACE_ROWS) {
    cut = true;
    steps.length = TRACE_ROWS;
  }
  const { there, held } = reader
    ? await standing(client, storage, company, [...everything.values()], reader)
    : { there: new Map<string, bigint>(), held: new Map() };
  return { steps, asked, there, held, cut };
}

async function standing(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  goods: Goods,
  reader: NonNullable<ReturnType<typeof movementReader>>,
) {
  const rows = goods.length ? await reader.there(company, goods) : [];
  const holds: StandingHolds = await standingHolds(client, company);
  const around = holds.places.size
    ? await placesAround(
        client,
        storage,
        rows.map(({ place }) => place),
      )
    : new Map<string, readonly string[]>();
  const there = new Map<string, bigint>();
  const heldThere = new Map<string, bigint>();
  for (const { item, number, place, quantity } of rows) {
    const key = heldNumberKey(item, number);
    const amount = fulfillmentQuantity(quantity);
    there.set(key, (there.get(key) ?? 0n) + amount);
    if ((around.get(place) ?? []).some((one) => holds.places.has(one)))
      heldThere.set(key, (heldThere.get(key) ?? 0n) + amount);
  }
  const held = new Map<string, 'yes' | 'part'>();
  for (const one of goods) {
    const key = goodsKey(one);
    const at = heldThere.get(key) ?? 0n;
    if (holds.numbers.has(key) || (at > 0n && at === there.get(key)))
      held.set(key, 'yes');
    else if (at > 0n) held.set(key, 'part');
  }
  return { there, held };
}

/** The customer or supplier of each paper, or of the record it belongs to. */
async function partiesOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  moves: readonly Moved[],
): Promise<(move: Moved) => Found | null> {
  const named = (list: readonly (Found | null)[]) => [
    ...new Map(
      list.flatMap((one) => (one ? [[keyOf(one), one]] : [])),
    ).values(),
  ];
  const own = await targetsOfRecords(
    client,
    storage,
    named(moves.flatMap(({ paper, record }) => [paper, record])),
    company,
  );
  const about = await targetsOfRecords(
    client,
    storage,
    named([...own.values()].map(({ about: first }) => first[0] ?? null)),
    company,
  );
  const partyOf = (one: Found | null) => {
    const found = one && own.get(keyOf(one));
    if (!found) return null;
    const first = found.about[0];
    return found.party ?? (first && about.get(keyOf(first))?.party) ?? null;
  };
  return ({ paper, record }) => partyOf(paper) ?? partyOf(record);
}

/** Where these goods lie now, place by place. */
export const goodsLie = async (
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  goods: Goods,
) => (await movementReader(client, storage)?.there(company, goods)) ?? [];
/** Whether this number of this item was ever in stock here. */
export const goodsWereHere = async (
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  { itemId, number }: TracedGoods,
): Promise<boolean> =>
  ((await movementReader(client, storage)?.asked(company, number)) ?? []).some(
    (one) => one.itemId === itemId.toLowerCase(),
  );

/** The row of a list, and back: which way, from which movement of the goods
 * that were asked for, and which movement it tells of. */
const rowIdOf = (way: Way, step: number, happened: Happened, id: string) =>
  [way, String(step), happened, id].join('~');
export const TRACE_ROW =
  /^(asked|forward|back)~\d{1,2}~[a-z_]+~([0-9a-f-]{36})~([0-9a-f-]{36})$/u;

/** The goods one movement moved; null where it has no number, or is not of this
 * company. */
export async function goodsOfMovement(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  id: string,
): Promise<TracedGoods | null> {
  const movement = storage.entities.find((e) => e.factStorage);
  const tracking =
    movement && optionalColumn(movement, 'inventory_movement_tracking_number');
  if (!movement?.legalEntity || !tracking) return null;
  const { rows } = await client.query<{ item: string; number: string | null }>(
    `SELECT m.${q(fulfillmentColumn(movement, 'inventory_movement_item_id'))}::text AS item,m.${q(tracking)} AS number
       FROM ${fulfillmentTable(movement)} m
      WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
        AND m.environment_id=north_star_internal.trusted_environment_id()
        AND m.${q(movement.legalEntity.column)}=$1::uuid AND m.record_id=$2::uuid
        AND m.archived_at IS NULL`,
    [company, id],
  );
  const [row] = rows;
  return row?.number ? { itemId: row.item, number: row.number } : null;
}
/** One movement of each of these goods, by which a row names them again. */
async function firstMovements(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  goods: Goods,
): Promise<ReadonlyMap<string, string>> {
  const movement = storage.entities.find((e) => e.factStorage)!;
  const tracking = optionalColumn(
    movement,
    'inventory_movement_tracking_number',
  )!;
  const { rows } = await client.query<{
    item: string;
    number: string;
    id: string;
  }>(
    `SELECT DISTINCT ON (1,2) m.${q(fulfillmentColumn(movement, 'inventory_movement_item_id'))}::text AS item,
            m.${q(tracking)} AS number,m.record_id::text AS id
       FROM ${fulfillmentTable(movement)} m
      WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
        AND m.environment_id=north_star_internal.trusted_environment_id()
        AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.archived_at IS NULL
        AND (m.${q(fulfillmentColumn(movement, 'inventory_movement_item_id'))}::uuid,m.${q(tracking)})
            IN (SELECT * FROM unnest($2::uuid[],$3::text[]))
      ORDER BY 1,2,m.record_id`,
    [
      company,
      goods.map(({ itemId }) => itemId),
      goods.map(({ number }) => number),
    ],
  );
  return new Map(
    rows.map(({ item, number, id }) => [heldNumberKey(item, number), id]),
  );
}

/** The rows of the list “Follow a number”, for the number that was typed. */
export async function traceRows(
  ask: EnginePrepareAsk,
): Promise<EngineRelation> {
  const { pool, view, company, queryGateway } = ask;
  const number = canonicalStockTrackingNumber(ask.text ?? '');
  if (!number) return { kind: 'rows', rows: [] };
  const storage = await storageOf(pool, view);
  const found = await moduleRead(pool, view, async (client) => {
    const asked =
      (await movementReader(client, storage)?.asked(company, number)) ?? [];
    const each = [];
    // Two items may have the same number: each is followed by itself.
    for (const one of asked)
      each.push(await traceGoods(client, storage, company, [one]));
    return {
      each,
      first: asked.length
        ? await firstMovements(client, storage, company, asked)
        : new Map<string, string>(),
      units: await unitsOf(client, storage, each),
    };
  });
  const names = await namesOf(queryGateway, view, company, storage, found.each);
  const rows = found.each.flatMap((trace) => {
    const [start] = trace.asked;
    const root = found.first.get(goodsKey(start!))!;
    const goodsValues = (item: string, lot: string | null) => {
      const key = lot === null ? null : heldNumberKey(item, lot);
      return {
        [C.item]: names.of(names.item(item)),
        [C.itemName]: names.label(names.item(item)),
        [C.number]: lot,
        [C.followed]: lot === null ? 'no' : 'yes',
        [C.unit]: found.units.get(item) ?? '',
        [C.there]:
          key === null ? null : fulfillmentDecimal(trace.there.get(key) ?? 0n),
        [C.isHeld]: (key && trace.held.get(key)) || 'no',
      };
    };
    return [
      {
        rowId: `${rowIdOf('asked', 0, 'asked', root)}~${root}`,
        values: {
          ...goodsValues(start!.itemId, start!.number),
          [C.way]: 'asked',
          [C.step]: '0',
          [C.happened]: 'asked',
          [C.quantity]: null,
          [C.day]: null,
          [C.paper]: null,
          [C.paperName]: null,
          [C.forRecord]: null,
          [C.forName]: null,
          [C.partner]: null,
          [C.partnerName]: null,
        },
      },
      ...trace.steps.map(({ way, step, happened, move, party }) => ({
        rowId: `${rowIdOf(way, step, happened, root)}~${move.id}`,
        values: {
          ...goodsValues(move.item, move.number),
          [C.way]: way,
          [C.step]: String(step),
          [C.happened]: happened,
          [C.quantity]: fulfillmentDecimal(
            move.quantity < 0n ? -move.quantity : move.quantity,
          ),
          [C.day]: move.day,
          [C.paper]: names.of(move.paper),
          [C.paperName]: names.label(move.paper),
          [C.forRecord]: names.of(move.record),
          [C.forName]: names.label(move.record),
          [C.partner]: names.of(party),
          [C.partnerName]: names.label(party),
        },
      })),
    ];
  });
  const cut = rows.length > TRACE_ROWS || found.each.some((trace) => trace.cut);
  const ends = found.each.reduce(
    (sum, trace) =>
      sum + trace.steps.filter(({ move }) => move.number === null).length,
    0,
  );
  const many = (count: number, one: string, more: string) =>
    count === 0 ? [] : [`${String(count)} ${count === 1 ? one : more}`];
  return {
    kind: 'rows',
    rows: rows.slice(0, TRACE_ROWS),
    ...(cut && { more: true as const }),
    ...(names.hidden() > 0 && { partly: true as const }),
    said: [
      ...(cut
        ? [
            `This is not all: at most ${String(TRACE_STEPS)} steps and ${String(TRACE_ROWS)} rows are followed. Follow one of the numbers in it from there.`,
          ]
        : []),
      ...many(
        ends,
        'row is of goods without a number, so it is not followed further.',
        'rows are of goods without a number, so they are not followed further.',
      ),
      ...many(
        names.hidden(),
        'record named here is hidden, because you may not open it.',
        'records named here are hidden, because you may not open them.',
      ),
    ],
  };
}

async function unitsOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  traces: readonly Trace[],
): Promise<ReadonlyMap<string, string>> {
  const item = storage.entities.find(({ entityId }) =>
    entityId.endsWith(':entity.item'),
  );
  const ids = new Set(
    traces.flatMap(({ asked, steps }) => [
      ...asked.map(({ itemId }) => itemId),
      ...steps.map(({ move }) => move.item),
    ]),
  );
  if (!item || !ids.size) return new Map();
  const { rows } = await client.query<{ id: string; unit: string }>(
    `SELECT record_id::text AS id,${q(fulfillmentColumn(item, 'item_base_unit'))}::text AS unit
       FROM ${fulfillmentTable(item)}
      WHERE tenant_id=north_star_internal.trusted_tenant_id()
        AND environment_id=north_star_internal.trusted_environment_id()
        AND record_id=ANY($1::uuid[])`,
    [[...ids]],
  );
  return new Map(rows.map(({ id, unit }) => [id, unit]));
}

/** What every record in it is called, each read as the person who asks. */
async function namesOf(
  queryGateway: EnginePrepareAsk['queryGateway'],
  view: EnginePrepareAsk['view'],
  company: string,
  storage: StorageTargetPayloadV1,
  traces: readonly Trace[],
) {
  const itemType = storage.entities.find(({ entityId }) =>
    entityId.endsWith(':entity.item'),
  )!.entityId;
  const item = (recordId: string): Found => ({ entityId: itemType, recordId });
  const wanted = new Map<string, Set<string>>();
  const want = (one: Found | null) => {
    if (!one) return;
    wanted.set(
      one.entityId,
      (wanted.get(one.entityId) ?? new Set()).add(one.recordId),
    );
  };
  for (const { asked, steps } of traces) {
    for (const { itemId } of asked) want(item(itemId));
    for (const { move, party } of steps)
      for (const one of [item(move.item), move.paper, move.record, party])
        want(one);
  }
  const labels = new Map<string, string>();
  await Promise.all(
    [...wanted].map(async ([entityId, ids]) => {
      const read = await readRecordLabels(
        queryGateway,
        view,
        entityId,
        [...ids],
        company,
        true,
      );
      for (const id of ids)
        labels.set(`${entityId} ${id}`, read.get(id) ?? UNOPENABLE_RECORD);
    }),
  );
  const label = (one: Found | null) =>
    one && (labels.get(keyOf(one)) ?? UNOPENABLE_RECORD);
  return {
    item,
    label,
    /** The record itself, only for who may open it. */
    of: (one: Found | null) =>
      one && label(one) !== UNOPENABLE_RECORD ? keyOf(one) : null,
    hidden: () =>
      [...labels.values()].filter((one) => one === UNOPENABLE_RECORD).length,
  };
}
