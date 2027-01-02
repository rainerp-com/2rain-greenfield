/**
 * WAITING-STOCK-1: stock that becomes free is held for the lines that wait for
 * it, the longest wait first, in the transaction that frees it.
 *
 * A line waits when its record stands where the owner said that its lines wait
 * (`lineStockWaitingAt`: where a move holds, and from the step that is named),
 * never by itself in a first step: a quote takes no stock. And when it still
 * needs, of an item kept in stock, more than is held for it and on order for it. That is what every page counts
 * (`supplyFacts`); nothing here has a rule of its own. It waits since it was
 * made: that is read from its change document, which nobody types.
 *
 * The hold is the supplied reservation row, written by the one writer of holds
 * (`insertHold`). The caller has the stock keys of what came free. The records
 * are locked here or by the caller, in ID order and before the item rows, and
 * what each line needs is read again under those locks. A line that began to
 * wait in between is served by the next arrival.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  comingOn,
  stillNeeded,
} from '../../canonical-model/src/ordered-for.js';
import {
  lineStockBindings,
  lineStockWaitingAt,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
import { LineStockStorage } from './line-stock-guard.js';
import {
  ARRIVED,
  declinePending,
  freeAt,
  freeAtAll,
  GIVEN,
  givenFrom,
  holdColumns,
  holdWriteColumns,
  insertHold,
  LET_GO,
  lineStockHoldIdentityKey,
  linesWait,
  lockWaitingHosts,
  readLines,
  recordStateField,
  type FreedStock,
  type HoldHost,
  type LetGoStock,
  type LineStockHoldRelief,
  type LineStockHoldReliefRow,
  type LineStockHoldReliefWrite,
  type Scope,
} from './line-stock-hold.js';
import { asTrustedRuntimeLogin } from './module-runtime-interpreter.js';
import {
  orderedForBounds,
  supplyFacts,
  type OrderedForBound,
  type ReleaseDesign,
  type SupplyFact,
} from './ordered-for-facts.js';

type Row = Record<string, unknown>;

/** Where stock becomes free. */
export interface FreeingAt {
  readonly client: PoolClient;
  readonly target: StorageTargetPayloadV1;
  readonly view: ReleaseDesign;
  readonly scope: Scope;
  readonly company: string;
}
interface WaitingLine {
  readonly bound: OrderedForBound;
  readonly fact: SupplyFact;
  readonly shelf: string;
  readonly needs: bigint;
  /** Since when, to the microsecond; as text it sorts as it is. */
  readonly since: string;
}

/** What came free at each place, summed; nothing where there is nothing. */
function shelvesOf(freed: readonly FreedStock[]) {
  const shelves = new Map<string, FreedStock>();
  for (const { item, location, quantity } of freed) {
    const key = lineStockHoldIdentityKey(item, location);
    const before = shelves.get(key)?.quantity ?? 0n;
    shelves.set(key, { item, location, quantity: before + quantity });
  }
  for (const [key, { quantity }] of shelves)
    if (quantity <= 0n) shelves.delete(key);
  return shelves;
}

/**
 * The places where units of an item are kept for booking. A booked unit may be
 * recorded before its goods are here, so what comes there is given to nobody.
 */
async function placesOfUnits(
  { client, target, view, company }: FreeingAt,
  shelves: readonly FreedStock[],
): Promise<ReadonlySet<string>> {
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
  const storage = new LineStockStorage(target);
  const found = new Set<string>();
  const asked = new Set<string>();
  for (const { documentPosting, lifecycle } of operations ?? []) {
    const block = documentPosting as
      | {
          effect?: string;
          header: { entity: string };
          roles: { item: string; location: string };
        }
      | undefined;
    if (lifecycle !== 'active' || block?.effect !== 'transfer') continue;
    const { item, location } = block.roles;
    const key = `${block.header.entity} ${item} ${location}`;
    if (asked.has(key)) continue;
    asked.add(key);
    const unit = storage.entity(block.header.entity);
    const { rows } = await client.query<{ item: string; location: string }>(
      `SELECT DISTINCT u.${storage.relation(unit, item)}::text AS item,
              u.${storage.relation(unit, location)}::text AS location
         FROM ${storage.table(unit)} u
        WHERE u.${storage.company(unit)} = $1::uuid
          AND u.${storage.archived(unit)} IS NULL
          AND u.${storage.relation(unit, item)} = ANY($2::uuid[])
          AND u.${storage.relation(unit, location)} = ANY($3::uuid[])`,
      [company, shelves.map((s) => s.item), shelves.map((s) => s.location)],
    );
    for (const row of rows)
      found.add(lineStockHoldIdentityKey(row.item, row.location));
  }
  return found;
}

