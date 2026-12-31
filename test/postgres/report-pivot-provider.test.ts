// postgres-suite: postgres-152 (estimate 2 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  DEFAULT_AGE_BANDS,
  evaluatePivotFacts,
  rangeMonths,
  type ReportCurrencyBinding,
  type ReportDimensionSpec,
  type ReportMeasureSpec,
} from '../../packages/canonical-model/src/index.js';
import type { RegisteredReport } from '../../packages/canonical-model/src/declared-report.js';
import { readGroupedSnapshotV2 } from '../../packages/postgres-provider/src/grouped-report-v2.js';
import {
  reportHorizon,
  reportIndexReady,
} from '../../packages/postgres-provider/src/grouped-report.js';
import {
  REPORT_READER_POLICY,
  type ReportLimits,
  type ReportSnapshot,
} from '../../packages/runtime/src/declared-report.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// RB-1, provider level: the v4 pivot on bare tables, with the issued row
// policy modelled as a `visible` column. Every level (cells, row totals,
// column totals, subtotals and their cells, grand totals) is compared with
// the reference evaluator over the facts North's viewer may see, so a level
// computed from another level, a merged currency, a lost company predicate
// or a cell-counted ceiling reds here.
const F = (local: string) => 'northstar.app:field.t_' + local;
const stored: ReportCurrencyBinding = {
  kind: 'stored',
  fieldId: F('currency') as never,
  codes: ['CAD', 'USD'],
};
const statusOptions = [
  { id: 'open', label: 'Open' },
  { id: 'paid', label: 'Paid' },
  { id: 'void', label: 'Void' },
];
const col = (
  local: string,
  type: string,
  extra: Record<string, unknown> = {},
) => ({
  fieldId: F(local),
  columnName: local,
  type,
  label: local,
  presence: 'optional',
  classification: 'internal',
  ...extra,
});
const columns = [
  col('customer', 'text', { collation: 'binary' }),
  col('region', 'text', { collation: 'binary' }),
  col('status', 'choice', { options: statusOptions }),
  col('paid', 'boolean'),
  col('invoiced', 'date', { basis: 'civilDate' }),
  col('currency', 'text', { collation: 'binary' }),
  col('amount', 'decimal', { scale: 2, currency: stored }),
];
const keys = ['tenant_id', 'environment_id', 'legal_entity_id', 'record_id'];
const measures = [
  { measureId: 'count', operator: { kind: 'count' } },
  { measureId: 'amount', operator: { kind: 'sum', fieldId: F('amount') } },
  {
    measureId: 'regions',
    operator: { kind: 'distinctCount', fieldId: F('region') },
  },
  { measureId: 'mean', operator: { kind: 'average', fieldId: F('amount') } },
];
const specs: ReportMeasureSpec[] = [
  { id: 'count', operator: 'count', scale: 0 },
  {
    id: 'amount',
    operator: 'sum',
    operand: 'amount',
    scale: 2,
    type: 'decimal',
    currency: { ...stored, fieldId: 'currency' as never },
  },
  {
    id: 'regions',
    operator: 'distinctCount',
    operand: 'region',
    scale: 0,
    type: 'text',
  },
  {
    id: 'mean',
    operator: 'average',
    operand: 'amount',
    scale: 2,
    type: 'decimal',
    currency: { ...stored, fieldId: 'currency' as never },
  },
];
const registered = (body: Record<string, unknown>) =>
  ({
    queryId: 'q',
    revision: {
      body: { version: 'grouped-report/v4', filters: [], ...body },
    },
    columns,
    links: [],
    measures: measures.map((m) => ({ ...m, label: m.measureId })),
    accessPath: { table: 't_inv', index: 't_inv_access', keys },
  }) as unknown as RegisteredReport;
const direct = (local: string) => ({ kind: 'direct', fieldId: F(local) });
const spec = (
  local: string,
  extra: Partial<ReportDimensionSpec> = {},
): ReportDimensionSpec => ({
  operand: local,
  kind: 'direct',
  type: 'text',
  ...extra,
});
const statusAxis = spec('status', {
  type: 'choice',
  options: ['open', 'paid', 'void'],
});

