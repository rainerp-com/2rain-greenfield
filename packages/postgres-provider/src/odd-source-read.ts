/**
 * EXPLAIN-1: the reading half of `odd-source.ts`. The rows of each source are
 * read once, by that source's own reader and in the block's snapshot, and every
 * rule goes over them in one pass: groups and windows, never the rows joined
 * with themselves. It names no source, type or account, and it writes nothing.
 *
 * What was taken back, and what takes something back, is left out first: the
 * last row before it on the same answers with the opposite figure, as brackets
 * close, and of those first one the rule keeps to or not as the taking back
 * itself. Each entry stands there once for each different finding, by its largest
 * line; a finding of the same twice is the set of entries that are alike. A mark
 * ("it is right") is a digest of that finding with all its lines, never of how
 * many others there are, nor of the days that somebody looks at.
 */
import { createHash } from 'node:crypto';

import { DatabaseError, type PoolClient } from 'pg';

import {
  comparedColumns,
  MOST_ODD_ROWS,
  perOfFigure,
  type OddRule,
} from '../../canonical-model/src/odd-rules.js';
import {
  ODD,
  ODD_PROVIDER,
  ODD_SOURCE,
  oddPartId,
  opensColumn,
  type OddDetail,
} from '../../canonical-model/src/odd-source.js';
import {
  nothingYetWords,
  type EngineColumnDeclaration,
  type ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import { answersThereAre } from '../../canonical-model/src/source-condition.js';
import { addSourceDays } from '../../canonical-model/src/source-report-read.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { conditionSql, type ConditionColumn } from './condition-sql.js';
import {
  columnText,
  conditionKind,
  engineRelationSql,
} from './engine-relation-sql.js';
import {
  engineSourceReader,
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRelation,
  type EngineRow,
} from './engine-source-reads.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { asRuntime } from './record-holds.js';
import { recordNameSql } from './record-name-sql.js';

type Bind = (value: unknown) => string;
const RULES_AT_ONCE = 7;
/** The first statement over a source: how long it takes says how many of the
 * others fit in one, so that many rules over large books show what fits. */
const RULES_AT_FIRST = 4;
/** What a statement is planned to take of the time it has. */
const PART_OF_TIME = 0.7;
/** What the list itself needs after its rules, in milliseconds. */
const KEPT_BACK_MS = 500;
/** More lines of one finding than these are counted, not named. */
const LINES_NAMED = 50;
/** A condition as the planner takes it for half of the rows. Of what an engine's
 * function gives it knows nothing: by the conditions as they stand it expects
 * five rows, goes over all of them for each, and 5,000 take eight seconds. */
const where = (condition: string) =>
  `WHERE CASE WHEN ${condition} THEN true ELSE false END`;
const monthsBefore = (day: string, months: number): string => {
  const [year, month, date] = day.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const last = new Date(Date.UTC(year, month - months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 - months, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
};

/** How far before a day the rows of a rule are read: its months, or the days
 * there may be between two alike, whichever is longer. */
const readsFrom = (day: string, { months, is }: OddRule): string => {
  const byMonths = monthsBefore(day, months);
  const byDays = addSourceDays(day, is.kind === 'twice' ? -is.days : 0);
  return byDays < byMonths ? byDays : byMonths;
};

type Values = Readonly<Record<string, string | null>>;
/** One finding as the database gave it. */
interface Found {
  readonly at: number;
  readonly row_id: string;
  readonly thing: string;
  /** Of the same twice: the entries that are alike, as one digest. */
  readonly alike: string | null;
  readonly n: string | null;
  readonly beside: string | null;
  /** Every odd line of the entry, the largest first: the one it stands by. */
  readonly lines: readonly Values[];
  readonly other: Readonly<Record<string, string | null>> | null;
  readonly other_id: string | null;
}

interface Pass {
  readonly rule: OddRule;
  readonly source: ProvidedSource;
}

/** Two steps that close rows as brackets: “done” is a row that something after
 * it takes back, and what takes one back. */
const closing = (name: string, from: string, by: string) =>
  `${name}_open AS (SELECT row_id,day,back,${by},sum(CASE WHEN back THEN -1 ELSE 1 END) OVER (PARTITION BY ${by} ORDER BY day,back,row_id) AS open
            FROM ${from}),
          ${name}_closed AS MATERIALIZED (SELECT *,CASE WHEN back THEN open>=least(0,min(open) OVER (PARTITION BY ${by} ORDER BY day,back,row_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING))
              ELSE coalesce(min(open) OVER (PARTITION BY ${by} ORDER BY day,back,row_id ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING)<open,false) END AS done FROM ${name}_open)`;

/** The statement of all rules over one source. */
function statementOf(
  passes: readonly Pass[],
  source: ProvidedSource,
  relation: Extract<EngineRelation, { kind: 'statement' | 'rows' }>,
  at: EngineReadAt,
  period: { readonly from: string; readonly to: string },
) {
  const values: unknown[] = [];
  const bind: Bind = (value) => `$${String(values.push(value))}`;
  const typed = engineRelationSql(relation, source.columns, bind);
  const columnOf = (id: string): EngineColumnDeclaration =>
    source.columns.find((c) => c.columnId === id)!;
  const raw = (id: string) => `r.${typed.columnName(id)}`;
  const text = (id: string) => `(${columnText(raw(id), columnOf(id))})`;
  const from = bind(period.from);
  const to = bind(period.to);
  // Bound where it is first used: a value nothing uses has no type.
  const words = relation.kind === 'statement' ? relation.keptAs : undefined;
  let place: string | undefined;
  const kept = () => (place ??= bind(words));
  const thing = source.together
    ? `coalesce(${text(source.together.columnId)},r.row_id)`
    : 'r.row_id';
  const back = source.takesBack
    ? `coalesce(${raw(source.takesBack.columnId)}::text IN ('yes','true'),false)`
    : 'false';
  const steps: string[] = [];
  const answers: string[] = [];
  const shorts: string[] = [];
  passes.forEach(({ rule }, i) => {
    const n = String(i);
    const { is } = rule;
    const compared = comparedColumns(rule);
    const keep = rule.keep
      ? conditionSql(rule.keep.where, {
          bind,
          days: at.companies,
          refuse: (message) => {
            throw new Error(message);
          },
          column: (operand): ConditionColumn => {
            if (operand.kind !== 'engine')
              throw new Error('A source has no fields of a record');
            const column = columnOf(operand.valueId);
            const { value } = column;
            return {
              sql: raw(operand.valueId),
              as: conditionKind(column),
              ...(value.kind === 'money' && {
                currency:
                  typeof value.currency === 'string'
                    ? `${bind(value.currency)}::text`
                    : raw(value.currency.columnId),
              }),
            };
          },
        })
      : 'true';
    const unit = perOfFigure(columnOf(rule.figure));
    const per =
      typeof unit === 'string'
        ? `${bind(unit)}::text`
        : unit
          ? `coalesce(${text(unit.columnId)},'')`
          : "''::text";
    // A whole number of the design, which not every kind of rule uses.
    const months = `make_interval(months=>${String(Math.trunc(Number(rule.months)))})`;
    const names = compared.map((_, k) => `a${String(k)}`);
    const alike = (source.takesBack?.alike ?? []).filter(
      (id) => !compared.includes(id),
    );
    const others = alike.map((_, k) => `b${String(k)}`);
    const hides =
      words?.length && compared.length
        ? `(${compared.map((id) => `coalesce(${text(id)}=ANY(${kept()}::text[]),false)`).join(' OR ')})`
        : 'false';
    // Answers that are all empty say nothing of two rows; of a pair, or of a
    // group that has a side, each has to be there.
    const filled = compared.length
      ? `(${compared.map((id) => `${raw(id)} IS NOT NULL`).join(is.kind === 'twice' ? ' OR ' : ' AND ')})`
      : 'true';
    // By its letters alone: which order words have in a language says nothing
    // here, and costs most of the time.
    const word = (id: string) => `coalesce(${text(id)},'') COLLATE "C"`;
    const looksBack = compared.length > 0;
    const days = is.kind === 'twice' ? `${bind(is.days)}::int` : '0';
    // The longer of the two: two entries further apart than the months are still
    // twice where the days say so.
    const before = (day: string) =>
      `least((${day}-${months})::date,${day}-${days})`;
    // What takes a row back may be of another kind than the rule keeps to, and
    // so may the row it takes back: which one it is, is asked of all of them.
    const all = source.takesBack !== undefined && rule.keep !== undefined;
    steps.push(`odd_all${n} AS (
      SELECT r.row_id,${thing} AS thing,${raw(rule.day)}::date AS day,${raw(rule.figure)}::numeric AS figure,${per} COLLATE "C" AS per,
        ${back} AS back,${all ? `coalesce((${keep}),false)` : 'true'} AS keeps,${hides} AS hides${compared.map((id, k) => `,${word(id)} AS ${names[k]!}`).join('')}${alike.map((id, k) => `,${word(id)} AS ${others[k]!}`).join('')}${
          is.kind === 'month' ? `,${raw(is.other)}::date AS other_day` : ''
        }
      FROM odd_base r
      ${where(`${raw(rule.figure)}<>0 AND ${raw(rule.day)}::date BETWEEN ${looksBack || source.takesBack ? `${before(`${from}::date`)}` : `${from}::date`} AND ${to}::date
        AND ${filled}${all ? '' : ` AND (${back} OR (${keep}))`}`)})`);
    if (hides !== 'false')
      shorts.push(
        `SELECT count(*)::int AS hidden FROM odd_all${n} WHERE hides AND (keeps OR back)`,
      );
    const same = [...names, ...others, 'per', 'size', 'stands'].join(',');
    // Only among rows with an answer that something takes back is there one to
    // leave out: the last before it, as brackets close. Where the rule keeps to
    // some rows, each first closes one that is kept or not as it is itself, and
    // what then takes back nothing yet closes any other.
    steps.push(
      source.takesBack
        ? `odd_sized${n} AS MATERIALIZED (SELECT *,abs(figure) AS size,(sign(figure)*(CASE WHEN back THEN -1 ELSE 1 END))::int AS stands FROM odd_all${n}${hides === 'false' ? '' : ` ${where('NOT hides')}`}),
          odd_back${n} AS (SELECT DISTINCT ${same} FROM odd_sized${n} WHERE back),
          ${closing(`odd_first${n}`, `odd_sized${n} JOIN odd_back${n} USING (${same})`, all ? `${same},keeps` : same)},
          ${
            all
              ? `${closing(`odd_second${n}`, `odd_first${n}_closed WHERE NOT done`, same)},
          `
              : ''
          }odd_gone${n} AS MATERIALIZED (SELECT row_id FROM odd_first${n}_closed WHERE done${all ? ` UNION ALL SELECT row_id FROM odd_second${n}_closed WHERE done` : ''}),
          odd_live${n} AS MATERIALIZED (SELECT s.* FROM odd_sized${n} s ${where('keeps AND NOT back')} AND NOT EXISTS (SELECT FROM odd_gone${n} g WHERE g.row_id=s.row_id))`
        : `odd_live${n} AS MATERIALIZED (SELECT * FROM odd_all${n}${hides === 'false' ? '' : ` ${where('NOT hides')}`})`,
    );
    let found: string;
    // What makes a finding of one entry; its lines on another day are another
    // one, so that no mark goes by the days somebody looks at.
    let finding = ['thing', 'day', ...names].join(',');
    switch (is.kind) {
      case 'twice': {
        const key = [...names, 'per', 'figure'].join(',');
        finding = 'alike';
        steps.push(`odd_many${n} AS (SELECT ${key} FROM odd_live${n} GROUP BY ${key} HAVING count(*)>1 AND max(day)>=${from}::date),
          odd_once${n} AS (SELECT DISTINCT ON (${key},thing) * FROM odd_live${n} JOIN odd_many${n} USING (${key}) ORDER BY ${key},thing,day,row_id),
          odd_run${n} AS (SELECT *,sum(starts) OVER (PARTITION BY ${key} ORDER BY day,row_id) AS run FROM (
            SELECT *,CASE WHEN day-lag(day) OVER (PARTITION BY ${key} ORDER BY day,row_id)<=${days} THEN 0 ELSE 1 END AS starts
            FROM odd_once${n}) s),
          odd_near${n} AS (SELECT *,max(day) OVER (PARTITION BY ${key},run) AS last FROM odd_run${n})`);
        // Of a row of them without an end only those near the last one count:
        // else the same entries were others tomorrow, or for other days.
        const latest =
          'ORDER BY day DESC,thing COLLATE "C" DESC,row_id COLLATE "C"';
        found = `SELECT (array_agg(row_id ${latest}))[1] AS row_id,(array_agg(thing ${latest}))[1] AS thing,last AS day,figure,
            encode(sha256(convert_to(string_agg(thing,chr(31) ORDER BY thing COLLATE "C"),'UTF8')),'hex') AS alike,
            count(*) AS n,NULL::text AS beside,(array_agg(row_id ORDER BY day,row_id))[1] AS other_id
          FROM odd_near${n} WHERE day>=${before('last')} GROUP BY ${key},run,last HAVING count(*)>1`;
        break;
      }
      case 'together':
      case 'side': {
        if ('must' in is) {
          found = `SELECT row_id,thing,day,figure,NULL::text AS alike,NULL::bigint AS n,NULL::text AS beside,NULL::text AS other_id
            FROM odd_live${n} WHERE figure ${is.must === 'above' ? '<' : '>'} 0 AND day>=${from}::date`;
          break;
        }
        const group = (is.kind === 'together' ? ['a0'] : names).join(',');
        // The side a row stands on is its second answer.
        const second = is.kind === 'together' ? 'a1' : 'sign(figure)::int';
        // Which two answers meet for the first time, then what the first one of
        // them had before: only of those few.
        steps.push(`odd_met${n} AS (SELECT ${group},${second} AS met,day FROM odd_live${n} WHERE day>=${from}::date GROUP BY ${group},${second},day),
          odd_old${n} AS (SELECT ${group},${second} AS met,max(day) AS old FROM odd_live${n} WHERE day<${from}::date GROUP BY ${group},${second}),
          odd_new${n} AS MATERIALIZED (SELECT m.* FROM (SELECT *,lag(day) OVER (PARTITION BY ${group},met ORDER BY day) AS last FROM odd_met${n}) m
            LEFT JOIN odd_old${n} o USING (${group},met)
            WHERE coalesce(greatest(m.last,o.old)<(m.day-${months})::date,true)),
          odd_was${n} AS (SELECT ${group},w.met,w.day,count(DISTINCT l.thing) AS n,(array_agg(l.row_id ORDER BY l.day DESC,l.row_id DESC))[1] AS other_id
            FROM odd_new${n} w JOIN odd_live${n} l USING (${group})
            WHERE l.day<w.day AND l.day>=(w.day-${months})::date
            GROUP BY ${group},w.met,w.day HAVING count(DISTINCT l.thing)>=${bind(is.least)}::int)`);
        // Every entry of that first day: each was new when it was booked.
        found = `SELECT l.*,NULL::text AS alike,w.n,NULL::text AS beside,w.other_id
          FROM odd_live${n} l JOIN odd_was${n} w USING (${group},day) WHERE ${is.kind === 'together' ? 'l.a1' : 'sign(l.figure)::int'}=w.met`;
        break;
      }
      case 'round':
        found = `SELECT l.row_id,l.thing,l.day,l.figure,NULL::text AS alike,NULL::bigint AS n,g.step::text AS beside,NULL::text AS other_id
          FROM odd_live${n} l JOIN jsonb_to_recordset(${bind(JSON.stringify(is.amounts))}::jsonb) AS g(per text,step numeric,"from" numeric)
            ON lower(g.per COLLATE "default")=lower(l.per COLLATE "default") WHERE abs(l.figure)>=g."from" AND mod(l.figure,g.step)=0`;
        break;
      case 'month':
        found = `SELECT row_id,thing,day,figure,NULL::text AS alike,NULL::bigint AS n,NULL::text AS beside,NULL::text AS other_id
          FROM odd_live${n} WHERE date_trunc('month',day)<>date_trunc('month',other_day)`;
    }
    // The largest line stands for the finding, and everything that is said of it
    // comes from that one line.
    const largest = 'ORDER BY abs(figure) DESC,row_id COLLATE "C"';
    steps.push(
      `odd_found${n} AS MATERIALIZED (SELECT array_agg(row_id ${largest}) AS lines,${[
        'thing',
        'alike',
        'n',
        'beside',
        'other_id',
      ]
        .map((one) => `(array_agg(${one} ${largest}))[1] AS ${one}`)
        .join(',')}
        FROM (${found}) f WHERE day>=${from}::date GROUP BY ${finding} LIMIT ${String(MOST_ODD_ROWS + 1)})`,
    );
    answers.push(
      `SELECT ${n}::int AS at,lines,thing,alike,n,beside,other_id FROM odd_found${n}`,
    );
  });
  // A function takes a hundred arguments at most.
  const json = (alias: string) =>
    Array.from({ length: Math.ceil(source.columns.length / 40) }, (_, part) =>
      source.columns
        .slice(part * 40, part * 40 + 40)
        .map(
          (column) =>
            `${bind(column.columnId)}::text,${columnText(`${alias}.${typed.columnName(column.columnId)}`, column)}`,
        )
        .join(','),
    )
      .map((pairs) => `jsonb_build_object(${pairs})`)
      .join('||');
  return {
    values,
    text: `WITH odd_base AS MATERIALIZED (${typed.text}),
      ${steps.join(',\n      ')},
      odd_every AS MATERIALIZED (SELECT row_number() OVER () AS k,u.* FROM (${answers.join(' UNION ALL ')}) u),
      odd_lines AS MATERIALIZED (SELECT e.k,jsonb_agg((${json('b')}) ORDER BY l.place) AS lines
        FROM odd_every e CROSS JOIN LATERAL unnest(e.lines) WITH ORDINALITY l(row_id,place) JOIN odd_base b ON b.row_id=l.row_id GROUP BY e.k),
      odd_others AS MATERIALIZED (SELECT e.k,(${json('o')}) AS other FROM odd_every e JOIN odd_base o ON o.row_id=e.other_id)
      SELECT ${shorts.length ? `(SELECT coalesce(sum(hidden),0)::int FROM (${shorts.join(' UNION ALL ')}) s)` : '0'} AS hidden,
        (SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.at,f.thing COLLATE "C",f.row_id COLLATE "C"),'[]') FROM (
          SELECT e.at,e.lines[1] AS row_id,e.thing,e.alike,e.n::text AS n,e.beside,l.lines,
            o.other,CASE WHEN o.k IS NOT NULL THEN e.other_id END AS other_id
          FROM odd_every e JOIN odd_lines l USING (k) LEFT JOIN odd_others o USING (k)) f) AS found`,
  };
}

/** What a line is in the mark: its answers, figure and currency or unit, and the
 * days its rule goes by. */
export interface MarkedLine {
  readonly answers: readonly (string | null)[];
  readonly figure: string;
  readonly per: string;
  readonly days: readonly (string | null)[];
}
/** The mark of a finding: what it is, in this company and by this rule. */
export function oddMark(
  company: string,
  rule: Pick<OddRule, 'id' | 'is'>,
  of: {
    readonly lines: readonly MarkedLine[];
    readonly thing: string;
    readonly alike: string | null;
  },
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        company,
        rule.id,
        rule.is.kind,
        comparedColumns(rule),
        of.lines
          .map((line) =>
            JSON.stringify([
              line.answers,
              plainNumber(line.figure),
              line.per,
              line.days,
            ]),
          )
          .sort(),
        rule.is.kind === 'twice' ? of.alike : of.thing,
      ]),
    )
    .digest('hex');
}
const plainNumber = (text: string) =>
  text.includes('.') ? text.replace(/\.?0+$/u, '') : text;

