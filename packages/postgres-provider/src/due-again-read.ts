/**
 * SERVICE-DUE-1: what is due again, worked out when somebody looks. Reads
 * only, in one READ ONLY snapshot; no job, no stored date and no stored total,
 * so correcting or undoing a finished record corrects the answer.
 *
 * - Last done is the later of the record's own first date and the latest
 *   finished follow-up.
 * - Time: that day plus the interval, on the calendar (31 January plus one
 *   month is the last day of February). Due on that day, overdue after it.
 * - Use: the last reading less the one when it was last done, and over a new
 *   meter what the old one still ran. A new meter's first reading adds
 *   nothing; a lower reading with a reason takes back.
 * - The order of the readings is the one the check on a write uses
 *   (`placedReadings`). A day it cannot tell, a reading that a later one of
 *   the same meter contradicts, or a lower reading nobody explained (stored
 *   before the check was there) makes the use "not known", with its reason.
 * - A first figure of the record itself that is lower than a reading of an
 *   earlier day is such a drop too, until a reading of its day tells it.
 * - A first date of the record itself that is still to come tells nothing:
 *   the record is "not known", whatever was finished before.
 * - Whichever comes first decides. When one part cannot be told, the row says
 *   so; it is never shown as fine.
 */
import type { Pool, PoolClient } from 'pg';

import {
  dueAgainOf,
  nameKey,
  type BoundDueRule,
  type BoundMeterReading,
  type DueAgainBinding,
  type DueAnswer,
  type DueRequest,
  type DueRow,
  type DueStatus,
  type TellAs,
} from '../../canonical-model/src/due-again.js';
import {
  DUE,
  duePartId,
  dueRuleOption,
  DUE_PROVIDER,
  DUE_STATUS_OPTIONS,
  listsBehindDue,
} from '../../canonical-model/src/due-again-source.js';
import { dueWords } from '../../canonical-model/src/due-again-words.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  legalEntityIdsFromIssuedReadScope,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { stageFieldOf } from '../../runtime/src/bill-stages.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { cancelledStagesIn } from './first-stage.js';
import { activeReportCompany } from './grouped-report.js';
import {
  DAY_NUMBER,
  READING_ORDER,
  dueStorage,
  placedReadings,
  plain,
  readingRows,
  sourcesOf,
  tellingType,
} from './meter-readings.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
} from './engine-source-reads.js';
import {
  verifyReportAuthority,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withTrustedRequestTransaction } from './request-context.js';

