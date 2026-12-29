/**
 * DEMAND-1: what is read of expected numbers: the past, added up by thing and
 * week or month; the numbers a company keeps, and whose each is; and what was
 * really ordered, open or finished. The arithmetic is
 * `canonical-model/src/expected-need.ts`; how it counts, `made-plan.ts`.
 *
 * Whose a number is comes from the stored record of the press that made it and
 * never from its text: a text can be typed, cleared or imported.
 */
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  exactDecimal,
  exactUnits,
  inOwnUnit,
} from '../../canonical-model/src/buying-orders.js';
import { neededOnOf } from '../../canonical-model/src/enough.js';
import type {
  ExpectedDeclaration,
  ExpectedNumbers,
} from '../../canonical-model/src/expected-design.js';
import {
  standingNumbers,
  timeAfter,
  timeOf,
  TIMES_A_YEAR,
  TIMES_BACK,
  type ExpectedOfItem,
  type KeptNumber,
  type StandingNumber,
} from '../../canonical-model/src/expected-need.js';
import {
  itemFlowsOf,
  type ItemFlowRead,
} from '../../canonical-model/src/item-flow.js';
import {
  madePlanOf,
  type PlanNeed,
} from '../../canonical-model/src/made-plan.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { cancelledStagesIn, firstStageOf } from './first-stage.js';
import {
  frozenLineStockBindings,
  LineStockStorage,
} from './line-stock-guard.js';
import { fieldOf, queryOf } from './line-stock-position-read.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { recordLabelFields } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';
import { unitCode, unitFactors } from './unit-factors-read.js';

type Queries = Pick<
  SemanticQueryGateway,
  'previewEligibility' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
>;
/** Sums or numbers one read gives. More are never left out in silence. */
const MOST = 1_000_000;
/** More sums than one read gives: nothing of it is told. */
export class TooMuchPast extends Error {}

/** Every kind of expected numbers of a release, resolved by its storage. */
export function expectedNumbersIn(
  view: Pick<RequestRuntimeView, 'projections'>,
  target: StorageTargetPayloadV1,
): readonly ExpectedNumbers[] {
  const { surfaces = [] } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly list?: { readonly expected?: ExpectedDeclaration };
    }[];
  };
  const link = (id: string | undefined) =>
    target.relations.find((one) => one.relationId === id);
  return surfaces.flatMap(({ list }) => {
    const expected = list?.expected;
    const thing = link(expected?.thing);
    const past = link(expected?.past.thing);
    return expected && thing && past
      ? [
          {
            ...expected,
            entityId: thing.sourceEntityId,
            thingEntityId: thing.targetEntityId,
            pastEntityId: past.sourceEntityId,
            pastParentId: link(expected.past.parent)?.targetEntityId ?? null,
          },
        ]
      : [];
  });
}
/** The request a press keeps a number under: it follows from the record alone,
 * so the stored record of the write says that this press made it. */
export const keptRequestOf = (recordId: string) =>
  openedRecordKey(recordId, 'northstar.expected/kept request');

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const entityOf = (target: StorageTargetPayloadV1, entityId: string) => {
  const found = target.entities.find((one) => one.entityId === entityId);
  if (!found) throw new Error(`expected numbers are missing ${entityId}`);
  return found;
};
type Entity = ReturnType<typeof entityOf>;
const columnOf = (entity: Entity, fieldId: string | undefined) =>
  entity.columns.find((one) => one.canonicalFieldId === fieldId)?.physicalName;
const linkOf = (target: StorageTargetPayloadV1, relationId: string) =>
  quote(
    target.relations.find((one) => one.relationId === relationId)!
      .relationColumn.physicalName,
  );