const times = (n: string | null) =>
  `${n ?? '0'} ${n === '1' ? 'entry' : 'entries'}`;

interface Said {
  readonly recordId: string;
  readonly why: string | null;
  readonly by: string | null;
  readonly on: string | null;
}
/** Which marks were written down, and by whom where this person may be told. */
async function saidRight(
  at: EngineReadAt,
  { right }: OddRule,
  rightLists: OddDetail['rightLists'],
  marks: readonly string[],
): Promise<ReadonlyMap<string, Said>> {
  const entity = at.storage.entities.find(
    (one) => one.entityId === right?.entityId,
  );
  const column = (fieldId: string | undefined) =>
    entity?.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName;
  const mark = column(right?.markFieldId);
  if (!right || !entity?.legalEntity || mark === undefined || !marks.length)
    return new Map();
  const why = column(right.whyFieldId);
  const company = at.companies[0]!.company;
  const { rows } = await at.client.query<{
    mark: string;
    record_id: string;
    why: string | null;
  }>(
    `SELECT lower(g.${q(mark)}) AS mark,g.${q(entity.recordIdentity.column)}::text AS record_id,${why === undefined ? 'NULL::text' : `nullif(g.${q(why)}::text,'')`} AS why
       FROM north_star_module.${q(entity.physicalTableName)} g
      WHERE g.tenant_id=north_star_internal.trusted_tenant_id() AND g.environment_id=north_star_internal.trusted_environment_id()
        AND g.archived_at IS NULL AND g.${q(entity.legalEntity.column)}=$1::uuid AND lower(g.${q(mark)})=ANY($2::text[])`,
    [company, marks],
  );
  const people = await whoSaid(
    at.client,
    at,
    right.entityId,
    rightLists[right.entityId],
    rows.map((row) => row.record_id),
  );
  return new Map(
    rows.map((row) => [
      row.mark,
      {
        recordId: row.record_id,
        why: row.why,
        by: people.get(row.record_id)?.by ?? null,
        on: people.get(row.record_id)?.on ?? null,
      },
    ]),
  );
}
/** Who made each record, and when: from its first change, by the function the
 * history of a record goes by, which asks the right to that type. */
