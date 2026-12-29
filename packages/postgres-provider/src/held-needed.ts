/**
 * LOT-TRACE-1: who still counts on stock that is held, or is about to be: the
 * records that keep some of it for themselves, and the bookings of a unit with
 * that number. It is told before a hold and beside a hold that stands. Every
 * name is read as the person who asks; what they may not open is counted.
 */
import type { Pool } from 'pg';

import { lineStockBindings } from '../../canonical-model/src/line-stock.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { bookedNumbersRead } from './booked-stock-read.js';
import { storageOf } from './charge-so-far.js';
import {
  fulfillmentColumn,
  fulfillmentDecimal,
  fulfillmentQuantity,
  fulfillmentTable,
  holdOrderLineColumn,
  optionalColumn,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { heldNumberKey, placesAround } from './held-stock.js';
import { holdColumns } from './line-stock-hold.js';
import { readManyRecordLabels } from './many-record-labels.js';
import { UNOPENABLE_RECORD } from './record-labels.js';
import { targetsOfRecords } from './stock-number-trace.js';
import { moduleRead } from './stock-numbers-read.js';
import { goodsLie } from './stock-trace.js';

export type HeldThing =
  | { readonly itemId: string; readonly number: string }
  | { readonly placeId: string };
interface Found {
  readonly entityId: string;
  readonly recordId: string;
}
interface Kept {
  readonly item: string;
  readonly place: string;
  readonly number: string | null;
  readonly quantity: string;
  readonly record: Found | null;
}
/** Rows one read looks at, and names it tells for one thing. */
const MOST = 5_000;
const NAMED = 5;
export const heldThingKey = (thing: HeldThing): string =>
  'placeId' in thing
    ? thing.placeId
    : heldNumberKey(thing.itemId, thing.number);

/** Of each thing, by `heldThingKey`: "Order 12 keeps 4, Visit 3 is booked …". */
export async function whoCountsOn(
  {
    pool,
    queryGateway,
  }: { readonly pool: Pool; readonly queryGateway: SemanticQueryGateway },
  view: RequestRuntimeView,
  company: string,
  things: readonly HeldThing[],
): Promise<ReadonlyMap<string, string>> {
  const said = new Map<string, string>();
  if (!things.length) return said;
  const storage = await storageOf(pool, view);
  const cols = holdColumns(storage);
  const numbers = things.flatMap((one) => ('placeId' in one ? [] : [one]));
  const places = things.flatMap((one) =>
    'placeId' in one ? [one.placeId] : [],
  );
  const { kept, around, lies } = await moduleRead(
    pool,
    view,
    async (client) => {
      const rows = cols
        ? (
            await client.query<{
              id: string;
              item: string;
              place: string;
              number: string | null;
              quantity: string;
              host: string | null;
            }>(
              `SELECT r.record_id::text AS id,r.${cols.item}::text AS item,r.${cols.location}::text AS place,
                    ${numberOf(cols)} AS number,trim_scale(b.${q(fulfillmentColumn(cols.binding.reservationBalance, 'reservation_balance_remaining_quantity'))})::text AS quantity,
                    r.${cols.record}::text AS host
               FROM ${cols.table} r JOIN ${fulfillmentTable(cols.binding.reservationBalance)} b
                 ON b.tenant_id=r.tenant_id AND b.environment_id=r.environment_id
                AND b.${q(cols.binding.reservationBalance.legalEntity!.column)}=r.${cols.company}
                AND b.${q(balanceLink(storage, cols.binding.reservationBalance.entityId))}=r.record_id AND b.archived_at IS NULL
              WHERE r.tenant_id=north_star_internal.trusted_tenant_id()
                AND r.environment_id=north_star_internal.trusted_environment_id()
                AND r.${cols.company}=$1::uuid AND r.archived_at IS NULL
                AND r.${cols.state}=ANY($2::text[])
                AND b.${q(fulfillmentColumn(cols.binding.reservationBalance, 'reservation_balance_remaining_quantity'))}>0
                AND ($3::boolean OR r.${cols.item}::text=ANY($4::text[]))
              ORDER BY r.record_id LIMIT ${String(MOST)}`,
              [
                company,
                cols.live,
                places.length > 0,
                numbers.map(({ itemId }) => itemId),
              ],
            )
          ).rows
        : [];
      // An owner-built record is named by its ID alone; a supplied order through
      // the line the reservation names.
      const hosts = new Map<string, Found>();
      const ids = [...new Set(rows.flatMap(({ host }) => host ?? []))];
      for (const entityId of new Set(
        lineStockBindings(view.projections.operation.payload).map(
          ({ binding }) => binding.host.entity,
        ),
      )) {
        const entity = storage.entities.find((e) => e.entityId === entityId);
        const missing = ids.filter((id) => !hosts.has(id));
        if (!entity || !missing.length) continue;
        const found = await client.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=north_star_internal.trusted_tenant_id()
            AND environment_id=north_star_internal.trusted_environment_id()
            AND record_id=ANY($1::uuid[])`,
          [missing],
        );
        for (const { id } of found.rows)
          hosts.set(id, { entityId, recordId: id });
      }
      const orders = new Map<string, Found>();
      if (cols && holdOrderLineColumn(cols.binding) !== null) {
        const { entityId } = cols.binding.reservation;
        const own = rows
          .filter(({ host }) => !host)
          .map(({ id }) => ({ entityId, recordId: id }));
        const lines = await targetsOfRecords(client, storage, own, company);
        const heads = await targetsOfRecords(
          client,
          storage,
          [...lines.values()].flatMap(({ about }) => about[0] ?? []),
          company,
        );
        for (const { recordId } of own) {
          const line = lines.get(`${entityId} ${recordId}`)?.about[0];
          const head =
            line && heads.get(`${line.entityId} ${line.recordId}`)?.about[0];
          if (line) orders.set(recordId, head ?? line);
        }
      }
      return {
        kept: rows.map(({ id, item, place, number, quantity, host }): Kept => ({
          item,
          place,
          number,
          quantity,
          record: (host ? hosts.get(host) : orders.get(id)) ?? null,
        })),
        around: places.length
          ? await placesAround(
              client,
              storage,
              rows.map(({ place }) => place),
            )
          : new Map<string, readonly string[]>(),
        lies: await goodsLie(client, storage, company, numbers),
      };
    },
  );
  const names = new Map<string, string>();
  for (const [entityId, records] of Map.groupBy(
    kept.flatMap(({ record }) => record ?? []),
    (one) => one.entityId,
  )) {
    const read = await readManyRecordLabels(
      pool,
      queryGateway,
      view,
      storage,
      entityId,
      records.map(({ recordId }) => recordId),
      company,
    );
    for (const [id, name] of read) names.set(`${entityId} ${id}`, name);
  }
  const bookings = numbers.length ? bookedNumbersRead(queryGateway) : null;
  const booked =
    bookings && lies.length ? await bookings.of(view, company) : null;
  for (const thing of things) {
    const mine = kept.filter((one) =>
      'placeId' in thing
        ? (around.get(one.place) ?? [one.place]).includes(thing.placeId)
        : one.item === thing.itemId &&
          (one.number === null || one.number === thing.number),
    );
    const each = new Map<string, bigint>();
    let hidden = 0;
    for (const { record, quantity } of mine) {
      const name = record && names.get(`${record.entityId} ${record.recordId}`);
      if (!name || name === UNOPENABLE_RECORD) hidden += 1;
      else
        each.set(name, (each.get(name) ?? 0n) + fulfillmentQuantity(quantity));
    }
    const sentences = [...each].map(
      ([name, quantity]) => `${name} keeps ${fulfillmentDecimal(quantity)}`,
    );
    if (booked && bookings && !('placeId' in thing))
      for (const { place } of lies.filter(
        ({ item, number }) => item === thing.itemId && number === thing.number,
      ))
        for (const one of booked.at(thing.itemId, place))
          if (one.number === thing.number)
            sentences.push(`it ${await bookings.words(view, company, one)}`);
    const more = sentences.length - NAMED;
    const all = [
      ...sentences.slice(0, NAMED),
      ...(more > 0 ? [`${String(more)} more`] : []),
      ...(hidden > 0 ? [`${String(hidden)} you may not open`] : []),
      ...(kept.length >= MOST ? ['and maybe others: not all were read'] : []),
    ];
    if (all.length) said.set(heldThingKey(thing), all.join(', '));
  }
  return said;
}

const numberOf = (cols: NonNullable<ReturnType<typeof holdColumns>>) => {
  const column = optionalColumn(
    cols.binding.reservation,
    'reservation_tracking_number',
  );
  return column ? `r.${q(column)}::text` : 'NULL::text';
};
const balanceLink = (
  storage: Awaited<ReturnType<typeof storageOf>>,
  balance: string,
) =>
  storage.relations.find(
    ({ relationId, sourceEntityId }) =>
      sourceEntityId === balance &&
      relationId.endsWith(':relation.reservation_balance_reservation'),
  )!.relationColumn.physicalName;
