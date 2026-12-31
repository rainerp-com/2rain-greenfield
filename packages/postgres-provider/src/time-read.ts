/**
 * The reading half of `time-source.ts` (SOURCES-MORE-1). The entries come from the time
 * engine's own function, which asks the person's right to the time on each type
 * again; the records they stand on are those the person may open. Nothing here
 * reads a wage or a cost.
 */
import {
  movesOfType,
  RUNNING_CLOCK_MARKS,
} from '../../canonical-model/src/record-fact.js';
import {
  TIME,
  TIME_PROVIDER,
  TIME_SOURCES,
  TIME_STATES,
  timeFigureId,
} from '../../canonical-model/src/time-source.js';
import {
  clockAsksOf,
  LATE_ASK,
  OVER_ASK,
} from '../../canonical-model/src/clock-asks.js';
import { askedWords, askKind, designOf } from '../../runtime/src/time-words.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import {
  recordsAsked,
  sqlText,
  typedRecords,
  type TypedRecords,
} from './engine-typed-rows.js';

/** Hours from whole seconds, rounded once to two decimals, half to even, as the
 * Time list of a record writes them. */
export const hoursOf = (seconds: string) =>
  `(CASE WHEN (${seconds}) % 36 = 18 AND ((${seconds}) / 36) % 2 = 0
         THEN ((${seconds}) / 36)::numeric
         ELSE round((${seconds}) / 36.0) END / 100)`;

const LEFT_OUT = sqlText(
  'Some time of this day is not shown here: it is on a record or in a company you may not see here, or on a record that was archived.',
);
/** The break of a clocked time in whole seconds; its `seconds` are without it. */
const breakOf = (row: string) =>
  `COALESCE((${row}.told->>'breakSeconds')::bigint, 0)`;
const breakHours = (seconds: string) => hoursOf(`nullif(${seconds}, 0)`);
/** What of each day was on jobs, and the days that hold time which is not told.
 * Two clocks at one time count once, and a break is time on no job. One that was
 * pressed is taken off where it lay, so a break on one job while another ran is
 * still on a job; one that a rule takes off has no place, and comes off the part
 * in which its job is counted. */
const INSIDE_A_DAY = `job_parts AS MATERIALIZED (
    SELECT t.entry_id, p.begins, p.ends,
           tstzmultirange(tstzrange(p.begins, p.ends)) - COALESCE(b.pressed, '{}') AS worked,
           greatest(0, ${breakOf('j')} - COALESCE(b.seconds, 0)) AS unplaced,
           max(p.ends) OVER (PARTITION BY t.entry_id ORDER BY p.begins, j.entry_id
             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS counted
      FROM time_all t JOIN time_all j ON j.principal_id = t.principal_id
     CROSS JOIN LATERAL (SELECT greatest(j.started_at, t.started_at) AS begins, least(j.counted_to, t.counted_to) AS ends) p
      LEFT JOIN LATERAL (
        SELECT range_agg(tstzrange(x.a, greatest(x.a, x.b))) AS pressed, sum(extract(epoch FROM greatest(x.a, x.b) - x.a)) AS seconds
          FROM (SELECT to_timestamp((one->>'from')::bigint) AS a, COALESCE(to_timestamp((one->>'to')::bigint), j.counted_to) AS b
                  FROM jsonb_array_elements(j.told->'breaks') one) x) b ON ${breakOf('j')} > 0
     WHERE t.is_day AND NOT j.is_day AND j.started_at < t.counted_to AND j.counted_to > t.started_at),
  on_jobs AS MATERIALIZED (
    SELECT p.entry_id, greatest(0, (SELECT COALESCE(sum(extract(epoch FROM upper(one) - lower(one))), 0) FROM unnest(p.worked) one) - p.unplaced)::bigint AS seconds
      FROM (SELECT entry_id, range_agg(worked) AS worked,
                   sum(least(unplaced, greatest(0, extract(epoch FROM ends - greatest(begins, counted))))) AS unplaced
              FROM job_parts GROUP BY entry_id) p),
  unknown AS MATERIALIZED (
    SELECT DISTINCT t.entry_id FROM time_all t JOIN elsewhere s ON s.principal_id = t.principal_id
     WHERE t.is_day AND s.started_at < t.counted_to AND s.counted_to > t.started_at)`;
