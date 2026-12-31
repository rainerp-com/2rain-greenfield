/**
 * ASKED-SHORT-1: keeps what a press asked for and was not to be had, after the
 * press itself was undone. It is a help and no part of the press: it begins when
 * the refusal is already on its way, on a connection of its own, one ask at a
 * time, each for a short time only. Whatever goes wrong here is noted for whoever
 * runs the system and changes nothing for the person.
 *
 * It knows no engine: whichever refused has said what was short
 * (`packages/runtime/src/asked-short.ts`), and the design says of which types it
 * is kept, for whom an ask is and what it was worth.
 */
import type { Pool, PoolClient } from 'pg';

import { BOOKING_AVAILABILITY_BINDING } from '@north-star/canonical-model';

import {
  boundAskedShort,
  type BoundAskedShort,
} from '../../canonical-model/src/asked-short.js';
import {
  exactDecimal,
  exactUnits,
} from '../../canonical-model/src/buying-orders.js';
import { resolveTypedEntry } from '../../canonical-model/src/date-time-field.js';
import { lineStockBindings } from '../../canonical-model/src/line-stock.js';
import type {
  AskedShort,
  AskedShortGateway,
} from '../../runtime/src/asked-short.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { companyDays } from './condition-sql.js';
import { dueStorage } from './meter-readings.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { storageOf } from './release-payload.js';
import {
  outsideAnyRequest,
  withTrustedRequestTransaction,
} from './request-context.js';

/** How long one ask may take, and how many wait. More are dropped and noted: a
 * person who presses often is counted by the database, and nobody waits here. */
const ONE_ASK_MS = 2_000;
/** Of that, what stays for writing it down when the count of what was free is
 * slow: then it is kept without the number. */
const TO_WRITE_MS = 750;
/** The end for all of one ask, whatever it waits for, so the next one begins. */
const ONE_ASK_ENDS_MS = 3_000;
/** How long whoever closes waits for the asks that are still to be written. */
const CLOSE_MS = 10_000;
const MOST_WAITING = 50;
const DECIMAL = /^\d{1,18}(?:\.\d{1,18})?$/u;

export interface AskedShortKeeper extends AskedShortGateway {
  /** Once nothing waits any more: before the process ends, and for a test.
   * False: `within` this time some still waited. */
  settled(within?: number): Promise<boolean>;
}

/** What it answers, or null once this time is over. It is not stopped then: it
 * ends by its own end, and nobody waits for it. */
async function atMost<T>(ms: number, work: Promise<T>): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const over = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), Math.max(1, ms));
  });
  try {
    return await Promise.race([work, over]);
  } finally {
    clearTimeout(timer);
  }
}

type Column = ReturnType<typeof dueStorage>;

export function askedShortKeeper(
  pool: Pool,
  queryGateway: () => Pick<SemanticQueryGateway, 'invoke'>,
  note: (error: unknown) => void = (error) => {
    console.error('ASKED_SHORT_NOT_KEPT', {
      why: error instanceof Error ? error.message : 'unknown',
    });
  },
): AskedShortKeeper {
  let waiting = 0;
  let last: Promise<void> = Promise.resolve();
  return {
    keep(view, asks, pressedOn) {
      const chosen = boundAskedShort(view.projections.surface.payload);
      if (!chosen.length) return;
      for (const said of asks) {
        const meant = askedOn(view, chosen, said, pressedOn);
        if (!meant.length) continue;
        if (waiting >= MOST_WAITING) {
          note(new Error('too many wait'));
          continue;
        }
        waiting += 1;
        last = last.then(() =>
          atMost(
            ONE_ASK_ENDS_MS,
            outsideAnyRequest(() =>
              keepOne(pool, queryGateway(), view, meant),
            ).then(() => true),
          )
            .then((done) => {
              if (!done) note(new Error('it took too long'));
            })
            .catch(note)
            .finally(() => {
              waiting -= 1;
            }),
        );
      }
    },
    async settled(within = CLOSE_MS) {
      const end = performance.now() + within;
      for (let seen; seen !== last;) {
        seen = last;
        const waited = seen.then(() => true);
        if (!(await atMost(end - performance.now(), waited))) return false;
      }
      return true;
    },
  };
}