/** Since when each line stands: its item is chosen when it is made. */
export async function waitingSince(
  { client, scope }: Pick<FreeingAt, 'client' | 'scope'>,
  binding: LineStockBinding,
  facts: readonly { readonly id: string; readonly hostId: string }[],
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await asTrustedRuntimeLogin(client, () =>
    client.query<{ line: string; since: string }>(
      // A line made together with its record has no document of its own.
      `SELECT w.line, to_char(coalesce(own.made, host.made, clock_timestamp())
                AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS since
         FROM unnest($3::text[], $4::text[]) AS w(line, host)
         LEFT JOIN LATERAL (
           SELECT min(d.recorded_at) AS made
             FROM platform.trust_business_change_documents d
            WHERE d.tenant_id = $1 AND d.environment_id = $2
              AND d.record_type = $5 AND d.record_id = w.line) own ON true
         LEFT JOIN LATERAL (
           SELECT min(d.recorded_at) AS made
             FROM platform.trust_business_change_documents d
            WHERE d.tenant_id = $1 AND d.environment_id = $2
              AND d.record_type = $6 AND d.record_id = w.host) host ON true`,
      [
        scope.tenantId,
        scope.environmentId,
        facts.map((fact) => fact.id),
        facts.map((fact) => fact.hostId),
        binding.host.lineEntity,
        binding.host.entity,
      ],
    ),
  );
  return new Map(rows.map(({ line, since }) => [line, since]));
}

/** Of these lines, those a hold of which a person let go once. */
async function letGoByHand(
  { client, target, scope, company }: FreeingAt,
  facts: readonly SupplyFact[],
): Promise<ReadonlySet<string>> {
  const cols = holdColumns(target)!;
  const { rows } = await client.query<{ line: string }>(
    `SELECT DISTINCT ${cols.line} AS line FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.line} = ANY($4::text[]) ${cols.own}
        AND ${cols.state} = $5 AND ${cols.reason} = $6`,
    [
      scope.tenantId,
      scope.environmentId,
      company,
      facts.map((fact) => fact.id),
      cols.released,
      LET_GO,
    ],
  );
  return new Set(rows.map(({ line }) => line));
}

