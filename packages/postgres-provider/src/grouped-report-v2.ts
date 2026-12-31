import type { PoolClient } from 'pg';
import type {
  LinkedReportBody,
  ReportColumnAxis,
  ReportDimension,
} from '../../canonical-model/src/schemas.js';
import {
  REPORT_COLUMN_CEILING,
  columnMembers,
  finishPivot,
  pivotGridRows,
  pivotLevels,
  rangeMonths,
  reportPivotOf,
  type PivotLevelRows,
} from '../../canonical-model/src/report-pivot.js';
import {
  calendarOfDay,
  calendarOfMoment,
  horizonKept,
  type HorizonRead,
} from './day-spans.js';
import { linkGroupKeySql } from './link-group.js';
import type { StorageEntityTarget } from '../../compiler/src/storage.js';
import type { GroupedExecution } from '../../runtime/src/semantic-query-gateway.js';
import {
  RESTRICTED_KEY,
  RESTRICTED_LINK_GROUP,
  SEVERAL_KEY,
  averageValue,
  averageScale,
  emptyCell,
  finishGroups,
  type CurrencyPartition,
  type GroupKey,
  type GroupedRow,
  type ReportDimensionSpec,
  type ReportMeasureSpec,
} from '@north-star/canonical-model';
import {
  effectiveMeasures,
  filterParameterId,
  reportColumnFor,
  type RegisteredReport,
} from '../../canonical-model/src/declared-report.js';
import {
  voidPapersLeftOut,
  type ReportFigure,
  type ReportLimits,
  type ReportRecords,
  type ReportSnapshot,
} from '../../runtime/src/declared-report.js';

const ident = (v: string) => {
  if (!/^[a-z][a-z_0-9]*$/u.test(v))
    throw new Error('Invalid report index identifier');
  return '"' + v + '"';
};
type Column = RegisteredReport['columns'][number];
type Via = readonly string[] | undefined;
const pathKey = (via: Via) => via?.join('>') ?? '';

export interface ReportPolicyHooks {
  /** TOTALS-LINE-1: a grain already narrowed to one record's own rows, before
   * they are counted against the most a report reads. */
  range?(alias: string, values: unknown[], predicates: string[]): void;
  /** The issued live narrowing of the source list, at the grain alias. */
  grain(alias: string, values: unknown[], predicates: string[]): void;
  /** The issued live narrowing of link i's target list, at its alias. */
  link(i: number, alias: string, values: unknown[], predicates: string[]): void;
}

/** REPORTS-1 slice 2. One bounded, authorized snapshot of a v2 report:
 * company scope and the cap-plus-one probe run on the grain's own index range
 * first; declared to-one links are looked up by their scoped unique key under
 * their own row policy; a hidden target is Restricted, never its ID. */
export function readGroupedSnapshotV2(
  ...args: ReaderArguments
): Promise<ReportSnapshot | { kind: 'narrow' | 'unavailable' }> {
  return readReport(...args) as Promise<
    ReportSnapshot | { kind: 'narrow' | 'unavailable' }
  >;
}

/** REPORT-OPENS-1: the records one figure adds up, and that figure again. The
 * reader of the figure answers: same range, joins, row rules, filters and
 * void choice, so the records are exactly those that were added. */
export function readFigureRecords(
  open: ReportOpening,
  ...args: ReaderArguments
): Promise<ReportRecords | { kind: 'narrow' | 'unavailable' }> {
  return readReport(...args, open) as Promise<
    ReportRecords | { kind: 'narrow' | 'unavailable' }
  >;
}
export interface ReportOpening {
  readonly figure: ReportFigure;
  readonly offset: number;
  readonly count: number;
}
type ReaderArguments =
  Parameters<typeof readReport> extends [...infer A, unknown?] ? A : never;