/** Goods that are taken from stock are asked for by the record whose lines take
 * them, and not by the paper on which they leave. */
type Asked = AskedShort & {
  /** The link of the paper to that record. */
  readonly by?: string;
  readonly pressedOn?: string;
};
function askedOn(
  view: RequestRuntimeView,
  chosen: readonly BoundAskedShort[],
  ask: AskedShort,
  pressedOn: string | undefined,
): readonly (readonly [Asked, BoundAskedShort])[] {
  const of = (entityId: string) =>
    chosen.find((one) => one.entityId === entityId);
  const own = of(ask.asking.entityId);
  if (own) return [[ask, own]];
  // The press was on the paper, or on the record itself where it makes the paper
  // and takes the goods at once: then the paper was undone with it.
  if (pressedOn === undefined) return [];
  return lineStockBindings(view.projections.operation.payload).flatMap(
    ({ binding }) => {
      const choice = of(binding.host.entity);
      return choice
        ? [
            [
              {
                ...ask,
                by: binding.slip.host,
                pressedOn,
              },
              choice,
            ] as const,
          ]
        : [];
    },
  );
}

async function keepOne(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  /** The records it may be of, by their types; at most one of them is there. */
  meant: readonly (readonly [Asked, BoundAskedShort])[],
): Promise<void> {
  const end = performance.now() + ONE_ASK_MS;
  const remaining = () => Math.max(1, Math.floor(end - performance.now()));
  const context = trustedContextForRequestRuntimeView(view);
  const storage = await storageOf(pool, view);
  const found = await withTrustedRequestTransaction(
    pool,
    context,
    (client) =>
      withModuleRuntimeRole(client, async () => {
        for (const [ask, choice] of meant) {
          const record = await readAsking(client, storage, choice, ask);
          if (record) return { ...record, ask, choice };
        }
        return null;
      }),
    remaining,
  );
  if (!found) return;
  const { ask, choice } = found;
  const { hours } = found;
  const short =
    ask.short ??
    (await atMost(
      remaining() - TO_WRITE_MS,
      missing(queries, view, found.company, ask, hours),
    ));
  await withTrustedRequestTransaction(
    pool,
    context,
    (client) =>
      client.query('SELECT platform.asked_short_keep($1,$2,$3)', [
        view.release.releaseId,
        found.company,
        JSON.stringify({
          askingType: choice.entityId,
          askingId: found.recordId,
          ...(ask.thing && {
            thingType: ask.thing.entityId,
            thingId: ask.thing.recordId,
          }),
          ...(ask.booking && { bookingId: ask.booking }),
          ...(ask.place && {
            placeType: ask.place.entityId,
            placeId: ask.place.recordId,
          }),
          ...(found.forWhom &&
            choice.forWhom && {
              forType: choice.forWhom.entityId,
              forId: found.forWhom,
            }),
          ...hours,
          ...(ask.asked && { asked: ask.asked }),
          ...(short && { short }),
          ...(ask.unit && { unit: ask.unit }),
          ...(found.worth && found.currency
            ? {
                worth: found.worth,
                currency: found.currency,
                // Of how many it is the amount: of the line, or of what is asked.
                ...(found.worthOf && { worthOf: found.worthOf }),
              }
            : {}),
        }),
      ]),
    remaining,
  );
}

/** Its company, for whom it is and what it says it is worth. Read as the engine
 * reads it and not as the person: what they may not see is kept, and told only to
 * who may see it. Null: the record is not there, or belongs to no company. */
