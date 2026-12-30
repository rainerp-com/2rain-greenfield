/**
 * EXPLAIN-1: the reading half of `odd-source.ts`. The rows of each source are
 * read once, by that source's own reader and in the block's snapshot, and every
 * rule goes over them in one pass: groups and windows, never the rows joined
 * with themselves. It names no source, type or account, and it writes nothing.
 *
 * What was taken back, and what takes something back, is left out first: the
 * last row before it on the same answers with the opposite figure, as brackets
 * close. A mark ("it is right") is a digest of the row itself, or of the rows
 * that are alike, never of how many others there are.
 */
import { createHash } from 'node:crypto';

import type { PoolClient } from 'pg';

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
import type {
  EngineColumnDeclaration,
  ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import { answersThereAre } from '../../canonical-model/src/source-condition.js';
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

/** One odd row as the database found it. */
interface Found {
  readonly at: number;
  readonly row_id: string;
  readonly thing: string;
  /** What the row, or the rows that are alike, come to in the mark. */
  readonly alike: string | null;
  readonly n: string | null;
  readonly beside: string | null;
  readonly values: Readonly<Record<string, string | null>>;
  readonly other: Readonly<Record<string, string | null>> | null;
  readonly other_id: string | null;
}

interface Pass {
  readonly rule: OddRule;
  readonly source: ProvidedSource;
}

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
    steps.push(`odd_all${n} AS (
      SELECT r.row_id,${thing} AS thing,${raw(rule.day)}::date AS day,${raw(rule.figure)}::numeric AS figure,${per} COLLATE "C" AS per,
        ${back} AS back,${hides} AS hides${compared.map((id, k) => `,${word(id)} AS ${names[k]!}`).join('')}${alike.map((id, k) => `,${word(id)} AS ${others[k]!}`).join('')}${
          is.kind === 'month' ? `,${raw(is.other)}::date AS other_day` : ''
        }
      FROM odd_base r
      WHERE ${raw(rule.figure)}<>0 AND ${raw(rule.day)}::date BETWEEN ${looksBack || source.takesBack ? `(${from}::date-${months})::date` : `${from}::date`} AND ${to}::date
        AND ${filled} AND (${back} OR (${keep})))`);
    if (hides !== 'false')
      shorts.push(
        `SELECT count(*)::int AS hidden FROM odd_all${n} WHERE hides`,
      );
    const same = [...names, ...others, 'per', 'size', 'stands'].join(',');
    // Only among rows with an answer that something takes back is there one to
    // leave out: the last before it, as brackets close.
    steps.push(
      source.takesBack
        ? `odd_sized${n} AS MATERIALIZED (SELECT *,abs(figure) AS size,(sign(figure)*(CASE WHEN back THEN -1 ELSE 1 END))::int AS stands FROM odd_all${n} WHERE NOT hides),
          odd_back${n} AS (SELECT DISTINCT ${same} FROM odd_sized${n} WHERE back),
          odd_open${n} AS (SELECT *,sum(CASE WHEN back THEN -1 ELSE 1 END) OVER (PARTITION BY ${same} ORDER BY day,back,row_id) AS open
            FROM odd_sized${n} JOIN odd_back${n} USING (${same})),
          odd_gone${n} AS (SELECT row_id FROM (SELECT row_id,back,open,min(open) OVER (PARTITION BY ${same} ORDER BY day,back,row_id
              ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS low FROM odd_open${n}) o WHERE back OR coalesce(low<open,false)),
          odd_live${n} AS (SELECT s.* FROM odd_sized${n} s WHERE NOT back AND NOT EXISTS (SELECT FROM odd_gone${n} g WHERE g.row_id=s.row_id))`
        : `odd_live${n} AS (SELECT * FROM odd_all${n} WHERE NOT hides)`,
    );
    let found: string;
    switch (is.kind) {
      case 'twice': {
        const key = [...names, 'per', 'figure'].join(',');
        steps.push(`odd_many${n} AS (SELECT ${key} FROM odd_live${n} GROUP BY ${key} HAVING count(*)>1 AND max(day)>=${from}::date),
          odd_once${n} AS (SELECT DISTINCT ON (${key},thing) * FROM odd_live${n} JOIN odd_many${n} USING (${key}) ORDER BY ${key},thing,day,row_id),
          odd_run${n} AS (SELECT *,sum(starts) OVER (PARTITION BY ${key} ORDER BY day,row_id) AS run FROM (
            SELECT *,CASE WHEN day-lag(day) OVER (PARTITION BY ${key} ORDER BY day,row_id)<=${bind(is.days)}::int THEN 0 ELSE 1 END AS starts
            FROM odd_once${n}) s)`);
        found = `SELECT (array_agg(row_id ORDER BY day DESC,row_id DESC))[1] AS row_id,min(thing) AS thing,max(day) AS day,
            encode(sha256(convert_to(string_agg(thing,chr(31) ORDER BY thing COLLATE "C"),'UTF8')),'hex') AS alike,
            count(*) AS n,NULL::text AS beside,(array_agg(row_id ORDER BY day,row_id))[1] AS other_id
          FROM odd_run${n} GROUP BY ${key},run HAVING count(*)>1`;
        break;
      }
      case 'together':
      case 'side': {
        if ('must' in is) {
          found = `SELECT row_id,thing,day,NULL::text AS alike,NULL::bigint AS n,NULL::text AS beside,NULL::text AS other_id
            FROM odd_live${n} WHERE figure ${is.must === 'above' ? '<' : '>'} 0 AND day>=${from}::date`;
          break;
        }
        const group = (is.kind === 'together' ? ['a0'] : names).join(',');
        // The side a row stands on is its second answer.
        const second = is.kind === 'together' ? 'a1' : 'sign(figure)::int';
        // Which two answers meet for the first time, then what the first one of
        // them had before: only of those few.
        steps.push(`odd_met${n} AS (SELECT ${group},${second} AS met,day,min(row_id) AS row_id,min(thing) AS thing FROM odd_live${n} WHERE day>=${from}::date GROUP BY ${group},${second},day),
          odd_old${n} AS (SELECT ${group},${second} AS met,max(day) AS old FROM odd_live${n} WHERE day<${from}::date GROUP BY ${group},${second}),
          odd_new${n} AS MATERIALIZED (SELECT m.* FROM (SELECT *,lag(day) OVER (PARTITION BY ${group},met ORDER BY day) AS last FROM odd_met${n}) m
            LEFT JOIN odd_old${n} o USING (${group},met)
            WHERE coalesce(greatest(m.last,o.old)<(m.day-${months})::date,true))`);
        found = `SELECT w.row_id,w.thing,w.day,NULL::text AS alike,count(DISTINCT l.thing) AS n,NULL::text AS beside,
            (array_agg(l.row_id ORDER BY l.day DESC,l.row_id DESC))[1] AS other_id
          FROM odd_new${n} w JOIN odd_live${n} l USING (${group})
          WHERE l.day<w.day AND l.day>=(w.day-${months})::date
          GROUP BY ${group},w.met,w.day,w.row_id,w.thing HAVING count(DISTINCT l.thing)>=${bind(is.least)}::int`;
        break;
      }
      case 'round':
        found = `SELECT l.row_id,l.thing,l.day,NULL::text AS alike,NULL::bigint AS n,g.step::text AS beside,NULL::text AS other_id
          FROM odd_live${n} l JOIN jsonb_to_recordset(${bind(JSON.stringify(is.amounts))}::jsonb) AS g(per text,step numeric,"from" numeric)
            ON g.per=l.per WHERE abs(l.figure)>=g."from" AND mod(l.figure,g.step)=0`;
        break;
      case 'month':
        found = `SELECT row_id,thing,day,to_char(other_day,'YYYY-MM-DD') AS alike,NULL::bigint AS n,to_char(other_day,'YYYY-MM-DD') AS beside,NULL::text AS other_id
          FROM odd_live${n} WHERE date_trunc('month',day)<>date_trunc('month',other_day)`;
    }
    // An entry stands here once for each rule, by its first row.
    steps.push(
      `odd_found${n} AS MATERIALIZED (SELECT DISTINCT ON (thing) * FROM (${found}) f WHERE day>=${from}::date ORDER BY thing,row_id LIMIT ${String(MOST_ODD_ROWS + 1)})`,
    );
    answers.push(
      `SELECT ${n}::int AS at,row_id,thing,alike,n,beside,other_id FROM odd_found${n}`,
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
      odd_every AS MATERIALIZED (${answers.join(' UNION ALL ')})
      SELECT ${shorts.length ? `(SELECT coalesce(sum(hidden),0)::int FROM (${shorts.join(' UNION ALL ')}) s)` : '0'} AS hidden,
        (SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.at,f.thing),'[]') FROM (
          SELECT e.at,e.row_id,e.thing,e.alike,e.n::text AS n,e.beside,(${json('b')}) AS values,
            CASE WHEN o.row_id IS NOT NULL THEN (${json('o')}) END AS other,o.row_id AS other_id
          FROM odd_every e JOIN odd_base b ON b.row_id=e.row_id LEFT JOIN odd_base o ON o.row_id=e.other_id) f) AS found`,
  };
}

/** The mark of a row: what it is, in this company and by this rule. */
export function oddMark(
  company: string,
  rule: Pick<OddRule, 'id' | 'is'>,
  of: {
    readonly answers: readonly (string | null)[];
    readonly figure: string;
    readonly per: string;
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
        of.answers,
        plainNumber(of.figure),
        of.per,
        rule.is.kind === 'twice' ? of.alike : [of.thing, of.alike],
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
    const rows: { rowId: string; values: EngineRow }[] = [];
    let partly = false;
    for (const [baseId, source] of Object.entries(detail.bases)) {
      const passes = mine
        .filter((rule) => rule.sourceId === baseId)
        .map((rule) => ({ rule, source }));
      if (!passes.length) continue;
      const months = Math.max(...passes.map(({ rule }) => rule.months));
      const { declared: _own, ...asked } = at;
      void _own;
      const relation = await engineSourceReader(source.provider).source!(
        {
          ...asked,
          declared: source,
          period: { from: monthsBefore(period.from, months), to: period.to },
        },
        baseId,
        source.parts.map(({ partId }) => partId),
      );
      if (relation.kind === 'tooMany') {
        unread.push(...passes.map(({ rule }) => oddPartId(rule)));
        continue;
      }
      // The engine's own gate says no, or it keeps nothing here yet.
      if (relation.kind === 'refused') continue;
      if (relation.kind === 'rows' && (relation.partly || relation.unread))
        partly = true;
      // A few rules in each statement, all in this snapshot: a statement has a
      // time of its own, shorter than that of the whole list.
      for (let first = 0; first < passes.length; first += RULES_AT_ONCE) {
        const some = passes.slice(first, first + RULES_AT_ONCE);
        const statement = statementOf(some, source, relation, at, period);
        const {
          rows: [answer],
        } = await at.client.query<{ hidden: number; found: Found[] }>(
          statement.text,
          statement.values,
        );
        if (answer!.hidden > 0) partly = true;
        for (const [i, { rule }] of some.entries()) {
          const found = answer!.found.filter((one) => one.at === i);
          if (found.length > MOST_ODD_ROWS) {
            unread.push(oddPartId(rule));
            continue;
          }
          rows.push(
            ...(await rowsOf(at, rule, source, found, detail.rightLists)),
          );
        }
      }
    }
    return {
      kind: 'rows',
      rows: only?.rowIds
        ? rows.filter(({ rowId }) => only.rowIds!.includes(rowId))
        : rows,
      ...(partly && { partly }),
      ...(unread.length && { unread }),
    };
  },
});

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
  const marked = found.map((one) => {
    const per =
      typeof unit === 'string'
        ? unit
        : unit
          ? (one.values[unit.columnId] ?? '')
          : '';
    return {
      one,
      per,
      mark: oddMark(company, rule, {
        answers: compared.map((id) => one.values[id] ?? null),
        figure: one.values[rule.figure]!,
        per,
        thing: one.thing,
        alike: one.alike,
      }),
    };
  });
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
  return marked.map(({ one, per, mark }) => {
    const { values, other } = one;
    const answer = (id: string, of = values) => answerOf(source, id, of);
    const about = [
      ...compared,
      ...(is.kind === 'month' ? [rule.day, is.other] : []),
    ]
      .map((id) => `${labelOf(id)}: ${answer(id)}`)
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