/** Live rows of one company; a type all companies share has no company. */
const live = (entity: Entity, alias: string, company: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
     AND ${alias}.environment_id = north_star_internal.trusted_environment_id()
     AND ${entity.legalEntity ? `${alias}.${quote(entity.legalEntity.column)} = ${company}` : `${company} IS NOT NULL`}
     AND ${alias}.${quote(entity.archive.archivedAtColumn)} IS NULL`;
const tableOf = (entity: Entity) =>
  `north_star_module.${quote(entity.physicalTableName)}`;

/** Whether a person may read every record of these types and each of these
 * fields: of a part a number would be another one, without a word. */
export async function mayReadWhole(
  queries: Queries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  types: readonly string[],
  fieldIds: readonly (string | undefined)[],
): Promise<boolean> {
  const counted = new Set(fieldIds);
  for (const type of new Set(types)) {
    const queryId = queryOf(type);
    const shared = !entityOf(target, type).legalEntity;
    if (
      (await queries.previewEligibility(
        view,
        queryId,
        shared ? null : company,
      )) !== 'eligible' ||
      (await queries.previewOwnRecordsOnly(view, queryId, [company])) ||
      [
        ...(await queries.previewWithheldFields(view as never, queryId, [
          company,
        ])),
      ].some((id) => counted.has(id))
    )
      return false;
  }
  return true;
}

/** The company's own day, and the week or month it lies in. */
export interface RunningTime {
  readonly today: string;
  /** The first day of the running week or month, and when it began. */
  readonly from: string;
  readonly began: Date;
}
export async function runningTime(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  { every }: Pick<ExpectedNumbers, 'every'>,
  instant: Date,
): Promise<RunningTime> {
  return moduleRead(pool, view, async (client) => {
    const today = (
      await readCompanyCivilDays(client, company, instant, [0])
    ).get(0)?.day;
    if (!today) throw new Error('This company has no calendar');
    const from = timeOf(today, every);
    const back = Math.round(
      (Date.parse(today) - Date.parse(from)) / 86_400_000,
    );
    const start = (
      await readCompanyCivilDays(client, company, instant, [-back])
    ).get(-back)!.start;
    return { today, from, began: new Date(start) };
  });
}

/** What came of each thing in each whole week or month, in its own unit. */
export interface PastOfThing {
  readonly sums: ReadonlyMap<string, string>;
  /** The day of its first row. */
  readonly began: string;
  /** A row in a unit nobody can count, in words. */
  readonly uncounted: string | null;
}
export async function readPast(
  pool: Pool,
  queries: Queries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  before: string,
  units: ReadonlyMap<string, string>,
): Promise<ReadonlyMap<string, PastOfThing>> {
  const { past, every } = numbers;
  const row = entityOf(target, numbers.pastEntityId);
  const parent = numbers.pastParentId
    ? entityOf(target, numbers.pastParentId)
    : null;
  /** On the row, or on the record it is a line of. */
  const at = (fieldId: string) => {
    const own = columnOf(row, fieldId);
    return own ? `r.${quote(own)}` : `p.${quote(columnOf(parent!, fieldId)!)}`;
  };
  const unit = columnOf(
    row,
    unitFieldOf(view, numbers.pastParentId, numbers.pastEntityId),
  );
  const { rows } = await moduleRead(pool, view, (client) =>
    client.query<{
      thing: string;
      unit: string | null;
      time: string;
      sum: string;
      began: string;
    }>(
      `SELECT thing, unit, time::text AS time, trim_scale(sum)::text AS sum, began::text AS began
         FROM (SELECT sums.*, min(first) OVER (PARTITION BY thing) AS began FROM (SELECT r.${linkOf(target, past.thing)}::text AS thing,
                      ${unit ? `nullif(trim(r.${quote(unit)}::text), '')` : 'NULL::text'} AS unit,
                      date_trunc($2, ${at(past.day)}::timestamp)::date AS time,
                      sum(${at(past.amount)}::numeric) AS sum,
                      min(${at(past.day)}) AS first
                 FROM ${tableOf(row)} r
                 ${
                   parent
                     ? `JOIN ${tableOf(parent)} p ON p.tenant_id = r.tenant_id AND p.environment_id = r.environment_id
                         AND p.${quote(parent.recordIdentity.column)} = r.${linkOf(target, past.parent!)}
                         AND ${live(parent, 'p', '$1::uuid')}`
                     : ''
                 }
                WHERE ${live(row, 'r', '$1::uuid')}
                  AND r.${linkOf(target, past.thing)} IS NOT NULL
                  AND ${at(past.amount)} IS NOT NULL
                  AND ${at(past.day)} < $3::date
                  ${past.stage ? `AND NOT (${at(past.stage.field)}::text = ANY($4::text[]))` : 'AND $4::text[] IS NOT NULL'}
                GROUP BY 1, 2, 3) sums) sums
        WHERE time >= $5::date
        LIMIT ${String(MOST + 1)}`,
      [
        company,
        every,
        before,
        past.stage?.not ?? [],
        timeAfter(before, every, -TIMES_BACK[every]),
      ],
    ),
  );
  if (rows.length > MOST) throw new TooMuchPast();
  const entered = rows.filter((one) => one.unit !== null);
  const factorOf = await unitFactors(
    pool,
    queries,
    view,
    target,
    company,
    numbers.thingEntityId,
    [...new Set(entered.map((one) => one.thing))],
  );
  const found = new Map<
    string,
    { sums: Map<string, string>; began: string; uncounted: string | null }
  >();
  for (const one of rows) {
    const known = found.get(one.thing) ?? {
      sums: new Map<string, string>(),
      began: one.began,
      uncounted: null,
    };
    found.set(one.thing, known);
    const counted = inUnit(
      one.sum,
      one.unit,
      units.get(one.thing) ?? '',
      (own) => factorOf(one.thing, one.unit!, own),
    );
    if (counted === null) known.uncounted = `${one.sum} ${one.unit!}`;
    else
      known.sums.set(
        one.time,
        exactDecimal(
          exactUnits(known.sums.get(one.time) ?? '0') + exactUnits(counted),
        ),
      );
  }
  return found;
}
/** A quantity in the thing's own unit; null where nobody can say. */
function inUnit(
  quantity: string,
  entered: string | null,
  own: string,
  factorOf: (own: string) => Parameters<typeof inOwnUnit>[1] | null,
): string | null {
  if (
    entered === null ||
    quantity === '0' ||
    unitCode(entered) === unitCode(own)
  )
    return quantity;
  const factor = factorOf(own);
  if (!factor) return null;
  // A sum of what came back can be below zero.
  return quantity.startsWith('-')
    ? negative(inOwnUnit(quantity.slice(1), factor))
    : inOwnUnit(quantity, factor);
}
const negative = (value: string | null) =>
  value === null ? null : `-${value}`;
/** The field that holds the unit of a line, where the design says so. */
const unitFieldOf = (
  view: RequestRuntimeView,
  entityId: string | null,
  lineEntityId: string,
) =>
  frozenLineStockBindings(view.projections.operation.payload).find(
    ({ binding: { host } }) =>
      host.entity === entityId && host.lineEntity === lineEntityId,
  )?.binding.host.unit;

/** What things are called, and their own unit where the type has one. */
export async function thingsOf(
  pool: Pool,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  entityId: string,
  company: string,
): Promise<
  ReadonlyMap<string, { readonly name: string; readonly unit: string }>
> {
  const entity = entityOf(target, entityId);
  const { title, code } = recordLabelFields(view as never, entityId);
  const [name, short, unit] = [title, code, fieldOf(entityId, 'base_unit')].map(
    (id) => columnOf(entity, id),
  );
  const text = (column: string | undefined) =>
    column ? `nullif(trim(t.${quote(column)}::text), '')` : 'NULL::text';
  const { rows } = await moduleRead(pool, view, (client) =>
    client.query<{ id: string; name: string; unit: string }>(
      `SELECT t.${quote(entity.recordIdentity.column)}::text AS id,
              concat_ws(' · ', ${text(short)}, ${text(name)}) AS name,
              coalesce(${text(unit)}, '') AS unit
         FROM ${tableOf(entity)} t WHERE ${live(entity, 't', '$1::uuid')}`,
      [company],
    ),
  );
  return new Map(
    rows.map((row) => [
      row.id,
      { name: row.name || 'One without a name', unit: row.unit },
    ]),
  );
}

/** The numbers that count from the running week or month on, by thing. */
export async function readKept(
  pool: Pool,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  from: string,
): Promise<ReadonlyMap<string, readonly KeptNumber[]>> {
  const entity = entityOf(target, numbers.entityId);
  const field = (id: string | undefined, as = 'text') => {
    const column = columnOf(entity, id);
    return column ? `r.${quote(column)}::${as}` : `NULL::${as}`;
  };
  const amount = (id: string | undefined) =>
    `trim_scale(greatest(${field(id, 'numeric')}, 0))::text`;
  const { rows } = await moduleRead(pool, view, (client) =>
    client.query<{
      id: string;
      thing: string;
      day: string;
      until: string | null;
      likely: string;
      low: string | null;
      high: string | null;
      reason: string | null;
      made_by: string | null;
    }>(
      `SELECT r.${quote(entity.recordIdentity.column)}::text AS id,
              r.${linkOf(target, numbers.thing)}::text AS thing,
              ${field(numbers.day)} AS day, ${field(numbers.until)} AS until,
              ${amount(numbers.likely)} AS likely, ${amount(numbers.low)} AS low,
              ${amount(numbers.high)} AS high,
              nullif(trim(${field(numbers.reason)}), '') AS reason,
              nullif(trim(${field(numbers.madeBy)}), '') AS made_by
         FROM ${tableOf(entity)} r
        WHERE ${live(entity, 'r', '$1::uuid')}
          AND r.${linkOf(target, numbers.thing)} IS NOT NULL
          AND ${field(numbers.likely, 'numeric')} IS NOT NULL
          AND ${field(numbers.day, 'date')} < $3::date
          AND greatest(${field(numbers.day, 'date')}, ${field(numbers.until, 'date')}) >= $2::date
        LIMIT ${String(MOST + 1)}`,
      [
        company,
        from,
        timeAfter(from, numbers.every, TIMES_A_YEAR[numbers.every]),
      ],
    ),
  );
  if (rows.length > MOST) throw new Error('too many expected numbers at once');
  const written = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      writtenOf(
        client,
        view,
        numbers,
        rows.map(({ id }) => id),
      ),
  );
  const found = new Map<string, KeptNumber[]>();
  for (const row of rows) {
    const known = written.get(row.id);
    const same =
      known?.byPress === true &&
      known.first.get(numbers.thing) === row.thing &&
      known.first.get(numbers.day) === row.day &&
      equal(known.first.get(numbers.likely), row.likely) &&
      (numbers.until === undefined ||
        (known.first.get(numbers.until) ?? null) === row.until);
    const own = found.get(row.thing) ?? [];
    found.set(row.thing, own);
    own.push({
      recordId: row.id,
      day: row.day,
      likely: row.likely,
      low: row.low,
      high: row.high,
      reason: row.reason,
      until: row.until,
      method: same ? (row.made_by ?? 'Worked out from the past') : null,
      made: known?.last ?? '',
    });
  }
  return found;
}
const equal = (a: string | null | undefined, b: string) =>
  typeof a === 'string' && exactUnits(a) === exactUnits(b);

interface Written {
  /** The press “Keep as expected” made it, with these values. */
  readonly byPress: boolean;
  readonly first: ReadonlyMap<string, string | null>;
  /** When its thing, day, number or last day was last written. */
  readonly last: string;
}
/** What the stored records of its writes say of each number. */
async function writtenOf(
  client: PoolClient,
  view: RequestRuntimeView,
  numbers: ExpectedNumbers,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, Written>> {
  if (!recordIds.length) return new Map();
  const counted = [
    numbers.thing,
    numbers.day,
    numbers.likely,
    ...(numbers.until ? [numbers.until] : []),
  ];
  const { rows } = await client.query<{
    id: string;
    revision: string;
    request: string;
    at: Date;
    values: Record<string, string | null>;
  }>(
    `SELECT d.record_id AS id, d.revision::text AS revision,
            d.request_id::text AS request, d.recorded_at AS at,
            jsonb_object_agg(c.value->>'fieldId', c.value#>>'{newState,value}') AS values
       FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c(value)
      WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
        AND d.record_id = ANY($4::text[]) AND d.invocation_outcome = 'SUCCEEDED'
        AND c.value->>'fieldId' = ANY($5::text[])
        AND (d.revision = 1 OR c.value->'newState' IS DISTINCT FROM c.value->'oldState')
      GROUP BY d.tenant_id, d.environment_id, d.change_document_id
      ORDER BY d.revision`,
    [
      view.tenantId,
      view.environmentId,
      numbers.entityId,
      recordIds,
      counted.map(auditFieldId),
    ],
  );
  const found = new Map<string, Written>();
  for (const row of rows) {
    const at = row.at.toISOString();
    const known = found.get(row.id);
    found.set(
      row.id,
      known
        ? { ...known, last: at }
        : {
            byPress:
              row.revision === '1' && row.request === keptRequestOf(row.id),
            first: new Map(
              counted.map((id) => [id, row.values[auditFieldId(id)] ?? null]),
            ),
            last: at,
          },
    );
  }
  return found;
}

/** Whose number counts, as every list and every sum says it. */
export function whoseWords({ number, others }: StandingNumber): string {
  const until = number.until ? `, up to ${number.until}` : '';
  return number.method === null
    ? `a person’s number${until}${number.reason ? `: ${number.reason}` : ''}${others.length ? `; other people’s numbers say ${others.map(({ likely }) => likely).join(' and ')}, and the newest counts, never their sum` : ''}`
    : `worked out: ${number.method}`;
}
/** The first days of so many weeks or months, from this one on. */
export const startsFrom = (
  from: string,
  { every }: Pick<ExpectedNumbers, 'every'>,
  times: number,
) => Array.from({ length: times }, (_, at) => timeAfter(from, every, at));

/** What counts of each thing in the plan, as the kept numbers stand. */
export async function readExpected(
  pool: Pool,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  running: RunningTime,
): Promise<ReadonlyMap<string, ExpectedOfItem>> {
  const kept = await readKept(
    pool,
    view,
    target,
    numbers,
    company,
    running.from,
  );
  const starts = startsFrom(running.from, numbers, TIMES_A_YEAR[numbers.every]);
  return new Map(
    [...kept].map(([thing, own]) => [
      thing,
      {
        every: numbers.every,
        everything: numbers.everything === true,
        times: [...standingNumbers(own, numbers.every, starts)].map(
          ([from, standing]) => ({
            from,
            to: timeAfter(from, numbers.every),
            likely: standing.number.likely,
            whose: whoseWords(standing),
          }),
        ),
      },
    ]),
  );
}

interface Orders {
  readonly flow: ItemFlowRead;
  readonly entityId: string;
  readonly lineEntityId: string;
  /** The stages in which it is no order: it eats nothing. */
  readonly not: readonly string[];
  readonly making: boolean;
}
/** The orders the numbers stand for; and where they stand for everything that
 * goes out, the records that make something. */
function eating(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
): readonly Orders[] {
  const { payload } = view.projections.surface;
  const making = madePlanOf(payload)?.flow.figureId;
  return itemFlowsOf(payload).flatMap((flow): Orders[] => {
    const parent = target.relations.find(
      (one) => one.relationId === flow.parentRelationId,
    );
    if (flow.direction !== 'demand' || !parent) return [];
    const makes = flow.figureId === making;
    const chosen = numbers.eats.find(
      ({ entity }) => entity === parent.targetEntityId,
    );
    if (makes ? !numbers.everything : !chosen) return [];
    const first = firstStageOf(
      entityOf(target, parent.targetEntityId),
      flow.stateFieldId,
    );
    return [
      {
        flow,
        entityId: parent.targetEntityId,
        lineEntityId: parent.sourceEntityId,
        making: makes,
        not: [
          ...new Set([
            ...(chosen?.not ?? []),
            ...cancelledStagesIn(view, target, parent.targetEntityId),
            // Not promised yet: a plan counts it nowhere, so it eats nothing.
            ...(first !== undefined && !flow.states.includes(first)
              ? [first]
              : []),
          ]),
        ],
      },
    ];
  });
}
export const eatenTypes = (
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
) =>
  eating(view, target, numbers).flatMap((one) => [
    one.entityId,
    one.lineEntityId,
  ]);

/**
 * What was really ordered from the running week or month on: whole lines, open
 * or finished, by the day the plan itself uses. A line without a day belongs to
 * the time it was written in, so an old open one does not eat up each new week.
 */
export async function readReal(
  pool: Pool,
  queries: Queries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  running: RunningTime,
  units: ReadonlyMap<string, string>,
): Promise<{
  readonly real: readonly PlanNeed[];
  /** Items with a line nobody can count, and that line in words. */
  readonly uncounted: ReadonlyMap<string, string>;
}> {
  const neededOn = neededOnOf(view.projections.surface.payload);
  const plan = madePlanOf(view.projections.surface.payload);
  const storage = new LineStockStorage(target);
  const found: (PlanNeed & { readonly unit: string | null })[] = [];
  for (const one of eating(view, target, numbers)) {
    const line = storage.entity(one.lineEntityId);
    const host = storage.entity(one.entityId);
    const dayField = one.making ? plan?.due : neededOn;
    const day = columnOf(line, dayField)
      ? `l.${quote(columnOf(line, dayField)!)}`
      : columnOf(host, dayField)
        ? `h.${quote(columnOf(host, dayField)!)}`
        : 'NULL::date';
    const unit = columnOf(
      line,
      unitFieldOf(view, one.entityId, one.lineEntityId),
    );
    const from = `FROM ${storage.table(line)} l
      JOIN ${storage.table(host)} h
        ON h.tenant_id = l.tenant_id AND h.environment_id = l.environment_id
       AND h.${storage.company(host)} = l.${storage.company(line)}
       AND h.${storage.id(host)} = l.${storage.relation(line, one.flow.parentRelationId)}
     WHERE ${live(line, 'l', '$1::uuid')} AND ${live(host, 'h', '$1::uuid')}
       AND l.${storage.relation(line, one.flow.itemRelationId)} IS NOT NULL
       AND NOT (h.${storage.column(host, one.flow.stateFieldId)}::text = ANY($2::text[]))`;
    const undated = await moduleRead(pool, view, (client) =>
      client.query(`SELECT 1 ${from} AND ${day} IS NULL LIMIT 1`, [
        company,
        one.not,
      ]),
    );
    // Lines have a record of their own writing, or were written with theirs.
    const written = undated.rowCount
      ? await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query<{ id: string }>(
              `SELECT record_id AS id FROM platform.trust_business_change_documents
                WHERE tenant_id = $1 AND environment_id = $2
                  AND record_type = ANY($3::text[]) AND revision = 1
                  AND recorded_at >= $4::timestamptz`,
              [
                view.tenantId,
                view.environmentId,
                [one.entityId, one.lineEntityId],
                running.began,
              ],
            ),
        ).then(({ rows }) => rows.map(({ id }) => id))
      : [];
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{
        item: string;
        day: string | null;
        unit: string | null;
        makes: string | null;
        quantity: string;
      }>(
        `SELECT l.${storage.relation(line, one.flow.itemRelationId)}::text AS item,
                ${day}::text AS day,
                ${unit ? `nullif(trim(l.${quote(unit)}::text), '')` : 'NULL::text'} AS unit,
                ${one.making && plan ? `h.${storage.relation(host, plan.makes)}::text` : 'NULL::text'} AS makes,
                trim_scale(sum(greatest(l.${storage.column(line, one.flow.quantityFieldId)}::numeric, 0)))::text AS quantity
           ${from}
            AND (${day} >= $3::date OR (${day} IS NULL
              AND (l.${storage.id(line)} = ANY($4::uuid[]) OR h.${storage.id(host)} = ANY($4::uuid[]))))
          GROUP BY 1, 2, 3, 4`,
        [company, one.not, running.from, written],
      ),
    );
    for (const { item, quantity, makes, ...rest } of rows)
      if (quantity !== '0')
        found.push({
          itemId: item,
          quantity,
          ...rest,
          // Without a day it is of the running time, whatever it makes.
          ...(makes !== null && rest.day !== null && { makes }),
        });
  }
  const wanted = found.filter(({ itemId }) => units.has(itemId));
  const factorOf = await unitFactors(
    pool,
    queries,
    view,
    target,
    company,
    numbers.thingEntityId,
    [...new Set(wanted.filter((l) => l.unit !== null).map((l) => l.itemId))],
  );
  const uncounted = new Map<string, string>();
  const real = wanted.flatMap(({ unit, ...one }) => {
    const quantity = inUnit(one.quantity, unit, units.get(one.itemId)!, (own) =>
      factorOf(one.itemId, unit!, own),
    );
    if (quantity === null)
      uncounted.set(one.itemId, `${one.quantity} ${unit!} on real orders`);
    return quantity === null ? [] : [{ ...one, quantity }];
  });
  return { real, uncounted };
}