/** The lines that wait at these places, the longest wait first. */
async function waitingLines(
  at: FreeingAt,
  freed: ReadonlyMap<string, FreedStock>,
  /** Who let it go; absent when it came in. */
  by?: LetGoStock['by'],
): Promise<WaitingLine[]> {
  const { client, target, view, scope, company } = at;
  const catalog = view.projections.operation.payload;
  if (!freed.size || !linesWait(catalog)) return [];
  const units = await placesOfUnits(at, [...freed.values()]);
  const shelves = [...freed].flatMap(([key, shelf]) =>
    units.has(key) ? [] : [shelf],
  );
  const cols = holdColumns(target);
  if (!cols || !shelves.length) return [];
  const storage = new LineStockStorage(target);
  const bounds = orderedForBounds(view, target);
  const found: WaitingLine[] = [];
  for (const bound of bounds) {
    const { host: h } = bound.binding;
    const state = recordStateField(catalog, bound.binding);
    const steps = lineStockWaitingAt(bound.binding);
    if (state === undefined || !steps.length) continue;
    const line = storage.entity(h.lineEntity);
    const host = storage.entity(h.entity);
    const place =
      h.location.on === 'line'
        ? `l.${storage.relation(line, h.location.relation)}`
        : `h.${storage.relation(host, h.location.relation)}`;
    const { rows } = await client.query<{ id: string }>(
      `SELECT l.${storage.id(line)}::text AS id
         FROM ${storage.table(line)} l
         JOIN ${storage.table(host)} h
           ON h.${storage.id(host)} = l.${storage.relation(line, h.lines)}
          AND h.${storage.company(host)} = l.${storage.company(line)}
        WHERE l.${storage.company(line)} = $1::uuid
          AND (l.${storage.relation(line, h.item)}, ${place}) IN (
            SELECT * FROM unnest($2::uuid[], $3::uuid[]))
          AND l.${storage.archived(line)} IS NULL
          AND h.${storage.archived(host)} IS NULL
          AND h.${storage.column(host, state)}::text = ANY($4::text[])
          AND l.${storage.id(line)}::text IS DISTINCT FROM $5
          AND h.${storage.id(host)}::text IS DISTINCT FROM $6`,
      [
        company,
        shelves.map((shelf) => shelf.item),
        shelves.map((shelf) => shelf.location),
        steps,
        by?.lineId ?? null,
        by?.recordId ?? null,
      ],
    );
    if (!rows.length) continue;
    const facts = await supplyFacts(
      client,
      target,
      catalog,
      bound,
      bounds,
      scope,
      company,
      { lineIds: rows.map(({ id }) => id) },
      true,
    );
    let short = facts.flatMap((fact) => {
      const coming = fact.orders.reduce(
        (sum, order) => (order.status === 'open' ? sum + comingOn(order) : sum),
        0n,
      );
      // The two readings count in units of their own; the decimal is one.
      const needs = fulfillmentQuantity(
        unitsDecimal(stillNeeded(fact) - coming),
      );
      // DROP-SHIP-1: a line the supplier delivers takes nothing off a shelf.
      return needs > 0n &&
        fact.stocked &&
        !fact.direct &&
        !fact.followed &&
        fact.baseUnit !== null &&
        (fact.unit === null || fact.unit === fact.baseUnit)
        ? [{ fact, needs }]
        : [];
    });
    // What a person took from a line, another let-go does not bring back: two
    // waiting lines would pass it to and fro and it could never lie free. The
    // next arrival serves the line again.
    if (by && short.length) {
      const refused = await letGoByHand(
        at,
        short.map(({ fact }) => fact),
      );
      short = short.filter(
        ({ fact }) => fact.held !== '0' || !refused.has(fact.id),
      );
    }
    if (!short.length) continue;
    const since = await waitingSince(
      at,
      bound.binding,
      short.map(({ fact }) => fact),
    );
    for (const { fact, needs } of short)
      found.push({
        bound,
        fact,
        shelf: lineStockHoldIdentityKey(fact.item!, fact.location!),
        needs,
        since: since.get(fact.id)!,
      });
  }
  const order = (one: WaitingLine) => [one.since, one.fact.hostId];
  return found.sort((a, b) => {
    const [x, y] = [order(a), order(b)];
    const k = x[0] === y[0] ? 1 : 0;
    return x[k]! < y[k]!
      ? -1
      : x[k]! > y[k]!
        ? 1
        : Number(a.fact.number) - Number(b.fact.number);
  });
}

/**
 * The records to lock for what is about to become free: as many of the oldest
 * lines as could use all of it. Read before the locks, so it only chooses.
 */
export async function waitingHosts(
  at: FreeingAt,
  freed: readonly FreedStock[],
  by?: LetGoStock['by'],
): Promise<HoldHost[]> {
  const shelves = shelvesOf(freed);
  const left = new Map([...shelves].map(([key, s]) => [key, s.quantity]));
  const hosts = new Map<string, HoldHost>();
  for (const { bound, fact, shelf, needs } of await waitingLines(
    at,
    shelves,
    by,
  )) {
    const rest = left.get(shelf)!;
    if (rest <= 0n) continue;
    left.set(shelf, rest - needs);
    hosts.set(fact.hostId, {
      entityId: bound.binding.host.entity,
      recordId: fact.hostId,
    });
  }
  return [...hosts.values()];
}

