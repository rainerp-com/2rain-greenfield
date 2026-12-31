/**
 * BILL-FIRST-1: a date of a record that a list just made, copied from a date of
 * the record the action is on. Into a date as it is. Into the moment goods come
 * in: as early on that day as the goods can stand. What an item cost when it
 * moved is fixed, so goods of it that come in are dated after its last movement:
 * at the start of the day where it did not move since, right after the last
 * movement of that very day, or, where it moved on a later day, on that later
 * day, which the person reads before the yes. It is worked out under the stock
 * keys, in the review and again at the yes; another moment than was read stops
 * the list.
 */
import { dateTimeWriteAt } from '../../canonical-model/src/date-time-field.js';
import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { PressStepAnswer } from '../../runtime/src/semantic-operation-gateway.js';
import {
  calendarAt,
  calendarOfDay,
  calendarOfMoment,
  daySpans,
} from './day-spans.js';
import { quotedIdentifier as identifier, recordTable } from './record-table.js';
import { postedCountsOf } from './inventory-posting-service.js';
import { countedAfter, type CountedStock } from './later-count.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  catalogOf,
  cellsOf,
  civil,
  digestOf,
  labelOf,
  movementsOf,
  namedRecord,
  revisionOf,
  stop,
  type PressStepRead,
} from './press-steps.js';

interface Arrival {
  readonly documentPosting?: {
    readonly effect?: string;
    readonly costing?: string;
    readonly header: { readonly entity: string };
    readonly lines?: { readonly relation: string };
    readonly roles?: Readonly<Record<string, string>>;
  };
}

/** The stock this document is about, line by line. */
async function stockOn(
  read: PressStepRead,
  recordId: string,
  block: NonNullable<Arrival['documentPosting']>,
): Promise<readonly CountedStock[]> {
  const { client, storage, scope, under } = read;
  const parent = storage.relations.find(
    ({ relationId }) => relationId === block.lines?.relation,
  );
  const item = storage.relations.find(
    ({ relationId }) => relationId === block.roles?.item,
  );
  const place = storage.relations.find(
    ({ relationId }) => relationId === block.roles?.location,
  );
  const lines = storage.entities.find(
    ({ entityId }) => entityId === parent?.sourceEntityId,
  );
  if (!parent || !item || !place || !lines)
    throw new Error('A document has no lines');
  const number = lines.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === block.roles?.trackingNumber,
  );
  const { rows } = await under(() =>
    client.query<CountedStock>(
      `SELECT l.${identifier(item.relationColumn.physicalName)}::text AS "itemId",
              l.${identifier(place.relationColumn.physicalName)}::text AS "locationId",
              ${number ? `l.${identifier(number.physicalName)}` : 'NULL::text'} AS "trackingNumber"
         FROM ${recordTable(lines)} l
        WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.archived_at IS NULL
          AND l.${identifier(parent.relationColumn.physicalName)}=$3
        ORDER BY l.${identifier(lines.recordIdentity.column)}`,
      [scope.tenantId, scope.environmentId, recordId],
    ),
  );
  return rows;
}

/** The last movement of these items, and of which one. */
async function lastMoved(
  { client, storage, scope, under }: PressStepRead,
  stocks: readonly CountedStock[],
  company: string,
) {
  const { table, column, effectiveAt } = movementsOf(storage);
  const { rows } = await under(() =>
    client.query<{ item: string; at: Date }>(
      `SELECT ${column('itemId')}::text AS item, max(${effectiveAt}) AS at FROM ${table} m
        WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3)
          AND ${column('itemId')}=ANY($4::uuid[])
        GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 1`,
      [
        scope.tenantId,
        scope.environmentId,
        company,
        stocks.map(({ itemId }) => itemId),
      ],
    ),
  );
  return rows[0]
    ? {
        entityId: postedCountsOf(storage).itemEntityId,
        recordId: rows[0].item,
        at: rows[0].at,
      }
    : null;
}

/**
 * COUNT-ORDER-1: goods whose paper is written down late may have been found by a
 * count meanwhile, which put them in stock then. Taken in now they would stand
 * twice, and this document, dated after the count, would say nothing of it.
 */