export interface DueAgainGateway {
  read(view: RequestRuntimeView, request: DueRequest): Promise<DueAnswer>;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
/** One page; the rest is counted, never dropped without a word. */
export const DUE_PAGE = 200;

/**
 * The follow-up of this record that is still to be finished, or null. A button
 * and an automation both ask here, in the transaction that would create one,
 * and wait for each other on one key: of two at once the second sees the first.
 */
export async function openFollowUp(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  rule: BoundDueRule,
  company: string,
  recordId: string,
): Promise<{ readonly id: string; readonly title: string } | null> {
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtextextended(
       'northstar.due:' || north_star_internal.trusted_tenant_id()::text
       || '|' || north_star_internal.trusted_environment_id()::text
       || '|' || $1::text || '|' || $2::text || '|' || $3::text, 0))`,
    [company, rule.done.relationId, recordId],
  );
  const at = dueStorage(storage, rule.followUp.entityId);
  const { rows } = await client.query<{ id: string; title: string | null }>(
    `SELECT f.${at.id}::text AS id, f.${at.column(rule.followUp.titleFieldId)}::text AS title
       FROM ${at.table} f WHERE ${at.live('f')}
        AND f.${at.column(rule.done.relationId)} = $2::uuid
        AND f.${at.column(rule.followUp.stateFieldId)} = ANY($3::text[])
      ORDER BY f.${at.id} LIMIT 1`,
    [company, recordId, rule.followUp.openStateIds],
  );
  const [row] = rows;
  return row ? { id: row.id, title: row.title ?? '' } : null;
}

/** Parameters: `$1` company, `$2` today, `$3` record, `$4` subjects, `$5` drops. */
const FIXED = 5;
/** More unexplained drops than this are not carried from read to read. */
const DROPS = 20_000;

/** The steps and the rows of a set of rules, over one pass for each meter. */
function dueSteps(
  storage: StorageTargetPayloadV1,
  { readings }: DueAgainBinding,
  rules: readonly BoundDueRule[],
  asked: DueRequest,
  values: unknown[],
  over: CancelledAt,
): {
  readonly steps: string;
  readonly rows: string;
  /** The lower readings nobody explained, of every meter; null without one. */
  readonly drops: string | null;
} {
  const bind = (value: unknown) => {
    values.push(value);
    return '$' + String(FIXED + values.length);
  };
  const found = rules.map((rule, at) =>
    ruleRows(storage, readings, rule, at, asked, bind, over),
  );
  const steps = found.map(({ steps: own }) => own);
  // Rules that count on one meter share its readings.
  const meters = new Map<string, { as: string; rules: number[] }>();
  for (const [at, { use, about, entityId }] of rules.entries()) {
    if (!use) continue;
    const key = `${about?.entityId ?? entityId} ${nameKey(use.meter)}`;
    const meter = meters.get(key) ?? {
      as: `m${String(meters.size)}_`,
      rules: [],
    };
    meter.rules.push(at);
    meters.set(key, meter);
  }
  const whole = !asked.record && !asked.subjects;
  for (const { as, rules: users } of meters.values()) {
    const { about, entityId, use } = rules[users[0]!]!;
    const wanted = users
      .map((at) => `SELECT meter_id FROM r${String(at)}_subject`)
      .join(' UNION ');
    const starts = users.map((at) => firstFigures(storage, rules[at]!, asked));
    steps.push(
      meterSteps(
        readingRows(
          storage,
          sourcesOf(readings, about?.entityId ?? entityId, use!.meter),
          whole ? undefined : (owner) => `${owner} IN (${wanted})`,
        ),
        as,
        // Only a first figure on the record itself is no reading.
        starts.filter((query) => query !== null).join(' UNION ALL ') ||
          undefined,
      ),
      ...users.map((at) => useSteps(`r${String(at)}_`, as)),
    );
  }
  return {
    steps: steps.join(',\n'),
    rows: found.map(({ rows }) => rows).join('\nUNION ALL\n'),
    drops:
      [...meters.values()]
        .map(({ as }) => `SELECT '${as}' AS meter, * FROM ${as}drops`)
        .join(' UNION ALL ') || null,
  };
}

/**
 * One meter: its readings until today, the last one, and each new meter. The
 * drops need every reading in its order, the one sort here, so they are asked
 * for in a statement of their own before (`drops`) and given to this one as
 * `$5` (`fell`): a step nobody names costs nothing.
 */
const meterSteps = (readings: string, as: string, starts?: string) => `
  ${as}readings AS NOT MATERIALIZED (SELECT * FROM (${readings}) every_reading WHERE day <= $2::date),
  ${placedReadings(`${as}readings`, as, starts)},
  ${as}fell AS MATERIALIZED (SELECT owner_id, day, id, markable
      FROM json_to_recordset($5::json) AS x(meter text, owner_id uuid, day date, id uuid, markable boolean)
     WHERE meter = '${as}'),
  ${as}drops AS (SELECT owner_id, day, record_id AS id, markable FROM (
      SELECT owner_id, day, record_id, value, fresh, reasoned, markable,
             lag(value) OVER (PARTITION BY owner_id ORDER BY ${READING_ORDER}) AS last_value
        FROM ${as}readings) told
     WHERE NOT fresh AND NOT reasoned AND value < last_value),
  ${as}changes AS MATERIALIZED (SELECT s.owner_id, s.day, s.new_value,
      COALESCE(b.value, k.last[2]) AS old_value,
      CASE WHEN b.value IS NULL THEN DATE '2000-01-01' + k.last[1]::integer ELSE s.day END AS old_day,
      lead(s.day) OVER (PARTITION BY s.owner_id ORDER BY s.day) AS until_day,
      lag(s.day) OVER (PARTITION BY s.owner_id ORDER BY s.day) AS marked_before
    FROM ${as}special s
    LEFT JOIN ${as}placed k ON k.owner_id = s.owner_id AND k.day = s.day
    LEFT JOIN (SELECT o.owner_id, o.day, max(o.value) AS value
        FROM ${as}beside o JOIN ${as}special n ON n.owner_id = o.owner_id AND n.day = o.day
       WHERE NOT o.fresh AND o.value < n.new_value GROUP BY o.owner_id, o.day) b
      ON b.owner_id = s.owner_id AND b.day = s.day
   WHERE s.news > 0)`;

const COUNTED = 'BETWEEN 1 AND 9999';

/** Which records a request narrows a rule to. */
function askedOnly(
  due: ReturnType<typeof dueStorage>,
  rule: BoundDueRule,
  aboutId: string,
  asked: DueRequest,
): string {
  const only = [
    asked.record &&
      (asked.record.entityId === rule.entityId
        ? `d.${due.id} = $3::uuid`
        : `${aboutId} = $3::uuid`),
    // What is about one of them, and one of them that is about something else
    // (a meter that sits on a part of it).
    asked.subjects &&
      `(${aboutId} = ANY($4::uuid[]) OR d.${due.id} = ANY($4::uuid[]))`,
  ].filter(Boolean);
  return only.map((term) => ' AND ' + String(term)).join('');
}

/** The first figure each record itself holds, with its day; none is null. */
function firstFigures(
  storage: StorageTargetPayloadV1,
  rule: BoundDueRule,
  asked: DueRequest,
): string | null {
  const { start } = rule;
  if (start?.readingFieldId === undefined) return null;
  const due = dueStorage(storage, rule.entityId);
  const aboutId = rule.aboutRelationId
    ? 'd.' + due.column(rule.aboutRelationId)
    : 'NULL::uuid';
  const day = `d.${due.column(start.dayFieldId)}::date`;
  return `SELECT ${rule.about ? aboutId : `d.${due.id}`} AS owner_id, ${day} AS day, d.${due.id} AS mark, d.${due.column(start.readingFieldId)}::numeric AS figure
      FROM ${due.table} d
     WHERE ${due.live('d')}${askedOnly(due, rule, aboutId, asked)}
       AND ${day} IS NOT NULL AND d.${due.column(start.readingFieldId)} IS NOT NULL`;
}

/** CANCELLED-ASKS-1: the stage field of a record type and its cancelled stages:
 * a record that stands there is due for nothing. */
type CancelledAt = (entityId: string) => {
  readonly field: string | undefined;
  readonly states: readonly string[];
};

/** The records one rule is about, with its interval and first date. */
function subjectStep(
  storage: StorageTargetPayloadV1,
  rule: BoundDueRule,
  as: string,
  asked: DueRequest,
  bind: (value: unknown) => string,
  over: CancelledAt,
): string {
  const due = dueStorage(storage, rule.entityId);
  const { time, use, start } = rule;
  const aboutId = rule.aboutRelationId
    ? 'd.' + due.column(rule.aboutRelationId)
    : 'NULL::uuid';
  const count = !time
    ? 'NULL::numeric'
    : time.countFieldId === undefined
      ? `${bind(time.count)}::numeric`
      : `d.${due.column(time.countFieldId)}::numeric`;
  const { field, states } = over(rule.entityId);
  const stands =
    field && states.length
      ? ` AND coalesce(d.${due.column(field)}::text, '') <> ALL(${bind(states)}::text[])`
      : '';
  const amount = !use
    ? 'NULL::numeric'
    : use.amountFieldId === undefined
      ? `${bind(use.amount)}::numeric`
      : `d.${due.column(use.amountFieldId)}::numeric`;
  return `${as}subject AS MATERIALIZED (
      SELECT d.${due.id} AS record_id, d.${due.column(rule.titleFieldId)}::text AS title,
             ${aboutId} AS about_id, ${rule.about ? aboutId : `d.${due.id}`} AS meter_id,
             ${start ? `d.${due.column(start.dayFieldId)}::date` : 'NULL::date'} AS start_day,
             ${start?.readingFieldId === undefined ? 'NULL::numeric' : `d.${due.column(start.readingFieldId)}::numeric`} AS start_reading,
             CASE WHEN ${count} ${COUNTED} THEN (${count})::integer END AS every_count,
             CASE WHEN ${amount} > 0 THEN ${amount} END AS every_use,
             CASE WHEN NOT ${count} ${COUNTED} THEN ${count} END AS bad_count,
             CASE WHEN ${amount} <= 0 THEN ${amount} END AS bad_use
        FROM ${due.table} d
       WHERE ${due.live('d')}${stands}${askedOnly(due, rule, aboutId, asked)})`;
}

/** One rule's own steps and its rows. */
function ruleRows(
  storage: StorageTargetPayloadV1,
  readings: readonly BoundMeterReading[],
  rule: BoundDueRule,
  at: number,
  asked: DueRequest,
  bind: (value: unknown) => string,
  over: CancelledAt,
): { readonly steps: string; readonly rows: string } {
  const as = `r${String(at)}_`;
  const job = dueStorage(storage, rule.followUp.entityId);
  const about = rule.about && dueStorage(storage, rule.about.entityId);
  const { time, use } = rule;
  // The follow-up's own reading of this meter counts when it is of this very
  // record's meter: its link may name another one.
  const own =
    use &&
    sourcesOf(readings, rule.about?.entityId ?? rule.entityId, use.meter).find(
      (r) => r.entityId === rule.followUp.entityId,
    );
  const dueId = `f.${job.column(rule.done.relationId)}`;
  const day = `f.${job.column(rule.done.dayFieldId)}::date`;
  const title = `f.${job.column(rule.followUp.titleFieldId)}::text`;
  const state = `f.${job.column(rule.followUp.stateFieldId)}`;
  const done = bind(rule.done.stateIds);
  const steps = `${subjectStep(storage, rule, as, asked, bind, over)},
      ${as}finished AS MATERIALIZED (SELECT DISTINCT ON (due_id) * FROM (
        SELECT ${dueId} AS due_id, f.${job.id} AS id, ${title} AS title, ${day} AS day,
               ${own ? `f.${job.column(own.readingFieldId)}::numeric` : 'NULL::numeric'} AS value,
               ${own ? `f.${job.column(own.relationId)}` : 'NULL::uuid'} AS meter_id
          FROM ${job.table} f WHERE ${job.live('f')} AND ${state} = ANY(${done}::text[])) jobs
        WHERE due_id IS NOT NULL AND day <= $2::date
        ORDER BY due_id, day DESC, value DESC NULLS LAST, id DESC),
      ${as}uncounted AS MATERIALIZED (SELECT DISTINCT ON (due_id) *, count(*) OVER (PARTITION BY due_id) AS n FROM (
        SELECT ${dueId} AS due_id, f.${job.id} AS id, ${title} AS title, ${day} AS day
          FROM ${job.table} f WHERE ${job.live('f')} AND ${state} = ANY(${done}::text[])) jobs
        WHERE due_id IS NOT NULL AND (day IS NULL OR day > $2::date)
        ORDER BY due_id, day NULLS FIRST, id),
      ${as}waiting AS MATERIALIZED (SELECT DISTINCT ON (${dueId}) ${dueId} AS due_id, f.${job.id} AS id, ${title} AS title
          FROM ${job.table} f WHERE ${job.live('f')}
           AND ${state} = ANY(${bind(rule.followUp.openStateIds)}::text[])
         ORDER BY ${dueId}, f.${job.id}),
      ${as}based AS MATERIALIZED (SELECT s.*, f.title AS done_title,
             CASE WHEN f.day >= COALESCE(s.start_day, '-infinity'::date) THEN f.id END AS done_by,
             CASE WHEN s.start_day > $2::date THEN NULL ELSE GREATEST(s.start_day, f.day) END AS last_day,
             CASE WHEN s.start_day > $2::date THEN NULL
                  WHEN f.day >= COALESCE(s.start_day, '-infinity'::date)
               THEN CASE WHEN f.meter_id = s.meter_id THEN f.value END ELSE s.start_reading END AS base
        FROM ${as}subject s LEFT JOIN ${as}finished f ON f.due_id = s.record_id)`;
  const rows = `(WITH facts AS (SELECT b.*, ${about ? `a.${about.column(rule.about!.titleFieldId)}::text` : 'NULL::text'} AS about_title,
             w.id AS open_id, w.title AS open_title,
             n.id AS missed_id, n.title AS missed_title, n.day AS missed_day, n.n AS missed,
             ${
               use
                 ? 'u.used, u.reading, u.reading_day, u.use_gap, u.gap_day, u.by_done, u.markable, u.above, u.again_day, u.again_after'
                 : 'NULL::numeric AS used, NULL::numeric AS reading, NULL::date AS reading_day, NULL::text AS use_gap, NULL::date AS gap_day, NULL::boolean AS by_done, NULL::boolean AS markable, NULL::date AS above, NULL::date AS again_day, NULL::date AS again_after'
             }
        FROM ${as}based b
        LEFT JOIN ${as}waiting w ON w.due_id = b.record_id
        LEFT JOIN ${as}uncounted n ON n.due_id = b.record_id
        ${about ? `LEFT JOIN ${about.table} a ON ${about.live('a')} AND a.${about.id} = b.about_id` : ''}
        ${use ? `LEFT JOIN ${as}used u ON u.record_id = b.record_id` : ''}),
      counted AS (SELECT *,
             ${time ? `(last_day + ${time.unit === 'day' ? 'every_count' : 'make_interval(months => every_count)'})::date` : 'NULL::date'} AS due_on
        FROM facts),
      judged AS (SELECT *, every_use - used AS left_use, due_on - $2::date AS left_days FROM counted)
      SELECT ${String(at)}::integer AS rule_no, record_id, title, about_id, about_title, last_day, done_by, done_title,
             due_on, left_days, every_use, used, left_use, reading, reading_day, open_id, open_title,
             missed_id, missed_title, missed_day, missed, bad_count, bad_use, base, by_done, markable, above, again_day, again_after,
             CASE WHEN start_day > $2::date THEN start_day ELSE gap_day END AS gap_day,
             CASE WHEN start_day > $2::date THEN 'startToCome'
                  WHEN last_day IS NULL THEN 'neverDone'
                  WHEN every_count IS NULL AND every_use IS NULL THEN
                    CASE WHEN bad_count IS NULL AND bad_use IS NULL THEN 'noInterval' END
                  WHEN every_use IS NOT NULL THEN use_gap
             END AS gap,
             COALESCE(left_use <= ${bind(use?.soon ?? '0')}::numeric, false) AS near_use,
             CASE WHEN left_days < 0 OR left_use < 0 THEN 'overdue'
                  WHEN left_days <= ${bind(time?.soonDays ?? 0)}::integer OR left_use <= ${bind(use?.soon ?? '0')}::numeric THEN 'soon'
                  WHEN last_day IS NULL OR (every_count IS NULL AND every_use IS NULL)
                    OR bad_count IS NOT NULL OR bad_use IS NOT NULL
                    OR (every_use IS NOT NULL AND used IS NULL) THEN 'unknown'
                  ELSE 'later' END AS status
        FROM judged)`;
  return { steps, rows };
}

/**
 * The use of each record since it was last done. The place it is counted from
 * is the finished record's own reading, or the first figure on the record
 * itself, which stands after every reading of its day. Every rise since then
 * is the last reading less that figure, and for each new meter in between what
 * the old one had reached less what the new one began with.
 */
const useSteps = (as: string, meter: string) => `
      ${as}since AS MATERIALIZED (SELECT b.record_id,
             sum(CASE WHEN b.done_by IS NOT NULL OR c.old_day > b.last_day THEN c.old_value
                      WHEN c.old_day = b.last_day THEN GREATEST(c.old_value, b.base)
                      WHEN c.old_day IS NOT NULL THEN b.base END - c.new_value) AS over,
             count(*) FILTER (WHERE c.old_day IS NULL) AS unread,
             min(c.day) AS first_day,
             bool_or(b.done_by IS NULL AND c.day = b.last_day) AS that_day,
             -- marked new again, and not lower than the figure before it
             max(c.day) FILTER (WHERE c.marked_before IS NOT NULL AND c.new_value >= c.old_value) AS again_day,
             max(c.marked_before) FILTER (WHERE c.new_value >= c.old_value) AS again_after
        FROM ${as}based b JOIN ${meter}changes c ON c.owner_id = b.meter_id
         -- A first figure on the day of the new meter, not below what that began
         -- with and below the old one's last, can only be from the new meter.
         AND (c.day > b.last_day OR (c.day = b.last_day AND CASE WHEN b.done_by IS NULL
                THEN (c.new_value <= b.base AND b.base < c.old_value) IS NOT TRUE
                ELSE c.new_value > b.base END))
       GROUP BY b.record_id),
      ${as}doubt AS MATERIALIZED (SELECT b.record_id, max(d.day) AS day
        FROM ${as}based b JOIN ${meter}doubtful d ON d.owner_id = b.meter_id AND d.day >= b.last_day
       GROUP BY b.record_id),
      ${as}lower AS MATERIALIZED (
        -- a reading with a reason, on the meter it was last done on
        SELECT b.record_id FROM ${as}based b
          JOIN ${meter}beside e ON e.owner_id = b.meter_id AND e.reasoned AND NOT e.fresh
           AND e.day > b.last_day AND e.value < b.base
          LEFT JOIN ${as}since c ON c.record_id = b.record_id
         WHERE c.first_day IS NULL OR e.day < c.first_day
        UNION
        -- the record's own first figure is no reading: any later one tells
        SELECT b.record_id FROM ${as}based b
          JOIN ${meter}after n ON n.mark = b.record_id
          LEFT JOIN ${as}since c ON c.record_id = b.record_id
         WHERE b.done_by IS NULL AND (c.first_day IS NULL OR n.below < c.first_day)),
      ${as}began AS MATERIALIZED (SELECT b.record_id, max(c.day) AS day
        FROM ${as}based b JOIN ${meter}changes c ON c.owner_id = b.meter_id AND c.day >= b.last_day
        JOIN ${meter}beside e ON e.owner_id = c.owner_id AND e.reasoned AND NOT e.fresh
         AND e.day > c.day AND (c.until_day IS NULL OR e.day < c.until_day) AND e.value < c.new_value
       GROUP BY b.record_id),
      ${as}fell AS MATERIALIZED (
        -- the first lower reading without a word, the day itself included: a
        -- third reading of that day can be from either meter
        SELECT DISTINCT ON (b.record_id) b.record_id, n.day, n.id = b.done_by AS by_done, n.markable
          FROM ${as}based b JOIN ${meter}fell n ON n.owner_id = b.meter_id AND n.day >= b.last_day
         ORDER BY b.record_id, n.day, n.id),
      ${as}used AS MATERIALIZED (SELECT x.record_id, x.reading, x.reading_day, x.use_gap,
             x.again_day, x.again_after, CASE WHEN x.use_gap = 'startLower' THEN x.above END AS above,
             CASE x.use_gap WHEN 'doubtfulDay' THEN x.doubt_day WHEN 'newMeterHigher' THEN x.began_day
                            WHEN 'lowerUnexplained' THEN x.fell_day
                            WHEN 'newMeterThatDay' THEN x.last_day WHEN 'startLower' THEN x.last_day END AS gap_day,
             x.by_done, x.markable,
             CASE WHEN x.use_gap IS NULL THEN x.used END AS used
        FROM (SELECT y.*, CASE WHEN y.reading IS NULL THEN 'noReading'
               WHEN y.base IS NULL OR y.unread > 0 THEN 'noReadingWhenDone'
               WHEN y.that_day THEN 'newMeterThatDay'
               WHEN y.above IS NOT NULL THEN 'startLower'
               WHEN y.doubt_day IS NOT NULL THEN 'doubtfulDay'
               WHEN y.began_day IS NOT NULL THEN 'newMeterHigher'
               WHEN y.fell_day IS NOT NULL THEN 'lowerUnexplained'
               WHEN y.contradicted OR y.used < 0 THEN 'readingHigher' END AS use_gap
          FROM (SELECT z.*, z.reading - z.base + z.over AS used
            FROM (SELECT b.record_id, b.base, b.last_day, COALESCE(c.over, 0) AS over, COALESCE(c.unread, 0) AS unread,
                     COALESCE(c.that_day, false) AS that_day, d.day AS doubt_day, g.day AS began_day, h.day AS fell_day, h.by_done, h.markable,
                     c.again_day, c.again_after, k.above,
                     w.record_id IS NOT NULL AS contradicted,
                     -- last done after the last reading: its own figure is the newest
                     CASE WHEN b.done_by IS NULL AND b.base IS NOT NULL AND ${DAY_NUMBER('b.last_day')} > l.last[1] THEN b.base
                          WHEN b.done_by IS NULL AND ${DAY_NUMBER('b.last_day')} = l.last[1] THEN GREATEST(l.last[2], b.base)
                          ELSE l.last[2] END AS reading,
                     CASE WHEN b.done_by IS NULL AND b.base IS NOT NULL AND ${DAY_NUMBER('b.last_day')} > l.last[1] THEN b.last_day
                          ELSE DATE '2000-01-01' + l.last[1]::integer END AS reading_day
                FROM ${as}based b
                LEFT JOIN ${meter}latest l ON l.owner_id = b.meter_id
                LEFT JOIN ${as}since c ON c.record_id = b.record_id
                LEFT JOIN ${as}doubt d ON d.record_id = b.record_id
                LEFT JOIN ${as}began g ON g.record_id = b.record_id
                LEFT JOIN ${as}fell h ON h.record_id = b.record_id
                LEFT JOIN ${as}lower w ON w.record_id = b.record_id
                LEFT JOIN (SELECT DISTINCT mark, day, figure, above FROM ${meter}sunk) k
                  ON k.mark = b.record_id AND k.day = b.last_day AND k.figure = b.base AND b.done_by IS NULL
               -- each step once for a record, not once for each time it is named
               OFFSET 0) z OFFSET 0) y) x)`;

interface Stored {
  rule_no: number;
  record_id: string;
  title: string | null;
  about_id: string | null;
  about_title: string | null;
  last_day: string | null;
  done_by: string | null;
  done_title: string | null;
  due_on: string | null;
  left_days: number | null;
  every_use: string | null;
  used: string | null;
  left_use: string | null;
  reading: string | null;
  reading_day: string | null;
  open_id: string | null;
  open_title: string | null;
  missed_id: string | null;
  missed_title: string | null;
  missed_day: string | null;
  missed: number | null;
  bad_count: string | null;
  bad_use: string | null;
  base: string | null;
  gap_day: string | null;
  /** The finished record itself is the lower reading. */
  by_done: boolean | null;
  /** The type of that reading has a field for a new meter. */
  markable: boolean | null;
  /** The day of the reading a lower first figure comes after. */
  above: string | null;
  again_day: string | null;
  again_after: string | null;
  gap: DueRow['gap'];
  status: DueStatus;
}

const late = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === '57014';
class Withheld extends Error {}

/** The steps that work out what is due by these rules, ending in `all_due`,
 * with their values; what follows binds after them. The caller has asked the
 * rights and holds the snapshot and the module role. */
async function dueGiven(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  binding: DueAgainBinding,
  rules: readonly BoundDueRule[],
  asked: DueRequest,
  today: string,
): Promise<
  'narrow' | { readonly steps: string; readonly values: readonly unknown[] }
> {
  // One statement of many short steps: compiling it first (JIT) costs
  // more than running it over ten thousand records.
  await client.query("SELECT set_config('jit','off',true)");
  // A whole company is joined by hashing. Its steps are worked out in
  // the statement, so the planner has no counts for them and would
  // otherwise compare every record with every reading, one by one, or
  // sort every reading to meet a few days.
  if (!asked.record && !asked.subjects)
    await client.query(
      "SELECT set_config('enable_nestloop','off',true), set_config('enable_mergejoin','off',true), set_config('work_mem','64MB',true)",
    );
  // A few records after the whole company, in one transaction.
  else
    await client.query(
      "SELECT set_config('enable_nestloop','on',true), set_config('enable_mergejoin','on',true)",
    );
  const values: unknown[] = [];
  const {
    steps: worked,
    rows,
    drops,
  } = dueSteps(storage, binding, rules, asked, values, (entityId) => ({
    field: stageFieldOf(view, entityId),
    states: cancelledStagesIn(view, storage, entityId),
  }));
  const fixed = [
    asked.company,
    today,
    asked.record?.id ?? null,
    asked.subjects ?? null,
  ];
  // Both statements hold the same steps and values; a step the asked
  // rows do not name is never run.
  const steps = `what AS (SELECT $1::uuid, $2::date, $3::uuid, $4::uuid[], $5::json),
           ${worked},
           all_due AS MATERIALIZED (${rows})`;
  const { rows: fell } = drops
    ? await client.query(
        `WITH ${steps} SELECT meter, owner_id, to_char(day, 'YYYY-MM-DD') AS day, id, markable FROM (${drops}) found LIMIT ${String(DROPS + 1)}`,
        [...fixed, null, ...values],
      )
    : { rows: [] };
  if (fell.length > DROPS) return 'narrow';
  return { steps, values: [...fixed, JSON.stringify(fell), ...values] };
}

/** Everything one row of the answer is worded from. */
const STORED = `json_build_object(
                   'rule_no', rule_no, 'record_id', record_id, 'title', title,
                   'about_id', about_id, 'about_title', about_title, 'last_day', last_day,
                   'done_by', done_by, 'done_title', done_title, 'due_on', due_on, 'left_days', left_days,
                   'every_use', every_use::text, 'used', used::text, 'left_use', left_use::text,
                   'reading', reading::text, 'reading_day', reading_day,
                   'open_id', open_id, 'open_title', open_title,
                   'missed_id', missed_id, 'missed_title', missed_title, 'missed_day', missed_day, 'missed', missed,
                   'bad_count', bad_count::text, 'bad_use', bad_use::text, 'base', base::text, 'gap_day', gap_day, 'by_done', by_done, 'markable', markable, 'above', above, 'again_day', again_day, 'again_after', again_after, 'gap', gap, 'status', status)`;

/** What is due by these rules, in the order it is read in: one page, with how
 * many there are of each status. */
async function dueFound(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  binding: DueAgainBinding,
  rules: readonly BoundDueRule[],
  asked: DueRequest,
  today: string,
): Promise<
  | 'narrow'
  | {
      readonly counts: Readonly<Record<DueStatus, number>>;
      readonly found: readonly DueRow[];
    }
> {
  const made = await dueGiven(
    client,
    view,
    storage,
    binding,
    rules,
    asked,
    today,
  );
  if (made === 'narrow') return made;
  const { steps, values } = made;
  const show = '$' + String(values.length + 1);
  const until = '$' + String(values.length + 2);
  const { rows } = await client.query<{
    counts: Partial<Record<DueStatus, number>> | null;
    found: Stored[] | null;
  }>(
    `WITH ${steps},
         every_due AS (SELECT * FROM all_due WHERE ${until}::date IS NULL
           OR status = 'overdue' OR due_on <= ${until}::date OR near_use),
         shown AS (SELECT * FROM every_due WHERE status = ANY(${show}::text[])
           ORDER BY array_position(ARRAY['overdue','soon','unknown','later'], status),
             due_on NULLS LAST, left_use / NULLIF(every_use, 0) NULLS LAST, title, record_id
           LIMIT ${String(DUE_PAGE)})
         SELECT (SELECT json_object_agg(status, n) FROM
                  (SELECT status, count(*)::integer AS n FROM every_due GROUP BY status) c) AS counts,
                (SELECT json_agg(${STORED}
                   ORDER BY array_position(ARRAY['overdue','soon','unknown','later'], status),
                     due_on NULLS LAST, left_use / NULLIF(every_use, 0) NULLS LAST, title, record_id)
                 FROM shown) AS found`,
    [
      ...values,
      asked.show ?? ['overdue', 'soon', 'later', 'unknown'],
      asked.until ?? null,
    ],
  );
  return {
    counts: { overdue: 0, soon: 0, later: 0, unknown: 0, ...rows[0]?.counts },
    found: (rows[0]?.found ?? []).map((stored) =>
      rowOf(rules[stored.rule_no]!, stored, binding.readings),
    ),
  };
}

export function createDueAgainGateway(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): DueAgainGateway {
  const { pool, queryGateway } = options;
  const read = async (
    view: RequestRuntimeView,
    asked: DueRequest,
  ): Promise<DueAnswer> => {
    const binding = dueAgainOf(view.projections.surface.payload);
    if (binding.rules.length === 0) return { kind: 'undeclared' };
    if (
      ![
        asked.company,
        ...(asked.record ? [asked.record.id] : []),
        ...(asked.subjects ?? []),
      ].every((id) => UUID.test(id)) ||
      (asked.until !== undefined && !DAY.test(asked.until))
    )
      return { kind: 'unavailable' };
    const wanted = binding.rules.filter(
      (rule) =>
        (!asked.record ||
          rule.entityId === asked.record.entityId ||
          rule.about?.entityId === asked.record.entityId) &&
        (asked.type === undefined || rule.entityId === asked.type),
    );
    if (wanted.length === 0) return { kind: 'undeclared' };
    // Each list is asked about once, without recording a denial; what a person
    // may not open whole is left out and counted, never guessed at.
    const open = new Map<string, Promise<boolean>>();
    const mayOpen = (queryId: string) => {
      const known =
        open.get(queryId) ??
        queryGateway
          .previewEligibility(view, queryId, asked.company)
          .then((answer) => answer === 'eligible');
      open.set(queryId, known);
      return known;
    };
    const rules: BoundDueRule[] = [];
    for (const rule of wanted) {
      const may = await Promise.all(
        listsBehindDue(binding, rule).map(({ queryId }) => mayOpen(queryId)),
      );
      if (may.every(Boolean)) rules.push(rule);
    }
    const withheld = wanted.length - rules.length;
    if (rules.length === 0) return { kind: 'unavailable' };
    const allowed = await queryGateway.authorizeWholeTypes(
      view,
      [
        ...new Map(
          rules
            .flatMap((rule) => listsBehindDue(binding, rule))
            .map((list) => [list.queryId, list]),
        ).values(),
      ],
      asked.company,
    );
    if (
      !allowed ||
      allowed.scope.policyVersion !== view.entryPolicyVersion ||
      legalEntityIdsFromIssuedReadScope(allowed.scope, view)[0] !==
        asked.company
    )
      return { kind: 'unavailable' };
    const storage = await options.storage(view.release.releaseId);
    if (!storage) return { kind: 'failed' };
    const context = trustedContextForRequestRuntimeView(view);
    const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
    const remaining = () => Math.max(1, Math.floor(end - performance.now()));
    const answer = await withReportReadSnapshot(
      pool,
      context,
      async (client, held): Promise<DueAnswer> => {
        if (
          currentPolicyVersionOf(held.policyVersion) !== view.entryPolicyVersion
        )
          return { kind: 'unavailable' };
        await client.query("SELECT set_config('statement_timeout',$1,true)", [
          String(REPORT_READER_POLICY.statementMs),
        ]);
        const today = (await companyAccountHorizon(client, asked.company))
          .businessDate;
        const read = await withModuleRuntimeRole(client, async () =>
          (await activeReportCompany(
            client,
            storage.entities,
            view.tenantId,
            view.environmentId,
            asked.company,
          ))
            ? dueFound(client, view, storage, binding, rules, asked, today)
            : null,
        );
        if (!read) return { kind: 'unavailable' };
        if (read === 'narrow') return { kind: 'narrow' };
        const { counts, found } = read;
        const matching = (
          asked.show ?? (['overdue', 'soon', 'later', 'unknown'] as const)
        ).reduce((sum, status) => sum + counts[status], 0);
        return {
          kind: 'due',
          today,
          company: asked.company,
          counts,
          rows: found,
          more: matching - found.length,
          withheld,
        };
      },
    );
    // Nothing is shown to a person whose right ended while it was read.
    if (answer.kind === 'due')
      await withTrustedRequestTransaction(
        pool,
        context,
        (client) => verifyReportAuthority(client, view as never, remaining),
        remaining,
      ).catch((error: unknown) => {
        if (late(error)) throw error;
        throw new Withheld('Not authorized');
      });
    return answer;
  };
  return {
    async read(view, request) {
      try {
        return await read(view, request);
      } catch (error) {
        if (late(error)) return { kind: 'narrow' };
        if (error instanceof Withheld) return { kind: 'unavailable' };
        return { kind: 'failed' };
      }
    },
  };
}

/** The names alone; the rest of a binding is not for a page. */
const tellAs = (as: BoundMeterReading | undefined): TellAs | undefined =>
  as && {
    label: as.label,
    dayLabel: as.dayLabel,
    readingLabel: as.readingLabel,
    reasonLabel: as.reasonLabel,
    ...(as.newMeterLabel !== undefined && { newMeterLabel: as.newMeterLabel }),
  };

function rowOf(
  rule: BoundDueRule,
  row: Stored,
  readings: readonly BoundMeterReading[],
): DueRow {
  const number = (value: string | null) =>
    value === null ? null : plain(value);
  const sum = (a: string, b: string) => {
    // Exact: both are stored decimals of at most a few places.
    const scale = Math.max(
      ...[a, b].map((x) => (x.split('.')[1] ?? '').length),
    );
    const units = (x: string) => {
      const [whole = '0', rest = ''] = x.replace('-', '').split('.');
      const n = BigInt(whole + rest.padEnd(scale, '0'));
      return x.startsWith('-') ? -n : n;
    };
    const total = units(a) + units(b);
    const digits = (total < 0n ? -total : total)
      .toString()
      .padStart(scale + 1, '0');
    const text = scale
      ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}`
      : digits;
    return plain((total < 0n ? '-' : '') + text);
  };
  return {
    ruleId: rule.id,
    label: rule.label,
    status: row.status,
    record: { entityId: rule.entityId, id: row.record_id },
    title: row.title ?? '',
    about:
      rule.about && row.about_id !== null
        ? {
            entityId: rule.about.entityId,
            id: row.about_id,
            title: row.about_title ?? '',
          }
        : null,
    lastDay: row.last_day,
    lastRecordId: row.done_by,
    dueOn: row.due_on,
    daysLeft: row.left_days,
    use:
      rule.use && row.every_use !== null
        ? {
            meter: rule.use.meter,
            every: plain(row.every_use),
            used: number(row.used),
            left: number(row.left_use),
            dueAt:
              row.reading !== null && row.left_use !== null
                ? sum(row.reading, row.left_use)
                : null,
            reading: number(row.reading),
            readingDay: row.reading_day,
          }
        : null,
    gap: row.gap,
    gapAt:
      row.gap === 'readingHigher'
        ? {
            title: row.done_by === null ? null : (row.done_title ?? ''),
            field:
              row.done_by === null ? (rule.start?.readingLabel ?? null) : null,
            value: number(row.base),
            day: row.last_day,
          }
        : row.gap_day === null
          ? null
          : {
              title:
                row.gap === 'lowerUnexplained' && row.by_done
                  ? (row.done_title ?? '')
                  : null,
              field:
                row.gap === 'startToCome'
                  ? (rule.start?.dayLabel ?? null)
                  : row.gap === 'startLower'
                    ? (rule.start?.readingLabel ?? null)
                    : null,
              value: row.gap === 'startLower' ? number(row.base) : null,
              day: row.gap_day,
              ...(row.gap === 'lowerUnexplained' &&
                row.markable && { newMeter: true }),
              ...(row.gap === 'startLower' && {
                after: row.above,
                tell: tellAs(tellingType(readings, rule)),
              }),
            },
    newMeterTwice:
      row.again_day === null || row.again_after === null
        ? null
        : { first: row.again_after, again: row.again_day },
    badIntervals: [
      ...(row.bad_count === null
        ? []
        : [
            { field: rule.time?.countLabel ?? '', value: plain(row.bad_count) },
          ]),
      ...(row.bad_use === null
        ? []
        : [{ field: rule.use?.amountLabel ?? '', value: plain(row.bad_use) }]),
    ],
    notCounted:
      row.missed_id === null
        ? null
        : {
            entityId: rule.followUp.entityId,
            id: row.missed_id,
            title: row.missed_title ?? '',
            day: row.missed_day,
            more: (row.missed ?? 1) - 1,
          },
    open:
      row.open_id === null
        ? null
        : {
            entityId: rule.followUp.entityId,
            id: row.open_id,
            title: row.open_title ?? '',
          },
  };
}

