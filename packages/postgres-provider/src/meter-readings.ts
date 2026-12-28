/**
 * SERVICE-DUE-1: the stored readings of a meter, and the check on a write.
 *
 * A reading is a record of a declared type that carries a number, its day and
 * a link to the record with the meter. ONE order (`READING_ORDER`) serves the
 * check here and the count in due-again-read.ts: by day, and within a day by
 * value. Records hold no time of day, and a day with a new meter, or with a
 * lower reading and its reason, could be told in more than one way. The order
 * is right for every day `placedReadings` does not name as doubtful; a day it
 * names is refused when it is written and "not known" when it is counted.
 *
 * The check runs inside the shared record writer, in the write's own
 * transaction, so a page, an import, a button, the assistant and a linked step
 * all meet it: a reading lower than the one before it is refused unless it
 * says why or says the meter is new. Two people who write readings of one
 * meter at one time wait for each other on one key.
 */
import type { PoolClient } from 'pg';

import {
  dueAgainOf,
  nameKey,
  sameMeter,
  toTell,
  type BoundDueRule,
  type BoundMeterReading,
} from '../../canonical-model/src/due-again.js';
import type {
  StorageEntityTarget,
  StorageTargetPayloadV1,
} from '../../compiler/src/storage.js';

export const METER_READING_REFUSED = 'MODULE_METER_READING_REFUSED';

const quoted = (identifier: string) => {
  if (!/^[a-z_][a-z0-9_]*$/u.test(identifier))
    throw new Error(`meter storage identifier is invalid: ${identifier}`);
  return `"${identifier}"`;
};

/** Physical names of one company-owned type, from the pinned storage. */
export function dueStorage(
  storage: StorageTargetPayloadV1,
  entityId: string,
  /** `shared`: also a type that belongs to all companies together. */
  also?: 'shared',
) {
  const entity: StorageEntityTarget | undefined = storage.entities.find(
    (e) => e.entityId === entityId,
  );
  if (!entity || (!entity.legalEntity && also !== 'shared'))
    throw new Error(`due storage is missing ${entityId}`);
  const column = (id: string) => {
    const name =
      entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
      entity.derivedStateFields.find((c) => c.fieldId === id)?.physicalName ??
      storage.relations.find(
        (r) => r.relationId === id && r.sourceEntityId === entityId,
      )?.relationColumn.physicalName;
    if (!name) throw new Error(`due storage is missing ${id}`);
    return quoted(name);
  };
  const id = quoted(entity.recordIdentity.column);
  const archived = quoted(entity.archive.archivedAtColumn);
  return {
    table: `north_star_module.${quoted(entity.physicalTableName)}`,
    column,
    id,
    archived,
    /** Live rows of one company; `$1` is the company in every read here. */
    live: (alias: string) =>
      `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
       AND ${alias}.environment_id = north_star_internal.trusted_environment_id()
       AND ${entity.legalEntity ? `${alias}.legal_entity_id = $1::uuid` : '$1::uuid IS NOT NULL'} AND ${alias}.${archived} IS NULL`,
  };
}

/** The declared sources of one meter of one record type. */
export const sourcesOf = (
  readings: readonly BoundMeterReading[],
  ownerEntityId: string,
  meter: string,
) =>
  readings.filter(
    (r) => r.ownerEntityId === ownerEntityId && sameMeter(r.meter, meter),
  );

/** The one order of the readings of a meter; see `placedReadings`. */
export const READING_ORDER = 'day, value, fresh DESC, record_id';
/** A day as a number, so a day and its value are compared as one pair. */
export const DAY_NUMBER = (day: string) =>
  `(${day} - DATE '2000-01-01')::numeric`;

