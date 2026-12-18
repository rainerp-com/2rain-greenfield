// postgres-suite: postgres-20 (estimate 50 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { RecordInquirySchema } from '../../packages/runtime/src/record-inquiry.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';

test('posted company books', { timeout: 1_200_000 }, async (t) => {
  await withEphemeralPostgres(
    'ledger-inquiries',
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
      const slug = 'ledger-inquiries';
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
          cash = randomUUID(),
          revenue = randomUUID(),
          unused = randomUUID(),
          reader = randomUUID();
        const world = worldOver(app.runtime, slug, databaseUrl, slug);
        const ns = 'northstar.app:';
        assert.equal(
          (
            await world.invoke('legal_entity_create', {
              recordId: b,
              relations: {},
              values: {
                [ns + 'field.legal_entity_code']: 'LRB',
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
        VALUES ($1,$2,1,'2026-01-01T10:00Z','America/Edmonton','04:00',4)`,
          [tenant_id, COMPANY],
        );
        const role = randomUUID();
        await admin.query(
          "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'inquiry_only')",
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
          // FX-1: USD and EUR entries convert only into a home currency the
          // owner named, at a recorded rate of their date. Named before books
          // start: naming the stored value later keeps its source (ME-1a round 2).
          await admin.query(
            "SELECT north_star_internal.ledger_set_home_currency($1,'CAD','owner')",
            [company],
          );
          await admin.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
            [company],
          );
        }
        for (const [from, factor] of [
          ['USD', '1.35'],
          ['EUR', '1.5'],
        ] as const)
          for (const day of ['2026-03-12', '2026-10-13', '2026-10-15'])
            await admin.query(
              "SELECT north_star_internal.dated_factor_record(NULL,'currency',$1,'CAD',$2,$3,'owner',NULL,$4)",
              [from, day, factor, randomUUID()],
            );
        for (const company of [COMPANY, b]) {
          for (const [id, code, kind, label, active] of [
            [cash, '1000', 'cash', 'Cash', true],
            [revenue, '4000', 'revenue', 'Revenue', true],
            [unused, '1009', 'cash', 'Dormant', false],
          ])
            await admin.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)',
              [
                company,
                id,
                code,
                'northstar.ledger:role.' + String(kind),
                label,
                active,
              ],
            );
        }
        const postArgs = (
          company: string,
          day: object,
          n: number,
          currency: string,
        ) => [
          release_id,
          company,
          'manual',
          JSON.stringify(day),
          currency,
          JSON.stringify([
            { accountId: cash, side: 'D', amount: n },
            { accountId: revenue, side: 'C', amount: n },
          ]),
          JSON.stringify({ operationReceiptId: randomUUID(), entryOrdinal: 1 }),
        ];
        const write =
          'north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)';
        await admin.query(
          'SELECT ' + write,
          postArgs(b, { civil: '2026-10-15' }, 99999, 'CAD'),
        );
        await admin.query(
          'SELECT ' + write,
          postArgs(COMPANY, { instant: '2026-10-16T09:59:59Z' }, 10500, 'CAD'),
        );
        await admin.query(
          'SELECT ' + write,
          postArgs(COMPANY, { instant: '2026-10-16T10:00:00Z' }, 700, 'CAD'),
        );
        await admin.query(
          'SELECT ' + write,
          postArgs(COMPANY, { civil: '2026-10-15' }, 900, 'USD'),
        );
        const select =
          'SELECT platform.ledger_report_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS page';
        const reportAsOf = '2026-10-15';
        const client = await runtime.connect();
        await client.query(scopeSql, [tenant_id, environment_id, reader]);
        const report = (
          company: string = COMPANY,
          detail = false,
          from: string | null = null,
          account: string | null = null,
          unit: string | null = null,
          showZero = false,
        ) =>
          client
            .query<{
              page: {
                rows: { dr: string; cr: string; code: string; label: string }[];
                summary: {
                  currency_code: string;
                  dr: string;
                  cr: string;
                  opening: string;
                  closing: string;
                }[];
                meta: { asOf: string; fiscal: string };
                kind: string;
              } | null;
            }>(select, [
              company,
              release_id,
              fence,
              epoch,
              detail,
              reportAsOf,
              from,
              account,
              unit,
              showZero,
              'ordinary',
              null,
              50,
            ])
            .then((r) => r.rows[0]!.page);
        try {
          await t.test(
            'foreign and unknown companies have identical unavailable responses',
            async () => {
              assert.equal(
                JSON.stringify(await report(b)),
                JSON.stringify(await report(unknown)),
                'company grant disclosed a foreign book',
              );
              assert.equal(await report(b), null);
            },
          );
          await t.test(
            'the posted balance uses one company and the inclusive company day',
            async () => {
              const page = (await report())!;
              assert.deepEqual(
                page.summary.map((r) => [r.currency_code, r.dr, r.cr]),
                [
                  ['CAD', '10500', '10500'],
                  ['USD', '900', '900'],
                ],
                'mid-month company-day totals differ',
              );
              assert.deepEqual(
                page.rows.slice(0, 2).map((r) => [r.code, r.dr, r.cr]),
                [
                  ['1000', '10500', '0'],
                  ['4000', '0', '10500'],
                ],
                'debit or credit on the wrong account',
              );
              assert.equal(
                page.meta.fiscal,
                '2026-04-01',
                'the company fiscal calendar was ignored',
              );
              assert.ok(
                (await report(
                  COMPANY,
                  false,
                  null,
                  null,
                  'CAD',
                  true,
                ))!.rows.some(
                  (r) => r.label === 'Dormant' && r.dr === '0' && r.cr === '0',
                ),
              );
            },
          );
          const gateway = async (
            detail: boolean,
            params: Record<string, string | number>,
          ) => {
            const local = detail
              ? 'bookkeeping_gl_detail'
              : 'bookkeeping_trial_balance';
            const q = ns + 'query.' + local;
            return app.runtime.entry.run(
              { headers: { authorization: 'local' } },
              async (view) => {
                const result = await app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: q,
                  arguments: {
                    recordId: COMPANY,
                    [ns + 'parameter.' + local + '_legal_entity_scope']:
                      COMPANY,
                    inquiry: params,
                  },
                });
                assert.equal(result.outcome, 'exact', JSON.stringify(result));
                return RecordInquirySchema.parse(
                  result.records[0]!.values[ns + 'metric.' + local],
                );
              },
            );
          };
          await t.test(
            'the company report shows the home currency, and that an owed one is still owed',
            async () => {
              const notes = async () =>
                (await gateway(false, { asOf: '2026-10-15', pageSize: 1 }))
                  .notes;
              assert.ok(
                (await notes()).includes('Home currency CAD'),
                'the report does not show the home currency',
              );
              // As ME-1a's backfill left a company with entries in two
              // currencies (this one has CAD and USD entries). FX-1's key
              // (entries name their company's home currency) refuses that
              // state, so it is seeded with the key's trigger off.
              const owe = async (
                home: string | null,
                source: string | null,
              ) => {
                const seed = await pool.connect();
                try {
                  await seed.query("SET session_replication_role = 'replica'");
                  await seed.query(
                    `UPDATE platform.ledger_companies SET home_currency = $4::text, home_currency_owed = ($4::text IS NULL),
                       home_currency_source = $5 WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)`,
                    [tenant_id, environment_id, COMPANY, home, source],
                  );
                } finally {
                  await seed.query("SET session_replication_role = 'origin'");
                  seed.release();
                }
              };
              await owe(null, null);
              try {
                assert.ok(
                  (await notes()).some((note) =>
                    note.startsWith('Home currency owed:'),
                  ),
                  'the report does not say the home currency is owed',
                );
              } finally {
                await owe('CAD', 'owner');
              }
            },
          );
          // ME-1a confirm2 ruling 1: the company page itself shows the stored
          // home currency, the books-start form starts at it (required, never
          // "Not set"), and once the company has an entry it is shown
          // read-only: the Task that could change it is not offered.
          await t.test(
            'the company form shows the stored home currency, read-only once postings exist',
            async () => {
              const action = ns + 'action.bookkeeping_books_start_set';
              const input = ns + 'input.bookkeeping_books_start_home_currency';
              const page = (company: string) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set(
                  'surface',
                  ns + 'surface.legal_entity_detail',
                );
                url.searchParams.set('record', company);
                return url;
              };
              const html = async (company: string, form?: object) => {
                const response = await fetch(page(company), {
                  signal: AbortSignal.timeout(20_000),
                  ...(form
                    ? {
                        method: 'POST',
                        headers: {
                          'content-type': 'application/x-www-form-urlencoded',
                        },
                        body: new URLSearchParams(
                          form as Record<string, string>,
                        ).toString(),
                      }
                    : {}),
                });
                assert.equal(response.status, 200);
                return response.text();
              };
              // The page's Home currency fact, whether the Task is offered,
              // and the Task's Home currency control as it first opens.
              const shown = async (company: string) => {
                const body = await html(company);
                const fact = /<dt>Home currency<\/dt><dd>([^<]*)<\/dd>/u.exec(
                  body,
                )?.[1];
                const offered = body.includes(`value="${action}"`);
                const select = offered
                  ? new RegExp(
                      `<select name="${input.replaceAll('.', '\\.')}"[^>]*>[\\s\\S]*?</select>`,
                      'u',
                    ).exec(
                      await html(company, { compositionAction: action }),
                    )?.[0]
                  : undefined;
                return {
                  fact,
                  offered,
                  required: select
                    ? /^<select[^>]* required/u.test(select)
                    : null,
                  selected: select
                    ? [
                        ...select.matchAll(
                          /<option value="([^"]*)"[^>]* selected>([^<]*)/gu,
                        ),
                      ]
                        .map((m) => m[2])
                        .join(',')
                    : null,
                  notSet: select ? select.includes('Not set') : null,
                };
              };
              const fresh = randomUUID();
              assert.equal(
                (
                  await world.invoke('legal_entity_create', {
                    recordId: fresh,
                    relations: {},
                    values: {
                      [ns + 'field.legal_entity_code']: 'LRF',
                      [ns + 'field.legal_entity_name']: 'Fresh company',
                      [ns + 'field.legal_entity_is_default']: false,
                      [ns + 'field.legal_entity_status']:
                        ns + 'option.legal_entity_status_active',
                    },
                  })
                ).outcome,
                'succeeded',
              );
              // A new company: nothing stored, so the choice starts empty and
              // is required.
              assert.deepEqual(
                await shown(fresh),
                {
                  fact: '—',
                  offered: true,
                  required: true,
                  selected: 'Choose home currency',
                  notSet: false,
                },
                'a company without a home currency is not asked for one',
              );
              // USD stored, no entry yet: shown, and the form starts at USD.
              await admin.query(
                'SELECT north_star_internal.ledger_provision_company($1)',
                [fresh],
              );
              await admin.query(
                "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
                [fresh],
              );
              await admin.query(
                `UPDATE platform.ledger_companies SET home_currency = 'USD', home_currency_source = 'owner'
                  WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)`,
                [tenant_id, environment_id, fresh],
              );
              assert.deepEqual(
                await shown(fresh),
                {
                  fact: 'USD',
                  offered: true,
                  required: true,
                  selected: 'USD',
                  notSet: false,
                },
                'the company form does not show the stored home currency',
              );
              // With entries: shown, and no Task offers to change it.
              assert.deepEqual(
                await shown(COMPANY),
                {
                  fact: 'CAD',
                  offered: false,
                  required: null,
                  selected: null,
                  notSet: null,
                },
                'the home currency is offered for change after postings',
              );
            },
          );
          await t.test(
            'released trial balance opens the corresponding GL lines',
            async () => {
              const tb = await gateway(false, {
                asOf: '2026-10-15',
                pageSize: 1,
              });
              assert.deepEqual(
                tb.tables[1]!.rows[0]!.cells,
                ['CAD', '105.00', '105.00', '0.00', 'Balanced'],
                'released report returned the wrong CAD footer',
              );
              const url = new URL('/', app.baseUrl);
              url.searchParams.set(
                'surface',
                ns + 'surface.legal_entity_detail',
              );
              url.searchParams.set('record', COMPANY);
              url.searchParams.set(
                'inquiry',
                ns + 'query.bookkeeping_trial_balance',
              );
              url.searchParams.set('inquiry.asOf', '2026-10-15');
              const response = await fetch(url, {
                signal: AbortSignal.timeout(20_000),
              });
              assert.equal(response.status, 200);
              const html = await response.text();
              for (const expected of [
                'General ledger detail',
                '105.00',
                'Whole trial balance',
                'Balanced',
              ])
                assert.ok(
                  html.includes(expected),
                  'company page missing ' + expected,
                );
              const drill = tb.tables[0]!.rows[0]!.drill!;
              assert.equal(drill.queryId, ns + 'query.bookkeeping_gl_detail');
              const gl = await gateway(true, drill.parameters);
              assert.ok(
                gl.notes.some((n) =>
                  n.startsWith(
                    'Inventory period lock detail · Closed through ',
                  ),
                ),
              );
              assert.ok(gl.notes.includes('Posting coverage unavailable'));
              assert.equal(
                gl.tables[1]!.columns[12],
                'Running balance (entry order)',
              );
              assert.deepEqual(gl.tables[0]!.rows[0]!.cells.slice(3), [
                'All prior activity',
                '0.00',
                '105.00',
                '0.00',
                '105.00',
              ]);
              assert.deepEqual(gl.tables[1]!.rows[0]!.cells.slice(9, 13), [
                '—',
                '105.00',
                '0.00',
                '105.00',
              ]);
              const second = await gateway(false, {
                asOf: '2026-10-15',
                pageSize: 1,
                cursor: tb.next!,
              });
              assert.equal(second.tables[0]!.rows[0]!.cells[1], '4000');
              await admin.query(
                'SELECT ' + write,
                postArgs(COMPANY, { civil: '2026-10-02' }, 100, 'CAD'),
              );
              const stale = await gateway(false, {
                asOf: '2026-10-15',
                pageSize: 1,
                cursor: tb.next!,
              });
              assert.equal(stale.tables.length, 0);
              assert.match(stale.notes.join(' '), /changed/u);
              const range = await gateway(true, {
                from: '2026-10-15',
                asOf: '2026-10-16',
                currency: 'CAD',
                account: cash,
                pageSize: 1,
              });
              assert.deepEqual(range.tables[0]!.rows[0]!.cells.slice(3), [
                'All prior activity',
                '1.00',
                '112.00',
                '0.00',
                '113.00',
              ]);
              const glNext = await gateway(true, {
                from: '2026-10-15',
                asOf: '2026-10-16',
                currency: 'CAD',
                account: cash,
                pageSize: 1,
                cursor: range.next!,
              });
              assert.equal(glNext.tables[1]!.rows[0]!.cells[12], '113.00');
            },
          );
          await t.test(
            'previous fiscal earnings come only from completed pre-fiscal months',
            async () => {
              await admin.query(
                'SELECT ' + write,
                postArgs(COMPANY, { civil: '2026-03-12' }, 3000, 'EUR'),
              );
              await admin.query(
                'SELECT ' + write,
                postArgs(COMPANY, { civil: '2026-10-15' }, 500, 'EUR'),
              );
              const p = (await report(COMPANY, false, null, null, 'EUR'))!;
              assert.deepEqual(
                p.rows.map((r) => [r.code, r.dr, r.cr]),
                [
                  ['1000', '3500', '0'],
                  ['4000', '0', '500'],
                  ['', '0', '3000'],
                ],
                'prior earnings or partial month was lost',
              );
              const window = {
                currency: 'EUR',
                asOf: reportAsOf,
                from: reportAsOf,
              };
              const gl = await gateway(true, { ...window, account: revenue });
              assert.deepEqual(
                gl.tables[0]!.rows[0]!.cells.slice(3),
                ['Fiscal year to date', '0.00', '0.00', '5.00', '-5.00'],
                'GL revenue opening carried prior fiscal earnings',
              );
              assert.equal(gl.tables[1]!.rows[0]!.cells[12], '-5.00');
              const spanning = await gateway(true, {
                ...window,
                from: '2026-03-13',
                account: revenue,
              });
              assert.deepEqual(spanning.tables[0]!.rows[0]!.cells.slice(4), [
                '-30.00',
                '0.00',
                '5.00',
                '-35.00',
              ]);
              const fiscal = { ...window, from: '2026-04-01', basis: 'fiscal' };
              const flows = await gateway(true, fiscal);
              assert.deepEqual(
                flows.tables[0]!.rows.map((r) => r.cells[1]),
                ['4000'],
              );
              assert.deepEqual(
                flows.tables[1]!.rows.map((r) => r.cells[4]),
                ['4000'],
              );
              const asset = await gateway(true, { ...fiscal, account: cash });
              assert.deepEqual(
                asset.tables.map((t) => t.rows),
                [[], []],
              );
              const tb = await gateway(false, {
                asOf: window.asOf,
                currency: 'EUR',
              });
              const prior = tb.tables[0]!.rows.find(
                (r) => r.cells[2] === 'Prior years’ earnings',
              )!.drill!;
              assert.equal(prior.parameters.from, '0001-01-01');
              const earnings = await gateway(true, prior.parameters);
              assert.deepEqual(
                earnings.tables[1]!.rows.map(({ cells }) => [
                  cells[1],
                  cells[4],
                  cells[10],
                  cells[11],
                ]),
                [['2026-03-12', '4000', '0.00', '30.00']],
              );
              assert.equal(
                (
                  await admin.query<{ floor: string }>(
                    "SELECT north_star_internal.ledger_fiscal_start(date '0001-01-01',4::smallint)::text AS floor",
                  )
                ).rows[0]!.floor,
                '0001-01-01',
              );

              const octoberFiscalStart = '2026-10-01';
              await admin.query(
                `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary,fiscal_year_start_month)
                 VALUES ($1,$2,2,$3,'America/Edmonton','04:00',10)`,
                [tenant_id, COMPANY, `${octoberFiscalStart}T10:00Z`],
              );
              const april = await gateway(false, {
                asOf: '2026-04-30',
                currency: 'EUR',
                showZero: 'yes',
              });
              const aprilRevenue = april.tables[0]!.rows.find(
                (r) => r.cells[1] === '4000',
              )!;
              assert.deepEqual(aprilRevenue.cells.slice(4), ['0.00', '0.00']);
              const may = await gateway(true, {
                ...window,
                from: '2026-05-01',
                account: revenue,
              });
              assert.equal(
                may.tables[0]!.rows[0]!.cells[4],
                aprilRevenue.cells[5],
                'May GL opening used the October calendar',
              );
              assert.deepEqual(may.tables[0]!.rows[0]!.cells.slice(4), [
                '0.00',
                '0.00',
                '5.00',
                '-5.00',
              ]);
              const { asOf, fiscal: fiscalStart } = (await report())!.meta;
              assert.equal(asOf, reportAsOf);
              assert.equal(fiscalStart, octoberFiscalStart);
            },
          );
          await t.test(
            'journal access alone withholds stored document identifiers',
            async () => {
              const type = ns + 'entity.inventory_period_lock';
              const recordId = COMPANY; // The provisioned record carries its company's ID.
              await admin.query('SELECT ' + write, [
                release_id,
                COMPANY,
                'posting',
                JSON.stringify({ instant: '2026-10-13T18:00:00Z' }),
                'USD',
                JSON.stringify([
                  {
                    accountId: cash,
                    roleId: 'northstar.ledger:role.cash',
                    side: 'D',
                    amount: 1,
                  },
                  {
                    accountId: revenue,
                    roleId: 'northstar.ledger:role.revenue',
                    side: 'C',
                    amount: 1,
                  },
                ]),
                JSON.stringify({
                  sourceTypeId: type,
                  recordId,
                  sourceHeaderRevision: 1,
                  sourceLineSetVersion: 1,
                  ruleId: 'example.app:rule.issue',
                  ruleVersion: 1,
                }),
              ]);
              const result = await report(
                COMPANY,
                true,
                '2026-10-13',
                cash,
                'USD',
              );
              assert.ok(
                result && !JSON.stringify(result.rows).includes(type),
                'source identifier disclosed',
              );
              const posting = result.rows.find(
                (r) => 'entry_kind' in r && r.entry_kind === 'posting',
              );
              assert.ok(
                posting &&
                  'has_source' in posting &&
                  posting.has_source &&
                  'record_id' in posting &&
                  posting.record_id === null,
                'withheld and absent source references were indistinguishable',
              );
              // The same stored source becomes readable only with its own
              // scoped grant. Give it inside a rollback so later cases retain
              // the reader's original epoch.
              await admin.query('BEGIN');
              try {
                await admin.query(
                  'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                  [
                    tenant_id,
                    environment_id,
                    role,
                    ns + 'permission.inventory_period_lock_read',
                    type,
                  ],
                );
                const liveEpoch = (
                  await admin.query(
                    "SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)",
                    [tenant_id, environment_id],
                  )
                ).rows[0].epoch;
                const permitted = (
                  await admin.query(select, [
                    COMPANY,
                    release_id,
                    fence,
                    liveEpoch,
                    true,
                    '2026-10-15',
                    '2026-10-13',
                    cash,
                    'USD',
                    false,
                    'ordinary',
                    null,
                    50,
                  ])
                ).rows[0].page.rows.find(
                  (r: { entry_kind: string }) => r.entry_kind === 'posting',
                );
                assert.equal(permitted.source_type_id, type);
                assert.equal(permitted.record_id, recordId);
                assert.equal(permitted.source_header_revision, '1');
              } finally {
                await admin.query('ROLLBACK');
              }
            },
          );
          await t.test(
            'the group ceiling returns no partial footer',
            async () => {
              await admin.query('BEGIN');
              try {
                await admin.query(
                  `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
              SELECT $1,$2,$3,gen_random_uuid(),'A'||i,'northstar.ledger:role.cash','Account '||i FROM generate_series(1,501) i`,
                  [tenant_id, environment_id, COMPANY],
                );
                const answer = await admin.query(select, [
                  COMPANY,
                  release_id,
                  fence,
                  epoch,
                  false,
                  '2026-10-15',
                  null,
                  null,
                  'CAD',
                  true,
                  'ordinary',
                  null,
                  50,
                ]);
                assert.deepEqual(answer.rows[0].page, { kind: 'narrow' });
              } finally {
                await admin.query('ROLLBACK');
              }
            },
          );
          await t.test(
            'the report sees the snapshot at statement entry',
            async () => {
              const prior = (await report(COMPANY, false, null, null, 'CAD'))!
                .summary;
              // Feed the writing CTE into the read. The writer advances its command
              // counter, but a STABLE report still reads the original statement snapshot.
              const r = await admin.query<{ page: { summary: unknown } }>(
                `WITH posted AS MATERIALIZED (SELECT ${write} AS id)
            SELECT platform.ledger_report_page($2,$1,$8,$9,false,'2026-10-15',NULL,NULL,'CAD',false,'ordinary',NULL,
              CASE WHEN posted.id IS NOT NULL THEN 50 ELSE 1 END) AS page FROM posted`,
                [
                  ...postArgs(COMPANY, { civil: '2026-10-14' }, 123, 'CAD'),
                  fence,
                  epoch,
                ],
              );
              assert.deepEqual(
                r.rows[0]!.page.summary,
                prior,
                'report mixed snapshots within a statement',
              );
              assert.notDeepEqual(
                (await report(COMPANY, false, null, null, 'CAD'))!.summary,
                prior,
              );
            },
          );
          // ME-1a confirm3 ruling 2: a reader who may open the company but not
          // read the journal (no journal_read) gets the state `unavailable`:
          // no stored currency is shown and the Task that could change it is
          // withheld, even on a company that is still open (USD, no entry).
          // Last, because withholding the grant moves the policy epoch.
          await t.test(
            'a reader without journal_read sees the home currency unavailable and is not offered the books-start Task',
            async () => {
              const open = randomUUID();
              assert.equal(
                (
                  await world.invoke('legal_entity_create', {
                    recordId: open,
                    relations: {},
                    values: {
                      [ns + 'field.legal_entity_code']: 'LRU',
                      [ns + 'field.legal_entity_name']: 'Unreadable company',
                      [ns + 'field.legal_entity_is_default']: false,
                      [ns + 'field.legal_entity_status']:
                        ns + 'option.legal_entity_status_active',
                    },
                  })
                ).outcome,
                'succeeded',
              );
              await admin.query(
                'SELECT north_star_internal.ledger_provision_company($1)',
                [open],
              );
              await admin.query(
                "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
                [open],
              );
              await admin.query(
                `UPDATE platform.ledger_companies SET home_currency = 'USD', home_currency_source = 'owner'
                  WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)`,
                [tenant_id, environment_id, open],
              );
              const shown = async () => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set(
                  'surface',
                  ns + 'surface.legal_entity_detail',
                );
                url.searchParams.set('record', open);
                const response = await fetch(url, {
                  signal: AbortSignal.timeout(20_000),
                });
                assert.equal(response.status, 200);
                const body = await response.text();
                return {
                  fact: /<dt>Home currency<\/dt><dd>([^<]*)<\/dd>/u.exec(
                    body,
                  )?.[1],
                  offered: body.includes(
                    `value="${ns}action.bookkeeping_books_start_set"`,
                  ),
                };
              };
              // With journal_read the company is open: the Task is offered.
              assert.equal((await shown()).offered, true);
              const withheld = (
                await admin.query<{ role_id: string }>(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = now()
                    WHERE (tenant_id, environment_id, permission_id) = ($1,$2,'northstar.ledger:permission.journal_read')
                      AND revoked_at IS NULL RETURNING role_id`,
                  [tenant_id, environment_id],
                )
              ).rows.map((row) => row.role_id);
              assert.ok(
                withheld.length > 0,
                'no journal_read grant to withhold',
              );
              try {
                assert.deepEqual(
                  await shown(),
                  { fact: '—', offered: false },
                  'the books-start Task is offered to a reader without journal_read',
                );
              } finally {
                await admin.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                    WHERE (tenant_id, environment_id, permission_id) = ($1,$2,'northstar.ledger:permission.journal_read')
                      AND role_id = ANY($3::uuid[])`,
                  [tenant_id, environment_id, withheld],
                );
              }
              assert.equal((await shown()).offered, true);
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
