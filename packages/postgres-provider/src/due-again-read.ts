/**
 * SERVICE-DUE-1: what is due again, worked out when somebody looks. Reads
 * only, in one READ ONLY snapshot; no job, no stored date and no stored total,
 * so correcting or undoing a finished record corrects the answer.
 *
 * - Last done is the later of the record's own first date and the latest
 *   finished follow-up.
 * - Time: that day plus the interval, on the calendar (31 January plus one
 *   month is the last day of February). Due on that day, overdue after it.
 * - Use: every rise of the meter since, over a new meter too. A new meter's
 *   first reading adds nothing; a lower reading with a reason takes back.
 * - Whichever comes first decides. When one part cannot be told, the row says
 *   so; it is never shown as fine.
 */
import type { Pool, PoolClient } from 'pg';

import {
  dueAgainOf,
  type BoundDueRule,
  type DueAgainBinding,
  type DueAnswer,
  type DueRequest,
  type DueRow,
  type DueStatus,
} from '../../canonical-model/src/due-again.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  legalEntityIdsFromIssuedReadScope,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { activeReportCompany } from './grouped-report.js';
import {
  READING_ORDER,
  dueStorage,
  plain,
  readingRows,
  sourcesOf,
} from './meter-readings.js';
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

/** Whether a follow-up of this record is still to be finished. */
export async function hasOpenFollowUp(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  rule: BoundDueRule,
  company: string,
  recordId: string,
): Promise<boolean> {
  const at = dueStorage(storage, rule.followUp.entityId);
  const { rows } = await client.query<{ open: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM ${at.table} f WHERE ${at.live('f')}
        AND f.${at.column(rule.done.relationId)} = $2::uuid
        AND f.${at.column(rule.followUp.stateFieldId)} = ANY($3::text[])) AS open`,
    [company, recordId, rule.followUp.openStateIds],
  );
  return rows[0]?.open === true;
}

/** Parameters: `$1` company, `$2` today, `$3` record, `$4` subjects. */
const FIXED = 4;
const NEWEST =
  'day DESC, fresh DESC, reasoned DESC, value DESC, record_id DESC';

/** One rule's rows. Its own numbers and IDs are parameters. */
function ruleRows(
  storage: StorageTargetPayloadV1,
  { readings }: DueAgainBinding,
  rule: BoundDueRule,
  at: number,
  asked: DueRequest,
  values: unknown[],
): string {
  const bind = (value: unknown) => {
    values.push(value);
    return '$' + String(FIXED + values.length);
  };
  const due = dueStorage(storage, rule.entityId);
  const job = dueStorage(storage, rule.followUp.entityId);
  const about = rule.about && dueStorage(storage, rule.about.entityId);
  const aboutId = rule.aboutRelationId
    ? 'd.' + due.column(rule.aboutRelationId)
    : 'NULL::uuid';
  const { time, use, start } = rule;
  const count = !time
    ? 'NULL::numeric'
    : time.countFieldId === undefined
      ? `${bind(time.count)}::numeric`
      : `d.${due.column(time.countFieldId)}::numeric`;
  const amount = !use
    ? 'NULL::numeric'
    : use.amountFieldId === undefined
      ? `${bind(use.amount)}::numeric`
      : `d.${due.column(use.amountFieldId)}::numeric`;
  const only = [
    asked.record &&
      (asked.record.entityId === rule.entityId
        ? `d.${due.id} = $3::uuid`
        : `${aboutId} = $3::uuid`),
    asked.subjects && `COALESCE(${aboutId}, d.${due.id}) = ANY($4::uuid[])`,
  ].filter(Boolean);
  const reading = rule.followUp.readingFieldId;
  const metered = use
    ? `, readings AS (SELECT * FROM (${readingRows(
        storage,
        sourcesOf(readings, rule.about?.entityId ?? rule.entityId, use.meter),
        (owner) => `${owner} IN (SELECT meter_id FROM subject)`,
      )}) every_reading WHERE day <= $2::date),
      steps AS (SELECT *, CASE WHEN fresh THEN 0
          ELSE COALESCE(value - lag(value) OVER (PARTITION BY owner_id ORDER BY ${READING_ORDER}), 0) END AS rise
        FROM readings),
      totals AS MATERIALIZED (SELECT *, sum(rise) OVER (PARTITION BY owner_id ORDER BY ${READING_ORDER} ROWS UNBOUNDED PRECEDING) AS total
        FROM steps),
      latest AS (SELECT DISTINCT ON (owner_id) * FROM totals ORDER BY owner_id, ${NEWEST}),
      earliest AS (SELECT DISTINCT ON (owner_id) * FROM totals ORDER BY owner_id, ${READING_ORDER}),
      upto AS (SELECT DISTINCT ON (s.record_id) s.record_id AS due_id, t.total, t.value
        FROM subject s JOIN totals t ON t.owner_id = s.meter_id AND t.day <= s.start_day
        ORDER BY s.record_id, t.day DESC, t.fresh DESC, t.reasoned DESC, t.value DESC, t.record_id DESC)`
    : '';
  // The total when it was last done: of the finished record's own reading, or
  // the record's first reading placed on the meter it was read from.
  const base = `CASE WHEN done_by IS NOT NULL THEN job_total
      WHEN start_reading IS NULL THEN NULL
      WHEN upto_total IS NOT NULL THEN upto_total + (start_reading - upto_value)
      WHEN earliest_fresh IS FALSE THEN earliest_total + (start_reading - earliest_value) END`;
  return `(WITH subject AS MATERIALIZED (
      SELECT d.${due.id} AS record_id, d.${due.column(rule.titleFieldId)}::text AS title,
             ${aboutId} AS about_id, ${rule.about ? aboutId : `d.${due.id}`} AS meter_id,
             ${start ? `d.${due.column(start.dayFieldId)}::date` : 'NULL::date'} AS start_day,
             ${start?.readingFieldId === undefined ? 'NULL::numeric' : `d.${due.column(start.readingFieldId)}::numeric`} AS start_reading,
             CASE WHEN ${count} BETWEEN 1 AND 9999 THEN (${count})::integer END AS every_count,
             CASE WHEN ${amount} > 0 THEN ${amount} END AS every_use
        FROM ${due.table} d
       WHERE ${due.live('d')}${only.map((term) => ' AND ' + String(term)).join('')}),
      finished AS (SELECT DISTINCT ON (due_id) * FROM (
        SELECT f.${job.column(rule.done.relationId)} AS due_id, f.${job.id} AS id,
               f.${job.column(rule.done.dayFieldId)}::date AS day,
               ${reading === undefined ? 'NULL::numeric' : `f.${job.column(reading)}::numeric`} AS value
          FROM ${job.table} f WHERE ${job.live('f')}
           AND f.${job.column(rule.followUp.stateFieldId)} = ANY(${bind(rule.done.stateIds)}::text[])) jobs
        WHERE due_id IS NOT NULL AND day <= $2::date
        ORDER BY due_id, day DESC, value DESC NULLS LAST, id DESC),
      waiting AS (SELECT DISTINCT ON (f.${job.column(rule.done.relationId)})
               f.${job.column(rule.done.relationId)} AS due_id, f.${job.id} AS id,
               f.${job.column(rule.followUp.titleFieldId)}::text AS title
          FROM ${job.table} f WHERE ${job.live('f')}
           AND f.${job.column(rule.followUp.stateFieldId)} = ANY(${bind(rule.followUp.openStateIds)}::text[])
         ORDER BY f.${job.column(rule.done.relationId)}, f.${job.id})
      ${metered},
      facts AS (SELECT s.*, ${about ? `a.${about.column(rule.about!.titleFieldId)}::text` : 'NULL::text'} AS about_title,
             CASE WHEN f.day >= COALESCE(s.start_day, '-infinity'::date) THEN f.id END AS done_by,
             GREATEST(s.start_day, f.day) AS last_day, w.id AS open_id, w.title AS open_title,
             ${
               use
                 ? `l.total AS total, l.value AS reading, l.day AS reading_day, jt.total AS job_total,
             u.total AS upto_total, u.value AS upto_value,
             e.total AS earliest_total, e.value AS earliest_value, e.fresh AS earliest_fresh`
                 : 'NULL::numeric AS total, NULL::numeric AS reading, NULL::date AS reading_day'
             }
        FROM subject s
        LEFT JOIN finished f ON f.due_id = s.record_id
        LEFT JOIN waiting w ON w.due_id = s.record_id
        ${about ? `LEFT JOIN ${about.table} a ON ${about.live('a')} AND a.${about.id} = s.about_id` : ''}
        ${
          use
            ? `LEFT JOIN latest l ON l.owner_id = s.meter_id
        LEFT JOIN totals jt ON jt.record_id = f.id AND jt.owner_id = s.meter_id
        LEFT JOIN upto u ON u.due_id = s.record_id
        LEFT JOIN earliest e ON e.owner_id = s.meter_id`
            : ''
        }),
      counted AS (SELECT *,
             ${time ? `(last_day + ${time.unit === 'day' ? 'every_count' : 'make_interval(months => every_count)'})::date` : 'NULL::date'} AS due_on,
             ${use ? `total - (${base})` : 'NULL::numeric'} AS used
        FROM facts),
      judged AS (SELECT *, every_use - used AS left_use, due_on - $2::date AS left_days FROM counted)
      SELECT ${String(at)}::integer AS rule_no, record_id, title, about_id, about_title, last_day, done_by,
             due_on, left_days, every_use, used, left_use, reading, reading_day, open_id, open_title,
             CASE WHEN last_day IS NULL THEN 'neverDone'
                  WHEN every_count IS NULL AND every_use IS NULL THEN 'noInterval'
                  WHEN every_use IS NOT NULL AND used IS NULL THEN
                    CASE WHEN reading IS NULL THEN 'noReading' ELSE 'noReadingWhenDone' END
             END AS gap,
             COALESCE(left_use <= ${bind(use?.soon ?? '0')}::numeric, false) AS near_use,
             CASE WHEN left_days < 0 OR left_use < 0 THEN 'overdue'
                  WHEN left_days <= ${bind(time?.soonDays ?? 0)}::integer OR left_use <= ${bind(use?.soon ?? '0')}::numeric THEN 'soon'
                  WHEN last_day IS NULL OR (every_count IS NULL AND every_use IS NULL)
                    OR (every_use IS NOT NULL AND used IS NULL) THEN 'unknown'
                  ELSE 'later' END AS status
        FROM judged)`;
}

interface Stored {
  rule_no: number;
  record_id: string;
  title: string | null;
  about_id: string | null;
  about_title: string | null;
  last_day: string | null;
  done_by: string | null;
  due_on: string | null;
  left_days: number | null;
  every_use: string | null;
  used: string | null;
  left_use: string | null;
  reading: string | null;
  reading_day: string | null;
  open_id: string | null;
  open_title: string | null;
  gap: DueRow['gap'];
  status: DueStatus;
}

const late = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === '57014';
class Withheld extends Error {}

/** Every list a rule's answer is worked out from. */
function listsOf(binding: DueAgainBinding, rule: BoundDueRule) {
  const lists = [
    rule,
    rule.followUp,
    ...(rule.about ? [rule.about] : []),
    ...(rule.use
      ? sourcesOf(
          binding.readings,
          rule.about?.entityId ?? rule.entityId,
          rule.use.meter,
        )
      : []),
  ];
  return [
    ...new Map(
      lists.map(({ listQueryId, entityId }) => [
        listQueryId,
        { queryId: listQueryId, entityId },
      ]),
    ).values(),
  ];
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
        listsOf(binding, rule).map(({ queryId }) => mayOpen(queryId)),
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
            .flatMap((rule) => listsOf(binding, rule))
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
        // One statement of many short steps: compiling it first (JIT) costs
        // more than running it over ten thousand records.
        await client.query("SELECT set_config('jit','off',true)");
        // A whole company is joined by hashing. Its steps are worked out in
        // the statement, so the planner has no counts for them and would
        // otherwise compare every record with every reading, one by one.
        if (!asked.record && !asked.subjects)
          await client.query("SELECT set_config('enable_nestloop','off',true)");
        const today = (await companyAccountHorizon(client, asked.company))
          .businessDate;
        const values: unknown[] = [];
        const union = rules
          .map((rule, at) =>
            ruleRows(storage, binding, rule, at, asked, values),
          )
          .join('\nUNION ALL\n');
        const show = '$' + String(FIXED + values.length + 1);
        const until = '$' + String(FIXED + values.length + 2);
        const { rows } = await withModuleRuntimeRole(client, async () =>
          (await activeReportCompany(
            client,
            storage.entities,
            view.tenantId,
            view.environmentId,
            asked.company,
          ))
            ? client.query<{
                counts: Partial<Record<DueStatus, number>> | null;
                found: Stored[] | null;
              }>(
                `WITH what AS (SELECT $1::uuid, $2::date, $3::uuid, $4::uuid[]),
                 all_due AS MATERIALIZED (${union}),
                 every_due AS (SELECT * FROM all_due WHERE ${until}::date IS NULL
                   OR status = 'overdue' OR due_on <= ${until}::date OR near_use),
                 shown AS (SELECT * FROM every_due WHERE status = ANY(${show}::text[])
                   ORDER BY array_position(ARRAY['overdue','soon','unknown','later'], status),
                     due_on NULLS LAST, left_use / NULLIF(every_use, 0) NULLS LAST, title, record_id
                   LIMIT ${String(DUE_PAGE)})
                 SELECT (SELECT json_object_agg(status, n) FROM
                          (SELECT status, count(*)::integer AS n FROM every_due GROUP BY status) c) AS counts,
                        (SELECT json_agg(json_build_object(
                           'rule_no', rule_no, 'record_id', record_id, 'title', title,
                           'about_id', about_id, 'about_title', about_title, 'last_day', last_day,
                           'done_by', done_by, 'due_on', due_on, 'left_days', left_days,
                           'every_use', every_use::text, 'used', used::text, 'left_use', left_use::text,
                           'reading', reading::text, 'reading_day', reading_day,
                           'open_id', open_id, 'open_title', open_title, 'gap', gap, 'status', status)
                           ORDER BY array_position(ARRAY['overdue','soon','unknown','later'], status),
                             due_on NULLS LAST, left_use / NULLIF(every_use, 0) NULLS LAST, title, record_id)
                         FROM shown) AS found`,
                [
                  asked.company,
                  today,
                  asked.record?.id ?? null,
                  asked.subjects ?? null,
                  ...values,
                  asked.show ?? ['overdue', 'soon', 'later', 'unknown'],
                  asked.until ?? null,
                ],
              )
            : { rows: [] },
        );
        const row = rows[0];
        if (!row) return { kind: 'unavailable' };
        const counts = {
          overdue: 0,
          soon: 0,
          later: 0,
          unknown: 0,
          ...row.counts,
        };
        const found = row.found ?? [];
        const matching = (
          asked.show ?? (['overdue', 'soon', 'later', 'unknown'] as const)
        ).reduce((sum, status) => sum + counts[status], 0);
        return {
          kind: 'due',
          today,
          company: asked.company,
          counts,
          rows: found.map((stored) => rowOf(rules[stored.rule_no]!, stored)),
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

function rowOf(rule: BoundDueRule, row: Stored): DueRow {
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