/**
 * Steps of a statement (CTEs) over the readings named `from`, each step's name
 * starting with `as`: `latest` (the last reading of each meter), `special`
 * (days with a new meter or a reason), `beside` (every reading of those days),
 * `placed` (the last reading before such a day), `after` (the first later day
 * with a reading below each figure of `starts`, a query of `owner_id, day,
 * mark, figure`), `sunk` (those figures that are themselves lower than the last
 * reading of an earlier day, while no reading of their own day tells it) and
 * `doubtful`, the days on which `READING_ORDER` cannot be known.
 *
 * Beside a new meter an ordinary reading lower than the one of the earlier
 * day can only be from the new meter, and one lower than the new meter's first
 * only from the old one: by value is then their true order. What stays open:
 * - two new meters, two reasons, or one of each on one day;
 * - beside a new meter, a reading that could be from either one;
 * - a reading higher than the one with a reason, unless it is lower than the
 *   one of the earlier day: then it can only have come after;
 * - an earlier day that itself has such company, for what was last then.
 *
 * What it costs: one pass over all readings, and one join of every special
 * reading and every start with ALL readings of its own meter. The work grows
 * with (starts + special readings) x (readings of that meter), summed over the
 * meters: a reason on each of 300 readings of a meter is 300 x 300 pairs.
 * Those days are asked for from the tables themselves and not from a step, so
 * that PostgreSQL may share that pass among its workers.
 */
export const placedReadings = (
  from: string,
  as: string,
  starts?: string,
): string =>
  `${as}latest AS MATERIALIZED (SELECT owner_id, max(ARRAY[${DAY_NUMBER('day')}, value]) AS last
    FROM ${from} GROUP BY owner_id),
  ${as}passed AS MATERIALIZED (SELECT m.owner_id, m.day, m.mark, m.special, m.figure,
      max(ARRAY[${DAY_NUMBER('r.day')}, r.value]) FILTER (WHERE m.special AND r.day < m.day) AS last,
      min(r.day) FILTER (WHERE r.day > m.day AND r.value < m.figure) AS below,
      max(r.day) FILTER (WHERE NOT m.special AND r.day < m.day) AS earlier,
      max(r.day) FILTER (WHERE r.day < m.day AND r.value > m.figure) AS above,
      COALESCE(bool_or(r.day = m.day AND r.value <= m.figure), false) AS told_there,
      array_agg(r.value) FILTER (WHERE m.special AND r.day = m.day) AS told,
      array_agg(r.fresh) FILTER (WHERE m.special AND r.day = m.day) AS begun,
      array_agg(r.reasoned) FILTER (WHERE m.special AND r.day = m.day) AS explained
    FROM (SELECT owner_id, day, record_id AS mark, true AS special, NULL::numeric AS figure FROM ${from} WHERE noted AND (fresh OR reasoned)${
      starts
        ? ` UNION ALL SELECT owner_id, day, mark, false, figure FROM (${starts}) asked`
        : ''
    }) m JOIN ${from} r ON r.owner_id = m.owner_id
   GROUP BY m.owner_id, m.day, m.mark, m.special, m.figure),
  ${as}placed AS MATERIALIZED (SELECT DISTINCT ON (owner_id, day) * FROM ${as}passed WHERE special ORDER BY owner_id, day, mark),
  ${as}after AS MATERIALIZED (SELECT mark, below FROM ${as}passed WHERE NOT special AND below IS NOT NULL),
  ${as}sunk AS MATERIALIZED (SELECT mark, day, figure, above FROM ${as}passed
     WHERE NOT special AND above = earlier AND NOT told_there),
  ${as}beside AS MATERIALIZED (SELECT p.owner_id, p.day, x.value, x.fresh, x.reasoned, cardinality(p.told) AS company
    FROM ${as}placed p, unnest(p.told, p.begun, p.explained) AS x(value, fresh, reasoned)),
  ${as}special AS MATERIALIZED (SELECT owner_id, day,
      count(*) FILTER (WHERE fresh) AS news,
      count(*) FILTER (WHERE reasoned AND NOT fresh) AS whys,
      min(value) FILTER (WHERE fresh) AS new_value,
      min(value) FILTER (WHERE reasoned AND NOT fresh) AS why_value
    FROM ${as}beside GROUP BY owner_id, day),
  ${as}doubtful AS MATERIALIZED (SELECT DISTINCT b.owner_id, b.day
    FROM ${as}beside b
    JOIN ${as}special s ON s.owner_id = b.owner_id AND s.day = b.day
    LEFT JOIN ${as}placed k ON k.owner_id = b.owner_id AND k.day = b.day
    LEFT JOIN ${as}placed c ON c.owner_id = b.owner_id AND ${DAY_NUMBER('c.day')} = k.last[1] AND cardinality(c.told) > 1
   WHERE b.company > 1 AND (s.news + s.whys > 1 OR c.day IS NOT NULL
      OR (NOT b.fresh AND NOT b.reasoned AND CASE WHEN s.news = 1
            THEN (k.last IS NULL OR b.value >= k.last[2]) = (b.value >= s.new_value)
            ELSE b.value > s.why_value AND (k.last IS NULL OR b.value >= k.last[2]) END)))`;