/** One waiting line, and how much of what comes in it would get. */
export interface ServedLine {
  readonly hostEntityId: string;
  readonly hostId: string;
  readonly lineNumber: string;
  readonly quantity: string;
  readonly unit: string;
}

/** What `holdForWaiting` would hold of goods that are not posted yet, for a
 * review: no lock, so the posting works it out again. */
export async function wouldServe(
  at: FreeingAt,
  coming: readonly FreedStock[],
): Promise<ServedLine[]> {
  const { client, target, scope, company } = at;
  const cols = holdColumns(target);
  const shelves = shelvesOf(coming);
  if (!cols || !shelves.size) return [];
  const left = new Map<string, bigint>();
  const standing = await freeAtAll(client, cols, scope, company, [
    ...shelves.values(),
  ]);
  for (const [key, { quantity }] of shelves) {
    const free = standing.get(key)!;
    left.set(key, free < 0n ? quantity + free : quantity);
  }
  const served: ServedLine[] = [];
  for (const { bound, fact, shelf, needs } of await waitingLines(at, shelves)) {
    const rest = left.get(shelf)!;
    if (
      rest <= 0n ||
      (await declinePending(client, cols, scope, company, fact.hostId))
    )
      continue;
    const quantity = needs < rest ? needs : rest;
    left.set(shelf, rest - quantity);
    served.push({
      hostEntityId: bound.binding.host.entity,
      hostId: fact.hostId,
      lineNumber: fact.number,
      quantity: fulfillmentDecimal(quantity),
      unit: fact.baseUnit!,
    });
  }
  return served;
}

/** One line's new hold, as the posting kernel reads it back. */
export interface GivenHold {
  readonly relief: LineStockHoldRelief;
  readonly written: readonly LineStockHoldReliefWrite[];
}

/**
 * Holds what became free for the lines that wait, under the stock keys and the
 * locks of `locked`: each line up to what it still needs, never more in all
 * than became free, and never more than is free after every reservation.
 */
export async function holdForWaiting(
  at: FreeingAt,
  freed: readonly FreedStock[],
  locked: ReadonlySet<string>,
  /** The arrival it came with; null where a hold was let go. */
  arrivalId: string | null,
  by?: LetGoStock['by'],
): Promise<GivenHold[]> {
  const { client, target, scope, company } = at;
  const cols = holdWriteColumns(target, at.view.projections.operation.payload);
  const shelves = shelvesOf(freed);
  if (!cols || !locked.size || !shelves.size) return [];
  const left = new Map([...shelves].map(([key, s]) => [key, s.quantity]));
  const given: GivenHold[] = [];
  const declined = new Map<string, boolean>();
  for (const { bound, fact, shelf, needs } of await waitingLines(
    at,
    shelves,
    by,
  )) {
    const { hostId } = fact;
    const rest = left.get(shelf)!;
    if (rest <= 0n || !locked.has(hostId)) continue;
    // Its approved move holds for it again, all or nothing.
    if (!declined.has(hostId))
      declined.set(
        hostId,
        await declinePending(client, cols, scope, company, hostId),
      );
    if (declined.get(hostId)) continue;
    const [item, location] = [fact.item!, fact.location!];
    const free = await freeAt(client, cols, scope, company, item, location);
    const quantity = [needs, rest, free].reduce((a, b) => (b < a ? b : a));
    if (quantity <= 0n) continue;
    left.set(shelf, rest - quantity);
    const { label } = await readLines(
      client,
      target,
      new LineStockStorage(target),
      bound.binding,
      hostId,
      company,
    );
    const unit = fact.baseUnit!;
    const { id, number } = await insertHold(
      client,
      cols,
      scope,
      company,
      hostId,
      {
        label,
        lineNumber: fact.number,
        line: fact.id,
        item,
        location,
        unit,
        quantity,
        reason: ARRIVED,
        from: givenFrom(arrivalId),
      },
    );
    given.push({
      relief: {
        cols,
        scope,
        company,
        hostId,
        label,
        slipName: '',
        rows: [
          {
            holdId: '',
            line: fact.id,
            lineNumber: fact.number,
            item,
            location,
            unit,
            quantity: 0n,
            relief: quantity,
          },
        ],
      },
      written: [
        {
          reservationId: id,
          number,
          state: cols.active,
          quantity: fulfillmentDecimal(quantity),
          remaining: fulfillmentDecimal(quantity),
          unit,
          heldForRecord: hostId,
          heldForLine: fact.id,
          item,
          location,
          reason: ARRIVED,
        },
      ],
    });
  }
  return given;
}