async function countedSince(
  { client, storage, scope, under }: PressStepRead,
  stocks: readonly CountedStock[],
  company: string,
  since: Date,
  day: string,
): Promise<readonly string[]> {
  const counts = postedCountsOf(storage);
  const found = await under(() =>
    countedAfter(client, counts, scope, company, stocks, since.toISOString()),
  );
  const each = [
    ...new Map(
      found.map((one) => [`${one.itemId} ${one.later.countId}`, one]),
    ).values(),
  ];
  const named = each
    .slice(0, COUNTS_NAMED)
    .map(
      ({ itemId, later }) =>
        `${namedRecord({ entityId: counts.itemEntityId, recordId: itemId })} by ${namedRecord({ entityId: counts.entityId, recordId: later.countId })}`,
    );
  const rest = each.length - named.length;
  return named.length
    ? [
        `Counted since ${day}: ${named.join('; ')}${rest > 0 ? ` and ${String(rest)} more` : ''}. If that count found these goods, they are in stock already and would stand twice.`,
      ]
    : [];
}
const COUNTS_NAMED = 3;

interface Bill {
  readonly openItem?: {
    readonly item?: {
      readonly entityId: string;
      readonly scale: number;
      readonly lines?: {
        readonly relationId: string;
        readonly amountFieldId: string;
      };
      readonly posting?: {
        readonly documentDateFieldId?: string;
        readonly counterRole: {
          readonly stockLines?: {
            readonly quantityFieldId: string;
            readonly receiptLink: string;
          };
        };
      };
    };
  };
  readonly stockCost?: {
    readonly entityId: string;
    readonly billPrice?: string;
  };
}

/** When the goods of this bill came in, and whether it says another price than
 * they came in at; null for anything that is no bill of goods. */
async function goodsOfBill(
  read: PressStepRead,
  step: CompiledLinkedStep,
  recordId: string,
  company: string,
): Promise<{ readonly at: Date; readonly otherPrice: boolean } | null> {
  const { client, storage, scope, under, view } = read;
  const catalog = catalogOf(view);
  const item = catalog
    .map((operation) => (operation as Bill).openItem?.item)
    .find(
      (one) =>
        one?.entityId === step.targetEntityId &&
        one.posting?.documentDateFieldId === step.setField!.fieldId,
    );
  const goods = item?.posting?.counterRole.stockLines;
  if (!item?.lines || !goods) return null;
  const relation = (id: string) =>
    storage.relations.find(({ relationId }) => relationId === id);
  const [parent, link] = [
    relation(item.lines.relationId),
    relation(goods.receiptLink),
  ];
  const entity = (id: string | undefined) =>
    storage.entities.find(({ entityId }) => entityId === id);
  const [lines, came] = [
    entity(parent?.sourceEntityId),
    entity(link?.targetEntityId),
  ];
  const cost = catalog
    .map((operation) => (operation as Arrival).documentPosting)
    .find(
      (one) =>
        one?.costing === 'actual' &&
        !!came &&
        relation(one.lines?.relation ?? '')?.sourceEntityId === came.entityId,
    )?.roles?.unitCost;
  if (!parent || !link || !lines || !came || !cost)
    throw new Error('A bill of goods names no arrival');
  const cell = (of: typeof lines, alias: string, id: string) => {
    const found = of.columns.find((one) => one.canonicalFieldId === id);
    if (!found) throw new Error('A bill of goods lacks a column');
    return `${alias}.${identifier(found.physicalName)}::numeric`;
  };
  const { table, column, effectiveAt } = movementsOf(storage);
  const { rows } = await under(() =>
    client.query<{ at: Date | null; other: boolean | null }>(
      `SELECT max(${effectiveAt}) AS at,
              bool_or(round(${cell(lines, 'l', item.lines!.amountFieldId)},$5)
                <>round(${cell(lines, 'l', goods.quantityFieldId)}*${cell(came, 'a', cost)},$5)) AS other
         FROM ${recordTable(lines)} l
         JOIN ${recordTable(came)} a ON (a.tenant_id,a.environment_id)=($1,$2)
          AND a.${identifier(came.recordIdentity.column)}=l.${identifier(link.relationColumn.physicalName)}
         JOIN ${table} m ON (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3)
          AND ${column('sourceLine')}=a.${identifier(came.recordIdentity.column)}::text
        WHERE (l.tenant_id,l.environment_id)=($1,$2) AND l.archived_at IS NULL
          AND l.${identifier(parent.relationColumn.physicalName)}=$4`,
      [scope.tenantId, scope.environmentId, company, recordId, item.scale],
    ),
  );
  const { at, other } = rows[0]!;
  return (
    at && {
      at,
      otherPrice:
        other === true &&
        catalog.some((operation) => {
          const { stockCost } = operation as Bill;
          return (
            stockCost?.entityId === step.targetEntityId &&
            stockCost.billPrice !== undefined
          );
        }),
    }
  );
}