/**
 * Every live reading of a meter, one row each; `where` narrows by owner.
 * `noted` holds for every reading that is `fresh` or `reasoned`, in terms
 * PostgreSQL has counts for: it then knows how few they are. `markable` says
 * whether its type can say that a meter is new at all.
 */
export function readingRows(
  storage: StorageTargetPayloadV1,
  sources: readonly BoundMeterReading[],
  where: (ownerColumn: string) => string = () => 'true',
): string {
  return sources
    .map((source) => {
      const at = dueStorage(storage, source.entityId);
      const owner = 'r.' + at.column(source.relationId);
      return `SELECT '${source.entityId}'::text AS entity_id, ${owner} AS owner_id, r.${at.id} AS record_id,
           r.${at.column(source.dayFieldId)}::date AS day,
           r.${at.column(source.readingFieldId)}::numeric AS value,
           ${source.newMeterFieldId === undefined ? 'false' : `COALESCE(r.${at.column(source.newMeterFieldId)}, false)`} AS fresh,
           (COALESCE(btrim(r.${at.column(source.reasonFieldId)}), '') <> '') AS reasoned,
           (${source.newMeterFieldId === undefined ? '' : `r.${at.column(source.newMeterFieldId)} IS TRUE OR `}r.${at.column(source.reasonFieldId)} IS NOT NULL) AS noted,
           ${String(source.newMeterFieldId !== undefined)} AS markable
         FROM ${at.table} r
        WHERE ${at.live('r')} AND ${owner} IS NOT NULL
          AND r.${at.column(source.dayFieldId)} IS NOT NULL
          AND r.${at.column(source.readingFieldId)} IS NOT NULL
          AND ${where(owner)}`;
    })
    .join('\n UNION ALL ');
}

export interface MeterWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly patch: Readonly<Record<string, unknown>>;
  readonly relations: Readonly<Record<string, unknown>>;
  readonly linkSet?:
    { readonly relationId: string; readonly target: string | null } | undefined;
  readonly company: () => Promise<string | null>;
  /** Whether the person who writes may open this list in this company. */
  readonly mayOpen: (queryId: string, company: string) => Promise<boolean>;
}

/** One reading as it stands, or as it will be written. */
interface Shape {
  readonly owner: string | null;
  readonly day: string | null;
  readonly value: string | null;
  readonly fresh: boolean;
  readonly reason: string;
}
const sameShape = (a: Shape, b: Shape) =>
  a.owner === b.owner &&
  a.day === b.day &&
  (a.value === null ? null : plain(a.value)) ===
    (b.value === null ? null : plain(b.value)) &&
  a.fresh === b.fresh &&
  a.reason === b.reason;

/**
 * Whether a day is still to come. The latest day it can be anywhere is asked;
 * the company's own day decides when it starts to count.
 */