/** What was let go is held for the next in line, in the same transaction. */
export async function passOn(
  at: Omit<FreeingAt, 'company'>,
  letGo: LetGoStock,
  /** The hold a person let go; its page then says who has it. */
  holdId: string | null = null,
): Promise<void> {
  if (!letGo.freed.length) return;
  const here = { ...at, company: letGo.company };
  const waiting = await waitingHosts(here, letGo.freed, letGo.by);
  if (!waiting.length) return;
  const locked = await lockWaitingHosts(
    at.client,
    at.target,
    letGo.company,
    waiting,
  );
  await holdForWaiting(here, letGo.freed, locked, holdId, letGo.by);
}

/** What is left of an arrival once its own orders' lines have theirs. */
export function leftForWaiting(
  arrived: readonly FreedStock[],
  written: readonly LineStockHoldReliefWrite[],
): FreedStock[] {
  const left = shelvesOf(arrived);
  for (const { item, location, quantity } of written) {
    if (item === undefined || location === undefined) continue;
    const key = lineStockHoldIdentityKey(item, location);
    const shelf = left.get(key);
    if (shelf)
      left.set(key, {
        ...shelf,
        quantity: shelf.quantity - fulfillmentQuantity(quantity),
      });
  }
  return [...left.values()];
}

/** Holds of free stock that give way, one plan for each record. */
interface GivenHoldRow {
  readonly hostEntityId: string;
  readonly hostId: string;
  readonly binding: LineStockBinding;
  readonly id: string;
  readonly line: string;
  readonly unit: string;
  readonly reason: string | null;
  readonly shelf: string;
  readonly item: string;
  readonly location: string;
  readonly quantity: bigint;
  readonly since: string;
}
interface CatalogAt {
  readonly client: PoolClient;
  readonly target: StorageTargetPayloadV1;
  readonly catalog: unknown;
  readonly scope: Scope;
  readonly company: string;
}

/** What gives way, for the review; and all the posting writes, once a hold. */
interface GivingWay {
  readonly giving: readonly LineStockHoldRelief[];
  readonly reliefs: readonly LineStockHoldRelief[];
}

/** Whether this release can have such holds. Not whether lines wait now: a
 * company may have taken its choice back, and what was given still gives way. */
export const mayGiveWay = (catalog: unknown): boolean =>
  lineStockBindings(catalog).some(({ binding }) => binding.host.orderedOn);

