import type { PoolClient } from 'pg';
import type { StorageEntityTarget } from '../../compiler/src/storage.js';
import type { GroupedExecution } from '../../runtime/src/semantic-query-gateway.js';
import {
  type GroupedRow,
  type CurrencyPartition,
} from '@north-star/canonical-model';
import { filterParameterId } from '../../canonical-model/src/declared-report.js';
import { addSourceDays } from '../../canonical-model/src/source-report-read.js';
import {
  bookYearStart,
  firstDayMoved,
} from '../../runtime/src/report-period.js';
import {
  calendarOfDay,
  horizonKept,
  type DaySpans,
  type HorizonRead,
} from './day-spans.js';
import { companyBookYear } from './company-book-year.js';
import {
  type MovedDays,
  type ReportLimits,
  type ReportSnapshot,
  REPORT_READER_POLICY,
} from '../../runtime/src/declared-report.js';

const ident = (v: string) => {
  if (!/^[a-z][a-z_0-9]*$/u.test(v))
    throw new Error('Invalid report index identifier');
  return '"' + v + '"';
};

/** Report entry can name a single company without permission to enumerate the directory. */
export async function activeReportCompany(
  client: PoolClient,
  entities: readonly StorageEntityTarget[],
  tenantId: string,
  environmentId: string,
  company: string,
): Promise<boolean> {
  const directory = entities.find((e) => e.legalEntityMaster);
  const master = directory?.legalEntityMaster;
  if (!directory || !master) return false;
  const { rowCount } = await client.query(
    `SELECT 1 FROM north_star_module.${ident(directory.physicalTableName)}
       WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL
         AND ${ident(master.fieldColumns.status)}=$4`,
    [tenantId, environmentId, company, master.activeStatusValue],
  );
  return rowCount === 1;
}

/** TOGETHER-1: every company that is in use, for the server alone: nothing of it
 * is told before this person was asked about in that company. */
export async function activeReportCompanies(
  client: PoolClient,
  entities: readonly StorageEntityTarget[],
  view: { readonly tenantId: string; readonly environmentId: string },
): Promise<
  readonly {
    readonly id: string;
    readonly name: string;
    readonly code: string;
  }[]
> {
  const directory = entities.find((e) => e.legalEntityMaster);
  const master = directory?.legalEntityMaster;
  if (!directory || !master) return [];
  const { name, code, status } = master.fieldColumns;
  const { rows } = await client.query<{
    id: string;
    name: string;
    code: string;
  }>(
    `SELECT record_id::text AS id,${ident(name)}::text AS name,${ident(code)}::text AS code
       FROM north_star_module.${ident(directory.physicalTableName)}
      WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL AND ${ident(status)}=$3
      ORDER BY ${ident(code)},record_id`,
    [view.tenantId, view.environmentId, master.activeStatusValue],
  );
  return rows;
}

export async function reportHorizon(
  client: PoolClient,
  tenantId: string,
  at?: Date,
): Promise<HorizonRead> {
  const { rows } = await client.query<{
    instant: Date;
    day: string;
    zone: string;
    boundary: string;
    spans: DaySpans;
  }>(
    `
    SELECT spans,clock.at AS instant,time_zone AS zone,business_day_boundary::text AS boundary,
      to_char((clock.at AT TIME ZONE time_zone) - (business_day_boundary - time '00:00'), 'YYYY-MM-DD') AS day
    FROM (SELECT COALESCE($2::timestamptz, transaction_timestamp()) AS at) clock,
      LATERAL platform.business_calendar_of(clock.at)
    WHERE tenant_id=$1`,
    [tenantId, at?.toISOString() ?? null],
  );
  const row = rows[0];
  if (!row) throw new Error('Report calendar unavailable');
  return {
    readInstant: row.instant.toISOString(),
    businessDate: row.day,
    zone: row.zone,
    boundary: row.boundary,
    ...(row.spans && { spans: row.spans }),
  };
}

/**
 * NEW-YEAR-1: what is asked, with a first day that lies after the last one moved
 * to the start of that last day's own book year; and what was moved, by filter.
 */
export async function withMovedDays(
  client: PoolClient,
  report: GroupedExecution['report'],
  input: GroupedExecution['input'],
): Promise<{ input: GroupedExecution['input']; moved: MovedDays }> {
  const moved: Record<string, MovedDays[string]> = {};
  const parameters = { ...input.parameters };
  for (const filter of report.revision.body.filters) {
    const id = filterParameterId(filter);
    const asked = parameters[id];
    if (
      filter.kind !== 'dateRange' ||
      !asked ||
      typeof asked !== 'object' ||
      !('from' in asked) ||
      asked.from < asked.until
    )
      continue;
    // The second day of such a filter is not counted any more.
    const through = addSourceDays(asked.until, -1);
    const from = bookYearStart(
      through,
      await companyBookYear(client, input.company),
    );
    parameters[id] = { from, until: asked.until };
    moved[id] = {
      from,
      said: firstDayMoved('From', asked.from, { from, through }),
    };
  }
  return { input: { ...input, parameters }, moved };
}