async function readAsking(
  client: PoolClient,
  storage: Awaited<ReturnType<typeof storageOf>>,
  { entityId, above = [], forWhom, worth }: BoundAskedShort,
  ask: Asked,
) {
  const own = dueStorage(storage, entityId);
  const paper = storage.relations.find(
    ({ relationId }) => relationId === ask.by,
  )?.sourceEntityId;
  const slip = paper === undefined ? undefined : dueStorage(storage, paper);
  const joins: string[] = [];
  /** The record this link leads to, joined once. */
  const up = (links: readonly string[]): { alias: string; at: Column } => {
    let alias = 'r';
    let at = own;
    links.forEach((relationId, depth) => {
      const target = storage.relations.find(
        (one) => one.relationId === relationId,
      )!.targetEntityId;
      const next = dueStorage(storage, target);
      const name = `u${String(depth)}`;
      const join = `LEFT JOIN ${next.table} ${name} ON (${name}.tenant_id, ${name}.environment_id, ${name}.${next.id}) = (r.tenant_id, r.environment_id, ${alias}.${at.column(relationId)})`;
      if (!joins.includes(join)) joins.push(join);
      alias = name;
      at = next;
    });
    return { alias, at };
  };
  const customer = forWhom && up(above);
  /** The amount of a line says its currency on the line, or on the record. */
  const ownCurrency =
    worth?.line && !worth.currencyAbove && 'fieldId' in worth.currency;
  const currency =
    worth && 'fieldId' in worth.currency && !ownCurrency
      ? up(worth.currencyAbove && !worth.line ? [worth.currencyAbove] : [])
      : undefined;
  const values: unknown[] = [slip ? ask.pressedOn : ask.asking.recordId];
  const line =
    worth?.line && amountOfLines(storage, worth, `r.${own.id}`, ask, values);
  const { rows } = await client.query<{
    worth_of: string | null;
    record: string;
    company: string | null;
    for_whom: string | null;
    worth: string | null;
    currency: string | null;
  }>(
    `SELECT r.${own.id}::text AS record, r.legal_entity_id::text AS company,
            ${customer ? `${customer.alias}.${customer.at.column(forWhom.relationId)}::text` : 'NULL'} AS for_whom,
            ${!worth ? 'NULL' : worth.line ? (line ? 'w.amount::text' : 'NULL') : `r.${own.column(worth.fieldId)}::text`} AS worth,
            ${line ? 'w.quantity::text' : 'NULL'} AS worth_of,
            ${line && ownCurrency ? 'w.currency' : currency && 'fieldId' in worth!.currency ? `${currency.alias}.${currency.at.column(worth!.currency.fieldId)}::text` : 'NULL'} AS currency
       FROM ${own.table} r ${joins.join(' ')} ${line ?? ''}
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id() AND r.${own.id} = ${
          slip && ask.by
            ? `coalesce((SELECT s.${slip.column(ask.by)} FROM ${slip.table} s
                 WHERE (s.tenant_id, s.environment_id, s.${slip.id}) = (r.tenant_id, r.environment_id, $1::uuid)), $1::uuid)`
            : '$1::uuid'
        }`,
    values,
  );
  const [row] = rows;
  return row?.company
    ? {
        recordId: row.record,
        company: row.company,
        hours: await instantsOf(client, row.company, ask),
        forWhom: row.for_whom,
        worth: row.worth,
        worthOf: row.worth_of,
        currency:
          worth && 'code' in worth.currency
            ? worth.currency.code
            : (row.currency?.match(/[A-Z]{3}$/u)?.[0] ?? null),
      }
    : null;
}

/** The amount of the line that takes the thing, and of how many it is. Where the
 * engine did not say which line, all lines of the record with that thing at that
 * place together. One without an amount or a number: none is known. */
