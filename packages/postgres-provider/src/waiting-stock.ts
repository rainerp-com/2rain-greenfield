/**
 * WAITING-STOCK-1: stock that becomes free is held for the lines that wait for
 * it, the longest wait first, in the transaction that frees it.
 *
 * A line waits when its record stands where an arrival would be held for it
 * (`orderedOn.arrivalStates`) and it still needs, of an item kept in stock,
 * more than is held for it and on order for it. That is what every page counts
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
import { unitsDecimal } from '../../canonical-model/src/line-stock.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
import { LineStockStorage } from './line-stock-guard.js';
import {
  ARRIVED,
  declinePending,
  freeAt,
  givenFrom,
  holdColumns,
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
  type LineStockHoldReliefWrite,
  type Scope,
} from './line-stock-hold.js';
import { asTrustedRuntimeLogin } from './module-runtime-interpreter.js';
import {
  orderedForBounds,
  supplyFacts,
  type OrderedForBound,
  type SupplyFact,
} from './ordered-for-facts.js';

type Row = Record<string, unknown>;

/** Where stock becomes free. */
export interface FreeingAt {
  readonly client: PoolClient;
  readonly target: StorageTargetPayloadV1;
  readonly view: RequestRuntimeView;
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
    if (quantity <= 0n) continue;
    const key = lineStockHoldIdentityKey(item, location);
    const before = shelves.get(key)?.quantity ?? 0n;
    shelves.set(key, { item, location, quantity: before + quantity });
  }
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
async function waitingSince(
  { client, scope }: FreeingAt,
  { binding }: OrderedForBound,
  facts: readonly SupplyFact[],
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
    if (state === undefined) continue;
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
        bound.on.arrivalStates,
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
      return needs > 0n &&
        fact.stocked &&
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
      bound,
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
  const cols = holdColumns(target);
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
  await holdForWaiting(here, letGo.freed, locked, null, letGo.by);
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
  if (!cols || !brings) return [];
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