export async function reportIndexReady(
  client: PoolClient,
  table: string,
  index: string,
  keys: readonly string[],
) {
  const ready = await client.query(
    `SELECT 1 FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class t ON t.oid=i.indrelid
    JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
    JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid AND x.relnamespace=n.oid
    JOIN pg_catalog.pg_am am ON am.oid=x.relam
    WHERE n.nspname='north_star_module' AND t.relname=$1 AND x.relname=$2
      AND i.indisready AND i.indisvalid AND am.amname='btree' AND i.indpred IS NULL AND i.indexprs IS NULL
      AND i.indnkeyatts=i.indnatts AND NOT EXISTS(SELECT FROM unnest(i.indoption) flags WHERE flags <> 0)
      AND ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(num,ord)
        JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.num ORDER BY k.ord)=$3::text[]`,
    [table, index, keys],
  );
  return ready.rowCount === 1;
}

export async function readGroupedSnapshot(
  client: PoolClient,
  entity: StorageEntityTarget,
  request: Pick<GroupedExecution, 'report' | 'input' | 'remaining'> & {
    view: Pick<GroupedExecution['view'], 'tenantId' | 'environmentId'>;
    scope: Pick<GroupedExecution['scope'], 'legalEntityIds'>;
  },
  horizon: HorizonRead,
  // Generated by the interpreter from the issued live policy lowering.
  addRowPolicy: (values: unknown[], predicates: string[]) => void,
  limits: ReportLimits = REPORT_READER_POLICY,
): Promise<ReportSnapshot | { kind: 'narrow' | 'unavailable' }> {
  const { report, view, input, scope } = request;
  const { body } = report.revision;
  if (body.version !== 'grouped-report/v1')
    throw new Error('A v2 report reads through readGroupedSnapshotV2');
  const { table, index, keys } = report.accessPath;
  if (
    entity.physicalTableName !== table ||
    !(await reportIndexReady(client, table, index, keys))
  )
    return { kind: 'unavailable' };
  const relation = 'north_star_module.' + ident(table);
  const args: unknown[] = [];
  const param = (value: unknown) => {
    args.push(value);
    return '$' + args.length;
  };
  const column = (id: string) => {
    const c = report.columns.find((f) => f.fieldId === id);
    if (!c) throw new Error('Unknown report operand');
    return ident(c.columnName);
  };
  const comparable = (id: string, expression: string) => {
    const field = report.columns.find((c) => c.fieldId === id)!;
    if (field.collation === 'unicodeCaseInsensitive')
      return `north_star_module.nsm_unicode_case_fold_v1(${expression}::text) COLLATE "C"`;
    if (field.type === 'text' || field.type === 'choice')
      return `${expression}::text COLLATE "C"`;
    return expression;
  };
  const dayBegins = (day: string) => {
    const its = calendarOfDay(
      `${day}::date`,
      horizon.spans,
      `${param(horizon.zone)}::text`,
      `${param(horizon.boundary)}::time`,
    );
    return `((${day}::date+${its.boundary}) AT TIME ZONE ${its.zone})`;
  };
  const conditions = [
    `tenant_id=${param(view.tenantId)}`,
    `environment_id=${param(view.environmentId)}`,
  ];
  if (entity.legalEntity)
    conditions.push(`legal_entity_id=${param(scope.legalEntityIds[0])}::uuid`);
  for (const f of body.filters) {
    const v = input.parameters[f.fieldId];
    if (f.kind !== 'dateRange' || !v || typeof v !== 'object' || !('from' in v))
      continue;
    const field = report.columns.find((c) => c.fieldId === f.fieldId)!;
    const endpoint = (d: string) =>
      field.type === 'date'
        ? param(d) + '::date'
        : field.basis === 'civilDate'
          ? `(${param(d)}::date::timestamp AT TIME ZONE 'UTC')`
          : dayBegins(param(d));
    conditions.push(
      `${column(f.fieldId)} >= ${endpoint(v.from)} AND ${column(f.fieldId)} < ${endpoint(v.until)}`,
    );
  }
  const budget = async () => {
    const ms = Math.min(limits.statementMs, request.remaining());
    await client.query(
      "SELECT pg_catalog.set_config('statement_timeout',$1,true)",
      [String(ms)],
    );
  };
  const range = `FROM ${relation} WHERE ${conditions.join(' AND ')} ORDER BY ${keys.map(ident).join(',')} LIMIT ${param(limits.facts + 1)}`;
  await budget();
  const probe = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM (SELECT 1 ${range}) candidates`,
    args,
  );
  if (probe.rows[0]!.n > limits.facts) return { kind: 'narrow' };
  const predicates = ['archived_at IS NULL'];
  addRowPolicy(args, predicates);
  for (const f of body.filters) {
    const value = input.parameters[f.fieldId];
    if (value === undefined || f.kind === 'dateRange') continue;
    if (f.kind === 'membership')
      predicates.push(`${column(f.fieldId)}=ANY(${param(value)}::text[])`);
    else
      predicates.push(
        `${comparable(f.fieldId, column(f.fieldId))} = ${comparable(f.fieldId, param(value))}`,
      );
  }
  const dims = body.dimensions.map((dim, i) => {
    const field = report.columns.find((c) => c.fieldId === dim.fieldId)!;
    const raw = column(dim.fieldId);
    const expression =
      field.type === 'date'
        ? `to_char(${raw}, 'YYYY-MM-DD')`
        : field.type === 'instant' && field.basis === 'civilDate'
          ? `to_char(${raw} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`
          : comparable(dim.fieldId, raw);
    return expression + ' AS d' + i;
  });
  const names = dims.map((_, i) => 'd' + i);
  const sums = body.measures.map((m) =>
    m.operator.kind === 'sum'
      ? report.columns.find(
          (c) => c.fieldId === (m.operator as { fieldId: string }).fieldId,
        )
      : undefined,
  );
  const currency = sums.find((c) => c?.currency)?.currency;
  const partition =
    currency?.kind === 'stored'
      ? `CASE WHEN ${column(currency.fieldId)}=ANY(${param(currency.codes)}::text[]) THEN ${column(currency.fieldId)} END`
      : currency?.kind === 'fixed'
        ? param(currency.currencyCode) + '::text'
        : 'NULL::text';
  const measures = sums.map((f, i) =>
    f
      ? `round(COALESCE(SUM(${ident(f.columnName)}),0),${f.scale})::text AS v${i}, count(*) FILTER (WHERE ${ident(f.columnName)} IS NULL)::int AS missing${i}`
      : `count(*)::text AS v${i}, 0 AS missing${i}`,
  );
  await budget();
  const result = await client.query(
    `WITH candidates AS MATERIALIZED (SELECT * ${range}), admitted AS (
    SELECT candidates.*, ${partition} AS part,${dims.join(',')} FROM candidates WHERE ${predicates.join(' AND ')})
    SELECT part,${names.join(',')},grouping(d0)::int AS total,count(*)::int AS facts,${measures.join(',')}
    FROM admitted GROUP BY GROUPING SETS ((part,${names.join(',')}),(part))
    ORDER BY total ASC,part COLLATE "C" ASC NULLS LAST,${names.map((n) => n + ' ASC NULLS LAST').join(',')}
    LIMIT ${param(limits.groups + 1 + Math.max(1, currency?.kind === 'stored' ? currency.codes.length + 1 : 1))}`,
    args,
  );
  const groups: GroupedRow[] = [];
  const totals: GroupedRow[] = [];
  let facts = 0;
  for (const r of result.rows) {
    const part: CurrencyPartition = !currency
      ? { kind: 'unitless' }
      : r.part === null
        ? { kind: 'noCurrency' }
        : { kind: 'currency', code: String(r.part) };
    const row = {
      partition: part,
      keys: r.total
        ? []
        : names.map((n) =>
            r[n] == null
              ? null
              : r[n] instanceof Date
                ? r[n].toISOString()
                : String(r[n]),
          ),
      cells: body.measures.map((m, i) => ({
        measureId: m.measureId,
        value: String(r['v' + i]),
        ...(sums[i]?.unitId && { unitId: sums[i]!.unitId }),
        recordsWithoutMeasure: Number(r['missing' + i]),
      })),
    };
    if (r.total) {
      totals.push(row);
      facts += Number(r.facts);
    } else groups.push(row);
  }
  if (groups.length > limits.groups) return { kind: 'narrow' };
  if (!totals.length && currency?.kind !== 'stored')
    totals.push({
      keys: [],
      partition: currency
        ? { kind: 'currency', code: currency.currencyCode }
        : { kind: 'unitless' },
      cells: body.measures.map((m, i) => ({
        measureId: m.measureId,
        ...(sums[i]?.unitId && { unitId: sums[i]!.unitId }),
        value: sums[i]?.scale ? '0.' + '0'.repeat(sums[i]!.scale!) : '0',
        recordsWithoutMeasure: 0,
      })),
    });
  return { groups, totals, facts, horizon: horizonKept(horizon) };
}
