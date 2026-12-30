/**
 * LOT-TRACE-1: a lot or serial number followed both ways through whatever was
 * made of it. Forward: the records it was taken for, what was finished on them,
 * and who got any of it. Back: what went into it, down to who delivered that.
 *
 * It reads the stored facts of each posting (`stock_trace_facts`) and the
 * movements themselves, never today's design, so a record type that was taken
 * off since is still followed. Two questions for each step, however many
 * numbers there are. It writes nothing and names no record type.
 */
import { outbound } from './fulfillment.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  BACK_TO_SUPPLIER,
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
import { exactQuantity, exactText } from './exact-quantity.js';
import {
  columnOf,
  ownColumn,
  ownName,
  quotedIdentifier as q,
  recordTable,
} from './record-table.js';
import { STOCK_PART } from '../../canonical-model/src/stock-part-ids.js';
import {
  heldNumberKey,
  placesAround,
  standingHolds,
  type StandingHolds,
} from './held-stock.js';
import { readManyRecordLabels } from './many-record-labels.js';
import { UNOPENABLE_RECORD } from './record-labels.js';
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
  /** The instant it counts from. */
  readonly at: string;
  /** What its posting was, where the posting kept that. */
  readonly effect: string | null;
  readonly role: string;
  readonly paper: Found | null;
  /** The record it was taken for, finished on or bought for. */
  readonly record: Found | null;
  /** That record finished it. */
  readonly made: boolean;
  /** It is a half of a move to another company of the same owner. */
  readonly toOwn: boolean;
  /** Of what went out: how much of it came back, and the last day some did.
   * `quantity` is what is left of it. */
  readonly back: bigint;
  readonly backOn: string | null;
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
/** The most movements one read looks at, and a whole trace. */
const PORTION = 4_000;
const MOST_MOVES = 40_000;
/** What a trace may still tell and still look at. */
interface Room {
  /** Rows it can still take. */
  readonly rows: number;
  /** Whether a movement becomes a row. */
  readonly counts: (move: Moved) => boolean;
  /** Counted down over the whole trace. */
  readonly budget: { moves: number };
}
/** `more`: there was more than there was room for. */
interface Read {
  readonly moves: readonly Moved[];
  readonly more: boolean;
}
const goodsKey = ({ itemId, number }: TracedGoods) =>
  heldNumberKey(itemId, number);