/** The live holds of free stock at these places, the youngest line first. */
async function givenHolds(
  { client, target, catalog, scope, company }: CatalogAt,
  shelves: readonly FreedStock[],
): Promise<GivenHoldRow[]> {
  const cols = holdColumns(target);
  if (!cols || !shelves.length) return [];
  if (!mayGiveWay(catalog)) return [];
  const { rows } = await client.query<{
    id: string;
    host: string;
    line: string;
    item: string;
    location: string;
    unit: string;
    quantity: string;
    reason: string | null;
    number: string;
  }>(
    `SELECT record_id::text AS id, ${cols.record} AS host, ${cols.line} AS line,
            ${cols.item} AS item, ${cols.location} AS location,
            ${cols.unit} AS unit, ${cols.reason} AS reason,
            ${cols.number} AS number, trim_scale(${cols.quantity})::text AS quantity
       FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND (${cols.item}, ${cols.location}) IN (
          SELECT * FROM unnest($4::text[], $5::text[]))
        AND ${cols.line} IS NOT NULL ${cols.own}
        AND ${cols.state} = $6 AND archived_at IS NULL`,
    [
      scope.tenantId,
      scope.environmentId,
      company,
      shelves.map((shelf) => shelf.item),
      shelves.map((shelf) => shelf.location),
      cols.active,
    ],
  );
  const given = rows.filter(({ number }) => GIVEN.test(number));
  const found: GivenHoldRow[] = [];
  const storage = new LineStockStorage(target);
  for (const { binding } of lineStockBindings(catalog)) {
    if (!given.length || !binding.host.orderedOn) continue;
    const line = storage.entity(binding.host.lineEntity);
    const { rows: own } = await client.query<{ id: string }>(
      `SELECT ${storage.id(line)}::text AS id FROM ${storage.table(line)}
        WHERE ${storage.id(line)}::text = ANY($1::text[])
          AND ${storage.company(line)} = $2::uuid`,
      [given.map((hold) => hold.line), company],
    );
    const ids = new Set(own.map(({ id }) => id));
    const mine = given.filter((hold) => ids.has(hold.line));
    if (!mine.length) continue;
    const since = await waitingSince(
      { client, scope },
      binding,
      mine.map((hold) => ({ id: hold.line, hostId: hold.host })),
    );
    for (const hold of mine)
      found.push({
        hostEntityId: binding.host.entity,
        hostId: hold.host,
        binding,
        id: hold.id,
        line: hold.line,
        unit: hold.unit,
        reason: hold.reason,
        shelf: lineStockHoldIdentityKey(hold.item, hold.location),
        item: hold.item,
        location: hold.location,
        quantity: fulfillmentQuantity(hold.quantity),
        since: since.get(hold.line)!,
      });
  }
  return found.sort((a, b) =>
    a.since > b.since ? -1 : a.since < b.since ? 1 : a.id < b.id ? 1 : -1,
  );
}

/** The records that may have to give way when this much leaves. */
export async function givingHosts(
  at: CatalogAt,
  leaving: readonly FreedStock[],
): Promise<HoldHost[]> {
  const shelves = shelvesOf(leaving);
  if (!shelves.size) return [];
  const left = new Map([...shelves].map(([key, s]) => [key, s.quantity]));
  const hosts: HoldHost[] = [];
  for (const hold of await givenHolds(at, [...shelves.values()])) {
    const rest = left.get(hold.shelf) ?? 0n;
    if (rest <= 0n) continue;
    left.set(hold.shelf, rest - hold.quantity);
    hosts.push({ entityId: hold.hostEntityId, recordId: hold.hostId });
  }
  return hosts;
}

/**
 * WAITING-STOCK-1: goods that must leave go. What a return to the supplier or a
 * count takes beyond what is free, holds of free stock give up, the youngest
 * line first: nobody asked for them, and no good piece then lies free while a
 * line waits. What was bought for a line, what a move of a person holds and
 * what a sales order reserved stays as protected as ever: then the posting is
 * refused as before. Read under the stock keys.
 */
