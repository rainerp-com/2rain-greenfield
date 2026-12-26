/**
 * PICK-LIST-1: the pick list of the day over every record type a company chose
 * (0351), by place and item. What a line needs, what is held and what is free
 * are read as everywhere else; this adds them up. It is one list for everybody
 * who may see all of it: somebody who may not gets a sentence and no part of
 * it. It writes nothing and holds nothing.
 */
import type { Pool } from 'pg';

import { inOwnUnit } from '../../canonical-model/src/buying-orders.js';
import {
  decimalUnits,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import {
  sharePicks,
  type NotUsable,
  type PickedLot,
  type PickLot,
} from '../../canonical-model/src/pick-sheet.js';
import { LISTED_STOCK_NUMBERS } from '../../canonical-model/src/stock-numbers.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  cancelledStagesOf,
  stageFieldOf,
} from '../../runtime/src/bill-stages.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { bookedStockRead } from './booked-stock-read.js';
import { storageOf } from './charge-so-far.js';
import { firstStageOf } from './first-stage.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';
import { freeOnShelves, lineStockHoldIdentityKey } from './line-stock-hold.js';
import { getOf, inBatches, queryOf } from './line-stock-position-read.js';
import {
  askedShelves,
  kindTypesOf,
  neededLines,
  linkLabel,
  pickListRead,
  placeLinksOf,
  slotsOf,
  SOME_ASKED_BY_KIND,
  titleFieldOf,
  typeLabel,
  UNITS_OFF,
  type NeededLine,
  type PickRecord,
  type PickRow,
  type PickType,
} from './pick-list-read.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  moduleRead,
  stockNumbersRead,
  type StockNumbersAtPlace,
} from './stock-numbers-read.js';
import { unitCode, unitFactors } from './unit-factors-read.js';
import { waitingSince } from './waiting-stock.js';

type Bound = ReturnType<typeof frozenLineStockBindings>[number];

/** Open records and lines one list reads. More are never left out unsaid. */
const MOST_RECORDS = 5000;
const MOST_LINES = 2000;
/** Records of other days that are asked whether they still book something. */
const MOST_OTHERS = 500;

export interface PickSource {
  readonly entityId: string;
  /** Empty: the type has no stages. */
  readonly stages: readonly string[];
  readonly dayField: string | null;
  /** Of a type of unit they book: the link that says where it is kept, or
   * that these units are not on the list. */
  readonly unitPlaces: Readonly<Record<string, string>>;
}
/** A record type the owner can choose, with its stages in their order. */
export interface PickSourceOffer extends PickType {
  readonly stages: readonly {
    readonly id: string;
    /** Whether the record's own Take is offered there. */
    readonly takes: boolean;
  }[];
  readonly units: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly links: readonly { readonly id: string; readonly label: string }[];
  }[];
}
export interface PickSheetLine {
  readonly record: PickRecord;
  readonly take: string;
  readonly gets: string | null;
  readonly lots: readonly {
    readonly number: string;
    readonly quantity: string;
    readonly expires: string | null;
    readonly chosen: boolean;
    readonly not?: NotUsable;
  }[];
  /** The item is followed by number and nothing says which goes first. */
  readonly choose: 'lot' | 'serial' | null;
  /** Take refuses the line until it is in the item's own unit. */
  readonly inUnit: string | null;
  /** Take is not offered in the stage its record is in. */
  readonly notYet: boolean;
}
export interface PickSheetItem {
  readonly what: string;
  readonly unit: string | null;
  readonly needed: string;
  /** Null: nobody said how many of the item's own unit the other one is, or
   * the line names no place. */
  readonly there: string | null;
  readonly short: string | null;
  readonly lines: readonly PickSheetLine[];
}
export interface PickSheet {
  readonly made: {
    readonly day: string;
    readonly time: string;
    readonly zone: string;
  };
  readonly groups: readonly {
    readonly placeId: string | null;
    readonly place: string | null;
    readonly items: readonly PickSheetItem[];
    /** Booked units that go out from here. */
    readonly units: readonly PickRow[];
  }[];
  /** Every place something is to be taken from, to choose one. */
  readonly places: readonly { readonly id: string; readonly name: string }[];
  readonly records: readonly PickRecord[];
  /** Records left out because of their day that still need something. */
  readonly noDay: number;
  readonly earlier: number;
  /** Records of other days beyond those that were asked what they book. */
  readonly notAsked: number;
  /** Names of the records whose booked units are not on it. */
  readonly unitsUnread: readonly string[];
}
/** Why there is no list, in words. */
export interface NoPickSheet {
  readonly withheld: string;
}