export async function copyDay(
  read: PressStepRead,
  step: CompiledLinkedStep,
  at: {
    readonly recordId: string;
    readonly company: string;
    /** The record the action is on, with its type. */
    readonly pressed: { readonly entityId: string; readonly recordId: string };
  },
): Promise<PressStepAnswer> {
  const { client, storage, view } = read;
  const { fieldId, value } = step.setField!;
  if (value.kind !== 'field') throw new Error('A step copies no day');
  const day = (await cellsOf(read, at.pressed, [value.fieldId]))[value.fieldId];
  const field = labelOf(view, 'fields', fieldId);
  if (!day)
    return stop(
      `“${labelOf(view, 'fields', value.fieldId)}” is empty, so “${field}” cannot be set. Fill it in first.`,
    );
  const revision = await revisionOf(read, {
    entityId: step.targetEntityId,
    recordId: at.recordId,
  });
  if (revision === null)
    return stop('The new record cannot be found any more.');
  const answer = (
    written: string,
    notes: readonly string[],
    /** The zone of a moment; a date is written as it is. */
    timed?: string,
  ): PressStepAnswer => ({
    input: {
      recordId: at.recordId,
      expectedRevision: revision,
      patch: {
        [fieldId]: timed
          ? ({ ...dateTimeWriteAt(written, timed) } as ImmutableJsonValue)
          : written,
      },
    },
    digest: digestOf({ fieldId, written, notes }),
    notes,
    done: [],
    moment: written,
  });
  const kind = storage.entities
    .find(({ entityId }) => entityId === step.targetEntityId)
    ?.columns.find(({ canonicalFieldId }) => canonicalFieldId === fieldId)
    ?.fieldContract.fieldKind;
  if (kind !== 'dateTimeFieldType') {
    // The goods may stand on a later day than the bill of them says.
    const goods = await goodsOfBill(read, step, at.recordId, at.company);
    const here =
      goods && (await dayOf(read, at.company, goods.at.toISOString()));
    if (!here || here <= day) return answer(day, [`It is ${day}.`]);
    return goods.otherPrice
      ? answer(here, [
          `It is ${here}, the day its goods come in, and not ${day}: it says another price than they came in at, and that can only follow goods that are there.`,
        ])
      : answer(day, [
          `It is ${day}, before its goods come in on ${here}. On the days between, the books show these goods as billed and not received.`,
        ]);
  }
  const { zone, boundary } = await companyAccountHorizon(client, at.company);
  const spans = await daySpans(client, at.company);
  const its = calendarOfDay('$1::date', spans, '$3::text', '$2::time');
  const { rows } = await client.query<{ start: Date }>(
    `SELECT ($1::date+${its.boundary}) AT TIME ZONE ${its.zone} AS start`,
    [day, boundary, zone],
  );
  const start = rows[0]!.start;
  const block = catalogOf(view)
    .map((operation) => (operation as Arrival).documentPosting)
    .find(
      (one) =>
        one?.effect === 'receive' &&
        one.costing === 'actual' &&
        one.header.entity === step.targetEntityId &&
        one.roles?.effectiveAt === fieldId,
    );
  const stocks = block ? await stockOn(read, at.recordId, block) : [];
  const last = block && (await lastMoved(read, stocks, at.company));
  if (!last || last.at < start)
    return answer(start.toISOString(), [`It is ${day}.`], zone);
  const after = new Date(last.at.getTime() + 1).toISOString();
  // The start of a business day may lie after midnight; its day is told as the
  // stock and the books count it.
  const on = await dayOf(read, at.company, after);
  return answer(
    after,
    [
      on === day
        ? `It is ${day}, right after ${namedRecord(last)} last moved that day.`
        : `${namedRecord(last)} moved on ${civil(last.at.toISOString(), calendarAt(last.at, spans, { zone, boundary }).zone)}, so these goods come in on ${on}, right after that, and not on ${day}.`,
      ...(await countedSince(read, stocks, at.company, start, day)),
    ],
    zone,
  );
}

const dayOf = async (
  { client }: PressStepRead,
  company: string,
  instant: string,
): Promise<string> => {
  const { zone, boundary } = await companyAccountHorizon(client, company);
  const its = calendarOfMoment(
    '$1::timestamptz',
    await daySpans(client, company),
    '$2::text',
    '$3::time',
  );
  const { rows } = await client.query<{ day: string }>(
    `SELECT (($1::timestamptz AT TIME ZONE ${its.zone})-${its.boundary})::date::text AS day`,
    [instant, zone, boundary],
  );
  return rows[0]!.day;
};