async function toCome(client: PoolClient, day: string): Promise<boolean> {
  const { rows } = await client.query<{ late: boolean }>(
    `SELECT $1::date > ((transaction_timestamp() AT TIME ZONE 'UTC') + interval '14 hours')::date AS late`,
    [day],
  );
  return rows[0]?.late !== false;
}

/**
 * The first "last done" a record says of itself is a day that has been: one
 * to come would hide every finished follow-up until then. Asked only of a
 * write that changes it, so an old record can still be corrected elsewhere.
 */
async function requireFirstDay(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  rules: readonly BoundDueRule[],
  write: MeterWrite,
  refuse: (message: string) => Error,
): Promise<void> {
  const starts = new Map(
    rules.flatMap(({ entityId, start }) =>
      start && entityId === write.entityId
        ? [[start.dayFieldId, start.dayLabel ?? 'The day'] as const]
        : [],
    ),
  );
  for (const [fieldId, label] of starts) {
    const day = write.patch[fieldId];
    if (typeof day !== 'string' || day === '' || !(await toCome(client, day)))
      continue;
    if (write.effectKind !== 'createRecordEffect') {
      const company = await write.company();
      if (company === null)
        throw new Error('due check could not resolve the write company');
      const at = dueStorage(storage, write.entityId);
      const { rows } = await client.query<{ same: boolean | null }>(
        `SELECT r.${at.column(fieldId)}::date = $3::date AS same FROM ${at.table} r
          WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
            AND r.environment_id = north_star_internal.trusted_environment_id()
            AND r.legal_entity_id = $1::uuid AND r.${at.id} = $2::uuid`,
        [company, write.recordId, day],
      );
      if (rows[0]?.same === true) continue;
    }
    throw refuse(
      `${label} is in the future. It is the day this was last done: today or an earlier day.`,
    );
  }
}

/**
 * Refuses a write that would let a meter go backwards without a word. Only a
 * write that changes the reading itself is checked. An edit page sends every
 * box it shows, so what is sent is compared with what is stored: correcting
 * the name of an old record never brings up its reading.
 */