// SMART-LIST-1: the same answer as rows of a list, for a company or for some
// records of it. Each rule is a part with rights of its own. The database works
// all of it out; only the notes of the rows on a page are put into words here.
registerEngineSourceReader({
  provider: DUE_PROVIDER,
  source: async (at: EngineReadAt, _sourceId, partIds, only) => {
    const { client, view, storage } = at;
    const { company, day } = at.companies[0]!;
    const binding = dueAgainOf(view.projections.surface.payload);
    const rules = binding.rules.filter((rule) =>
      partIds.includes(duePartId(rule)),
    );
    const made = await dueGiven(
      client,
      view,
      storage,
      binding,
      rules,
      {
        company,
        ...(only?.by && {
          subjects: only.by.values.map((one) => one.split(' ').at(-1)!),
        }),
        // A row is a record and the rule it is due by.
        ...(only?.rowIds && {
          subjects: only.rowIds.map((one) => one.split(':')[0]!),
        }),
      },
      day,
    );
    if (made === 'narrow') return { kind: 'tooMany' };
    const named = '$' + String(made.values.length + 1);
    const status = '$' + String(made.values.length + 2);
    return {
      kind: 'statement',
      steps: made.steps,
      text: `SELECT d.record_id::text || ':' || o.part AS row_id,
               o.entity || ' ' || d.record_id::text AS of_record, d.title, o.entity AS type, o.option AS what,
               d.about_title, o.about || ' ' || d.about_id::text AS about_record,
               ${status}::jsonb->>d.status AS status, d.due_on, d.left_days,
               d.left_use, d.reading + d.left_use AS due_at, d.used, d.reading, d.reading_day,
               CASE WHEN d.every_use IS NOT NULL THEN o.meter END AS meter, d.last_day,
               CASE WHEN d.open_id IS NOT NULL THEN COALESCE(NULLIF(d.open_title, ''), 'Open') END AS open_title,
               o.follow_up || ' ' || d.open_id::text AS open_record,
               ${STORED}::text AS notes
          FROM all_due d
          JOIN jsonb_to_recordset(${named}::jsonb) AS o(at integer, part text, entity text, option text, about text, meter text, follow_up text)
            ON o.at = d.rule_no`,
      values: [
        ...made.values,
        JSON.stringify(
          rules.map((rule, at) => ({
            at,
            part: duePartId(rule),
            entity: rule.entityId,
            option: dueRuleOption(rule),
            about: rule.about?.entityId ?? null,
            meter: rule.use?.meter ?? null,
            follow_up: rule.followUp.entityId,
          })),
        ),
        JSON.stringify(DUE_STATUS_OPTIONS),
      ],
      columns: {
        of_record: DUE.record,
        title: DUE.title,
        type: DUE.type,
        what: DUE.what,
        about_title: DUE.about,
        about_record: DUE.aboutRecord,
        status: DUE.status,
        due_on: DUE.on,
        left_days: DUE.daysLeft,
        left_use: DUE.left,
        due_at: DUE.at,
        used: DUE.used,
        reading: DUE.reading,
        reading_day: DUE.readOn,
        meter: DUE.meter,
        last_day: DUE.last,
        open_title: DUE.open,
        open_record: DUE.openRecord,
        notes: DUE.notes,
      },
    };
  },
  shown: ({ view }, _sourceId, rows) => {
    const { rules, readings } = dueAgainOf(view.projections.surface.payload);
    return Promise.resolve(
      new Map(
        rows.map(({ rowId, values }) => {
          const rule = rules.find(
            (one) => dueRuleOption(one) === values[DUE.what],
          );
          const stored = values[DUE.notes];
          const words =
            rule && typeof stored === 'string'
              ? dueWords(
                  rowOf(rule, JSON.parse(stored) as Stored, readings),
                ).notes.join(' ')
              : '';
          return [rowId, { [DUE.notes]: words || null }];
        }),
      ),
    );
  },
});