const nobody = (what: string) =>
  `${what} So no list is shown: a part of it would look like all of it.`;

export function pickSheetRead(pool: Pool, queries: SemanticQueryGateway) {
  const list = pickListRead(pool, queries);
  const booked = bookedStockRead(queries).places;

  const sources = async (
    view: RequestRuntimeView,
    company: string,
  ): Promise<readonly PickSource[]> =>
    (
      await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<PickSource>(
            `SELECT entity_id AS "entityId",stages,day_field AS "dayField",unit_places AS "unitPlaces"
               FROM platform.pick_list_sources_on($1::uuid)`,
            [company],
          ),
      )
    ).rows;

  /** The stages of a type but those its design marks as cancelled. */
  const stagesOf = (
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    entityId: string,
  ): readonly string[] => {
    const first = firstStageOf(
      storage.entities.find((e) => e.entityId === entityId),
      stageFieldOf(view, entityId),
    );
    const cancelled = cancelledStagesOf(view, entityId, first);
    const moves = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap(({ effect, lifecycle }) =>
      lifecycle === 'active' &&
      effect.kind === 'transitionStateEffect' &&
      effect.entity.targetId === entityId
        ? [effect]
        : [],
    );
    return [
      ...new Set([
        ...(first && moves.length ? [first] : []),
        ...moves.flatMap(({ fromStateId, toStateId }) => [
          fromStateId,
          toStateId,
        ]),
      ]),
    ].filter((stage) => !cancelled.includes(stage));
  };
  const offers = async (
    view: RequestRuntimeView,
    company: string,
  ): Promise<readonly PickSourceOffer[]> => {
    const storage = await storageOf(pool, view);
    const bindings = frozenLineStockBindings(
      view.projections.operation.payload,
    );
    const kinds = kindTypesOf(view);
    return (await list.types(view, company)).map((type) => {
      const takes = bindings
        .filter(({ binding }) => binding.host.entity === type.entityId)
        .map(({ binding }) => binding.host.takeIn?.states);
      return {
        ...type,
        stages: stagesOf(view, storage, type.entityId).map((id) => ({
          id,
          takes:
            !takes.length ||
            takes.some((states) => !states || states.includes(id)),
        })),
        units: [...new Set(slotsOf(view).get(type.entityId)?.values() ?? [])]
          .filter((one) => !kinds.has(one))
          .map((entityId) => ({
            entityId,
            label: typeLabel(view, entityId),
            links: placeLinksOf(view, storage, entityId).map((id) => ({
              id,
              label: linkLabel(view, entityId, id),
            })),
          })),
      };
    });
  };

  /** Asked before anything is read: the sentence, or that all of it may be. */
  const refusal = async (
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    company: string,
    chosen: readonly PickSource[],
    bounds: ReadonlyMap<string, readonly Bound[]>,
  ): Promise<string | null> => {
    const catalog = view.projections.operation.payload;
    const may = async (queryId: string) =>
      registeredSemanticQueryFromPinnedView(view, queryId) !== undefined &&
      (await queries.previewEligibility(view, queryId, company)) === 'eligible';
    const own = (queryId: string) =>
      queries.previewOwnRecordsOnly(view, queryId, [company]);
    for (const { entityId, stages, dayField } of chosen) {
      const entity = target.entities.find((e) => e.entityId === entityId);
      const label = `“${typeLabel(view, entityId)}”`;
      const known = new Set(entity ? stagesOf(view, target, entityId) : []);
      if (
        !entity?.legalEntity ||
        (!bounds.get(entityId)!.length && !slotsOf(view).has(entityId)) ||
        stages.some((stage) => !known.has(stage)) ||
        (!stages.length && known.size > 0) ||
        (dayField !== null &&
          !entity.columns.some((c) => c.canonicalFieldId === dayField))
      )
        return nobody(
          `${label} was changed since the owner chose what this list is made of. The owner chooses its stages and day again.`,
        );
      const reads = new Map<string, readonly string[]>([
        [
          entityId,
          [
            ...[titleFieldOf(view, entity) ?? []].flat(),
            ...(dayField === null ? [] : [dayField]),
            ...[stageFieldOf(view, entityId) ?? []].flat(),
          ],
        ],
      ]);
      for (const { operationId, binding } of bounds.get(entityId)!) {
        const { slip, back } = lineStockMachines(catalog, operationId, binding);
        const { host } = binding;
        reads.set(host.lineEntity, [
          host.item,
          host.quantity,
          ...(host.unit ? [host.unit] : []),
        ]);
        for (const id of [
          slip.entityId,
          `${slip.entityId}_lines`,
          back.entityId,
          ...(back.lines ? [back.lines.entityId] : []),
        ])
          reads.set(id, []);
      }
      for (const [type, fields] of reads) {
        const queryId = queryOf(type);
        const hidden = (await may(queryId))
          ? await queries.previewWithheldFields(view, queryId, [company])
          : null;
        if (!hidden || (type === entityId && !(await may(getOf(type)))))
          return nobody(
            `This list is made of ${label}, and you may not read all that it needs of them.`,
          );
        if (await own(queryId))
          return nobody(
            `This list is made of every open record of ${label}, and you may open only your own.`,
          );
        if (fields.some((field) => hidden.has(field)))
          return nobody(
            `This list is made of ${label}, and a field it needs of them is not shown to you.`,
          );
      }
    }
    const ns = chosen[0]!.entityId.split(':')[0]!;
    if (!(await may(getOf(`${ns}:entity.item`))))
      return nobody('You may not read the items this list names.');
    for (const type of ['reservation', 'posted_stock_balance']) {
      const queryId = queryOf(`${ns}:entity.${type}`);
      if (!(await may(queryId)) || (await own(queryId))) return NO_STOCK;
    }
    return null;
  };

  const madeNow = async (view: RequestRuntimeView, company: string) =>
    (
      await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<PickSheet['made']>(
            `SELECT to_char(c.at,'YYYY-MM-DD') AS day,to_char(c.at,'HH24:MI') AS time,c.zone
               FROM (SELECT clock_timestamp() AT TIME ZONE r.time_zone AS at,r.time_zone AS zone
                       FROM platform.business_calendar_read($1::uuid) r) c`,
            [company],
          ),
      )
    ).rows[0]!;

  /** When each lot first came to a place: the oldest of those alike goes. */
  const arrivals = async (
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    company: string,
    shelves: readonly { readonly item: string; readonly location: string }[],
  ): Promise<ReadonlyMap<string, string>> => {
    if (!shelves.length) return new Map();
    const movement = target.entities.find((e) =>
      e.entityId.endsWith(':entity.inventory_movement'),
    )!;
    const m = (name: string) =>
      `m.${q(fulfillmentColumn(movement, `inventory_movement_${name}`))}`;
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{ item: string; at: string; number: string; first: string }>(
        `SELECT ${m('item_id')}::text AS item,${m('location_id')}::text AS at,${m('tracking_number')} AS number,
                to_char(min(${m('effective_at')}) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US') AS first
           FROM ${fulfillmentTable(movement)} m
          WHERE m.tenant_id=north_star_internal.trusted_tenant_id()
            AND m.environment_id=north_star_internal.trusted_environment_id()
            AND m.${q(movement.legalEntity!.column)}=$1::uuid
            AND (${m('item_id')}::text,${m('location_id')}::text) IN (SELECT * FROM unnest($2::text[],$3::text[]))
            AND ${m('tracking_number')} IS NOT NULL AND ${m('quantity_delta')}>0 AND m.archived_at IS NULL
          GROUP BY 1,2,3`,
        [
          company,
          shelves.map(({ item }) => item),
          shelves.map(({ location }) => location),
        ],
      ),
    );
    return new Map(
      rows.map(({ item, at, number, first }) => [
        `${lineStockHoldIdentityKey(item, at)}/${number}`,
        first,
      ]),
    );
  };

  /** The lots prepared slips name, by the slip's line. */
  const slipLots = async (
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    { binding }: Bound,
    slipLineIds: readonly string[],
  ) => {
    const { operations } = view.projections.operation.payload as {
      readonly operations?: readonly Record<string, unknown>[];
    };
    const issue = operations?.find(
      (o) => o.operationId === binding.slip.issueOperation,
    )?.documentPosting as
      | { lines: { relation: string }; roles: Record<string, string> }
      | undefined;
    const entityId = target.relations.find(
      (r) => r.relationId === issue?.lines.relation,
    )?.sourceEntityId;
    const field = issue?.roles.trackingNumber;
    if (!slipLineIds.length || !entityId || !field) return new Map();
    const storage = new LineStockStorage(target);
    const line = storage.entity(entityId);
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{ id: string; number: string; quantity: string }>(
        `SELECT ${storage.id(line)}::text AS id,${storage.column(line, field)} AS number,
                trim_scale(${storage.column(line, issue.roles.quantity!)})::text AS quantity
           FROM ${storage.table(line)}
          WHERE ${storage.id(line)}=ANY($1::uuid[]) AND ${storage.column(line, field)} IS NOT NULL`,
        [slipLineIds],
      ),
    );
    return new Map(
      rows.map(({ id, number, quantity }) => [
        id,
        {
          number: canonicalStockTrackingNumber(number),
          quantity: decimalUnits(quantity),
        },
      ]),
    );
  };

  return {
    sources,
    offers,
    /** One type of the choice, or off it. Null, or why nothing was changed. */
    async setSource(
      view: RequestRuntimeView,
      company: string,
      source: PickSource,
      on: boolean,
    ): Promise<string | null> {
      const type = on
        ? (await offers(view, company)).find(
            ({ entityId }) => entityId === source.entityId,
          )
        : undefined;
      if (on) {
        if (!type)
          return 'The lines of these records take nothing from stock, or you may not read them. Nothing was changed.';
        if (type.stages.length && !source.stages.length)
          return `Tick at least one stage in which “${type.label}” are picked. Nothing was changed.`;
        if (
          source.stages.some(
            (stage) => !type.stages.some(({ id }) => id === stage),
          )
        )
          return `“${type.label}” have other stages now, or a cancelled one was named. Nothing was changed. Choose again.`;
        if (
          source.dayField !== null &&
          !type.days.some(({ fieldId }) => fieldId === source.dayField)
        )
          return `“${type.label}” do not have that day any more. Nothing was changed. Choose again.`;
        for (const [unit, link] of Object.entries(source.unitPlaces))
          if (
            link !== UNITS_OFF &&
            !type.units
              .find(({ entityId }) => entityId === unit)
              ?.links.some(({ id }) => id === link)
          )
            return `“${type.label}” do not have that link to a place any more. Nothing was changed. Choose again.`;
      }
      try {
        await withTrustedRequestTransaction(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query(
              'SELECT platform.pick_list_source_set($1,$2,$3,$4,$5,$6)',
              [
                company,
                source.entityId,
                source.stages,
                source.dayField,
                source.unitPlaces,
                on,
              ],
            ),
        );
        return null;
      } catch (error) {
        const said = REFUSED[String((error as Error).message)];
        if (said) return said;
        throw error;
      }
    },
    today: madeNow,
    async sheet(
      view: RequestRuntimeView,
      company: string,
      asked: {
        /** From day to day, both on it. */
        readonly from: string;
        readonly to: string;
        /** Also the records without a day. */
        readonly undated: boolean;
        readonly place: string | null;
      },
    ): Promise<PickSheet | NoPickSheet> {
      const chosen = await sources(view, company);
      if (!chosen.length)
        return { withheld: 'This list is made of nothing yet.' };
      const target = await storageOf(pool, view);
      const storage = new LineStockStorage(target);
      const catalog = view.projections.operation.payload;
      const all = frozenLineStockBindings(catalog);
      const bounds = new Map(
        chosen.map(({ entityId }) => [
          entityId,
          all.filter(({ binding }) => binding.host.entity === entityId),
        ]),
      );
      const refused = await refusal(view, target, company, chosen, bounds);
      if (refused) return { withheld: refused };
      const kept = await booked(view, company);
      if (kept === 'withheld') return { withheld: NO_STOCK };
      const scope = {
        tenantId: view.tenantId,
        environmentId: view.environmentId,
      };
      const ns = chosen[0]!.entityId.split(':')[0]!;
      const made = await madeNow(view, company);

      // The open records of every chosen type, and what their lines need.
      const records = new Map<string, PickRecord>();
      const wanted: (NeededLine & {
        readonly bound: Bound;
        readonly since: string;
      })[] = [];
      for (const { entityId, stages, dayField } of chosen) {
        const host = storage.entity(entityId);
        const title = titleFieldOf(view, host);
        const dayColumn = host.columns.find(
          (c) => c.canonicalFieldId === dayField,
        );
        const day = !dayColumn
          ? 'NULL::text'
          : dayColumn.postgresqlType === 'date'
            ? `${storage.column(host, dayColumn.canonicalFieldId)}::text`
            : `north_star_internal.inventory_business_period(tenant_id,${storage.column(host, dayColumn.canonicalFieldId)})::text`;
        const stage = stageFieldOf(view, entityId);
        const { rows } = await moduleRead(pool, view, (client) =>
          client.query<{ id: string; day: string | null; name: string | null }>(
            `SELECT * FROM (SELECT ${storage.id(host)}::text AS id,${day} AS day,
                    ${title === null ? 'NULL' : storage.column(host, title)}::text AS name
               FROM ${storage.table(host)}
              WHERE ${storage.company(host)}=$1::uuid AND ${storage.archived(host)} IS NULL
                AND ${stages.length && stage ? `${storage.column(host, stage)}::text=ANY($2::text[])` : '$2::text[] IS NOT NULL'}) r
              WHERE r.day IS NULL OR r.day<=$3
              ORDER BY r.id LIMIT ${String(MOST_RECORDS + 1)}`,
            [company, stages, asked.to],
          ),
        );
        if (rows.length > MOST_RECORDS)
          return {
            withheld: `More than ${String(MOST_RECORDS)} records of “${typeLabel(view, entityId)}” are open, more than one list reads. Move what is finished on to its last stage, or let the owner choose fewer stages.`,
          };
        for (const { id, day: on, name } of rows)
          records.set(id, {
            entityId,
            recordId: id,
            name: name || 'Record',
            day: dayField === null ? null : on,
          });
        for (const bound of bounds.get(entityId)!) {
          const found = await moduleRead(pool, view, async (client) => {
            const lines = await neededLines(
              client,
              target,
              catalog,
              bound,
              scope,
              company,
              rows.map(({ id }) => id),
              true,
              true,
            );
            const since = lines.length
              ? await waitingSince(
                  { client, scope },
                  bound.binding,
                  lines.map(({ line }) => line),
                )
              : new Map<string, string>();
            return lines.map((line) => ({
              ...line,
              bound,
              since: since.get(line.line.id)!,
            }));
          });
          wanted.push(...found);
        }
      }

      // Which of them are of these days and this place.
      const byDay = new Map(
        chosen.map(({ entityId, dayField }) => [entityId, dayField !== null]),
      );
      const dayOf = (record: PickRecord) =>
        !byDay.get(record.entityId)
          ? 'in'
          : record.day === null
            ? asked.undated
              ? 'in'
              : 'noDay'
            : record.day < asked.from
              ? 'earlier'
              : 'in';
      // What has no known place may lie in this one: it is on every list.
      const here = (location: string | null) =>
        asked.place === null || location === null || location === asked.place;
      const left = { noDay: new Set<string>(), earlier: new Set<string>() };
      const lines = wanted.filter(({ line }) => {
        const when = dayOf(records.get(line.hostId)!);
        if (!here(line.location)) return false;
        if (when !== 'in') left[when].add(line.hostId);
        return when === 'in';
      });
      if (lines.length > MOST_LINES)
        return {
          withheld: `More than ${String(MOST_LINES)} lines are to be taken, more than one page shows. Choose fewer days or one place.`,
        };
      // Whose turn it is: the line that waits longest, as holds go.
      const turn = ({ line, since }: (typeof lines)[number]) =>
        [since, line.hostId, line.number.padStart(12, '0')].join(' ');
      lines.sort((a, b) =>
        turn(a) < turn(b) ? -1 : Number(turn(a) > turn(b)),
      );

      // In the item's own unit, by the company's own conversions.
      const inUnit = ({ line }: (typeof lines)[number]) =>
        // As Take compares them: another spelling is another unit there.
        line.unit !== null && line.unit !== line.baseUnit
          ? line.baseUnit
          : null;
      const other = ({ line }: (typeof lines)[number]) =>
        line.unit !== null &&
        line.baseUnit !== null &&
        unitCode(line.unit) !== unitCode(line.baseUnit);
      const factorOf = await unitFactors(
        pool,
        queries,
        view,
        target,
        company,
        `${ns}:entity.item`,
        [...new Set(lines.filter(other).map(({ line }) => line.item!))],
      );
      const rows = lines.map((one) => {
        const { line, take } = one;
        const factor =
          other(one) && factorOf(line.item!, line.unit!, line.baseUnit!);
        const inOwn = !other(one)
          ? unitsDecimal(take)
          : factor
            ? inOwnUnit(unitsDecimal(take), factor)
            : null;
        return {
          ...one,
          own: inOwn === null ? null : decimalUnits(inOwn),
          shelf:
            line.item && line.location
              ? lineStockHoldIdentityKey(line.item, line.location)
              : null,
        };
      });
      type Row = (typeof rows)[number];

      const shelves = new Map(
        rows.flatMap(({ shelf, own, line }) =>
          shelf && own !== null
            ? [[shelf, { item: line.item!, location: line.location! }]]
            : [],
        ),
      );
      const free = new Map(
        shelves.size
          ? [
              ...(await moduleRead(pool, view, (client) =>
                freeOnShelves(client, target, scope, company, [
                  ...shelves.values(),
                ]),
              )),
            ].map(([shelf, quantity]) => [shelf, decimalUnits(quantity)])
          : [],
      );
      const byKind = askedShelves(kept);
      for (const { itemId, locationId, count } of kept ?? []) {
        const shelf = lineStockHoldIdentityKey(itemId, locationId);
        const quantity = free.get(shelf);
        if (quantity !== undefined)
          free.set(shelf, quantity - decimalUnits(String(count)));
      }

      // Lots and numbers: those a slip names, then the first to go.
      const numbers = stockNumbersRead(pool, queries).forPage();
      const modes = await numbers.modes(view, [
        ...new Set([...shelves.values()].map(({ item }) => item)),
      ]);
      const followed = [...shelves].filter(
        ([, { item }]) => (modes.get(item) ?? 'none') !== 'none',
      );
      const chosenLots = new Map<
        string,
        { readonly number: string; readonly quantity: bigint }
      >();
      if (followed.length)
        for (const [bound, mine] of Map.groupBy(rows, (row) => row.bound))
          for (const [id, lot] of await slipLots(
            view,
            target,
            bound,
            mine.flatMap(({ waiting }) => waiting),
          ))
            chosenLots.set(id, lot);
      const came = await arrivals(
        view,
        target,
        company,
        followed.map(([, shelf]) => shelf),
      );
      const lots = new Map<string, readonly PickLot[]>();
      const unusable = new Map<string, Map<string, 'expired' | 'kept'>>();
      const askedFor = Map.groupBy(
        rows.flatMap(({ shelf, waiting }) =>
          waiting.flatMap((id) => {
            const lot = chosenLots.get(id);
            return shelf && lot ? [{ shelf, number: lot.number }] : [];
          }),
        ),
        ({ shelf }) => shelf,
      );
      let hidden = false;
      await inBatches(followed, async ([shelf, { item, location }]) => {
        const onHand: StockNumbersAtPlace | 'withheld' = await numbers.onHand(
          view,
          {
            company,
            itemId: item,
            locationId: location,
            // Looked up however many others there are.
            asked: (askedFor.get(shelf) ?? []).map(({ number }) => number),
          },
        );
        if (onHand === 'withheld') {
          hidden = true;
          return;
        }
        // What is past its date is not stock to plan with.
        if (onHand.expired)
          free.set(
            shelf,
            (free.get(shelf) ?? 0n) - decimalUnits(onHand.expired),
          );
        const usable = onHand.rows.filter(({ expired }) => !expired);
        unusable.set(
          shelf,
          new Map(
            onHand.rows.flatMap<[string, 'expired' | 'kept']>(
              ({ number, expired, free: quantity }) =>
                expired
                  ? [[number, 'expired']]
                  : decimalUnits(quantity) <= 0n
                    ? [[number, 'kept']]
                    : [],
            ),
          ),
        );
        const dated = usable.filter(({ expires }) => expires);
        const first = (number: string) =>
          `${came.get(`${shelf}/${number}`) ?? '9'} ${number}`;
        const alike = usable
          .filter(({ expires }) => !expires)
          .toSorted((a, b) => (first(a.number) < first(b.number) ? -1 : 1));
        // More than one read lists: which of those alike came first is not known.
        const all = onHand.total <= LISTED_STOCK_NUMBERS;
        lots.set(
          shelf,
          [...dated, ...alike].map(({ number, free: quantity, expires }) => ({
            number,
            left: decimalUnits(quantity),
            expires: expires ?? null,
            ...(!all && !expires && { chosenOnly: true as const }),
          })),
        );
      });
      if (hidden) return { withheld: NO_STOCK };

      const lotOf = ({
        number,
        quantity,
        expires,
        chosen,
        not,
      }: PickedLot) => ({
        number,
        quantity: unitsDecimal(quantity),
        expires,
        chosen,
        ...(not && { not }),
      });
      const itemOf = (of: readonly Row[]): PickSheetItem => {
        const { line, shelf, own } = of[0]!;
        const what =
          line.item && line.name
            ? `${line.name}${line.sku ? ` (${line.sku})` : ''}${shelf && byKind.has(shelf) ? `, ${SOME_ASKED_BY_KIND}` : ''}`
            : 'An item without a name';
        const mode = (line.item && modes.get(line.item)) || 'none';
        const choose =
          mode === 'none' ? null : mode === 'unit' ? 'serial' : 'lot';
        if (shelf === null || own === null) {
          const quantity = (row: Row) => row.own ?? row.take;
          return {
            what,
            unit: own === null ? line.unit : (line.baseUnit ?? line.unit),
            needed: unitsDecimal(of.reduce((sum, r) => sum + quantity(r), 0n)),
            there: null,
            short: null,
            lines: of.map((row) => ({
              record: records.get(row.line.hostId)!,
              take: unitsDecimal(quantity(row)),
              gets: null,
              lots: [],
              choose: null,
              inUnit: inUnit(row),
              notYet: !row.offered,
            })),
          };
        }
        const shared = sharePicks(
          of.map((row) => ({
            lineId: row.line.id,
            take: row.own!,
            held: row.held,
            chosen: row.waiting.flatMap((id) => chosenLots.get(id) ?? []),
          })),
          {
            free: free.get(shelf) ?? 0n,
            lots: lots.get(shelf) ?? [],
            unusable: unusable.get(shelf) ?? new Map(),
          },
        );
        return {
          what,
          unit: line.baseUnit ?? line.unit,
          needed: unitsDecimal(shared.needed),
          there: unitsDecimal(shared.there),
          short: unitsDecimal(shared.short),
          lines: shared.lines.map((picked, index) => ({
            record: records.get(of[index]!.line.hostId)!,
            take: unitsDecimal(picked.take),
            gets: unitsDecimal(picked.gets),
            lots: picked.lots.map(lotOf),
            choose:
              choose &&
              picked.lots.reduce(
                (sum, lot) => (lot.not ? sum : sum + lot.quantity),
                0n,
              ) < picked.gets
                ? choose
                : null,
            inUnit: inUnit(of[index]!),
            notYet: !of[index]!.offered,
          })),
        };
      };

      // Units that these records booked and that are not out yet.
      const units: PickRow[] = [];
      const unitsUnread: string[] = [];
      let notAsked = 0;
      for (const { entityId, unitPlaces } of chosen) {
        if (!slotsOf(view).has(entityId)) continue;
        const mine = [...records.values()].filter(
          (record) => record.entityId === entityId,
        );
        // Of the others only that they are left out, if they book anything.
        const others = mine
          .filter((record) => dayOf(record) !== 'in')
          .sort((a, b) => (b.day ?? '9').localeCompare(a.day ?? '9'));
        notAsked += Math.max(0, others.length - MOST_OTHERS);
        const read = await list.unitsOut(
          view,
          company,
          target,
          entityId,
          [
            ...mine.filter((record) => dayOf(record) === 'in'),
            ...others.slice(0, MOST_OTHERS),
          ],
          unitPlaces,
        );
        for (const unit of read.rows) {
          if (!here(unit.placeId ?? null)) continue;
          const when = dayOf(unit.record);
          if (when === 'in') units.push(unit);
          else left[when].add(unit.record.recordId);
        }
        unitsUnread.push(...read.unread.flatMap(({ names }) => names));
      }

      const placeName = list.placeNamer(view, company, ns);
      const at = new Set<string | null>([
        ...rows.map(({ line }) => line.location),
        ...units.map(({ placeId }) => placeId ?? null),
      ]);
      const groups = [];
      for (const placeId of at) {
        if (!here(placeId)) continue;
        groups.push({
          placeId,
          place: placeId === null ? null : await placeName(placeId),
          items: [
            ...Map.groupBy(
              rows.filter(({ line }) => line.location === placeId),
              // What cannot be counted together stands apart.
              ({ line, own }) =>
                `${line.item ?? line.id} ${own === null ? unitCode(line.unit) : ''}`,
            ).values(),
          ]
            .map(itemOf)
            .sort((a, b) => a.what.localeCompare(b.what)),
          units: units.filter((unit) => (unit.placeId ?? null) === placeId),
        });
      }
      groups.sort(
        (a, b) =>
          Number(a.placeId === null) - Number(b.placeId === null) ||
          (a.place ?? '').localeCompare(b.place ?? ''),
      );
      const places = [];
      for (const id of new Set(
        [
          ...wanted.map(({ line }) => line.location),
          ...units.map(({ placeId }) => placeId),
        ].flatMap((id) => (id ? [id] : [])),
      ))
        places.push({ id, name: await placeName(id) });
      const shown = new Set([
        ...rows.map(({ line }) => line.hostId),
        ...units.map(({ record }) => record.recordId),
      ]);
      return {
        made,
        groups,
        places: places.sort((a, b) => a.name.localeCompare(b.name)),
        records: [...records.values()].filter(({ recordId }) =>
          shown.has(recordId),
        ),
        noDay: left.noDay.size,
        earlier: left.earlier.size,
        notAsked,
        unitsUnread,
      };
    },
  };
}

const NO_STOCK = nobody(
  'This list says what is there and what is short, and you may not see all of the stock it needs.',
);
const REFUSED: Readonly<Record<string, string>> = {
  'stockLot.notOpen': 'This is not open here yet. Nothing was changed.',
  'stockLot.ownerOnly': 'Only the owner can change this. Nothing was changed.',
  'stockLot.companyUnknown':
    'Choose one of your own active companies. Nothing was changed.',
  'pickList.notAdded':
    'This company does not have the pick list. Nothing was changed. Add it first.',
};