export async function requireMeterReading(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  write: MeterWrite,
  refuse: (message: string) => Error,
): Promise<void> {
  const { readings, rules } = dueAgainOf(surfacePayload);
  await requireFirstDay(client, storage, rules, write, refuse);
  const own = readings.filter((r) => r.entityId === write.entityId);
  if (own.length === 0) return;
  const { effectKind } = write;
  const creating = effectKind === 'createRecordEffect';
  const archiving = effectKind === 'archiveRecordEffect';
  const restoring = effectKind === 'restoreRecordEffect';
  for (const source of own) {
    const touched = [
      source.dayFieldId,
      source.readingFieldId,
      source.reasonFieldId,
      ...(source.newMeterFieldId === undefined ? [] : [source.newMeterFieldId]),
    ];
    if (
      !creating &&
      !archiving &&
      !restoring &&
      !touched.some((id) => Object.hasOwn(write.patch, id)) &&
      !Object.hasOwn(write.relations, source.relationId) &&
      write.linkSet?.relationId !== source.relationId
    )
      continue;
    const company = await write.company();
    if (company === null)
      throw new Error('meter check could not resolve the write company');
    const at = dueStorage(storage, source.entityId);
    const stored = creating
      ? undefined
      : (
          await client.query<{
            owner: string | null;
            day: string | null;
            value: string | null;
            fresh: boolean | null;
            reason: string | null;
          }>(
            `SELECT r.${at.column(source.relationId)}::text AS owner,
                    to_char(r.${at.column(source.dayFieldId)}, 'YYYY-MM-DD') AS day,
                    r.${at.column(source.readingFieldId)}::text AS value,
                    ${source.newMeterFieldId === undefined ? 'false' : `r.${at.column(source.newMeterFieldId)}`} AS fresh,
                    r.${at.column(source.reasonFieldId)} AS reason
               FROM ${at.table} r
              WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
                AND r.environment_id = north_star_internal.trusted_environment_id()
                AND r.legal_entity_id = $1::uuid AND r.${at.id} = $2::uuid`,
            [company, write.recordId],
          )
        ).rows[0];
    const after = (fieldId: string | undefined, before: unknown) =>
      fieldId !== undefined && Object.hasOwn(write.patch, fieldId)
        ? write.patch[fieldId]
        : before;
    const text = (value: unknown) =>
      value === null || value === undefined || value === ''
        ? null
        : String(value as string | number | boolean);
    const shape = (
      owner: string | null,
      day: string | null,
      value: string | null,
      fresh: unknown,
      reason: unknown,
    ): Shape => ({
      owner,
      day,
      value,
      fresh: fresh === true || fresh === 'true',
      reason: (text(reason) ?? '').trim(),
    });
    const was = stored
      ? shape(
          stored.owner,
          stored.day,
          stored.value,
          stored.fresh,
          stored.reason,
        )
      : null;
    const next = archiving
      ? null
      : shape(
          write.linkSet?.relationId === source.relationId
            ? write.linkSet.target
            : Object.hasOwn(write.relations, source.relationId)
              ? text(write.relations[source.relationId])
              : (stored?.owner ?? null),
          text(after(source.dayFieldId, stored?.day)),
          text(after(source.readingFieldId, stored?.value)),
          after(source.newMeterFieldId, stored?.fresh),
          after(source.reasonFieldId, stored?.reason),
        );
    if (!restoring && was && next && sameShape(was, next)) continue;
    const old = restoring ? null : was;
    if (next?.value != null && next.owner !== null) {
      if (next.day === null)
        throw refuse(
          `Fill in ${source.dayLabel}: ${source.readingLabel} counts from its day.`,
        );
      if (await toCome(client, next.day))
        throw refuse(
          `${source.dayLabel} is in the future. A reading is of today or an earlier day.`,
        );
    }
    const meters = [
      ...new Set([old?.owner, next?.owner].filter((x) => x != null)),
    ].sort();
    for (const owner of meters)
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended(
           'northstar.meter:' || north_star_internal.trusted_tenant_id()::text
           || '|' || north_star_internal.trusted_environment_id()::text
           || '|' || $1::text || '|' || $2::text || '|' || $3::text, 0))`,
        [company, owner, nameKey(source.meter)],
      );
    const rows = readingRows(
      storage,
      sourcesOf(readings, source.ownerEntityId, source.meter),
      (owner) => `${owner} = $2::uuid`,
    );
    const { meter } = source;
    const wayOut = `Say why in ${source.reasonLabel}${source.newMeterLabel === undefined ? '' : `, or say with ${source.newMeterLabel} that this is the first reading of a new meter`}.`;
    for (const owner of meters) {
      const mine =
        next?.value != null && next.day !== null && next.owner === owner;
      // The meter as it stands, and as it will stand: every reading that will
      // be lower than the one before it without a word, and was not so yet.
      const { rows: found } = await client.query<Found>(
        `WITH stored AS MATERIALIZED (${rows}),
          planned AS MATERIALIZED (
            SELECT owner_id, record_id, entity_id, day, value, fresh, reasoned, noted FROM stored WHERE record_id <> $3::uuid
            UNION ALL SELECT $2::uuid, $3::uuid, $4::text, $5::date, $6::numeric, $7::boolean, $8::boolean, true WHERE $9::boolean),
          ${placedReadings('planned', 'planned_')},
          before AS (SELECT record_id, NOT fresh AND NOT reasoned AND value < lag(value) OVER (ORDER BY ${READING_ORDER}) AS lower FROM stored),
          steps AS (SELECT *, lag(record_id) OVER told AS last_id, lag(entity_id) OVER told AS last_entity,
              lag(value) OVER told AS last_value, lag(day) OVER told AS last_day
            FROM planned WINDOW told AS (ORDER BY ${READING_ORDER}))
         SELECT record_id = $3::uuid AS own, last_id = $3::uuid AS "afterOwn",
                entity_id AS "entityId", value::text AS value, to_char(day, 'YYYY-MM-DD') AS day,
                last_entity AS "lastEntity", last_value::text AS "lastValue", to_char(last_day, 'YYYY-MM-DD') AS "lastDay",
                false AS doubtful, false AS "newMeterDay"
           FROM steps
          WHERE NOT fresh AND NOT reasoned AND value < last_value
            AND (record_id = $3::uuid OR record_id NOT IN (SELECT record_id FROM before WHERE lower))
         UNION ALL
         SELECT true, false, NULL, NULL, NULL, NULL, NULL, NULL, true, s.news > 0
           FROM planned_doubtful d JOIN planned_special s ON s.day = d.day
          WHERE $9::boolean AND d.day = $5::date
          ORDER BY own DESC, doubtful, "afterOwn" DESC, day`,
        [
          company,
          owner,
          write.recordId,
          write.entityId,
          mine ? next.day : null,
          mine ? next.value : null,
          mine && next.fresh,
          mine && next.reason !== '',
          mine,
        ],
      );
      const wrong = found[0];
      if (
        mine &&
        !wrong?.doubtful &&
        (next.fresh || (wrong?.own && !next.reason))
      ) {
        const told = await earlierFirstFigure(
          client,
          storage,
          { readings, rules },
          source,
          rows,
          [company, owner, write.recordId, next.day, next.value],
        );
        if (told)
          throw refuse(
            firstFigureWords(
              told,
              source,
              await write.mayOpen(told.rule.listQueryId, company),
            ),
          );
      }
      if (!wrong) continue;
      // A figure is named only when it stands on a record of the type being
      // written, and only to a person who may open that list: somebody who may
      // add readings and not read them is told what to do, not what stands.
      const seen =
        wrong.lastValue !== null &&
        (await write.mayOpen(source.listQueryId, company));
      const named = (
        entityId: string | null,
        value: string | null,
        day: string | null,
      ) =>
        seen && entityId === write.entityId && value !== null
          ? `: ${plain(value)} on ${String(day)}`
          : '';
      if (wrong.doubtful) {
        const day = next!.day!;
        throw refuse(
          !wrong.newMeterDay
            ? `On ${day} ${meter} has a reading that says why it is lower beside another one, and the day alone cannot tell which came first. If that reason no longer holds, clear it there. Otherwise correct the wrong reading itself, or give one of them another day.`
            : next!.fresh
              ? `On ${day} ${meter} has another reading, and the day alone cannot tell whether it is from the old meter or the new one. Give the old meter's last reading an earlier day.`
              : `On ${day} ${meter} began on a new meter, and the day alone cannot tell which meter this reading is from. Give it an earlier day if it is from the old meter, a later one if it is from the new meter.`,
        );
      }
      if (wrong.own)
        throw refuse(
          `The last reading of ${meter} is higher than this one${named(wrong.lastEntity, wrong.lastValue, wrong.lastDay)}. ${wayOut}`,
        );
      if (wrong.afterOwn)
        throw refuse(
          `A later reading of ${meter} is lower than this one${named(wrong.entityId, wrong.value, wrong.day)}. Correct this one, or give the later reading its reason first.`,
        );
      throw refuse(
        `Without this reading ${meter} would go down without a word: the reading after it is lower than the one before it. Give the later reading its reason first.`,
      );
    }
  }
}

