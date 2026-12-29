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
import {
  countedFieldsOf,
  type ExpectedDeclaration,
  type ExpectedNumbers,
} from '../../canonical-model/src/expected-design.js';
import {
  standingNumbers,
  timeAfter,
  timeOf,
  TIMES_A_YEAR,
  TIMES_BACK,
  type ExpectedOfItem,
  type KeptNumber,
  type NumberHistory,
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
import { takenOf } from './made-plan-read.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { recordLabelFields } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';
import { unitCode, unitFactors } from './unit-factors-read.js';

export type ExpectedQueries = Pick<
  SemanticQueryGateway,
  'previewEligibility' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
>;
type Queries = ExpectedQueries;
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
            planEntityId: link(expected.plan)?.targetEntityId ?? null,
          },
        ]
      : [];
  });
}
/** The request a press keeps a number under: it follows from the record alone,
 * so the stored record of the write says that this press made it. */
export const keptRequestOf = (recordId: string) =>
  openedRecordKey(recordId, 'northstar.expected/kept request');

/** One press at a time keeps, or takes over, numbers of a thing in a company. */
export async function lockExpected(
  client: PoolClient,
  view: Pick<RequestRuntimeView, 'tenantId' | 'environmentId'>,
  { entityId }: Pick<ExpectedNumbers, 'entityId'>,
  company: string,
  ids: readonly string[],
): Promise<void> {
  for (const id of [...new Set(ids)].sort())
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('northstar.expected:' || $1, 0))",
      [
        JSON.stringify([
          view.tenantId,
          view.environmentId,
          company,
          entityId,
          id,
        ]),
      ],
    );
}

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
  /** These things alone; null: every one. */
  only: ReadonlySet<string> | null = null,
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
                  AND ($6::uuid[] IS NULL OR r.${linkOf(target, past.thing)} = ANY($6::uuid[]))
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
        only && [...only],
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
  ReadonlyMap<
    string,
    {
      readonly name: string;
      readonly unit: string;
      readonly leadDays: number | null;
    }
  >
> {
  const entity = entityOf(target, entityId);
  const { title, code } = recordLabelFields(view as never, entityId);
  const [name, short, unit, lead] = [
    title,
    code,
    fieldOf(entityId, 'base_unit'),
    fieldOf(entityId, 'lead_time_days'),
  ].map((id) => columnOf(entity, id));
  const text = (column: string | undefined) =>
    column ? `nullif(trim(t.${quote(column)}::text), '')` : 'NULL::text';
  const { rows } = await moduleRead(pool, view, (client) =>
    client.query<{
      id: string;
      name: string;
      unit: string;
      lead: string | null;
    }>(
      `SELECT t.${quote(entity.recordIdentity.column)}::text AS id,
              concat_ws(' · ', ${text(short)}, ${text(name)}) AS name,
              coalesce(${text(unit)}, '') AS unit, ${text(lead)} AS lead
         FROM ${tableOf(entity)} t WHERE ${live(entity, 't', '$1::uuid')}`,
      [company],
    ),
  );
  return new Map(
    rows.map((row) => [
      row.id,
      {
        name: row.name || 'One without a name',
        unit: row.unit,
        leadDays: row.lead === null ? null : Number(row.lead),
      },
    ]),
  );
}

/** A number that names a plan is tried in that one alone, while it is there;
 * any other counts in earnest. */
function inPlan(
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  plan: string,
): string {
  if (numbers.plan === undefined || numbers.planEntityId === null)
    return `${plan} IS NULL`;
  const entity = entityOf(target, numbers.planEntityId);
  const link = `r.${linkOf(target, numbers.plan)}`;
  return `CASE WHEN ${plan} IS NULL THEN ${link} IS NULL
               ELSE ${link} = ${plan} AND EXISTS (
                 SELECT 1 FROM ${tableOf(entity)} w
                  WHERE w.${quote(entity.recordIdentity.column)} = ${plan} AND ${live(entity, 'w', '$1::uuid')}) END`;
}