export async function planGivingWay(
  at: CatalogAt,
  leaving: readonly FreedStock[],
  /** Holds that leave with the goods they brought. */
  named: readonly LineStockHoldRelief[],
  ended: string,
  /** The records locked for it: no other is written. */
  locked: ReadonlySet<string>,
): Promise<GivingWay> {
  const { client, target, scope, company } = at;
  const cols = holdWriteColumns(target, at.catalog);
  const shelves = shelvesOf(leaving);
  if (!cols || !shelves.size) return { reliefs: named, giving: [] };
  const missing = new Map<string, bigint>();
  // What a hold gives beyond the goods that leave with it is one change of it.
  const used = new Map(
    named.flatMap(({ rows }) => rows.map((r) => [r.holdId, r.relief] as const)),
  );
  const more = new Map<string, bigint>();
  const free = await freeAtAll(client, cols, scope, company, [
    ...shelves.values(),
  ]);
  const leavesWith = new Map<string, bigint>();
  for (const r of named.flatMap(({ rows }) => rows)) {
    const key = lineStockHoldIdentityKey(r.item, r.location);
    leavesWith.set(key, (leavesWith.get(key) ?? 0n) + r.relief);
  }
  for (const [key, { quantity }] of shelves)
    missing.set(key, quantity - (leavesWith.get(key) ?? 0n) - free.get(key)!);
  const plans = new Map<
    string,
    LineStockHoldRelief & { rows: LineStockHoldReliefRow[] }
  >();
  const storage = new LineStockStorage(target);
  for (const hold of await givenHolds(at, [...shelves.values()])) {
    const rest = missing.get(hold.shelf) ?? 0n;
    const here = hold.quantity - (used.get(hold.id) ?? 0n);
    if (rest <= 0n || here <= 0n) continue;
    // Never an older record instead of one that is not locked: then nothing
    // more gives way here, and the posting is refused as before.
    if (!locked.has(hold.hostId)) {
      missing.delete(hold.shelf);
      continue;
    }
    const relief = rest < here ? rest : here;
    missing.set(hold.shelf, rest - relief);
    if (used.has(hold.id)) more.set(hold.id, relief);
    const { label, lines } = await readLines(
      client,
      target,
      storage,
      hold.binding,
      hold.hostId,
      company,
    );
    const plan = plans.get(hold.hostId) ?? {
      cols,
      scope,
      company,
      hostId: hold.hostId,
      label,
      slipName: '',
      ended,
      rows: [],
      hostEntityId: hold.hostEntityId,
    };
    plans.set(hold.hostId, plan);
    plan.rows.push({
      holdId: hold.id,
      line: hold.line,
      lineNumber: lines.find((l) => l.id === hold.line)?.number ?? '0',
      item: hold.item,
      location: hold.location,
      unit: hold.unit,
      quantity: hold.quantity,
      relief,
      reason: hold.reason,
      given: true,
    });
  }
  const giving = [...plans.values()];
  return {
    giving,
    reliefs: [
      ...named.map((relief) => ({
        ...relief,
        rows: relief.rows.map((r) => ({
          ...r,
          relief: r.relief + (more.get(r.holdId) ?? 0n),
        })),
      })),
      ...giving
        .map((plan) => ({
          ...plan,
          rows: plan.rows.filter(({ holdId }) => !more.has(holdId)),
        }))
        .filter(({ rows }) => rows.length),
    ],
  };
}

/** The holds one arrival or put-back made for lines that waited, for its page:
 * no lock, and the caller asks the person's rights before it tells them. */
export async function heldFromArrival(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  scope: Scope,
  company: string,
  arrival: { readonly entityId: string; readonly recordId: string },
): Promise<
  readonly {
    readonly line: string;
    readonly quantity: string;
    readonly unit: string;
    readonly ended: string | null;
  }[]
> {
  const cols = holdColumns(target);
  const { operations } = catalog as { readonly operations?: readonly Row[] };
  const brings = (operations ?? []).some(({ documentPosting }) => {
    const block = documentPosting as
      { effect?: string; header?: { entity?: string } } | undefined;
    return (
      ['receive', 'takeBack', 'return'].includes(String(block?.effect)) &&
      block?.header?.entity === arrival.entityId
    );
  });
  const letGo = arrival.entityId.endsWith(':entity.reservation');
  if (!cols || !(brings || letGo)) return [];
  const { rows } = await client.query<{
    line: string;
    quantity: string;
    unit: string;
    state: string;
    reason: string | null;
  }>(
    `SELECT ${cols.line} AS line, trim_scale(${cols.quantity})::text AS quantity,
            ${cols.unit} AS unit, ${cols.state} AS state, ${cols.reason} AS reason
       FROM ${cols.table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${cols.company} = $3
        AND ${cols.line} IS NOT NULL ${cols.own} AND archived_at IS NULL
        AND right(${cols.number}, length($4)) = $4
      ORDER BY ${cols.number}`,
    [scope.tenantId, scope.environmentId, company, givenFrom(arrival.recordId)],
  );
  return rows.map(({ state, reason, ...row }) => ({
    ...row,
    ended: cols.live.includes(state) ? null : (reason ?? 'Released'),
  }));
}