function movementReader(client: PoolClient, storage: StorageTargetPayloadV1) {
  const movement = storage.entities.find((e) => e.factStorage);
  const tracking = movement && ownColumn(movement, 'tracking_number');
  if (!movement?.legalEntity || !tracking) return null;
  const ns = movement.entityId.split(':')[0]!;
  const column = (name: string) => q(columnOf(movement, name));
  const m = (name: string) => `m.${column(name)}`;
  // The day each movement keeps: worked out again for each of them, it would be
  // most of what a long trace costs.
  const day = q(movement.factStorage!.businessPeriod.column);
  // A movement says in one word what wrote it: a type of that name, else a slip.
  const slip = storage.relations.find(
    ({ relationId, sourceEntityId }) =>
      sourceEntityId === movement.entityId &&
      relationId.endsWith(`${ownName(movement.entityId)}_transaction`),
  )!.targetEntityId;
  const paperOf = (word: string): string => {
    const named = `${ns}:entity.${word.replace(/[A-Z]/gu, (one) => `_${one.toLowerCase()}`)}`;
    return storage.entities.some(({ entityId }) => entityId === named)
      ? named
      : slip;
  };
  /** The movements a condition keeps, with what was taken back of each. */
  const read = async (
    company: string,
    where: string,
    values: readonly unknown[],
    after: { readonly at: string; readonly id: string } | null,
  ) => {
    const from = values.length + 2;
    const { rows } = await client.query<{
      id: string;
      item: string;
      number: string | null;
      quantity: string;
      back: string;
      back_on: string | null;
      undoes: boolean;
      day: string;
      at: string;
      role: string;
      source_type: string;
      source_id: string;
    }>(
      // What was put back is added up once for all, not looked up for each row:
      // an item can have moved a hundred thousand times.
      `WITH found AS MATERIALIZED (
         SELECT m.* FROM ${recordTable(movement)} m
          WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
            AND m.environment_id=north_star_internal.trusted_environment_id()
            AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.archived_at IS NULL
            AND ${where}
            ${after ? `AND (${m('effective_at')},m.record_id)>($${String(from)}::timestamptz,$${String(from + 1)}::uuid)` : ''}
          ORDER BY ${m('effective_at')},m.record_id LIMIT ${String(PORTION + 1)}
       ), back AS MATERIALIZED (
         SELECT ${m('reversal_of_movement_id')}::text AS of,sum(${m('quantity_delta')}) AS back,max(m.${day}) AS back_on
           FROM ${recordTable(movement)} m
          WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
            AND m.environment_id=north_star_internal.trusted_environment_id()
            AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.archived_at IS NULL
            AND ${m('item_id')} IN (SELECT ${column('item_id')} FROM found)
            AND ${m('reversal_of_movement_id')} IS NOT NULL
          GROUP BY 1)
       SELECT m.record_id::text AS id,${m('item_id')}::text AS item,m.${q(tracking)} AS number,
              trim_scale(${m('quantity_delta')})::text AS quantity,trim_scale(coalesce(back.back,0))::text AS back,
              back.back_on::text AS back_on,
              ${m('reversal_of_movement_id')} IS NOT NULL AS undoes,
              to_char(${m('effective_at')} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US') AS at,
              m.${day}::text AS day,
              ${m('posting_role')}::text AS role,${m('source_type')}::text AS source_type,${m('source_id')}::text AS source_id
         FROM found m LEFT JOIN back ON back.of=m.record_id::text
        ORDER BY ${m('effective_at')},m.record_id`,
      [company, ...values, ...(after ? [`${after.at}Z`, after.id] : [])],
    );
    return rows.map((row) => ({
      id: row.id,
      item: row.item,
      number: row.number,
      quantity: exactQuantity(row.quantity),
      back: exactQuantity(row.back),
      backOn: row.back_on,
      undoes: row.undoes,
      day: row.day,
      at: row.at,
      role: row.role.split('_role_').at(-1)!,
      paper:
        row.source_type === 'documentStock'
          ? null
          : {
              entityId: paperOf(row.source_type),
              recordId: row.source_id,
            },
    }));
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
          paper_type: string | null;
          paper_id: string | null;
          for_type: string | null;
          for_id: string | null;
          taken_back: string;
          only_undoes: boolean;
          to_own: boolean;
        }>(
          `SELECT movement_id::text AS id,effect,made,paper_type,paper_id::text AS paper_id,for_type,for_id::text AS for_id,trim_scale(taken_back)::text AS taken_back,only_undoes,to_own
             FROM north_star_internal.stock_trace_facts($1::uuid,$2::uuid[],$3::uuid[])`,
          [company, moves, records],
        )
      ).rows.map((row) => [row.id, row] as const),
    );
  const told = (
    rows: Awaited<ReturnType<typeof read>>,
    facts: Awaited<ReturnType<typeof factsOf>>,
  ): readonly Moved[] =>
    rows.flatMap((row): readonly Moved[] => {
      const fact = facts.get(row.id);
      // What takes back is no step of its own. The posting itself says how much
      // was taken back, where it kept that. What came in and was taken back
      // whole did not happen; what went out was with somebody.
      const back = fact ? exactQuantity(fact.taken_back) : row.back;
      if (fact ? fact.only_undoes : row.undoes) return [];
      const quantity = row.quantity + back;
      const out = row.quantity < 0n;
      if (quantity === 0n && !out) return [];
      const { undoes: _undoes, ...move } = row;
      void _undoes;
      const one: Moved = {
        ...move,
        quantity,
        back: out ? back : 0n,
        backOn: out && back !== 0n ? row.backOn : null,
        toOwn: fact?.to_own === true,
        effect: fact?.effect ?? null,
        paper: fact?.paper_type
          ? { entityId: fact.paper_type, recordId: fact.paper_id! }
          : row.paper,
        record:
          fact?.for_type && fact.for_id
            ? { entityId: fact.for_type, recordId: fact.for_id }
            : null,
        made: fact?.made === true,
      };
      return [one];
    });
  /** Reads on in portions, the oldest first, until there is no more, no room,
   * or too much was looked at. */
  const readAll = async (
    company: string,
    where: string,
    values: readonly unknown[],
    { rows: room, counts, budget }: Room,
    known: Awaited<ReturnType<typeof factsOf>> | null,
  ): Promise<Read> => {
    const moves: Moved[] = [];
    let after: { at: string; id: string } | null = null;
    let counted = 0;
    for (;;) {
      const found: Awaited<ReturnType<typeof read>> = await read(
        company,
        where,
        values,
        after,
      );
      // Counted before anything is left out of it.
      const more = found.length > PORTION;
      const rows = found.slice(0, PORTION);
      budget.moves -= rows.length;
      const facts =
        known ??
        (await factsOf(
          company,
          rows.map(({ id }) => id),
          [],
        ));
      for (const move of told(rows, facts)) {
        moves.push(move);
        if (counts(move)) counted += 1;
      }
      if (!more) return { moves, more: false };
      if (counted > room || budget.moves <= 0) return { moves, more: true };
      const last: { at: string; id: string } = rows.at(-1)!;
      after = { at: last.at, id: last.id };
    }
  };
  return {
    /** Every item that ever had this number here. */
    async asked(company: string, number: string): Promise<Goods> {
      const { rows } = await client.query<{ item: string }>(
        `SELECT DISTINCT ${m('item_id')}::text AS item FROM ${recordTable(movement)} m
          WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
            AND m.environment_id=north_star_internal.trusted_environment_id()
            AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.${q(tracking)}=$2
            AND m.archived_at IS NULL ORDER BY 1`,
        [company, number],
      );
      return rows.map(({ item }) => ({ itemId: item, number }));
    },
    /** All that happened to these goods. */
    async ofGoods(company: string, goods: Goods, room: Room): Promise<Read> {
      const { moves, more } = await readAll(
        company,
        `(${m('item_id')}::uuid,m.${q(tracking)}) IN (SELECT * FROM unnest($2::uuid[],$3::text[]))`,
        [goods.map(({ itemId }) => itemId), goods.map(({ number }) => number)],
        room,
        null,
      );
      return { moves: asCorrected(moves), more };
    },
    /** What was finished on these records, or came in for them; or else what
     * was taken for them. The other kind is not read: it could be the most. */
    async ofRecords(
      company: string,
      records: readonly Found[],
      kind: 'receive' | 'issue',
      room: Room,
    ): Promise<Read> {
      if (!records.length) return { moves: [], more: false };
      const facts = await factsOf(
        company,
        [],
        records.map(({ recordId }) => recordId),
      );
      const wanted = new Set(records.map(keyOf));
      const ids = [...facts.values()].flatMap((fact) =>
        fact.for_id &&
        wanted.has(`${fact.for_type!} ${fact.for_id}`) &&
        fact.effect === kind &&
        !fact.only_undoes
          ? [fact.id]
          : [],
      );
      return ids.length
        ? readAll(company, 'm.record_id=ANY($2::uuid[])', [ids], room, facts)
        : { moves: [], more: false };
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
           FROM ${recordTable(movement)} m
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

/**
 * A hand-over or a return whose time was put right stands beside the transfers
 * that did it: the unit went, and came back, at one moment. Such a pair never
 * happened, so the time that is true is left. One that was taken back as well.
 */
function asCorrected(moves: readonly Moved[]): readonly Moved[] {
  const gone = new Set<Moved>();
  const legs = moves.filter(
    ({ effect, quantity, record }) =>
      record &&
      ((effect === 'out' && quantity < 0n) ||
        (effect === 'back' && quantity > 0n)),
  );
  const ms = ({ at }: Moved) => Date.parse(`${at.slice(0, 23)}Z`);
  for (const own of Map.groupBy(
    legs,
    ({ item, number, record }) =>
      `${heldNumberKey(item, number ?? '')} ${keyOf(record!)}`,
  ).values()) {
    const stands: Moved[] = [];
    for (const leg of own) {
      const last = stands.at(-1);
      if (last && last.effect !== leg.effect && ms(leg) - ms(last) <= 1) {
        gone.add(stands.pop()!);
        gone.add(leg);
      } else stands.push(leg);
    }
  }
  return gone.size ? moves.filter((move) => !gone.has(move)) : moves;
}

/** Where a movement leads, seen from the goods it moved. `finished`: the record
 * it was taken for has finished something, or the one it came in for took goods. */
function happenedTo(
  move: Moved,
  way: Way,
  party: Found | null,
  finished: boolean,
): Happened | null {
  const out = wentOut(move);
  // A booked unit went out with somebody, or came back from there.
  if (move.effect === 'out' || move.effect === 'back')
    return way !== 'forward' || out !== (move.effect === 'out')
      ? null
      : out
        ? 'handed'
        : 'came_back';
  // Only the place changed.
  if (move.role === 'transfer') return null;
  const isBack = move.role === outbound || move.role === 'return';
  if (way === 'forward') {
    if (!out) return isBack ? 'came_back' : null;
    // Somebody had it. What was only counted wrong was with nobody.
    if (move.quantity === 0n)
      return party || move.record || move.toOwn ? 'all_back' : null;
    if (move.toOwn) return 'to_own';
    if (move.role === BACK_TO_SUPPLIER || move.effect === 'receive')
      return 'returned';
    if (move.record) return party && !finished ? 'for_partner' : 'taken';
    return party && move.role === outbound ? 'went' : 'left';
  }
  if (out || isBack) return null;
  if (move.made) return 'made_on';
  return party && !finished ? 'came' : 'entered';
}
const wentOut = ({ quantity, back }: Moved) => quantity - back < 0n;
const takenFor = (move: Moved) => move.effect === 'issue' && wentOut(move);
const cameFor = (move: Moved) =>
  move.effect === 'receive' && move.quantity > 0n;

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
  const budget = { moves: MOST_MOVES };
  const everything = new Map(asked.map((one) => [goodsKey(one), one]));
  if (reader)
    for (const way of ways) {
      const forward = way === 'forward';
      // A number is opened once: what was made of itself ends there.
      const opened = new Set(asked.map(goodsKey));
      const records = new Set<string>();
      /** Records that finished something, or for which goods were taken. */
      const finished = new Set<string>();
      let front: Goods = asked;
      for (let step = 1; front.length; step += 1) {
        if (step > TRACE_STEPS || steps.length > TRACE_ROWS) {
          cut = true;
          break;
        }
        // Whether it is a row does not rest on who the partner is, but for one
        // that all came back; that one is counted as a row.
        const { moves, more } = await reader.ofGoods(company, front, {
          rows: TRACE_ROWS - steps.length,
          counts: (move) =>
            move.quantity === 0n || happenedTo(move, way, null, false) !== null,
          budget,
        });
        if (more) cut = true;
        // The records these goods went into, or came in for.
        const through = new Map<string, Found>();
        /** From when on, or until when, a record had to do with them. */
        const since = new Map<string, { at: string; made: boolean }>();
        for (const move of moves) {
          // What all came back went into nothing.
          if (
            !move.record ||
            move.quantity === 0n ||
            !(forward ? takenFor(move) : cameFor(move))
          )
            continue;
          const key = keyOf(move.record);
          through.set(key, move.record);
          const known = since.get(key);
          since.set(key, {
            at:
              known && (forward ? known.at < move.at : known.at > move.at)
                ? known.at
                : move.at,
            made: move.made || known?.made === true,
          });
        }
        const found = await reader.ofRecords(
          company,
          // What a record has to tell is told once.
          [...through].flatMap(([key, one]) => (records.has(key) ? [] : [one])),
          forward ? 'receive' : 'issue',
          {
            rows: TRACE_ROWS - steps.length,
            counts: forward ? cameFor : takenFor,
            budget,
          },
        );
        if (found.more) cut = true;
        const all = found.moves.filter(forward ? cameFor : takenFor);
        for (const { made, record } of all)
          // On the way back: goods were taken for it, so what came in for it was
          // made there, or nobody knows; its partner did not deliver it.
          if ((made || !forward) && record) finished.add(keyOf(record));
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
        const next = new Map<string, TracedGoods>();
        for (const move of all) {
          const key = keyOf(move.record!);
          const { at, made } = since.get(key)!;
          const sure = forward ? move.made : made;
          steps.push({
            way,
            step: step + 1,
            happened: forward
              ? !sure
                ? 'also_came'
                : move.at < at
                  ? 'made_before'
                  : 'made'
              : move.quantity === 0n
                ? 'part_back'
                : !sure
                  ? 'part_maybe'
                  : move.at > at
                    ? 'part_after'
                    : 'part',
            move,
            party: null,
          });
          if (move.number === null) continue;
          const goods = { itemId: move.item, number: move.number };
          everything.set(goodsKey(goods), goods);
          // It is not recorded whether they have to do with each other; or all
          // of it was put back, and it is not in it.
          if (!sure || move.quantity === 0n) continue;
          if (!opened.has(goodsKey(goods))) next.set(goodsKey(goods), goods);
          opened.add(goodsKey(goods));
        }
        for (const key of through.keys()) records.add(key);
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
/** Whether a way ends with it: it has no number, or nobody recorded more. */
export const endsThere = ({ happened, move }: TracedStep): boolean =>
  !isAllBack(happened) &&
  (move.number === null ||
    happened === 'also_came' ||
    happened === 'part_maybe');
/** Somebody had it and nobody has it now: told, and followed no further. */
export const isAllBack = (happened: Happened): boolean =>
  happened === 'all_back' || happened === 'part_back';
/** How many rows tell of goods that came back, all of them or some. */
export function cameBackSaid(steps: readonly TracedStep[]): readonly string[] {
  const whole = steps.filter(({ happened }) => isAllBack(happened)).length;
  const some = steps.filter(
    ({ happened, move }) => !isAllBack(happened) && move.back !== 0n,
  ).length;
  const of = (count: number) =>
    `${String(count)} ${count === 1 ? 'row' : 'rows'}`;
  const told = [
    ...(whole ? [`Of ${of(whole)} all goods came back`] : []),
    ...(some
      ? [`${whole ? 'of' : 'Of'} ${of(some)} a part of them came back`]
      : []),
  ].join(', ');
  return told
    ? [
        `${told}. Whoever had them is named all the same; “Came back” says how much, and on which day last.`,
      ]
    : [];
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
    const amount = exactQuantity(quantity);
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

/** Every number in a trace, each once and in one order: the one asked for, and
 * all that was found of it. */
export const goodsIn = ({ asked, steps }: Trace): readonly TracedGoods[] =>
  [
    ...new Map(
      [
        ...asked,
        ...steps.flatMap(({ happened, move }) =>
          // What was put back whole is not in what was made.
          move.number === null || happened === 'part_back'
            ? []
            : [{ itemId: move.item, number: move.number }],
        ),
      ].map((one) => [goodsKey(one), one]),
    ).values(),
  ].toSorted((a, b) => (goodsKey(a) < goodsKey(b) ? -1 : 1));

/** The row of a list, and back: which way, from which movement of the goods
 * that were asked for, and which movement it tells of. */
const rowIdOf = (way: Way, step: number, happened: Happened, id: string) =>
  // Rows of one step stand in the order of their IDs: who has nothing of it any
  // more stands after those who have.
  [way, String(step), `${isAllBack(happened) ? 'z_' : ''}${happened}`, id].join(
    '~',
  );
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
  const tracking = movement && ownColumn(movement, 'tracking_number');
  if (!movement?.legalEntity || !tracking) return null;
  const { rows } = await client.query<{ item: string; number: string | null }>(
    `SELECT m.${q(columnOf(movement, 'item_id'))}::text AS item,m.${q(tracking)} AS number
       FROM ${recordTable(movement)} m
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
  const tracking = columnOf(movement, 'tracking_number');
  const { rows } = await client.query<{
    item: string;
    number: string;
    id: string;
  }>(
    `SELECT DISTINCT ON (1,2) m.${q(columnOf(movement, 'item_id'))}::text AS item,
            m.${q(tracking)} AS number,m.record_id::text AS id
       FROM ${recordTable(movement)} m
      WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
        AND m.environment_id=north_star_internal.trusted_environment_id()
        AND m.${q(movement.legalEntity!.column)}=$1::uuid AND m.archived_at IS NULL
        AND (m.${q(columnOf(movement, 'item_id'))}::uuid,m.${q(tracking)})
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
  const names = await namesOf(
    pool,
    queryGateway,
    view,
    company,
    storage,
    found.each,
  );
  const rows = found.each.flatMap((trace) => {
    const [start] = trace.asked;
    const root = found.first.get(goodsKey(start!))!;
    const goodsValues = (item: string, lot: string | null) => {
      const key = lot === null ? null : heldNumberKey(item, lot);
      return {
        [C.asked]: `${names.label(names.item(start!.itemId))!}, ${start!.number}`,
        [C.item]: names.of(names.item(item)),
        [C.title]: names.label(names.item(item)),
        [C.number]: lot,
        [C.followed]: lot === null ? 'no' : 'yes',
        [C.unit]: found.units.get(item) ?? '',
        [C.there]: key === null ? null : exactText(trace.there.get(key) ?? 0n),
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
          [C.back]: null,
          [C.backOn]: null,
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
          // What went out, also where some of it came back since.
          [C.quantity]: exactText(
            wentOut(move) ? move.back - move.quantity : move.quantity,
          ),
          [C.back]: move.back === 0n ? null : exactText(move.back),
          [C.backOn]: move.backOn,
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
    (sum, trace) => sum + trace.steps.filter(endsThere).length,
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
      ...(found.each.length > 1
        ? [
            `This number is on ${String(found.each.length)} items. Each is followed by itself, and “Followed from” says which one a row belongs to.`,
          ]
        : []),
      ...(cut
        ? [
            `This is not all: at most ${String(TRACE_STEPS)} steps, ${String(TRACE_ROWS)} rows and ${String(MOST_MOVES)} movements are followed. It cannot be held as the whole. Follow one of the numbers in it from there.`,
          ]
        : []),
      ...cameBackSaid(found.each.flatMap(({ steps }) => steps)),
      ...many(
        ends,
        'way ends without being followed further: the goods have no number, or it is not recorded whether they were made there.',
        'ways end without being followed further: the goods have no number, or it is not recorded whether they were made there.',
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
    STOCK_PART.thing.is(entityId),
  );
  const ids = new Set(
    traces.flatMap(({ asked, steps }) => [
      ...asked.map(({ itemId }) => itemId),
      ...steps.map(({ move }) => move.item),
    ]),
  );
  if (!item || !ids.size) return new Map();
  const { rows } = await client.query<{ id: string; unit: string }>(
    `SELECT record_id::text AS id,${q(columnOf(item, 'base_unit'))}::text AS unit
       FROM ${recordTable(item)}
      WHERE tenant_id=north_star_internal.trusted_tenant_id()
        AND environment_id=north_star_internal.trusted_environment_id()
        AND record_id=ANY($1::uuid[])`,
    [[...ids]],
  );
  return new Map(rows.map(({ id, unit }) => [id, unit]));
}

/** What the papers, records and partners of some steps are called, each read as
 * the person who asks. */
export async function namesOfSteps(
  pool: EnginePrepareAsk['pool'],
  storage: StorageTargetPayloadV1,
  queryGateway: EnginePrepareAsk['queryGateway'],
  view: EnginePrepareAsk['view'],
  company: string,
  steps: readonly TracedStep[],
  besides: readonly Found[] = [],
): Promise<(one: Found) => string> {
  const wanted = Map.groupBy(
    [
      ...besides,
      ...steps.flatMap(({ move, party }) =>
        [move.paper, move.record, party].flatMap((one) => one ?? []),
      ),
    ],
    ({ entityId }) => entityId,
  );
  const labels = new Map<string, string>();
  await Promise.all(
    [...wanted].map(async ([entityId, records]) => {
      const ids = [...new Set(records.map(({ recordId }) => recordId))];
      const read = await readManyRecordLabels(
        pool,
        queryGateway,
        view,
        storage,
        entityId,
        ids,
        company,
      );
      for (const id of ids)
        labels.set(`${entityId} ${id}`, read.get(id) ?? UNOPENABLE_RECORD);
    }),
  );
  return (one) => labels.get(keyOf(one)) ?? UNOPENABLE_RECORD;
}

/** The same for the rows of a list, with the items. */
async function namesOf(
  pool: EnginePrepareAsk['pool'],
  queryGateway: EnginePrepareAsk['queryGateway'],
  view: EnginePrepareAsk['view'],
  company: string,
  storage: StorageTargetPayloadV1,
  traces: readonly Trace[],
) {
  const itemType = storage.entities.find(({ entityId }) =>
    STOCK_PART.thing.is(entityId),
  )!.entityId;
  const item = (recordId: string): Found => ({ entityId: itemType, recordId });
  const steps = traces.flatMap((trace) => trace.steps);
  const items = [
    ...traces.flatMap(({ asked }) => asked.map(({ itemId }) => item(itemId))),
    ...steps.map(({ move }) => item(move.item)),
  ];
  const labels = await namesOfSteps(
    pool,
    storage,
    queryGateway,
    view,
    company,
    steps,
    items,
  );
  const label = (one: Found | null) => one && labels(one);
  const named = new Map(
    [
      ...items,
      ...steps.flatMap(({ move, party }) =>
        [move.paper, move.record, party].flatMap((one) => one ?? []),
      ),
    ].map((one) => [keyOf(one), one]),
  );
  return {
    item,
    label,
    /** The record itself, only for who may open it. */
    of: (one: Found | null) =>
      one && label(one) !== UNOPENABLE_RECORD ? keyOf(one) : null,
    hidden: () =>
      [...named.values()].filter((one) => labels(one) === UNOPENABLE_RECORD)
        .length,
  };
}