test('RB-1: the v4 pivot reads every level for its own grouping set, per currency and company, exactly as the reference', async () => {
  const tenantId = randomUUID();
  const environmentId = randomUUID();
  const north = randomUUID();
  const south = randomUUID();
  await withEphemeralPostgres('report-pivot-provider', async ({ pool }) => {
    const client: PoolClient = await pool.connect();
    try {
      await client.query('CREATE SCHEMA north_star_module');
      await client.query('CREATE SCHEMA platform');
      await client.query(
        'CREATE TABLE platform.inventory_tenant_calendars(tenant_id uuid, time_zone text, business_day_boundary time)',
      );
      await client.query(
        "INSERT INTO platform.inventory_tenant_calendars VALUES ($1,'America/Toronto','04:00')",
        [tenantId],
      );
      await client.query(
        `CREATE FUNCTION platform.business_calendar_of(at timestamptz) RETURNS TABLE(tenant_id uuid, time_zone text, business_day_boundary time)
           LANGUAGE sql STABLE AS 'SELECT * FROM platform.inventory_tenant_calendars'`,
      );
      await client.query(
        `CREATE FUNCTION platform.business_calendar_spans(c uuid) RETURNS jsonb LANGUAGE sql STABLE AS 'SELECT NULL::jsonb'`,
      );
      await client.query(
        `CREATE TABLE north_star_module.t_inv(tenant_id uuid, environment_id uuid, legal_entity_id uuid, record_id uuid, archived_at timestamptz, visible boolean,
           customer text, region text, status text, paid boolean, invoiced date, currency varchar(3), amount numeric(38,2))`,
      );
      await client.query(
        `CREATE INDEX t_inv_access ON north_star_module.t_inv (${keys.join(',')})`,
      );
      type Row = {
        customer: string | null;
        region: string;
        status: string | null;
        paid: boolean;
        invoiced: string | null;
        currency: string;
        amount: string | null;
      };
      const insert = (
        company: string,
        row: Row,
        visible = true,
        archived = false,
      ) =>
        client.query(
          `INSERT INTO north_star_module.t_inv VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            tenantId,
            environmentId,
            company,
            randomUUID(),
            archived ? new Date() : null,
            visible,
            row.customer,
            row.region,
            row.status,
            row.paid,
            row.invoiced,
            row.currency,
            row.amount,
          ],
        );
      const r = (
        customer: string | null,
        region: string,
        status: string | null,
        currency: string,
        amount: string | null,
        invoiced: string | null,
        paid = false,
      ): Row => ({
        customer,
        region,
        status,
        paid,
        invoiced,
        currency,
        amount,
      });
      // North's readable facts. Customer A spans two statuses in one region,
      // so a row's distinct regions (1) is not the sum of its cells (2).
      const facts = [
        r('A', 'East', 'open', 'CAD', '10.00', '2026-10-03', true),
        r('A', 'East', 'paid', 'CAD', '5.55', '2026-11-30'),
        r('B', 'East', 'open', 'CAD', '1.01', '2026-11-01', true),
        r('B', 'West', 'open', 'CAD', '2.02', '2026-12-01'),
        r('C', 'West', 'paid', 'CAD', null, '2026-12-10'),
        r('A', 'East', 'void', 'USD', '7.00', '2026-11-15'),
        r('D', 'West', null, 'USD', '0.03', null),
        r(null, 'West', 'open', 'CAD', '0.01', '2026-10-31'),
      ];
      for (const fact of facts) await insert(north, fact);
      // Never counted: hidden by row policy, archived, or South's.
      await insert(
        north,
        r('A', 'East', 'open', 'CAD', '500.00', '2026-11-02'),
        false,
      );
      await insert(
        north,
        r('A', 'East', 'open', 'CAD', '600.00', '2026-11-02'),
        true,
        true,
      );
      await insert(
        south,
        r('A', 'East', 'open', 'CAD', '999.00', '2026-11-02'),
      );
      await insert(south, r('S', 'South', 'paid', 'USD', '1.00', '2026-11-02'));

      const horizon = await reportHorizon(
        client,
        tenantId,
        new Date('2026-12-11T12:00:00Z'),
      );
      const calendar = {
        businessDate: horizon.businessDate,
        zone: horizon.zone,
        boundary: horizon.boundary,
      };
      const reference = facts.map((f) => ({
        customer: f.customer,
        region: f.region,
        status: f.status,
        paid: String(f.paid),
        invoiced: f.invoiced,
        currency: f.currency,
        amount: f.amount,
      }));
      // Every statement the provider sends that reads the report's table.
      const reads: string[] = [];
      const spied = new Proxy(client, {
        get: (target, property, receiver) =>
          property === 'query'
            ? (text: unknown, ...rest: unknown[]) => {
                const sql = typeof text === 'string' ? text : '';
                if (/north_star_module\."?t_inv\b/u.test(sql)) reads.push(sql);
                return (target.query as (...a: unknown[]) => unknown)(
                  text,
                  ...rest,
                );
              }
            : Reflect.get(target, property, receiver),
      });
      const run = async (
        report: RegisteredReport,
        parameters: Record<string, unknown> = {},
        limits: ReportLimits = REPORT_READER_POLICY,
      ) =>
        readGroupedSnapshotV2(
          spied,
          { physicalTableName: 't_inv', legalEntity: {} } as never,
          [] as never,
          {
            report,
            input: { queryId: 'q', company: north, parameters, pageSize: 50 },
            remaining: () => 5000,
            view: { tenantId, environmentId },
            scope: { legalEntityIds: [north] },
          } as never,
          horizon,
          {
            grain: (alias, _values, predicates) =>
              predicates.push(alias + '.visible'),
            link: () => {
              throw new Error('no links');
            },
          },
          limits,
          (t, i, k) => reportIndexReady(client, t, i, k),
        );
      const same = (
        actual: Awaited<ReturnType<typeof run>>,
        expected: ReturnType<typeof evaluatePivotFacts>,
        message: string,
      ) => {
        assert.ok(!('kind' in actual), JSON.stringify(actual));
        const got = actual as ReportSnapshot;
        assert.deepEqual(got.groups, expected.groups, message + ': cells');
        assert.deepEqual(got.totals, expected.totals, message + ': totals');
        assert.deepEqual(got.pivot, expected.pivot, message + ': levels');
        return got;
      };

      // The pivot runs inside a read-only snapshot, as the interpreter holds
      // it (I0): a write here would fail, so a pass shows it writes nothing.
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');

      // 1. Region and customer by status, subtotals by region.
      const pivot = registered({
        dimensions: [direct('region'), direct('customer')],
        columns: direct('status'),
        subtotals: 'firstDimension',
      });
      const expected = evaluatePivotFacts(
        [spec('region'), spec('customer')],
        statusAxis,
        true,
        specs,
        reference,
        calendar,
        ['open', 'paid', 'void'],
      );
      const got = same(
        await run(pivot),
        expected,
        'the provider pivot differs from the reference pivot',
      );
      // Hand oracle beside the reference: East·A in CAD.
      const eastA = got.pivot!.rowTotals.find(
        (t) =>
          t.partition.kind === 'currency' &&
          t.partition.code === 'CAD' &&
          t.keys[0] === 'East' &&
          t.keys[1] === 'A',
      )!;
      assert.deepEqual(
        eastA.cells.map((c) => c.value),
        ['2', '15.55', '1', '7.78'],
      );
      assert.deepEqual(
        got.pivot!.subtotals.map((s) => [
          s.partition,
          s.keys,
          s.cells[1]!.value,
        ]),
        [
          [{ kind: 'currency', code: 'CAD' }, ['East'], '16.56'],
          [{ kind: 'currency', code: 'CAD' }, ['West'], '2.03'],
          [{ kind: 'currency', code: 'USD' }, ['East'], '7.00'],
          [{ kind: 'currency', code: 'USD' }, ['West'], '0.03'],
        ],
      );
      // An absent status is its own column, after the declared ones.
      assert.deepEqual(got.pivot!.columnKeys, ['open', 'paid', 'void', null]);
      assert.equal(got.facts, facts.length);

      // 2. Months of the date range as columns (zero-filled, zoned to the
      //    company calendar), and a yes/no axis.
      const range = { from: '2026-10-01', until: '2027-01-01' };
      const months = registered({
        dimensions: [direct('region')],
        columns: { kind: 'calendar', fieldId: F('invoiced'), unit: 'month' },
        filters: [{ kind: 'dateRange', fieldId: F('invoiced') }],
      });
      const inRange = reference.filter(
        (f) =>
          f.invoiced !== null &&
          f.invoiced >= range.from &&
          f.invoiced < range.until,
      );
      same(
        await run(months, { [F('invoiced')]: range }),
        evaluatePivotFacts(
          [spec('region')],
          spec('invoiced', {
            kind: 'calendar',
            type: 'date',
            basis: 'civilDate',
            unit: 'month',
          }),
          false,
          specs,
          inRange,
          calendar,
          rangeMonths(range.from, range.until),
        ),
        'month columns differ',
      );
      // Without the range, or past 24 months, nothing is read: no statement
      // touches the table, the candidate probe included.
      reads.length = 0;
      assert.deepEqual(await run(months), { kind: 'narrow' });
      assert.deepEqual(
        await run(months, {
          [F('invoiced')]: { from: '2025-01-01', until: '2027-01-02' },
        }),
        { kind: 'narrow' },
      );
      assert.deepEqual(reads, [], 'a narrow month axis read rows first');
      for (const [axis, axisSpec, declared] of [
        [direct('paid'), spec('paid', { type: 'boolean' }), ['false', 'true']],
        [
          {
            kind: 'age',
            fieldId: F('invoiced'),
            bands: DEFAULT_AGE_BANDS,
            absentLabel: 'No date',
          },
          spec('invoiced', {
            kind: 'age',
            type: 'date',
            basis: 'civilDate',
            bands: DEFAULT_AGE_BANDS,
          }),
          [...DEFAULT_AGE_BANDS.map((b) => b.bandId), null],
        ],
      ] as const)
        same(
          await run(
            registered({ dimensions: [direct('customer')], columns: axis }),
          ),
          evaluatePivotFacts(
            [spec('customer')],
            axisSpec,
            false,
            specs,
            reference,
            calendar,
            [...declared],
          ),
          'a ' + axis.kind + ' axis differs',
        );

      // A choice row grouping with a blank status (D's) is one more grid
      // row, column-filled like the declared ones (review finding 1).
      const byStatus = same(
        await run(
          registered({
            dimensions: [direct('status')],
            columns: direct('paid'),
          }),
        ),
        evaluatePivotFacts(
          [statusAxis],
          spec('paid', { type: 'boolean' }),
          false,
          specs,
          reference,
          calendar,
          ['false', 'true'],
        ),
        'a choice row grouping differs',
      );
      assert.ok(
        byStatus.groups.some((g) => g.keys[0] === null && g.keys[1] === 'true'),
      );

      // 3. The ceiling counts grid rows, never cells (amendment 6). By
      //    customer and status there are six grid rows over four columns.
      const byCustomer = registered({
        dimensions: [direct('customer')],
        columns: direct('status'),
      });
      const rows = ((await run(byCustomer)) as ReportSnapshot).pivot!.rowTotals
        .length;
      assert.equal(rows, 6);
      const at = (groups: number) =>
        run(byCustomer, {}, { ...REPORT_READER_POLICY, groups });
      assert.ok(
        !('kind' in (await at(rows))),
        'a pivot of exactly the ceiling in grid rows was refused: the ceiling counted cells',
      );
      assert.deepEqual(await at(rows - 1), { kind: 'narrow' });

      // Subtotals alone (no column axis) keep the v2 grid.
      same(
        await run(
          registered({
            dimensions: [direct('region'), direct('customer')],
            subtotals: 'firstDimension',
          }),
        ),
        evaluatePivotFacts(
          [spec('region'), spec('customer')],
          undefined,
          true,
          specs,
          reference,
          calendar,
        ),
        'subtotals without columns differ',
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });
});