async function readReport(
  client: PoolClient,
  entity: StorageEntityTarget,
  linkEntities: readonly StorageEntityTarget[],
  request: Pick<GroupedExecution, 'report' | 'input' | 'remaining'> & {
    view: Pick<GroupedExecution['view'], 'tenantId' | 'environmentId'>;
    scope: Pick<GroupedExecution['scope'], 'legalEntityIds'>;
  },
  horizon: HorizonRead,
  policy: ReportPolicyHooks,
  limits: ReportLimits,
  indexReady: (
    table: string,
    index: string,
    keys: string[],
  ) => Promise<boolean>,
  open?: ReportOpening,
): Promise<
  ReportSnapshot | ReportRecords | { kind: 'narrow' | 'unavailable' }
> {
  const { report, view, input, scope } = request;
  const body = report.revision.body as LinkedReportBody;
  const links = report.links ?? [];
  const { table, index, keys } = report.accessPath;
  if (
    entity.physicalTableName !== table ||
    links.some((l, i) => linkEntities[i]?.physicalTableName !== l.table) ||
    !(await indexReady(table, index, keys))
  )
    return { kind: 'unavailable' };
  const company = scope.legalEntityIds[0];
  const args: unknown[] = [];
  const param = (value: unknown) => {
    args.push(value);
    return '$' + args.length;
  };
  const aliasOf = (via: Via) => {
    if (!via) return 'g';
    const i = links.findIndex((l) => pathKey(l.via) === pathKey(via));
    if (i < 0) throw new Error('Undeclared report link');
    return 'l' + i;
  };
  const columnOf = (o: { fieldId: string; via?: Via }): Column => {
    const c = reportColumnFor(report, o);
    if (!c) throw new Error('Unknown report operand');
    return c;
  };
  const raw = (o: { fieldId: string; via?: Via }) =>
    aliasOf(o.via) + '.' + ident(columnOf(o).columnName);
  // Where a link points from: a column of the previous record, or what billing
  // wrote this paper from (REPORT-OPENS-1).
  const pointer = (i: number) => {
    const link = links[i]!;
    return link.raised || link.booked
      ? `r${i}.source_id`
      : `${link.via.length === 1 ? 'g' : aliasOf(link.via.slice(0, -1))}.${ident(link.relationColumn)}`;
  };
  // The CASE prefix of a path: absent at a null relation, Restricted where
  // the next target is not admitted. The grain itself is always present.
  const guard = (via: Via, value: string, hidden = "'r'") => {
    if (!via) return value;
    let sql = 'CASE';
    for (let hop = 1; hop <= via.length; hop++) {
      const link = links.findIndex(
        (l) => pathKey(l.via) === pathKey(via.slice(0, hop)),
      );
      sql += ` WHEN ${pointer(link)} IS NULL THEN NULL`;
      if (links[link]!.raised || links[link]!.booked)
        sql += ` WHEN r${link}.several THEN ${hidden === 'NULL' ? 'NULL' : "'s'"}`;
      sql += ` WHEN l${link}.record_id IS NULL THEN ${hidden}`;
    }
    return sql + ` ELSE ${value} END`;
  };
  // An equality filter compares the stored type, as the v1 reader does.
  const typed = (o: { fieldId: string; via?: Via }, value: unknown) => {
    const c = columnOf(o);
    const r = raw(o);
    if (['integer', 'decimal', 'quantity'].includes(c.type))
      return `${r} = ${param(value)}::numeric`;
    if (c.type === 'instant') return `${r} = ${param(value)}::timestamptz`;
    if (c.type === 'date') return `${r} = ${param(value)}::date`;
    if (c.type === 'boolean') return `${r} = ${param(value)}::boolean`;
    return `${text(o)} = ${param(value)}`;
  };
  const { spans } = horizon;
  const now = () =>
    [
      `${param(horizon.zone)}::text`,
      `${param(horizon.boundary)}::time`,
    ] as const;
  const companyDay = (moment: string) => {
    const its = calendarOfMoment(moment, spans, ...now());
    return `((${moment} AT TIME ZONE ${its.zone}) - (${its.boundary} - time '00:00'))::date`;
  };
  const dayBegins = (day: string) => {
    const its = calendarOfDay(`${day}::date`, spans, ...now());
    return `((${day}::date+${its.boundary}) AT TIME ZONE ${its.zone})`;
  };
  const civilDate = (o: { fieldId: string; via?: Via }) => {
    const c = columnOf(o);
    const r = raw(o);
    return c.type === 'date'
      ? `${r}::date`
      : c.basis === 'civilDate'
        ? `(${r} AT TIME ZONE 'UTC')::date`
        : companyDay(r);
  };
  const text = (o: { fieldId: string; via?: Via }) => {
    const c = columnOf(o);
    const r = raw(o);
    if (c.collation === 'unicodeCaseInsensitive')
      return `north_star_module.nsm_unicode_case_fold_v1(${r}::text) COLLATE "C"`;
    if (c.type === 'date' || c.basis === 'civilDate')
      return `to_char(${civilDate(o)}, 'YYYY-MM-DD')`;
    if (c.type === 'instant')
      return `to_char(${r} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
    return `${r}::text COLLATE "C"`;
  };

  // 1. Candidates: tenant, environment, company and the declared date range
  // on the grain's index, probed to the cap plus one before anything else.
  const conditions = [
    `g.tenant_id=${param(view.tenantId)}`,
    `g.environment_id=${param(view.environmentId)}`,
  ];
  if (entity.legalEntity)
    conditions.push(`g.legal_entity_id=${param(company)}::uuid`);
  policy.range?.('g', args, conditions);
  for (const f of body.filters) {
    const v = input.parameters[filterParameterId(f)];
    if (f.kind !== 'dateRange' || !v || typeof v !== 'object' || !('from' in v))
      continue;
    const c = columnOf(f);
    const endpoint = (d: string) =>
      c.type === 'date'
        ? param(d) + '::date'
        : c.basis === 'civilDate'
          ? `(${param(d)}::date::timestamp AT TIME ZONE 'UTC')`
          : dayBegins(param(d));
    conditions.push(
      `${raw(f)} >= ${endpoint(v.from)} AND ${raw(f)} < ${endpoint(v.until)}`,
    );
  }
  // RB-1: a pivot's column members are fixed before any row is read; month
  // columns need the report's date range, at most 24 months of it.
  const pivot = reportPivotOf(body);
  const axis = pivot?.columns;
  let months: string[] | undefined;
  if (axis?.kind === 'calendar') {
    const range = input.parameters[filterParameterId(axis)];
    if (!range || typeof range !== 'object' || !('from' in range))
      return { kind: 'narrow' };
    months = rangeMonths(range.from, range.until);
  }
  const columnOperand = axis && columnOf(axis);
  const columnSpec: ReportDimensionSpec | undefined = axis && {
    operand: axis.fieldId,
    kind: axis.kind,
    type: columnOperand!.type,
    ...(columnOperand!.basis && { basis: columnOperand!.basis }),
    ...(axis.kind === 'calendar' && { unit: axis.unit }),
    ...(axis.kind === 'age' && { bands: axis.bands }),
    ...(axis.kind === 'direct' &&
      columnOperand!.type === 'choice' &&
      columnOperand!.options && {
        options: columnOperand!.options.map((o) => o.id),
      }),
  };
  const declaredColumns = columnSpec ? columnMembers(columnSpec, months) : [];
  if (declaredColumns.filter((k) => k !== null).length > REPORT_COLUMN_CEILING)
    return { kind: 'narrow' };
  const groupDims: (ReportDimension | ReportColumnAxis)[] = [
    ...body.dimensions,
    ...(axis ? [axis] : []),
  ];
  const budget = async () => {
    const ms = Math.min(limits.statementMs, request.remaining());
    await client.query(
      "SELECT pg_catalog.set_config('statement_timeout',$1,true)",
      [String(ms)],
    );
  };
  const range = `FROM north_star_module.${ident(table)} g WHERE ${conditions.join(' AND ')} ORDER BY ${keys.map((k) => 'g.' + ident(k)).join(',')} LIMIT ${param(limits.facts + 1)}`;
  await budget();
  const probe = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM (SELECT 1 ${range}) candidates`,
    args,
  );
  if (probe.rows[0]!.n > limits.facts) return { kind: 'narrow' };

  // 2. Joins: each hop by the target's scoped unique key, same company when
  // the target is company-owned, live and under its own row policy.
  const raised: string[] = [];
  const joins = links.map((l, i) => {
    const alias = 'l' + i;
    const on = [
      `${alias}.tenant_id=g.tenant_id`,
      `${alias}.environment_id=g.environment_id`,
      `${alias}.record_id=${pointer(i)}`,
      `${alias}.archived_at IS NULL`,
    ];
    if (l.raised) {
      raised.push(
        `, r${i} AS MATERIALIZED (SELECT f.id, f.source_id, f.several FROM north_star_internal.report_raised_from(${param(company)}::uuid, ${param(l.entityId)}::text, ${param(l.raised === 'line')}::boolean, ARRAY(SELECT record_id FROM candidates)) f)`,
      );
      on.push(`NOT r${i}.several`);
    }
    if (l.booked) {
      const from = aliasOf(l.via.slice(0, -1)).slice(1);
      raised.push(
        `, r${i} AS MATERIALIZED (SELECT f.id, f.source_id, f.several FROM north_star_internal.report_booked_by(${param(company)}::uuid, ${param(l.booked.slotId)}::text, ${param(l.entityId)}::text, ARRAY(SELECT source_id FROM r${from} WHERE NOT several)) f)`,
      );
      on.push(`NOT r${i}.several`);
    }
    if (l.legalEntity)
      on.push(`${alias}.legal_entity_id=${param(company)}::uuid`);
    policy.link(i, alias, args, on);
    return `${l.raised ? `LEFT JOIN r${i} ON r${i}.id=g.record_id ` : l.booked ? `LEFT JOIN r${i} ON r${i}.id=${aliasOf(l.via.slice(0, -1))}.record_id ` : ''}LEFT JOIN north_star_module.${ident(l.table)} ${alias} ON ${on.join(' AND ')}`;
  });
  const predicates = ['g.archived_at IS NULL'];
  policy.grain('g', args, predicates);
  links.forEach((l, i) => {
    if (l.required) predicates.push(`l${i}.record_id IS NOT NULL`);
  });
  if (report.voidPapers && voidPapersLeftOut(report, input))
    predicates.push(
      `${aliasOf(report.voidPapers.via)}.${ident(report.voidPapers.columnName)}::text IS DISTINCT FROM ${param(report.voidPapers.stateId)}`,
    );
  for (const f of body.filters) {
    const value = input.parameters[filterParameterId(f)];
    if (value === undefined || f.kind === 'dateRange') continue;
    // A hidden or absent target never matches a filter on its value.
    const folded = columnOf(f).collation === 'unicodeCaseInsensitive';
    predicates.push(
      f.kind === 'membership'
        ? `${raw(f)}::text=ANY(${param(value)}::text[])`
        : folded
          ? `${text(f)} = north_star_module.nsm_unicode_case_fold_v1(${param(value)}::text) COLLATE "C"`
          : `${typed(f, value)}`,
    );
  }

  // 3. Group keys: 'v'-prefixed values, 'r' for Restricted, NULL for absence.
  // Every bound parameter must appear in the statement: bind the business
  // date only for a report that ages something.
  let asOfParameter: string | undefined;
  const asOf = () => (asOfParameter ??= param(horizon.businessDate));
  const dims = groupDims.map((d, i) => {
    let value: string;
    if (d.kind === 'link') {
      const at = links.findIndex((l) => pathKey(l.via) === pathKey(d.via));
      const link = links[at]!;
      if (!link.raised && d.via.length === 1)
        return (
          linkGroupKeySql(pointer(at), aliasOf(d.via) + '.record_id') +
          ' AS d' +
          i
        );
      return guard(d.via, `'v' || l${at}.record_id::text`) + ' AS d' + i;
    }
    if (d.kind === 'direct') value = `'v' || ${text(d)}`;
    else if (d.kind === 'calendar') {
      const day = civilDate(d);
      value =
        d.unit === 'day'
          ? `'v' || to_char(${day}, 'YYYY-MM-DD')`
          : d.unit === 'week'
            ? `'v' || to_char(date_trunc('week', ${day})::date, 'YYYY-MM-DD')`
            : `'v' || to_char(${day}, 'YYYY-MM')`;
    } else {
      const age = `(${asOf()}::date - ${civilDate(d)})`;
      value =
        'CASE' +
        d.bands
          .map(
            (b) =>
              ` WHEN ${[
                ...(b.from === null ? [] : [`${age} >= ${param(b.from)}::int`]),
                ...(b.through === null
                  ? []
                  : [`${age} <= ${param(b.through)}::int`]),
                'TRUE',
              ].join(' AND ')} THEN ${param('v' + b.bandId)}::text`,
          )
          .join('') +
        ' END';
    }
    return guard('via' in d ? d.via : undefined, value) + ' AS d' + i;
  });
  const names = dims.map((_, i) => 'd' + i);
  const titles = body.dimensions.flatMap((d, i) =>
    d.kind === 'link' ? [{ expression: raw(d), alias: 'title' + i }] : [],
  );

  // 4. Measures at the grain; distinct counts may reach through a path.
  const measures = effectiveMeasures(report);
  const operands = measures.map((m) => {
    const op = m.operator;
    if (op.kind === 'count') return undefined;
    if (op.kind === 'distinctTargets') return undefined;
    return columnOf(op);
  });
  const currency = operands.find(
    (c, i) =>
      c?.currency &&
      ['sum', 'min', 'max', 'average'].includes(measures[i]!.operator.kind),
  )?.currency;
  // The code stands on the row itself, or for a line on its record.
  const code =
    currency?.kind === 'stored'
      ? raw({ fieldId: currency.fieldId, via: currency.via })
      : '';
  const partition =
    currency?.kind === 'stored'
      ? `CASE WHEN ${code}=ANY(${param(currency.codes)}::text[]) THEN ${code} END`
      : currency?.kind === 'fixed'
        ? param(currency.currencyCode) + '::text'
        : 'NULL::text';
  const values = measures.map((m, i) => {
    const op = m.operator;
    if (op.kind === 'count') return 'NULL::text AS m' + i;
    if (op.kind === 'distinctTargets')
      return `${aliasOf(op.via)}.record_id AS m${i}`;
    const c = operands[i]!;
    const v =
      op.kind === 'distinctCount'
        ? text(op)
        : c.type === 'date' || c.basis === 'civilDate'
          ? civilDate(op)
          : raw(op);
    return guard(op.via, v, 'NULL') + ' AS m' + i;
  });
  const scaleOf = (i: number) => operands[i]?.scale ?? 0;
  // Rounded, not cast: a sum of any length is written whole (TOTALS-ROOM-1).
  const aggregates = measures.map((m, i) => {
    const op = m.operator;
    const missing = `count(*) FILTER (WHERE m${i} IS NULL)::int AS missing${i}`;
    const c = operands[i];
    const dateLike = c && (c.type === 'date' || c.basis === 'civilDate');
    switch (op.kind) {
      case 'count':
        return `count(*)::text AS v${i}, 0 AS missing${i}, 0 AS n${i}`;
      case 'sum':
        return `round(COALESCE(SUM(m${i}),0),${scaleOf(i)})::text AS v${i}, ${missing}, 0 AS n${i}`;
      case 'average':
        return `round(COALESCE(SUM(m${i}),0),${scaleOf(i)})::text AS v${i}, ${missing}, count(m${i})::int AS n${i}`;
      case 'min':
      case 'max': {
        const fn = op.kind === 'min' ? 'MIN' : 'MAX';
        return dateLike
          ? `to_char(${fn}(m${i}), 'YYYY-MM-DD') AS v${i}, ${missing}, 0 AS n${i}`
          : `round(${fn}(m${i}),${scaleOf(i)})::text AS v${i}, ${missing}, 0 AS n${i}`;
      }
      case 'distinctCount':
      case 'distinctTargets':
        return `count(DISTINCT m${i})::text AS v${i}, ${missing}, 0 AS n${i}`;
    }
  });
  const partitions =
    currency?.kind === 'stored' ? currency.codes.length + 1 : 1;
  const rowCount = body.dimensions.length;
  const levels = pivot
    ? pivotLevels({
        rows: rowCount,
        column: !!axis,
        subtotals: pivot.subtotals,
      })
    : undefined;
  // Every legitimate result fits this many rows: grid rows (at most
  // `groups`, across partitions) times columns (declared members, absence
  // and Restricted), plus one row per level above them (amendment 6).
  const columnBound = axis ? declaredColumns.length + 2 : 0;
  const rowBound = limits.groups;
  const pivotBound = levels
    ? rowBound * Math.max(columnBound, 1) +
      (axis ? rowBound + columnBound * partitions : 0) +
      (pivot!.subtotals ? rowBound * (columnBound + 1) : 0) +
      partitions
    : 0;
  const grouping = levels
    ? `GROUP BY GROUPING SETS (${levels
        .map(
          (l) =>
            '(' + ['part', ...l.positions.map((p) => 'd' + p)].join(',') + ')',
        )
        .join(',')})`
    : names.length
      ? `GROUP BY GROUPING SETS ((part,${names.join(',')}),(part))`
      : 'GROUP BY part';
  const totalFlag = levels
    ? `grouping(${names.join(',')})::int`
    : names.length
      ? `grouping(d0)::int`
      : '1';
  const specs: ReportMeasureSpec[] = measures.map((m, i) => ({
    id: m.measureId,
    operator: m.operator.kind,
    scale: scaleOf(i),
    ...(operands[i]?.type && { type: operands[i]!.type }),
    ...(operands[i]?.unitId &&
      ['sum', 'min', 'max', 'average'].includes(m.operator.kind) && {
        unitId: operands[i]!.unitId!,
      }),
    ...(operands[i]?.currency &&
      m.operator.kind === 'average' && { currency: operands[i]!.currency! }),
  }));
  const cellsOf = (r: Record<string, unknown>, part: CurrencyPartition) =>
    specs.map((m, i) => {
      const v = r['v' + i] == null ? null : String(r['v' + i]);
      return {
        measureId: m.id,
        value:
          m.operator === 'average'
            ? averageValue(
                v ?? '0',
                Number(r['n' + i]),
                m.scale,
                averageScale(m, part),
              )
            : v,
        ...(m.unitId && { unitId: m.unitId }),
        ...(m.operator === 'average' && {
          exact: { sum: v ?? '0', count: Number(r['n' + i]) },
        }),
        recordsWithoutMeasure: Number(r['missing' + i]),
      };
    });
  // A group of a stored link keeps the plain ID of its record; everything else
  // is 'v' and its value, so that no value can read as Restricted.
  const plainLink = (position: number) => {
    const d = groupDims[position];
    return (
      d?.kind === 'link' &&
      d.via.length === 1 &&
      !links.find((l) => pathKey(l.via) === pathKey(d.via))?.raised
    );
  };
  async function opened({
    figure,
    offset,
    count,
  }: ReportOpening): Promise<ReportRecords | { kind: 'narrow' }> {
    const last = body.dimensions.length;
    if (
      figure.keys.length > last ||
      (figure.column !== undefined && !axis) ||
      (figure.partition.kind === 'unitless') !== !currency
    )
      return { kind: 'narrow' };
    const stored = (position: number, value: GroupKey) =>
      value === null
        ? null
        : typeof value === 'object'
          ? plainLink(position)
            ? RESTRICTED_LINK_GROUP
            : 'r'
          : plainLink(position)
            ? value
            : value === SEVERAL_KEY
              ? 's'
              : 'v' + value;
    const match = [
      ...figure.keys.map((value, i) => [i, value] as const),
      ...(figure.column === undefined ? [] : [[last, figure.column] as const]),
    ].map(
      ([i, value]) =>
        `d${i} IS NOT DISTINCT FROM ${param(stored(i, value))}::text`,
    );
    if (figure.partition.kind !== 'unitless')
      match.push(
        `part IS NOT DISTINCT FROM ${param(figure.partition.kind === 'currency' ? figure.partition.code : null)}::text`,
      );
    const parent = links.findIndex((l) => l.required);
    const date = body.filters.find((f) => f.kind === 'dateRange');
    const shown = measures.map(({ operator: { kind } }, i) =>
      ['sum', 'average', 'min', 'max'].includes(kind)
        ? operands[i] &&
          (operands[i].type === 'date' || operands[i].basis === 'civilDate')
          ? `to_char(m${i}, 'YYYY-MM-DD')`
          : `m${i}::text`
        : 'NULL::text',
    );
    const cte = `WITH candidates AS MATERIALIZED (SELECT g.* ${range})${raised.join('')}, admitted AS (
      SELECT ${parent < 0 ? 'g.record_id' : `l${parent}.record_id`} AS open_id,g.record_id AS row_id,${date ? raw(date) : 'NULL::date'} AS on_day,${partition} AS part${dims.length ? ',' + dims.join(',') : ''},${values.join(',')}${titles.map((t) => ',' + t.expression + ' AS ' + t.alias).join('')}
      FROM candidates g ${joins.join(' ')}
      WHERE ${predicates.join(' AND ')}), behind AS (
      SELECT * FROM admitted${match.length ? ' WHERE ' + match.join(' AND ') : ''})`;
    await budget();
    const total = await client.query<Record<string, unknown>>(
      `${cte} SELECT count(*)::int AS facts,${aggregates.join(',')}${titles.map((t) => `,min(${t.alias}) AS ${t.alias}`).join('')} FROM behind`,
      args,
    );
    await budget();
    const page = await client.query<Record<string, unknown>>(
      `${cte} SELECT open_id::text AS id${shown.map((v, i) => `,${v} AS s${i}`).join('')} FROM behind
        ORDER BY on_day NULLS LAST,open_id,row_id LIMIT ${param(count)} OFFSET ${param(offset)}`,
      args,
    );
    return {
      kind: 'records',
      records: page.rows.map((r) => ({
        recordId: String(r.id),
        values: measures.map((_, i) =>
          r['s' + i] == null ? null : String(r['s' + i]),
        ),
      })),
      recordCount: Number(total.rows[0]!.facts),
      figure: cellsOf(total.rows[0]!, figure.partition),
      keyLabels: figure.keys.map(
        (_, i) => (total.rows[0]!['title' + i] as string | undefined) ?? null,
      ),
      horizon: horizonKept(horizon),
    };
  }
  if (open) return opened(open);
  await budget();
  const result = await client.query(
    `WITH candidates AS MATERIALIZED (SELECT g.* ${range})${raised.join('')}, admitted AS (
      SELECT ${partition} AS part${dims.length ? ',' + dims.join(',') : ''},${values.join(',')}${titles.map((t) => ',' + t.expression + ' AS ' + t.alias).join('')}
      FROM candidates g ${joins.join(' ')}
      WHERE ${predicates.join(' AND ')})
    SELECT part${names.length ? ',' + names.join(',') : ''},${totalFlag} AS total,count(*)::int AS facts,${aggregates.join(',')}${titles.map((t) => ',min(' + t.alias + ') AS ' + t.alias).join('')}
    FROM admitted ${grouping}
    ORDER BY total DESC
    LIMIT ${param(levels ? pivotBound + 1 : limits.groups + 1 + partitions)}`,
    args,
  );
  if (levels && result.rows.length > pivotBound) return { kind: 'narrow' };
  const key = (v: unknown): GroupKey =>
    v == null
      ? null
      : v === 'r'
        ? RESTRICTED_KEY
        : v === 's'
          ? SEVERAL_KEY
          : String(v).slice(1);
  const keyAt = (position: number, value: unknown): GroupKey =>
    plainLink(position)
      ? value == null
        ? null
        : value === RESTRICTED_LINK_GROUP
          ? RESTRICTED_KEY
          : String(value)
      : key(value);
  const groups: GroupedRow[] = [];
  const totals: GroupedRow[] = [];
  const levelRows: PivotLevelRows = {
    cells: groups,
    rowTotals: [],
    columnTotals: [],
    subtotals: [],
    subtotalCells: [],
    totals,
  };
  let facts = 0;
  for (const r of result.rows) {
    const part: CurrencyPartition = !currency
      ? { kind: 'unitless' }
      : r.part === null
        ? { kind: 'noCurrency' }
        : { kind: 'currency', code: String(r.part) };
    const level = levels
      ? levels.find((l) => l.mask === Number(r.total))
      : {
          level: r.total ? 'totals' : 'cells',
          positions: names.map((_, i) => i),
        };
    if (!level) throw new Error('Unknown report grouping set');
    const positions = level.level === 'totals' ? [] : level.positions;
    const row: GroupedRow = {
      partition: part,
      keys: positions.map((p) => keyAt(p, r['d' + p])),
      ...(positions.length > 0 &&
        titles.length > 0 && {
          keyLabels: positions.map((p) =>
            p < rowCount
              ? ((r['title' + p] as string | null | undefined) ?? null)
              : null,
          ),
        }),
      cells: cellsOf(r, part),
    };
    levelRows[level.level as keyof PivotLevelRows].push(row);
    if (level.level === 'totals') facts += Number(r.facts);
  }
  if (!levels && groups.length > limits.groups) return { kind: 'narrow' };
  if (!totals.length && currency?.kind !== 'stored')
    totals.push({
      keys: [],
      partition: currency
        ? { kind: 'currency', code: currency.currencyCode }
        : { kind: 'unitless' },
      cells: specs.map(emptyCell),
    });
  const dimSpecs: ReportDimensionSpec[] = body.dimensions.map((d) => {
    const c = columnOf(d);
    return {
      operand: d.fieldId,
      kind: d.kind === 'link' ? 'direct' : d.kind,
      type: c.type,
      ...(c.basis && { basis: c.basis }),
      ...(d.kind === 'calendar' && { unit: d.unit }),
      ...(d.kind === 'age' && { bands: d.bands }),
      ...(d.kind === 'direct' &&
        c.type === 'choice' &&
        c.options && { options: c.options.map((o) => o.id) }),
    };
  });
  if (levels) {
    const finished = finishPivot(
      dimSpecs,
      columnSpec,
      specs,
      levelRows,
      declaredColumns,
    );
    if (pivotGridRows(finished).length > limits.groups)
      return { kind: 'narrow' };
    return { ...finished, facts, horizon: horizonKept(horizon) };
  }
  const filled = finishGroups(
    dimSpecs,
    specs,
    groups,
    totals.map((t) => t.partition),
  );
  if (filled.length > limits.groups) return { kind: 'narrow' };
  return { groups: filled, totals, facts, horizon: horizonKept(horizon) };
}
