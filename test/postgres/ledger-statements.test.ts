// postgres-suite: postgres-72 (estimate 60 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  RecordInquirySchema,
  type RecordInquiry,
} from '../../packages/runtime/src/record-inquiry.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';

// ACCT-STATEMENTS-1: profit and loss and balance sheet over the posted books.
type Row = {
  currency_code: string;
  account_id: string | null;
  code: string;
  label: string;
  class: string;
  role: string;
  net: string;
};
type Page = {
  kind: string;
  meta: { unposted: number; from: string | null; asOf: string };
  rows: Row[];
};

/** Presented amount of the row whose account-name cell is `label`. */
function amountOf(report: RecordInquiry, table: number, label: string) {
  const row = report.tables[table]!.rows.find((r) => r.cells[2] === label);
  return row?.cells[3];
}

test('company statements', { timeout: 1_200_000 }, async (t) => {
  await withEphemeralPostgres(
    'ledger-statements',
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
      const slug = 'ledger-statements';
      const app = await startComposedApplication({
        databaseUrl,
        port: 0,
        tenantSlug: slug,
      });
      const admin = await pool.connect();
      const runtime = new pg.Pool({ ...c, user: 'north_star_runtime', max: 1 });
      try {
        const b = randomUUID(),
          unknown = randomUUID(),
          reader = randomUUID(),
          stranger = randomUUID();
        const acct = {
          cash: randomUUID(),
          revenue: randomUUID(),
          other: randomUUID(),
          cogs: randomUUID(),
          rent: randomUUID(),
          loan: randomUUID(),
          owner: randomUUID(),
        };
        const world = worldOver(app.runtime, slug, databaseUrl, slug);
        const ns = 'northstar.app:';
        assert.equal(
          (
            await world.invoke('legal_entity_create', {
              recordId: b,
              relations: {},
              values: {
                [ns + 'field.legal_entity_code']: 'LSB',
                [ns + 'field.legal_entity_name']: 'Second company',
                [ns + 'field.legal_entity_is_default']: false,
                [ns + 'field.legal_entity_status']:
                  ns + 'option.legal_entity_status_active',
              },
            })
          ).outcome,
          'succeeded',
        );
        const { tenant_id, environment_id, release_id, fence } = (
          await admin.query<{
            tenant_id: string;
            environment_id: string;
            release_id: string;
            fence: string;
          }>(
            'SELECT p.* FROM platform.active_release_pointers p JOIN platform.tenants t ON t.id=p.tenant_id WHERE t.slug=$1',
            [slug],
          )
        ).rows[0]!;
        const scopeSql =
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)";
        await admin.query(scopeSql, [tenant_id, environment_id, reader]);
        await seedBusinessCalendar(admin, {
          tenantId: tenant_id,
          timeZone: 'UTC',
          boundary: '00:00',
        });
        await admin.query(
          `INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)`,
          [COMPANY, tenant_id, environment_id, COMPANY],
        );
        await admin.query(
          `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary,fiscal_year_start_month)
        VALUES ($1,$2,1,'2025-01-01T00:00Z','UTC','00:00',4)`,
          [tenant_id, COMPANY],
        );
        const role = randomUUID();
        await admin.query(
          "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'statements_only')",
          [tenant_id, environment_id, role],
        );
        await admin.query(
          "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')",
          [tenant_id, environment_id, role],
        );
        await admin.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
          [tenant_id, environment_id, reader, role, COMPANY],
        );
        const epoch = (
          await admin.query<{ epoch: string }>(
            "SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)",
            [tenant_id, environment_id],
          )
        ).rows[0]!.epoch;
        for (const company of [COMPANY, b]) {
          await admin.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [company],
          );
          await admin.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
            [company],
          );
          for (const [id, code, kind, label] of [
            [acct.cash, '1000', 'cash', 'Cash'],
            [acct.loan, '2000', 'loan', 'Bank loan'],
            [acct.owner, '3000', 'owner_equity', 'Owner investment'],
            [acct.revenue, '4000', 'revenue', 'Sales'],
            [acct.other, '4900', 'other_income', 'Interest earned'],
            [acct.cogs, '5000', 'cost_of_sales', 'Materials'],
            [acct.rent, '6000', 'expense', 'Rent'],
          ])
            await admin.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [company, id, code, 'northstar.ledger:role.' + kind, label],
            );
        }
        const write =
          'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)';
        const post = (
          company: string,
          day: string,
          debit: string,
          credit: string,
          n: number,
          currency = 'CAD',
          kind = 'manual',
        ) =>
          admin.query(write, [
            release_id,
            company,
            kind,
            JSON.stringify({ civil: day }),
            currency,
            JSON.stringify([
              { accountId: debit, side: 'D', amount: n },
              { accountId: credit, side: 'C', amount: n },
            ]),
            JSON.stringify({
              operationReceiptId: randomUUID(),
              entryOrdinal: 1,
            }),
          ]);
        // Company A, CAD. March is the prior fiscal year (April start).
        await post(
          COMPANY,
          '2025-12-15',
          acct.cash,
          acct.owner,
          100000,
          'CAD',
          'opening',
        );
        await post(COMPANY, '2026-03-10', acct.cash, acct.revenue, 3000);
        await post(COMPANY, '2026-10-15', acct.cash, acct.revenue, 10500);
        await post(COMPANY, '2026-10-20', acct.cogs, acct.cash, 4000);
        await post(COMPANY, '2026-10-25', acct.rent, acct.cash, 2000);
        await post(COMPANY, '2026-11-05', acct.cash, acct.other, 700);
        await post(COMPANY, '2026-11-06', acct.cash, acct.loan, 50000);
        await post(COMPANY, '2026-10-15', acct.cash, acct.revenue, 900, 'USD');
        // Company B shares every account ID and posts in the same months.
        await post(b, '2026-10-15', acct.cash, acct.revenue, 99999);
        await post(b, '2026-10-21', acct.rent, acct.cash, 12345);

        const select =
          'SELECT platform.ledger_statement_page($1,$2,$3,$4,$5,$6,$7,$8) AS page';
        const client = await runtime.connect();
        const as = (principal: string) =>
          client.query(scopeSql, [tenant_id, environment_id, principal]);
        await as(reader);
        const statement = (
          shape: 'profitLoss' | 'balanceSheet',
          from: string | null,
          asOf: string,
          company: string = COMPANY,
          unit: string | null = 'CAD',
          db: pg.PoolClient = client,
        ) =>
          db
            .query<{ page: Page | null }>(select, [
              company,
              release_id,
              fence,
              epoch,
              shape,
              from,
              asOf,
              unit,
            ])
            .then((r) => r.rows[0]!.page);
        const gateway = async (
          local: 'bookkeeping_profit_loss' | 'bookkeeping_balance_sheet',
          inquiry: Record<string, string>,
        ) =>
          app.runtime.entry.run(
            { headers: { authorization: 'local' } },
            async (view) => {
              const result = await app.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: ns + 'query.' + local,
                arguments: {
                  recordId: COMPANY,
                  [ns + 'parameter.' + local + '_legal_entity_scope']: COMPANY,
                  inquiry,
                },
              });
              assert.equal(result.outcome, 'exact', JSON.stringify(result));
              return RecordInquirySchema.parse(
                result.records[0]!.values[ns + 'metric.' + local],
              );
            },
          );
        try {
          await t.test(
            'a foreign or unknown company and a principal without the report permission see nothing',
            async () => {
              assert.ok(
                await statement('profitLoss', '2026-10-01', '2026-10-31'),
              );
              const refused = [
                await statement('profitLoss', '2026-10-01', '2026-10-31', b),
                await statement('balanceSheet', null, '2026-10-31', b),
                await statement(
                  'profitLoss',
                  '2026-10-01',
                  '2026-10-31',
                  unknown,
                ),
              ];
              await as(stranger);
              try {
                refused.push(
                  await statement('profitLoss', '2026-10-01', '2026-10-31'),
                  await statement('balanceSheet', null, '2026-10-31'),
                );
              } finally {
                await as(reader);
              }
              assert.deepEqual(
                refused,
                [null, null, null, null, null],
                'statement disclosed a book the principal may not read',
              );
            },
          );
          await t.test(
            'profit and loss for a whole month reads one company to the cent',
            async () => {
              const pl = await gateway('bookkeeping_profit_loss', {
                from: '2026-10-01',
                asOf: '2026-10-31',
                currency: 'CAD',
              });
              assert.equal(pl.title, 'Profit and loss');
              assert.equal(pl.tables[0]!.label, 'Profit and loss · CAD');
              assert.deepEqual(
                [
                  'Sales',
                  'Total revenue',
                  'Materials',
                  'Gross profit',
                  'Rent',
                  'Total expenses',
                  'Total other income',
                  'Net income',
                ].map((label) => amountOf(pl, 0, label)),
                [
                  '105.00',
                  '105.00',
                  '40.00',
                  '65.00',
                  '20.00',
                  '20.00',
                  '0.00',
                  '45.00',
                ],
                'profit and loss figures differ',
              );
              const kinds = pl.tables[0]!.rows.map((r) => r.kind ?? 'detail');
              assert.ok(
                kinds.includes('subtotal') && kinds.includes('computed'),
              );
            },
          );
          await t.test(
            'a mid-month From reads only the days inside the period',
            async () => {
              const pl = await gateway('bookkeeping_profit_loss', {
                from: '2026-10-16',
                asOf: '2026-11-30',
                currency: 'CAD',
              });
              assert.deepEqual(
                [
                  'Total revenue',
                  'Gross profit',
                  'Total other income',
                  'Net income',
                ].map((label) => amountOf(pl, 0, label)),
                ['0.00', '-40.00', '7.00', '-53.00'],
                'the leading partial month was read whole',
              );
              const trailing = await gateway('bookkeeping_profit_loss', {
                from: '2026-10-01',
                asOf: '2026-10-20',
                currency: 'CAD',
              });
              assert.equal(
                amountOf(trailing, 0, 'Net income'),
                '65.00',
                'the last day of the period was dropped',
              );
            },
          );
          await t.test(
            'the balance sheet balances with prior and current-year earnings',
            async () => {
              for (const asOf of ['2026-03-31', '2026-10-31', '2026-11-30']) {
                const page = (await statement(
                  'balanceSheet',
                  null,
                  asOf,
                  COMPANY,
                  null,
                ))!;
                const sums = new Map<string, bigint>();
                for (const r of page.rows) {
                  const k = r.currency_code + ' ' + r.class;
                  sums.set(k, (sums.get(k) ?? 0n) + BigInt(r.net));
                }
                for (const unit of ['CAD', 'USD']) {
                  const assets = sums.get(unit + ' asset') ?? 0n;
                  const claims =
                    -(sums.get(unit + ' liability') ?? 0n) -
                    (sums.get(unit + ' equity') ?? 0n);
                  assert.equal(
                    assets,
                    claims,
                    'assets do not equal liabilities plus equity',
                  );
                }
              }
              const bs = await gateway('bookkeeping_balance_sheet', {
                asOf: '2026-11-30',
                currency: 'CAD',
              });
              assert.deepEqual(
                [
                  'Cash',
                  'Total assets',
                  'Bank loan',
                  'Owner investment',
                  'Prior years’ earnings',
                  'Current-year earnings',
                  'Total liabilities and equity',
                ].map((label) => amountOf(bs, 0, label)),
                [
                  '1582.00',
                  '1582.00',
                  '500.00',
                  '1000.00',
                  '30.00',
                  '52.00',
                  '1582.00',
                ],
                'balance sheet position differs',
              );
              assert.deepEqual(bs.tables[1]!.rows[0]!.cells, [
                'CAD',
                '1582.00',
                '1582.00',
                '0.00',
                'Balanced',
              ]);
            },
          );
          await t.test(
            'comparatives, drill-down and the company page',
            async () => {
              const pl = await gateway('bookkeeping_profit_loss', {
                from: '2026-11-01',
                asOf: '2026-11-30',
                compareFrom: '2026-10-01',
                compareAsOf: '2026-10-31',
                currency: 'CAD',
              });
              const net = pl.tables[0]!.rows.find(
                (r) => r.cells[2] === 'Net income',
              )!;
              assert.deepEqual(
                net.cells.slice(3),
                ['7.00', '45.00'],
                'comparative figures differ',
              );
              const sales = pl.tables[0]!.rows.find(
                (r) => r.cells[2] === 'Sales',
              )!;
              assert.deepEqual(
                sales.cells.slice(3),
                ['0.00', '105.00'],
                'comparative figures differ',
              );
              assert.equal(
                sales.drill!.queryId,
                ns + 'query.bookkeeping_gl_detail',
              );
              assert.equal(sales.drill!.parameters.account, acct.revenue);
              const bs = await gateway('bookkeeping_balance_sheet', {
                asOf: '2026-10-31',
                compareAsOf: '2026-03-31',
                currency: 'CAD',
              });
              const cash = bs.tables[0]!.rows.find(
                (r) => r.cells[2] === 'Cash',
              )!;
              assert.deepEqual(
                cash.cells.slice(3),
                ['1075.00', '1030.00'],
                'comparative figures differ',
              );
              const earnings = bs.tables[0]!.rows.find(
                (r) => r.cells[2] === 'Current-year earnings',
              )!;
              assert.deepEqual(
                earnings.cells.slice(3),
                ['45.00', '30.00'],
                'comparative figures differ',
              );
              assert.ok(bs.notes.some((n) => n.startsWith('Posted through ')));
              const url = new URL('/', app.baseUrl);
              url.searchParams.set(
                'surface',
                ns + 'surface.legal_entity_detail',
              );
              url.searchParams.set('record', COMPANY);
              url.searchParams.set(
                'inquiry',
                ns + 'query.bookkeeping_balance_sheet',
              );
              url.searchParams.set('inquiry.asOf', '2026-10-31');
              const response = await fetch(url, {
                signal: AbortSignal.timeout(20_000),
              });
              assert.equal(response.status, 200);
              const html = await response.text();
              for (const expected of [
                'Profit and loss',
                'Balance sheet · CAD',
                'Current-year earnings',
                '<strong>1075.00</strong>',
                'Balanced',
              ])
                assert.ok(
                  html.includes(expected),
                  'company page missing ' + expected,
                );
            },
          );
          await t.test(
            'an issued document whose type declares no posting is counted',
            async () => {
              assert.equal(
                (await statement('profitLoss', '2026-10-01', '2026-10-31'))!
                  .meta.unposted,
                0,
              );
              await admin.query('BEGIN');
              try {
                await admin.query(
                  'SET LOCAL session_replication_role = replica',
                );
                const grant = randomUUID();
                await admin.query(
                  `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,human_id,
                     release_id,fence,operation_id,request_key,input,channel,attested_at,consumed_at,invocation_id,consumed_xact)
                   VALUES ($1,$2,$3,'northstar.openitem:capability.issue',$4,$4,$5,$6,'example.app:operation.issue',gen_random_uuid(),
                     '{}','web','2026-10-10T12:00Z','2026-10-10T12:00Z',gen_random_uuid(),pg_current_xact_id())`,
                  [tenant_id, environment_id, grant, reader, release_id, fence],
                );
                await admin.query(
                  `INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,
                     grant_id,entry_id,currency_code,not_posted)
                   VALUES ($1,$2,$3,'example.app:entity.invoice',gen_random_uuid(),'openItem.issue',$4,NULL,'CAD','undeclared')`,
                  [tenant_id, environment_id, COMPANY, grant],
                );
                const counted = [
                  (await statement(
                    'profitLoss',
                    '2026-10-01',
                    '2026-10-31',
                    COMPANY,
                    'CAD',
                    admin,
                  ))!.meta.unposted,
                  (await statement(
                    'profitLoss',
                    '2026-11-01',
                    '2026-11-30',
                    COMPANY,
                    'CAD',
                    admin,
                  ))!.meta.unposted,
                  (await statement(
                    'profitLoss',
                    '2026-10-01',
                    '2026-10-31',
                    COMPANY,
                    'USD',
                    admin,
                  ))!.meta.unposted,
                ];
                assert.deepEqual(
                  counted,
                  [1, 0, 0],
                  'an unposted issued document was not counted',
                );
              } finally {
                await admin.query('ROLLBACK');
              }
            },
          );
          await t.test(
            'a twelve-month profit and loss over more than 10,000 journal lines still answers',
            async () => {
              await admin.query('BEGIN');
              try {
                const lines = [];
                for (let i = 0; i < 5001; i++)
                  lines.push(
                    { accountId: acct.cash, side: 'D', amount: 1 },
                    { accountId: acct.revenue, side: 'C', amount: 1 },
                  );
                await admin.query(write, [
                  release_id,
                  COMPANY,
                  'manual',
                  JSON.stringify({ civil: '2026-07-15' }),
                  'CAD',
                  JSON.stringify(lines),
                  JSON.stringify({
                    operationReceiptId: randomUUID(),
                    entryOrdinal: 1,
                  }),
                ]);
                const page = (await statement(
                  'profitLoss',
                  '2026-04-01',
                  '2027-03-31',
                  COMPANY,
                  'CAD',
                  admin,
                ))!;
                assert.equal(
                  page.kind,
                  'page',
                  'a whole-month year was refused as too wide',
                );
                assert.equal(
                  page.rows.find((r) => r.account_id === acct.revenue)!.net,
                  String(-(10500 + 5001)),
                  'the year total differs',
                );
              } finally {
                await admin.query('ROLLBACK');
              }
            },
          );
        } finally {
          client.release();
        }
      } finally {
        admin.release();
        await runtime.end();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