/** The numbers that count from the running week or month on, by thing. */
export async function readKept(
  pool: Pool,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
  from: string,
  /** The numbers tried in this plan; null: the real ones, which name none. Those
   * of an archived plan count nowhere, by the link that is stored. */
  plan: string | null = null,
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
          AND ${inPlan(target, numbers, '$4::uuid')}
          AND ${field(numbers.day, 'date')} < $3::date
          AND greatest(${field(numbers.day, 'date')}, ${field(numbers.until, 'date')}) >= $2::date
        LIMIT ${String(MOST + 1)}`,
      [
        company,
        from,
        timeAfter(from, numbers.every, TIMES_A_YEAR[numbers.every]),
        plan,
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
interface Write {
  readonly at: string;
  /** The first write, and it was that of the press. */
  readonly byPress: boolean;
  readonly byAssistant: boolean;
  /** The counted fields it wrote. */
  readonly values: ReadonlyMap<string, string | null>;
}
const countedOf = (numbers: ExpectedNumbers) => [
  numbers.thing,
  numbers.day,
  numbers.likely,
  ...(numbers.until ? [numbers.until] : []),
];
/** The stored records of the writes that made or changed a number, in order. */
async function writesOf(
  client: PoolClient,
  view: RequestRuntimeView,
  numbers: ExpectedNumbers,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, readonly Write[]>> {
  if (!recordIds.length) return new Map();
  const counted = countedOf(numbers);
  const { rows } = await client.query<{
    id: string;
    revision: string;
    request: string;
    at: Date;
    agent: boolean;
    values: Record<string, string | null>;
  }>(
    `SELECT d.record_id AS id, d.revision::text AS revision,
            d.request_id::text AS request, d.recorded_at AS at,
            bool_or(d.execution_principal_kind = 'AGENT' OR i.channel = 'AGENT') AS agent,
            jsonb_object_agg(c.value->>'fieldId', c.value#>>'{newState,value}') AS values
       FROM platform.trust_business_change_documents d
       JOIN platform.trust_action_invocations i
         ON (i.tenant_id, i.environment_id, i.invocation_id) = (d.tenant_id, d.environment_id, d.invocation_id)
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
  const found = new Map<string, Write[]>();
  for (const row of rows) {
    const own = found.get(row.id) ?? [];
    found.set(row.id, own);
    own.push({
      at: row.at.toISOString(),
      byPress: row.revision === '1' && row.request === keptRequestOf(row.id),
      byAssistant: row.agent,
      values: new Map(
        counted.flatMap((id) => {
          const audited = auditFieldId(id);
          return audited in row.values || row.revision === '1'
            ? [[id, row.values[audited] ?? null] as const]
            : [];
        }),
      ),
    });
  }
  return found;
}
/** What the stored records of its writes say of each number. */
const writtenOf = async (
  ...asked: Parameters<typeof writesOf>
): Promise<ReadonlyMap<string, Written>> =>
  new Map(
    [...(await writesOf(...asked))].map(([id, writes]) => [
      id,
      {
        byPress: writes[0]!.byPress,
        first: writes[0]!.values,
        last: writes.at(-1)!.at,
      },
    ]),
  );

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
  /** With the numbers of this plan above the real ones. */
  plan: string | null = null,
): Promise<ReadonlyMap<string, ExpectedOfItem>> {
  const kept = await readKept(
    pool,
    view,
    target,
    numbers,
    company,
    running.from,
  );
  const tried =
    plan === null
      ? null
      : await readKept(
          pool,
          view,
          target,
          numbers,
          company,
          running.from,
          plan,
        );
  const starts = startsFrom(running.from, numbers, TIMES_A_YEAR[numbers.every]);
  /** What counts in each time: the plan's own number, else the real one. */
  const countedOf = (thing: string) => {
    const real = standingNumbers(kept.get(thing) ?? [], numbers.every, starts);
    const inThis = standingNumbers(
      tried?.get(thing) ?? [],
      numbers.every,
      starts,
    );
    return starts.flatMap((from) => {
      const one = inThis.get(from) ?? real.get(from);
      return one ? [[from, one] as const] : [];
    });
  };
  return new Map(
    [...new Set([...kept.keys(), ...(tried?.keys() ?? [])])].map((thing) => [
      thing,
      {
        every: numbers.every,
        everything: numbers.everything === true,
        times: countedOf(thing).map(([from, standing]) => ({
          from,
          to: timeAfter(from, numbers.every),
          likely: standing.number.likely,
          whose: whoseWords(standing),
        })),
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

/** The fields that are counted of them. */
export const eatenFields = (
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
) =>
  countedFieldsOf(
    view.projections.surface.payload,
    numbers,
    eating(view, target, numbers).map(({ flow }) => flow),
  );

/** Lines that were finished after a part of them went out, and that part. Where
 * nothing of a line is known to have gone out, the whole of it counts: a company
 * that closes orders without saying what went out is no company without orders. */
async function finishedInPart(
  client: PoolClient,
  { flow }: Orders,
  lines: { readonly text: string; readonly values: readonly unknown[] },
  taken: (
    client: PoolClient,
    operationId: string,
    hostIds: readonly string[],
  ) => Promise<ReadonlyMap<string, string>>,
): Promise<readonly { readonly line: string; readonly done: string }[]> {
  if (!flow.settledFieldId && !flow.settledStockOperationId) return [];
  const { rows } = await client.query<{
    line: string;
    host: string;
    quantity: string;
    done: string | null;
  }>(lines.text, [...lines.values]);
  const owed =
    flow.settledStockOperationId && rows.length
      ? await taken(client, flow.settledStockOperationId, [
          ...new Set(rows.map(({ host }) => host)),
        ])
      : null;
  return rows.flatMap(({ line, quantity, done }) => {
    const whole = exactUnits(quantity);
    const out = owed
      ? whole - exactUnits(owed.get(line) ?? '0')
      : exactUnits(done ?? '0');
    return out > 0n && out < whole ? [{ line, done: exactDecimal(out) }] : [];
  });
}

/** What was really ordered, as `readReal` found it. */
export interface RealRead {
  readonly real: readonly PlanNeed[];
  /** Items with a line nobody can count, and that line in words. */
  readonly uncounted: ReadonlyMap<string, string>;
  /** The first day of the week or month in which records that make something, and
   * their lines, were written, by ID: drafts too, which are no real orders. */
  readonly written: ReadonlyMap<string, string>;
}
/**
 * What was really ordered from the running week or month on: whole lines, open
 * or finished, by the day the plan itself uses. A line without a day belongs to
 * the time it was written in, so an old open one does not eat up each new week;
 * one of a record that makes something carries that time beside its day, for the
 * day it should begin may be over (`made-plan.ts`). Of a line that was finished
 * after a part of it went out, that part alone counts: the rest is not coming,
 * and written again on another order it would count twice.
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
  /** The weeks or months that are looked at, the earliest first. */
  times: readonly Pick<RunningTime, 'from' | 'began'>[] = [running],
): Promise<RealRead> {
  const neededOn = neededOnOf(view.projections.surface.payload);
  const plan = madePlanOf(view.projections.surface.payload);
  const storage = new LineStockStorage(target);
  const found: (PlanNeed & { readonly unit: string | null })[] = [];
  const makingWritten = new Map<string, string>();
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
    const lineId = `l.${storage.id(line)}`;
    const hostId = `h.${storage.id(host)}`;
    const from = (joined = '') => `FROM ${storage.table(line)} l
      JOIN ${storage.table(host)} h
        ON h.tenant_id = l.tenant_id AND h.environment_id = l.environment_id
       AND h.${storage.company(host)} = l.${storage.company(line)}
       AND ${hostId} = l.${storage.relation(line, one.flow.parentRelationId)}
      ${joined}
     WHERE ${live(line, 'l', '$1::uuid')} AND ${live(host, 'h', '$1::uuid')}
       AND l.${storage.relation(line, one.flow.itemRelationId)} IS NOT NULL
       AND NOT (h.${storage.column(host, one.flow.stateFieldId)}::text = ANY($2::text[]))`;
    const undated =
      one.making ||
      (
        await moduleRead(pool, view, (client) =>
          client.query(`SELECT 1 ${from()} AND ${day} IS NULL LIMIT 1`, [
            company,
            one.not,
          ]),
        )
      ).rowCount;
    // Lines have a record of their own writing, or were written with theirs.
    const written = undated
      ? await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query<{ id: string; at: Date }>(
              `SELECT record_id AS id, recorded_at AS at FROM platform.trust_business_change_documents
                WHERE tenant_id = $1 AND environment_id = $2
                  AND record_type = ANY($3::text[]) AND revision = 1
                  AND recorded_at >= $4::timestamptz`,
              [
                view.tenantId,
                view.environmentId,
                [one.entityId, one.lineEntityId],
                times[0]!.began,
              ],
            ),
        ).then(({ rows }) => rows)
      : [];
    /** The first day of the week or month each was written in. */
    const writtenIn = new Map(
      written.map(({ id, at }) => [
        id,
        times.findLast(({ began }) => began <= at)!.from,
      ]),
    );
    if (one.making)
      for (const [id, first] of writtenIn) makingWritten.set(id, first);
    /** It, or the record it stands on, was written in a time that is looked at. */
    const mine = `(${lineId} = ANY($4::uuid[]) OR ${hostId} = ANY($4::uuid[]))`;
    const asked = [company, one.not, times[0]!.from, [...writtenIn.keys()]];
    const whole = `greatest(l.${storage.column(line, one.flow.quantityFieldId)}::numeric, 0)`;
    const quantity = `trim_scale(coalesce(part.done, ${whole}))::text`;
    const columns = `l.${storage.relation(line, one.flow.itemRelationId)}::text AS item,
                ${unit ? `nullif(trim(l.${quote(unit)}::text), '')` : 'NULL::text'} AS unit,
                ${one.making && plan ? `h.${storage.relation(host, plan.makes)}::text` : 'NULL::text'} AS makes,
                ${day}::text AS day`;
    interface RealRow {
      readonly item: string;
      readonly unit: string | null;
      readonly makes: string | null;
      readonly day: string | null;
      readonly quantity: string;
    }
    const { dated, own } = await moduleRead(pool, view, async (client) => {
      const parts = await finishedInPart(
        client,
        one,
        {
          text: `SELECT ${lineId}::text AS line, ${hostId}::text AS host, ${whole}::text AS quantity,
                      ${one.flow.settledFieldId ? `greatest(coalesce(l.${storage.column(line, one.flow.settledFieldId)}::numeric, 0), 0)::text` : 'NULL::text'} AS done
                 ${from()} AND NOT (h.${storage.column(host, one.flow.stateFieldId)}::text = ANY($5::text[]))
                  AND (${day} >= $3::date OR ${mine})`,
          values: [...asked, one.flow.states],
        },
        (at, operationId, hostIds) =>
          takenOf(
            at,
            target,
            view.projections.operation.payload,
            operationId,
            company,
            hostIds,
          ),
      );
      const joined = from(
        'LEFT JOIN unnest($5::uuid[], $6::numeric[]) AS part(line, done) ON part.line = ' +
          lineId,
      );
      const values = [
        ...asked,
        parts.map((p) => p.line),
        parts.map((p) => p.done),
      ];
      return {
        dated: await client.query<RealRow>(
          `SELECT item, unit, makes, day, trim_scale(sum(quantity::numeric))::text AS quantity
             FROM (SELECT ${columns}, ${quantity} AS quantity
                     ${joined} AND ${day} >= $3::date
                       AND ($4::uuid[] IS NULL OR ${one.making ? `NOT ${mine}` : 'true'})) every
            GROUP BY 1, 2, 3, 4`,
          values,
        ),
        own: writtenIn.size
          ? await client.query<
              RealRow & { readonly line: string; readonly host: string }
            >(
              `SELECT ${columns}, ${quantity} AS quantity,
                      ${lineId}::text AS line, ${hostId}::text AS host
                 ${joined} AND $3::date IS NOT NULL
                  AND ${one.making ? 'true' : `${day} IS NULL`} AND ${mine}`,
              values,
            )
          : { rows: [] },
      };
    });
    for (const { item, makes, ...rest } of dated.rows)
      found.push({
        itemId: item,
        ...rest,
        ...(makes !== null && { makes, written: null }),
      });
    for (const {
      item,
      line: id,
      host: of,
      makes,
      day: on,
      ...rest
    } of own.rows) {
      const first = writtenIn.get(id) ?? writtenIn.get(of)!;
      found.push({
        itemId: item,
        ...rest,
        ...(makes === null
          ? { day: on !== null && on >= times[0]!.from ? on : first }
          : { day: on, makes, written: first }),
      });
    }
  }
  const wanted = found.filter(
    ({ itemId, quantity }) => units.has(itemId) && quantity !== '0',
  );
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
  return { real, uncounted, written: makingWritten };
}

/** Every write of every number of a company, archived ones too, by the thing
 * each was about. A number put there past the program has no stored write and
 * says nothing of what counted when. */
export async function readHistories(
  pool: Pool,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  numbers: ExpectedNumbers,
  company: string,
): Promise<ReadonlyMap<string, readonly NumberHistory[]>> {
  const entity = entityOf(target, numbers.entityId);
  const { rows } = await moduleRead(pool, view, (client) =>
    client.query<{ id: string; made_by: string | null; gone: Date | null }>(
      `SELECT r.${quote(entity.recordIdentity.column)}::text AS id,
              nullif(trim(r.${quote(columnOf(entity, numbers.madeBy)!)}::text), '') AS made_by,
              r.${quote(entity.archive.archivedAtColumn)} AS gone
         FROM ${tableOf(entity)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${quote(entity.legalEntity!.column)} = $1::uuid
          AND ${inPlan(target, numbers, 'NULL::uuid')}
        LIMIT ${String(MOST + 1)}`,
      [company],
    ),
  );
  if (rows.length > MOST) throw new TooMuchPast();
  const written = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      writesOf(
        client,
        view,
        numbers,
        rows.map(({ id }) => id),
      ),
  );
  const found = new Map<string, NumberHistory[]>();
  for (const { id, made_by: method, gone } of rows) {
    const own = written.get(id);
    if (!own) continue;
    const now = new Map<string, string | null>();
    const history: NumberHistory = {
      recordId: id,
      method,
      archived: gone?.toISOString() ?? null,
      byPress: own[0]!.byPress,
      writes: own.map(({ values, at, byAssistant }) => {
        for (const [field, value] of values) now.set(field, value);
        return {
          at,
          byAssistant,
          thing: now.get(numbers.thing) ?? null,
          day: now.get(numbers.day) ?? null,
          likely: now.get(numbers.likely) ?? null,
          until: (numbers.until && now.get(numbers.until)) ?? null,
        };
      }),
    };
    for (const thing of new Set(history.writes.map((one) => one.thing)))
      if (thing !== null)
        found.set(thing, [...(found.get(thing) ?? []), history]);
  }
  return found;
}