function amountOfLines(
  storage: Awaited<ReturnType<typeof storageOf>>,
  {
    fieldId,
    currency,
    currencyAbove,
    line,
  }: NonNullable<BoundAskedShort['worth']>,
  record: string,
  ask: Asked,
  values: unknown[],
): string | undefined {
  if (!line || !ask.thing) return undefined;
  if (ask.line && ask.line.entityId !== line.entityId) return undefined;
  const at = dueStorage(storage, line.entityId);
  const bind = (value: unknown) => `$${String(values.push(value))}::uuid`;
  const own =
    'fieldId' in currency && !currencyAbove
      ? `l.${at.column(currency.fieldId)}::text`
      : 'NULL::text';
  const where = [
    `(l.tenant_id, l.environment_id, l.${at.column(line.parent)}) = (r.tenant_id, r.environment_id, ${record})`,
    `l.${at.archived} IS NULL`,
    `l.${at.column(line.thing)} = ${bind(ask.thing.recordId)}`,
    ...(ask.line ? [`l.${at.id} = ${bind(ask.line.recordId)}`] : []),
    ...(line.place && ask.place
      ? [`l.${at.column(line.place)} = ${bind(ask.place.recordId)}`]
      : []),
  ];
  const amount = `l.${at.column(fieldId)}`;
  const many = `l.${at.column(line.quantityFieldId)}`;
  return `LEFT JOIN LATERAL (
      SELECT sum(${amount}) AS amount, sum(${many}) AS quantity, min(${own}) AS currency
        FROM ${at.table} l WHERE ${where.join(' AND ')}
      HAVING count(*) = count(${amount}) AND count(*) = count(*) FILTER (WHERE ${many} > 0)
         AND min(${own}) IS NOT DISTINCT FROM max(${own})) w ON true`;
}

/** The hours as two moments, by the clock of the company, as the booking takes
 * them. Hours that are none are not kept: the ask is. */
async function instantsOf(
  client: PoolClient,
  company: string,
  { hours }: AskedShort,
): Promise<{ readonly from: string; readonly until: string } | undefined> {
  if (!hours) return undefined;
  const [day] = await companyDays(client, [company]);
  const at = (value: string, offset: number | undefined) => {
    if (/(?:Z|[+-]\d{2}:\d{2})$/u.test(value))
      return new Date(value).toISOString();
    const read = day && resolveTypedEntry(value, day.zone, offset);
    return read?.status === 'resolved' ? read.instant : undefined;
  };
  const [from, until] = [
    at(hours.from, hours.fromOffset),
    at(hours.until, hours.untilOffset),
  ];
  return from && until && Date.parse(from) < Date.parse(until)
    ? { from, until }
    : undefined;
}

/** How many of what was asked for were not free, by the read behind the pages, as
 * this person may read it. Undefined: it cannot be told, and is not guessed. */
async function missing(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  { thing, asked }: AskedShort,
  hours: { readonly from: string; readonly until: string } | undefined,
): Promise<string | undefined> {
  if (!thing || !hours || !asked || !DECIMAL.test(asked)) return undefined;
  const raw = (
    view.projections.query.payload as unknown as {
      readonly queries: readonly {
        readonly queryId: string;
        readonly lifecycle?: string;
        readonly sourceEntityId?: string;
        readonly readModel?: { readonly binding?: string };
      }[];
    }
  ).queries.find(
    (one) =>
      one.lifecycle === 'active' &&
      one.sourceEntityId === thing.entityId &&
      one.readModel?.binding === BOOKING_AVAILABILITY_BINDING,
  );
  const query = raw && registeredSemanticQueryFromPinnedView(view, raw.queryId);
  const field =
    query && 'readModel' in query
      ? query.readModel?.resultFields.availability
      : undefined;
  if (!query || !field) return undefined;
  const scope = query.legalEntityScope;
  const answer = await queries
    .invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: thing.recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
        availability: { ...hours },
      },
    })
    .catch(() => null);
  const free = (
    answer?.records[0]?.values[field] as unknown as {
      readonly resources?: readonly { readonly available?: unknown }[];
    } | null
  )?.resources?.[0]?.available;
  if (typeof free !== 'string' || !DECIMAL.test(free)) return undefined;
  const short = exactUnits(asked) - exactUnits(free);
  // Somebody gave one back in between: what was short then is not known.
  return short > 0n ? exactDecimal(short) : undefined;
}