/** TIME-RULES-1: what each clock asks, and the choices, in the company's words
 * as the record's own Time list says them. */
const wordsOf = (view: RequestRuntimeView, types: readonly TypedRecords[]) => {
  const design = designOf(view);
  return Object.fromEntries(
    types.map(({ entityId }) => {
      const asked = (clockAsksOf(design, entityId)?.atEnd ?? []).map(
        ({ fieldId }) => fieldId,
      );
      return [
        entityId,
        {
          asked: Object.fromEntries(
            [...asked, LATE_ASK, OVER_ASK].map((about) => [
              about,
              askedWords(design, entityId, about),
            ]),
          ),
          answers: Object.fromEntries(
            asked.map((about) => [
              about,
              Object.fromEntries(
                askKind(design, entityId, about).options.map(
                  ({ id, label }) => [id, label],
                ),
              ),
            ]),
          ),
        },
      ];
    }),
  );
};
/** A question that is no longer asked goes by its field, as `askedWords`. */
const askedIn = (about: string) => {
  const local = `replace(regexp_replace(${about}, '^.*:field[.](custom_)?', ''), '_', ' ')`;
  return `COALESCE(w.words #>> ARRAY['asked', ${about}], upper(left(${local}, 1)) || substr(${local}, 2))`;
};
const permissionOf = (view: RequestRuntimeView, queryId: string) =>
  registeredQueryFromPinnedView(view, queryId)!.permissionId;

/** What is said of a clock that runs on a record that is over (FACTS-1), as the
 * record's own Time list says it; NULL where the stage is kept from the person. */
function overMark(
  { view, hidden }: EngineReadAt,
  { entityId, at }: Pick<TypedRecords, 'entityId' | 'at'>,
): string {
  const moves = movesOfType(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    entityId,
  );
  const field = moves.find((move) => move.stateFieldId)?.stateFieldId;
  if (typeof field !== 'string' || hidden.has(field)) return 'NULL::text';
  const stage = `r.${at.column(field)}`;
  const among = (stages: readonly unknown[]) =>
    stages.length
      ? `${stage} IN (${[...new Set(stages.map(String))].map(sqlText).join(', ')})`
      : 'false';
  return `CASE WHEN ${among(moves.flatMap((move) => (move.cancels === true ? [move.toStateId] : [])))} THEN ${sqlText(RUNNING_CLOCK_MARKS.cancelled)}
               WHEN ${stage} IS NOT NULL AND NOT ${among(moves.map((move) => move.fromStateId))} THEN ${sqlText(RUNNING_CLOCK_MARKS.finished)} END`;
}

/** The stage fields: they are no part of what a record is called. */
const stageFields = (view: RequestRuntimeView): ReadonlySet<string> =>
  new Set(
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      ({ effect }) =>
        'stateFieldId' in effect && typeof effect.stateFieldId === 'string'
          ? [effect.stateFieldId]
          : [],
    ),
  );