interface FirstFigure {
  readonly rule: BoundDueRule;
  readonly tell: BoundMeterReading;
  readonly title: string;
  readonly day: string;
  readonly figure: string;
}

/**
 * The type on which a person tells the reading a first figure stands for: one
 * that can say the meter is new, and rather a small record than the follow-up.
 */
export const tellingType = (
  readings: readonly BoundMeterReading[],
  rule: BoundDueRule,
): BoundMeterReading | undefined => {
  const all = rule.use
    ? sourcesOf(readings, rule.about?.entityId ?? rule.entityId, rule.use.meter)
    : [];
  const marks = all.filter((r) => r.newMeterFieldId !== undefined);
  const best = marks.length > 0 ? marks : all;
  return best.find((r) => r.entityId !== rule.followUp.entityId) ?? best[0];
};

/**
 * A first figure on a record that is due (`startReading`), of a day before the
 * reading being written (`$4`, `$5`), at which the meter already went down and
 * which no reading tells. The reading being written is then not the first one
 * of a new meter: marked as such, the use from that figure to it would be lost.
 */
async function earlierFirstFigure(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { readings, rules }: ReturnType<typeof dueAgainOf>,
  source: BoundMeterReading,
  readingsOfMeter: string,
  values: readonly unknown[],
): Promise<FirstFigure | null> {
  const starts = rules.flatMap((rule, at) => {
    const { start, use, about, entityId } = rule;
    if (
      !use ||
      start?.readingFieldId === undefined ||
      (about?.entityId ?? entityId) !== source.ownerEntityId ||
      !sameMeter(use.meter, source.meter)
    )
      return [];
    const due = dueStorage(storage, entityId);
    const owner = rule.aboutRelationId
      ? due.column(rule.aboutRelationId)
      : due.id;
    return [
      `SELECT ${String(at)} AS rule_no, d.${due.column(rule.titleFieldId)}::text AS title,
              d.${due.column(start.dayFieldId)}::date AS day, d.${due.column(start.readingFieldId)}::numeric AS figure
         FROM ${due.table} d WHERE ${due.live('d')} AND d.${owner} = $2::uuid`,
    ];
  });
  if (starts.length === 0) return null;
  const { rows } = await client.query<{
    rule_no: number;
    title: string | null;
    day: string;
    figure: string;
  }>(
    `WITH others AS MATERIALIZED (SELECT * FROM (${readingsOfMeter}) every_reading WHERE record_id <> $3::uuid)
     SELECT f.rule_no, f.title, to_char(f.day, 'YYYY-MM-DD') AS day, f.figure::text AS figure
       FROM (${starts.join(' UNION ALL ')}) f
      WHERE f.day < $4::date AND f.figure <= $5::numeric
        AND f.figure < (SELECT o.value FROM others o WHERE o.day < f.day ORDER BY o.day DESC, o.value DESC LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM others o WHERE o.day < $4::date
              AND (o.day > f.day OR (o.day = f.day AND o.value <= f.figure)))
      ORDER BY f.day, f.title, f.rule_no LIMIT 1`,
    [...values],
  );
  const [row] = rows;
  const rule = row && rules[row.rule_no];
  if (!rule) return null;
  return {
    rule,
    tell: tellingType(readings, rule) ?? source,
    title: row.title ?? '',
    day: row.day,
    figure: row.figure,
  };
}

/** The figure is named only to a person who may open the list it stands in. */
function firstFigureWords(
  { rule, tell, title, day, figure }: FirstFigure,
  source: BoundMeterReading,
  seen: boolean,
): string {
  const field = rule.start?.readingLabel ?? 'The first figure';
  if (!seen)
    return `${source.meter} already went down at a first figure on a ${rule.entityLabel}, before this reading, so this is not the first one after it. Ask a person who may open that ${rule.entityLabel} to add its figure as a reading first.`;
  return `“${field}” of “${title}” is ${plain(figure)} on ${day}, already lower than the reading of ${source.meter} before it, so this reading is not the first one after that. First ${toTell(tell, day, plain(figure))}, or correct the wrong figure.`;
}

interface Found {
  readonly own: boolean;
  readonly afterOwn: boolean;
  readonly entityId: string | null;
  readonly value: string | null;
  readonly day: string | null;
  readonly lastEntity: string | null;
  readonly lastValue: string | null;
  readonly lastDay: string | null;
  readonly doubtful: boolean;
  readonly newMeterDay: boolean;
}

/** 620.0000 as 620; the digits are never rounded. */
export const plain = (value: string) =>
  value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