async function whoSaid(
  client: PoolClient,
  { view, companies }: EngineReadAt,
  entityId: string,
  listQueryId: string | undefined,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, { by: string; on: string }>> {
  const permission =
    listQueryId === undefined
      ? undefined
      : registeredSemanticQueryFromPinnedView(view, listQueryId)?.permissionId;
  if (!recordIds.length || permission === undefined) return new Map();
  return asRuntime(client, async () => {
    const { rows } = await client.query<{
      record_id: string;
      said_on: string;
      name: string | null;
    }>(
      `WITH first AS (
         SELECT DISTINCT ON (d.record_id) d.record_id,d.change_document_id,d.recorded_at
           FROM platform.trust_business_change_documents d
          WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=ANY($3::text[]) AND d.record_id=ANY($4::text[])
          ORDER BY d.record_id,d.stored_order)
       SELECT f.record_id,to_char(f.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS said_on,max(p.name) AS name
         FROM first f LEFT JOIN platform.record_change_people($5,$6,$7::uuid,ARRAY(SELECT change_document_id FROM first)) p
           ON p.document_id=f.change_document_id
        GROUP BY f.record_id,f.recorded_at`,
      [
        view.tenantId,
        view.environmentId,
        [entityId, entityId.replace(':entity.', ':record.')],
        recordIds,
        permission,
        entityId,
        companies[0]!.company,
      ],
    );
    return new Map(
      rows.map((row) => [
        row.record_id,
        // Whoever shares no company with the person looking is not named.
        { by: row.name ?? 'Somebody', on: row.said_on },
      ]),
    );
  });
}
/** One answer as a person reads it. */
function answerOf(
  source: ProvidedSource,
  columnId: string,
  values: Readonly<Record<string, string | null>>,
): string {
  const column = source.columns.find((c) => c.columnId === columnId)!;
  const { value } = column;
  const text = values[columnId] ?? null;
  if (text === null) return 'none';
  if (value.kind === 'record')
    return (value.title && values[value.title.columnId]) || 'a record';
  return (
    answersThereAre(column)?.find(
      ({ optionId }) =>
        optionId ===
        (value.kind === 'yesNo' ? (text === 'true' ? 'yes' : 'no') : text),
    )?.label ?? text
  );
}

registerEngineSourceReader({
  provider: ODD_PROVIDER,
  async source(at, sourceId, partIds, only): Promise<EngineRelation> {
    const declared =
      at.declared ??
      (at.view.engines?.sources ?? []).find((s) => s.sourceId === sourceId);
    const detail = declared?.detail as unknown as OddDetail | undefined;
    if (sourceId !== ODD_SOURCE || !detail || !at.period)
      throw new Error(`${sourceId} is no list of odd entries`);
    const { period } = at;
    const mine = detail.rules.filter((rule) =>
      partIds.includes(oddPartId(rule)),
    );
    const unread: string[] = [];
    const notYet: string[] = [];
    const rows: { rowId: string; values: EngineRow }[] = [];
    let partly = false;
    for (const [baseId, source] of Object.entries(detail.bases)) {
      const passes = mine
        .filter((rule) => rule.sourceId === baseId)
        .map((rule) => ({ rule, source }));
      if (!passes.length) continue;
      const since = passes
        .map(({ rule }) => readsFrom(period.from, rule))
        .sort()[0]!;
      const { declared: _own, ...asked } = at;
      void _own;
      const relation = await engineSourceReader(source.provider).source!(
        {
          ...asked,
          declared: source,
          period: { from: since, to: period.to },
        },
        baseId,
        source.parts.map(({ partId }) => partId),
      );
      if (relation.kind === 'tooMany') {
        unread.push(...passes.map(({ rule }) => oddPartId(rule)));
        continue;
      }
      // The engine's own gate says no: the list says by name which rules could
      // not be asked. Where it keeps nothing yet there is nothing to ask, and
      // asking again would not help: that is another sentence.
      if (relation.kind === 'refused') {
        (relation.notYet ? notYet : unread).push(
          ...passes.map(({ rule }) => oddPartId(rule)),
        );
        continue;
      }
      if (relation.kind === 'rows' && (relation.partly || relation.unread))
        partly = true;
      // Sorting 200,000 lines of books by their words needs more room than a
      // small question does, else it goes by way of the disk. In this
      // transaction alone.
      await at.client.query("SELECT set_config('work_mem','64MB',true)");
      // A few rules in each statement, all in this snapshot: a statement has a
      // time of its own, shorter than that of the whole list. Where there are
      // many rows fewer go in one, and what no longer fits is named.
      let atOnce = RULES_AT_FIRST;
      let left = passes;
      let each = 0;
      while (left.length) {
        const time = Math.min(
          REPORT_READER_POLICY.statementMs,
          Math.floor(at.remaining()) - KEPT_BACK_MS,
        );
        // What cannot fit is not begun, so nobody waits for nothing.
        if (time < Math.max(1, each)) break;
        const some = left.slice(0, atOnce);
        const statement = statementOf(some, source, relation, at, period);
        const began = performance.now();
        const answer = await withinStatement(at.client, time, async () => {
          const { rows: only } = await at.client.query<{
            hidden: number;
            found: Found[];
          }>(statement.text, statement.values);
          return only[0]!;
        });
        if (!answer) {
          // Too much for one statement: there is time for few more, so one goes
          // by itself; one that was by itself is named.
          if (some.length > 1) atOnce = 1;
          else {
            unread.push(oddPartId(some[0]!.rule));
            left = left.slice(1);
          }
          continue;
        }
        left = left.slice(some.length);
        // Reading the rows is in it too, so more would fit rather than fewer.
        each = (performance.now() - began) / some.length;
        atOnce = Math.max(
          1,
          Math.min(RULES_AT_ONCE, Math.floor((time * PART_OF_TIME) / each)),
        );
        if (answer.hidden > 0) partly = true;
        for (const [i, { rule }] of some.entries()) {
          const found = answer.found.filter((one) => one.at === i);
          if (found.length > MOST_ODD_ROWS) {
            unread.push(oddPartId(rule));
            continue;
          }
          rows.push(
            ...(await rowsOf(at, rule, source, found, detail.rightLists)),
          );
        }
      }
      unread.push(...left.map(({ rule }) => oddPartId(rule)));
    }
    return {
      kind: 'rows',
      rows: only?.rowIds
        ? rows.filter(({ rowId }) => only.rowIds!.includes(rowId))
        : rows,
      ...(partly && { partly }),
      ...(unread.length && { unread }),
      ...(notYet.length && {
        notYet,
        said: [
          nothingYetWords(
            mine
              .filter((rule) => notYet.includes(oddPartId(rule)))
              .map(({ label }) => label),
          ),
        ],
      }),
    };
  },
});

/** The answer, or null where it took longer than this many milliseconds: what
 * was read before stands. The list then has the time of a statement again. */
async function withinStatement<T>(
  client: PoolClient,
  time: number,
  read: () => Promise<T>,
): Promise<T | null> {
  const { rows } = await client.query<{ time: string }>(
    "SELECT current_setting('statement_timeout') AS time",
  );
  const within = (ms: string) =>
    client.query("SELECT set_config('statement_timeout',$1,true)", [ms]);
  await client.query('SAVEPOINT some_rules');
  try {
    await within(String(time));
    const answer = await read();
    await within(rows[0]!.time);
    await client.query('RELEASE SAVEPOINT some_rules');
    return answer;
  } catch (error) {
    if (!(error instanceof DatabaseError) || error.code !== '57014')
      throw error;
    await client.query('ROLLBACK TO SAVEPOINT some_rules');
    return null;
  }
}

async function rowsOf(
  at: EngineReadAt,
  rule: OddRule,
  source: ProvidedSource,
  found: readonly Found[],
  rightLists: OddDetail['rightLists'],
): Promise<{ rowId: string; values: EngineRow }[]> {
  if (!found.length) return [];
  const company = at.companies[0]!.company;
  const figure = source.columns.find((c) => c.columnId === rule.figure)!;
  const unit = perOfFigure(figure);
  const compared = comparedColumns(rule);
  const labelOf = (id: string) =>
    source.columns.find((c) => c.columnId === id)!.label;
  const perOf = (values: Values) =>
    typeof unit === 'string' ? unit : unit ? (values[unit.columnId] ?? '') : '';
  // Of the same twice the entries say which they are, however their days lie.
  const days =
    rule.is.kind === 'twice'
      ? []
      : [rule.day, ...(rule.is.kind === 'month' ? [rule.is.other] : [])];
  const marked = found.map((one) => ({
    one,
    mark: oddMark(company, rule, {
      lines: one.lines.map((values) => ({
        answers: compared.map((id) => values[id] ?? null),
        figure: values[rule.figure]!,
        per: perOf(values),
        days: days.map((id) => values[id] ?? null),
      })),
      thing: one.thing,
      alike: one.alike,
    }),
  }));
  const said = await saidRight(
    at,
    rule,
    rightLists,
    marked.map(({ mark }) => mark),
  );
  const names = await namesOf(
    at,
    source,
    found.flatMap((one) => [one.row_id, one.other_id ?? '']),
  );
  const opens = opensColumn(source);
  const titleOf = (
    rowId: string,
    values: Readonly<Record<string, string | null>>,
  ) =>
    names.get(rowId) ??
    (opens?.value.kind === 'record' && opens.value.title
      ? values[opens.value.title.columnId]
      : null) ??
    (source.together
      ? `${labelOf(source.together.columnId)} ${values[source.together.columnId] ?? ''}`.trim()
      : null);
  const recordOf = (
    rowId: string,
    values: Readonly<Record<string, string | null>>,
  ) =>
    source.rowOf !== undefined
      ? `${source.rowOf} ${rowId}`
      : opens
        ? (values[opens.columnId] ?? null)
        : null;
  const { is } = rule;
  const tells = [
    ...compared,
    ...(is.kind === 'month' ? [rule.day, is.other] : []),
  ];
  // By what one line of an entry is told from another.
  const lineBy = [...new Set([...tells, ...(source.takesBack?.alike ?? [])])];
  return marked.map(({ one, mark }) => {
    const { other } = one;
    const [values] = one.lines as readonly [Values];
    const per = perOf(values);
    const answer = (id: string, of = values) => answerOf(source, id, of);
    const more = one.lines.length - 1;
    const about = [
      ...tells.map((id) => `${labelOf(id)}: ${answer(id)}`),
      ...(more
        ? [
            `and ${String(more)} more ${more === 1 ? 'line' : 'lines'} of this entry`,
          ]
        : []),
    ].join('; ');
    const unnamed = one.lines.length - LINES_NAMED;
    const lines = one.lines
      .slice(0, LINES_NAMED)
      .map((line) => {
        const amount = `${line[rule.figure]!}${perOf(line) ? ` ${perOf(line)}` : ''}`;
        const named = lineBy
          .map((id) => `${labelOf(id)} ${answer(id, line)}`)
          .join(', ');
        return named ? `${named}: ${amount}` : amount;
      })
      .concat(unnamed > 0 ? [`and ${String(unnamed)} more`] : [])
      .join('; ');
    const beside = ((): string => {
      switch (is.kind) {
        case 'twice':
          return `${one.n ?? '2'} are alike; the first is of ${other?.[rule.day] ?? 'the same day'}`;
        case 'together':
          return `${answer(is.first)} stood ${one.n === '1' ? 'once' : `${one.n ?? ''} times`} in the ${String(rule.months)} months before, never with ${answer(is.second)}${other ? `; the last time with ${answer(is.second, other)}` : ''}`;
        case 'side':
          return 'must' in is
            ? `the rule says ${is.must} zero`
            : `${times(one.n)} in the ${String(rule.months)} months before, all on the other side of zero`;
        case 'round':
          return `a multiple of ${one.beside ?? ''}${per ? ` ${per}` : ''}`;
        case 'month':
          return `${labelOf(rule.day)} and ${labelOf(is.other)} are in two months`;
      }
    })();
    const right = said.get(mark);
    const otherId = one.other_id;
    return {
      rowId: mark,
      values: {
        [ODD.record]: recordOf(one.row_id, values),
        [ODD.title]: titleOf(one.row_id, values) ?? null,
        [ODD.rule]: rule.id,
        [ODD.day]: values[rule.day] ?? null,
        ...(figure.value.kind === 'money'
          ? { [ODD.amount]: values[rule.figure]!, [ODD.currency]: per }
          : {
              [ODD.quantity]: values[rule.figure]!,
              [ODD.unit]: per === '' ? null : per,
            }),
        [ODD.about]: about || null,
        [ODD.lines]: more ? lines : null,
        [ODD.beside]: beside,
        ...(is.kind === 'twice' &&
          otherId !== null &&
          other && {
            [ODD.otherTitle]: titleOf(otherId, other) ?? null,
            [ODD.other]: recordOf(otherId, other),
          }),
        [ODD.right]: right ? 'yes' : 'no',
        [ODD.saidBy]: right?.by ?? null,
        [ODD.saidOn]: right?.on ?? null,
        [ODD.saidWhy]: right?.why ?? null,
      },
    };
  });
}
/** What the records of a list are called, for a source whose rows are records. */
async function namesOf(
  at: EngineReadAt,
  { rowOf }: ProvidedSource,
  rowIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const name =
    rowOf === undefined ? null : recordNameSql(at.view, at.storage, rowOf, 'n');
  const ids = [...new Set(rowIds.filter(Boolean))];
  if (!name || !ids.length) return new Map();
  const { rows } = await at.client.query<{ id: string; name: string | null }>(
    `SELECT a.id,${name.sql} AS name FROM unnest($2::text[]) a(id) ${name.on('a.id', '$1')} WHERE $1::uuid IS NOT NULL`,
    [at.companies[0]!.company, ids],
  );
  return new Map(
    rows.flatMap((row) => (row.name === null ? [] : [[row.id, row.name]])),
  );
}