registerEngineSourceReader({
  provider: TIME_PROVIDER,

  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    const { view, companies, person } = at;
    const values: unknown[] = [companies[0]!.company];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const types = typedRecords(
      at,
      sourceId,
      partIds,
      TIME_PROVIDER,
      values,
      stageFields(view),
    );
    const release = bind(view.release.releaseId);
    const me = bind(person.principalId || null);
    const since = `${bind(at.period!.from)}::date`;
    const records = recordsAsked(only);
    // The jobs inside a day stand on other records than the day does.
    const asked =
      records && sourceId !== TIME_SOURCES.shifts ? bind(records) : null;
    const kinds = types.map((type) => ({
      entity: type.entityId,
      permission: permissionOf(view, type.rests.readQueryIds![0]!),
    }));
    const all = types
      .map(
        (
          type,
        ) => `SELECT ${sqlText(type.entityId)} AS type, v.*, ${type.title} AS title,
              ${type.live} AS is_live, ${overMark(at, type)} AS over_mark
         FROM north_star_internal.time_entries_read(${release}::uuid, ${bind(permissionOf(view, type.rests.readQueryIds![0]!))}, ${sqlText(type.entityId)}, $1::uuid, ${asked ? `${asked}::uuid[]` : 'NULL'}, ${since}) v
         JOIN ${type.from} ON r.${type.at.id} = v.record_id
        WHERE ${type.where}`,
      )
      .join('\nUNION ALL\n');
    // What these people clocked that is not among them: on a type, a record or in
    // a company that is not this person's to see. Only that it is there is told.
    const steps = `time_all AS MATERIALIZED (${all}),
      elsewhere AS MATERIALIZED (${
        sourceId === TIME_SOURCES.entries
          ? 'SELECT NULL AS nobody WHERE false'
          : `SELECT s.* FROM north_star_internal.time_spans_of(${bind(JSON.stringify(kinds))}::jsonb, $1::uuid, ARRAY(SELECT DISTINCT principal_id FROM time_all), ${since}) s
              WHERE s.entry_id NOT IN (SELECT j.entry_id FROM time_all j${sourceId === TIME_SOURCES.days ? ' WHERE j.is_live' : ''})`
      })${sourceId === TIME_SOURCES.shifts ? `, ${INSIDE_A_DAY}` : ''}`;
    const mine = `COALESCE(t.principal_id = ${me}::uuid, false) AS mine`;
    const marks = `(SELECT string_agg(m, ' · ' ORDER BY n) FROM (
        SELECT m, n FROM jsonb_array_elements_text(t.marks) WITH ORDINALITY AS a(m, n)
        UNION ALL SELECT 'On a break', 98 WHERE t.told ? 'onBreakSince'
        UNION ALL SELECT 'Break counted as worked', 99 WHERE t.told ? 'breakBack'
        UNION ALL SELECT t.over_mark, 100 WHERE t.state = 'open' AND t.over_mark IS NOT NULL
        UNION ALL SELECT 'On an archived record', 101 WHERE NOT t.is_live) said) AS marks`;
    const onRecord = `t.type || ' ' || t.record_id::text AS of_record, t.title, t.type`;
    const shared = {
      of_record: TIME.record,
      title: TIME.title,
      type: TIME.type,
      person: TIME.person,
      mine: TIME.mine,
      day: TIME.day,
      begins: TIME.from,
      ends: TIME.to,
      hours: TIME.hours,
      marks: TIME.marks,
    };
    const these = only?.rowIds ? bind(only.rowIds) : null;
    const answer = (
      text: string,
      columns: Readonly<Record<string, string>>,
    ): EngineRelation => ({
      kind: 'statement',
      steps,
      text: these
        ? `SELECT * FROM (${text}) one WHERE one.row_id = ANY(${these}::text[])`
        : text,
      values,
      columns,
    });
    switch (sourceId) {
      case TIME_SOURCES.entries:
        // Time on an archived record is still somebody's time: it is there, and says so.
        return answer(
          `SELECT t.entry_id::text AS row_id, ${onRecord}, t.person_name AS person, ${mine},
                  t.work_day AS day, t.started_at AS begins, t.ended_at AS ends,
                  ${hoursOf('t.seconds')} AS hours,
                  CASE t.state WHEN 'open' THEN ${sqlText(TIME_STATES.open)} ELSE ${sqlText(TIME_STATES.closed)} END AS state,
                  t.cause IN ('correct', 'add') AS corrected, ${marks}, t.note,
                  ${breakHours(breakOf('t'))} AS break,
                  (SELECT string_agg(${askedIn('one.about')} || ': ' || COALESCE(w.words #>> ARRAY['answers', one.about, one.value], one.value), ' · ' ORDER BY one.n)
                     FROM jsonb_each_text(t.told->'said') WITH ORDINALITY AS one(about, value, n)) AS answers,
                  (SELECT string_agg(${askedIn('one.about')}, ' · ' ORDER BY one.n)
                     FROM jsonb_array_elements_text(t.told->'owed') WITH ORDINALITY AS one(about, n)) AS owed,
                  (t.told #>> '{approved,by}') || ', ' || to_char((t.told #>> '{approved,at}')::timestamptz AT TIME ZONE COALESCE(t.zone, 'UTC'), 'YYYY-MM-DD HH24:MI') AS approved
             FROM time_all t LEFT JOIN LATERAL (SELECT ${bind(JSON.stringify(wordsOf(view, types)))}::jsonb -> t.type AS words) w ON true
            WHERE NOT t.is_day AND t.work_day >= ${since}`,
          {
            ...shared,
            state: TIME.state,
            corrected: TIME.corrected,
            note: TIME.note,
            break: TIME.break,
            answers: TIME.answers,
            owed: TIME.owed,
            approved: TIME.approved,
          },
        );
      case TIME_SOURCES.days:
        return answer(
          `SELECT t.principal_id::text || ':' || t.work_day::text AS row_id, min(t.person_name) AS person,
                  COALESCE(t.principal_id = ${me}::uuid, false) AS mine, t.work_day AS day,
                  min(t.started_at) AS begins,
                  CASE WHEN bool_and(t.ended_at IS NOT NULL) THEN max(t.ended_at) END AS ends,
                  ${hoursOf('COALESCE(sum(t.seconds), 0)::bigint')} AS hours,
                  ${breakHours(`sum(${breakOf('t')})::bigint`)} AS break,
                  count(*) AS entries, bool_or(t.state = 'open') AS running,
                  CASE WHEN (t.principal_id, t.work_day) IN (SELECT s.principal_id, s.work_day FROM elsewhere s) THEN ${LEFT_OUT} END AS left_out
             FROM time_all t WHERE t.is_live AND NOT t.is_day AND t.work_day >= ${since}
            GROUP BY t.principal_id, t.work_day`,
          {
            person: TIME.person,
            mine: TIME.mine,
            day: TIME.day,
            begins: TIME.from,
            ends: TIME.to,
            hours: TIME.hours,
            break: TIME.break,
            entries: TIME.entries,
            running: TIME.running,
            left_out: TIME.leftOut,
          },
        );
      default:
        return answer(
          `SELECT t.entry_id::text AS row_id, ${onRecord}, t.person_name AS person, ${mine},
                  t.work_day AS day, t.started_at AS begins, t.ended_at AS ends,
                  ${hoursOf('d.length')} AS hours,
                  CASE WHEN d.known THEN ${hoursOf('d.on_jobs')} END AS on_jobs,
                  CASE WHEN d.known THEN greatest(0, ${hoursOf('d.length')} - ${hoursOf('d.on_jobs')}) END AS on_no_job,
                  ${breakHours(breakOf('t'))} AS break,
                  t.state = 'open' AS running, CASE WHEN NOT d.known THEN ${LEFT_OUT} END AS left_out, ${marks}
             FROM time_all t
             LEFT JOIN on_jobs o ON o.entry_id = t.entry_id
            CROSS JOIN LATERAL (
              SELECT extract(epoch FROM t.counted_to - t.started_at)::bigint - ${breakOf('t')} AS length,
                     COALESCE(o.seconds, 0) AS on_jobs,
                     -- Every time inside the day has to be known, or "on no job" is not so.
                     t.entry_id NOT IN (SELECT u.entry_id FROM unknown u) AS known) d
            WHERE t.is_live AND t.is_day AND t.work_day >= ${since}${records ? ` AND t.record_id = ANY(${bind(records)}::uuid[])` : ''}`,
          {
            ...shared,
            on_jobs: TIME.onJobs,
            on_no_job: TIME.onNoJob,
            left_out: TIME.leftOut,
            running: TIME.running,
            break: TIME.break,
          },
        );
    }
  },

  figure: async ({ view, companies }, figureId, recordIds) => {
    const figure = view.engines!.figures.find(
      (one) => one.figureId === figureId,
    )!;
    return {
      kind: 'statement',
      text: `SELECT v.record_id::text AS row_id, ${hoursOf('sum(v.seconds)::bigint')} AS hours
               FROM north_star_internal.time_entries_read($1::uuid, $2, $3, $4::uuid, $5::uuid[], NULL) v
              WHERE v.seconds IS NOT NULL GROUP BY v.record_id`,
      values: [
        view.release.releaseId,
        permissionOf(view, figure.rests.readQueryIds![0]!),
        figure.ofTypeId,
        companies[0]!.company,
        recordIds ?? null,
      ],
      columns: { hours: timeFigureId(figure.ofTypeId) },
    };
  },
});
