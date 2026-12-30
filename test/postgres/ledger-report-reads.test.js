"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-456 (estimate 120 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const record_inquiry_js_1 = require("../../packages/runtime/src/record-inquiry.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
(0, node_test_1.default)('posted company books', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('ledger-inquiries', async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'ledger-inquiries';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            tenantSlug: slug,
        });
        const admin = await pool.connect();
        const runtime = new pg_1.default.Pool({ ...c, user: 'north_star_runtime', max: 1 });
        try {
            const b = (0, node_crypto_1.randomUUID)(), unknown = (0, node_crypto_1.randomUUID)(), cash = (0, node_crypto_1.randomUUID)(), revenue = (0, node_crypto_1.randomUUID)(), unused = (0, node_crypto_1.randomUUID)(), reader = (0, node_crypto_1.randomUUID)();
            const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
            const ns = 'northstar.app:';
            strict_1.default.equal((await world.invoke('legal_entity_create', {
                recordId: b,
                relations: {},
                values: {
                    [ns + 'field.legal_entity_code']: 'LRB',
                    [ns + 'field.legal_entity_name']: 'Second company',
                    [ns + 'field.legal_entity_is_default']: false,
                    [ns + 'field.legal_entity_status']: ns + 'option.legal_entity_status_active',
                },
            })).outcome, 'succeeded');
            const { tenant_id, environment_id, release_id, fence } = (await admin.query('SELECT p.* FROM platform.active_release_pointers p JOIN platform.tenants t ON t.id=p.tenant_id WHERE t.slug=$1', [slug])).rows[0];
            const scopeSql = "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)";
            await admin.query(scopeSql, [tenant_id, environment_id, reader]);
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId: tenant_id,
                timeZone: 'UTC',
                boundary: '00:00',
            });
            await admin.query(`INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)`, [agent_world_js_1.COMPANY, tenant_id, environment_id, agent_world_js_1.COMPANY]);
            await admin.query(`INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary,fiscal_year_start_month)
        VALUES ($1,$2,1,'2026-01-01T10:00Z','America/Edmonton','04:00',4)`, [tenant_id, agent_world_js_1.COMPANY]);
            const role = (0, node_crypto_1.randomUUID)();
            await admin.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'inquiry_only')", [tenant_id, environment_id, role]);
            await admin.query("INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')", [tenant_id, environment_id, role]);
            await admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [tenant_id, environment_id, reader, role, agent_world_js_1.COMPANY]);
            const epoch = (await admin.query("SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)", [tenant_id, environment_id])).rows[0].epoch;
            for (const company of [agent_world_js_1.COMPANY, b]) {
                await admin.query('SELECT north_star_internal.ledger_provision_company($1)', [company]);
                await admin.query("SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')", [company]);
                for (const [id, code, kind, label, active] of [
                    [cash, '1000', 'cash', 'Cash', true],
                    [revenue, '4000', 'revenue', 'Revenue', true],
                    [unused, '1009', 'cash', 'Dormant', false],
                ])
                    await admin.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)', [
                        company,
                        id,
                        code,
                        'northstar.ledger:role.' + String(kind),
                        label,
                        active,
                    ]);
            }
            const postArgs = (company, day, n, currency) => [
                release_id,
                company,
                'manual',
                JSON.stringify(day),
                currency,
                JSON.stringify([
                    { accountId: cash, side: 'D', amount: n },
                    { accountId: revenue, side: 'C', amount: n },
                ]),
                JSON.stringify({ operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 }),
            ];
            const write = 'north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)';
            await admin.query('SELECT ' + write, postArgs(b, { civil: '2026-10-15' }, 99999, 'CAD'));
            await admin.query('SELECT ' + write, postArgs(agent_world_js_1.COMPANY, { instant: '2026-10-16T09:59:59Z' }, 10500, 'CAD'));
            await admin.query('SELECT ' + write, postArgs(agent_world_js_1.COMPANY, { instant: '2026-10-16T10:00:00Z' }, 700, 'CAD'));
            await admin.query('SELECT ' + write, postArgs(agent_world_js_1.COMPANY, { civil: '2026-10-15' }, 900, 'USD'));
            const select = 'SELECT platform.ledger_report_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS page';
            const reportAsOf = '2026-10-15';
            const client = await runtime.connect();
            await client.query(scopeSql, [tenant_id, environment_id, reader]);
            const report = (company = agent_world_js_1.COMPANY, detail = false, from = null, account = null, unit = null, showZero = false) => client
                .query(select, [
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
                .then((r) => r.rows[0].page);
            try {
                await t.test('foreign and unknown companies have identical unavailable responses', async () => {
                    strict_1.default.equal(JSON.stringify(await report(b)), JSON.stringify(await report(unknown)), 'company grant disclosed a foreign book');
                    strict_1.default.equal(await report(b), null);
                });
                await t.test('the posted balance uses one company and the inclusive company day', async () => {
                    const page = (await report());
                    strict_1.default.deepEqual(page.summary.map((r) => [r.currency_code, r.dr, r.cr]), [
                        ['CAD', '10500', '10500'],
                        ['USD', '900', '900'],
                    ], 'mid-month company-day totals differ');
                    strict_1.default.deepEqual(page.rows.slice(0, 2).map((r) => [r.code, r.dr, r.cr]), [
                        ['1000', '10500', '0'],
                        ['4000', '0', '10500'],
                    ], 'debit or credit on the wrong account');
                    strict_1.default.equal(page.meta.fiscal, '2026-04-01', 'the company fiscal calendar was ignored');
                    strict_1.default.ok((await report(agent_world_js_1.COMPANY, false, null, null, 'CAD', true)).rows.some((r) => r.label === 'Dormant' && r.dr === '0' && r.cr === '0'));
                });
                const gateway = async (detail, params) => {
                    const local = detail
                        ? 'bookkeeping_gl_detail'
                        : 'bookkeeping_trial_balance';
                    const q = ns + 'query.' + local;
                    return app.runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => {
                        const result = await app.runtime.queryGateway.invoke(view, {
                            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                            queryId: q,
                            arguments: {
                                recordId: agent_world_js_1.COMPANY,
                                [ns + 'parameter.' + local + '_legal_entity_scope']: agent_world_js_1.COMPANY,
                                inquiry: params,
                            },
                        });
                        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
                        return record_inquiry_js_1.RecordInquirySchema.parse(result.records[0].values[ns + 'metric.' + local]);
                    });
                };
                await t.test('released trial balance opens the corresponding GL lines', async () => {
                    const tb = await gateway(false, {
                        asOf: '2026-10-15',
                        pageSize: 1,
                    });
                    strict_1.default.deepEqual(tb.tables[1].rows[0].cells, ['CAD', '105.00', '105.00', '0.00', 'Balanced'], 'released report returned the wrong CAD footer');
                    const url = new URL('/', app.baseUrl);
                    url.searchParams.set('surface', ns + 'surface.legal_entity_detail');
                    url.searchParams.set('record', agent_world_js_1.COMPANY);
                    url.searchParams.set('inquiry', ns + 'query.bookkeeping_trial_balance');
                    url.searchParams.set('inquiry.asOf', '2026-10-15');
                    const response = await fetch(url, {
                        signal: AbortSignal.timeout(20_000),
                    });
                    strict_1.default.equal(response.status, 200);
                    const html = await response.text();
                    for (const expected of [
                        'General ledger detail',
                        '105.00',
                        'Whole trial balance',
                        'Balanced',
                    ])
                        strict_1.default.ok(html.includes(expected), 'company page missing ' + expected);
                    const drill = tb.tables[0].rows[0].drill;
                    strict_1.default.equal(drill.queryId, ns + 'query.bookkeeping_gl_detail');
                    const gl = await gateway(true, drill.parameters);
                    strict_1.default.ok(gl.notes.some((n) => n.startsWith('Inventory period lock detail · Closed through ')));
                    strict_1.default.ok(gl.notes.includes('Posting coverage unavailable'));
                    strict_1.default.equal(gl.tables[1].columns[12], 'Running balance (entry order)');
                    strict_1.default.deepEqual(gl.tables[0].rows[0].cells.slice(3), [
                        'All prior activity',
                        '0.00',
                        '105.00',
                        '0.00',
                        '105.00',
                    ]);
                    strict_1.default.deepEqual(gl.tables[1].rows[0].cells.slice(9, 13), [
                        '—',
                        '105.00',
                        '0.00',
                        '105.00',
                    ]);
                    const second = await gateway(false, {
                        asOf: '2026-10-15',
                        pageSize: 1,
                        cursor: tb.next,
                    });
                    strict_1.default.equal(second.tables[0].rows[0].cells[1], '4000');
                    await admin.query('SELECT ' + write, postArgs(agent_world_js_1.COMPANY, { civil: '2026-10-02' }, 100, 'CAD'));
                    const stale = await gateway(false, {
                        asOf: '2026-10-15',
                        pageSize: 1,
                        cursor: tb.next,
                    });
                    strict_1.default.equal(stale.tables.length, 0);
                    strict_1.default.match(stale.notes.join(' '), /changed/u);
                    const range = await gateway(true, {
                        from: '2026-10-15',
                        asOf: '2026-10-16',
                        currency: 'CAD',
                        account: cash,
                        pageSize: 1,
                    });
                    strict_1.default.deepEqual(range.tables[0].rows[0].cells.slice(3), [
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
                        cursor: range.next,
                    });
                    strict_1.default.equal(glNext.tables[1].rows[0].cells[12], '113.00');
                });
                await t.test('previous fiscal earnings come only from completed pre-fiscal months', async () => {
                    await admin.query('SELECT ' + write, postArgs(agent_world_js_1.COMPANY, { civil: '2026-03-12' }, 3000, 'EUR'));
                    await admin.query('SELECT ' + write, postArgs(agent_world_js_1.COMPANY, { civil: '2026-10-15' }, 500, 'EUR'));
                    const p = (await report(agent_world_js_1.COMPANY, false, null, null, 'EUR'));
                    strict_1.default.deepEqual(p.rows.map((r) => [r.code, r.dr, r.cr]), [
                        ['1000', '3500', '0'],
                        ['4000', '0', '500'],
                        ['', '0', '3000'],
                    ], 'prior earnings or partial month was lost');
                    const window = {
                        currency: 'EUR',
                        asOf: reportAsOf,
                        from: reportAsOf,
                    };
                    const gl = await gateway(true, { ...window, account: revenue });
                    strict_1.default.deepEqual(gl.tables[0].rows[0].cells.slice(3), ['Fiscal year to date', '0.00', '0.00', '5.00', '-5.00'], 'GL revenue opening carried prior fiscal earnings');
                    strict_1.default.equal(gl.tables[1].rows[0].cells[12], '-5.00');
                    const spanning = await gateway(true, {
                        ...window,
                        from: '2026-03-13',
                        account: revenue,
                    });
                    strict_1.default.deepEqual(spanning.tables[0].rows[0].cells.slice(4), [
                        '-30.00',
                        '0.00',
                        '5.00',
                        '-35.00',
                    ]);
                    const fiscal = { ...window, from: '2026-04-01', basis: 'fiscal' };
                    const flows = await gateway(true, fiscal);
                    strict_1.default.deepEqual(flows.tables[0].rows.map((r) => r.cells[1]), ['4000']);
                    strict_1.default.deepEqual(flows.tables[1].rows.map((r) => r.cells[4]), ['4000']);
                    const asset = await gateway(true, { ...fiscal, account: cash });
                    strict_1.default.deepEqual(asset.tables.map((t) => t.rows), [[], []]);
                    const tb = await gateway(false, {
                        asOf: window.asOf,
                        currency: 'EUR',
                    });
                    const prior = tb.tables[0].rows.find((r) => r.cells[2] === 'Prior years’ earnings').drill;
                    strict_1.default.equal(prior.parameters.from, '0001-01-01');
                    const earnings = await gateway(true, prior.parameters);
                    strict_1.default.deepEqual(earnings.tables[1].rows.map(({ cells }) => [
                        cells[1],
                        cells[4],
                        cells[10],
                        cells[11],
                    ]), [['2026-03-12', '4000', '0.00', '30.00']]);
                    strict_1.default.equal((await admin.query("SELECT north_star_internal.ledger_fiscal_start(date '0001-01-01',4::smallint)::text AS floor")).rows[0].floor, '0001-01-01');
                    const octoberFiscalStart = '2026-10-01';
                    await admin.query(`INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary,fiscal_year_start_month)
                 VALUES ($1,$2,2,$3,'America/Edmonton','04:00',10)`, [tenant_id, agent_world_js_1.COMPANY, `${octoberFiscalStart}T10:00Z`]);
                    const april = await gateway(false, {
                        asOf: '2026-04-30',
                        currency: 'EUR',
                        showZero: 'yes',
                    });
                    const aprilRevenue = april.tables[0].rows.find((r) => r.cells[1] === '4000');
                    strict_1.default.deepEqual(aprilRevenue.cells.slice(4), ['0.00', '0.00']);
                    const may = await gateway(true, {
                        ...window,
                        from: '2026-05-01',
                        account: revenue,
                    });
                    strict_1.default.equal(may.tables[0].rows[0].cells[4], aprilRevenue.cells[5], 'May GL opening used the October calendar');
                    strict_1.default.deepEqual(may.tables[0].rows[0].cells.slice(4), [
                        '0.00',
                        '0.00',
                        '5.00',
                        '-5.00',
                    ]);
                    const { asOf, fiscal: fiscalStart } = (await report()).meta;
                    strict_1.default.equal(asOf, reportAsOf);
                    strict_1.default.equal(fiscalStart, octoberFiscalStart);
                });
                await t.test('journal access alone withholds stored document identifiers', async () => {
                    const type = ns + 'entity.inventory_period_lock';
                    const recordId = agent_world_js_1.COMPANY; // The provisioned record carries its company's ID.
                    await admin.query('SELECT ' + write, [
                        release_id,
                        agent_world_js_1.COMPANY,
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
                    const result = await report(agent_world_js_1.COMPANY, true, '2026-10-13', cash, 'USD');
                    strict_1.default.ok(result && !JSON.stringify(result.rows).includes(type), 'source identifier disclosed');
                    const posting = result.rows.find((r) => 'entry_kind' in r && r.entry_kind === 'posting');
                    strict_1.default.ok(posting &&
                        'has_source' in posting &&
                        posting.has_source &&
                        'record_id' in posting &&
                        posting.record_id === null, 'withheld and absent source references were indistinguishable');
                    // The same stored source becomes readable only with its own
                    // scoped grant. Give it inside a rollback so later cases retain
                    // the reader's original epoch.
                    await admin.query('BEGIN');
                    try {
                        await admin.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [
                            tenant_id,
                            environment_id,
                            role,
                            ns + 'permission.inventory_period_lock_read',
                            type,
                        ]);
                        const liveEpoch = (await admin.query("SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)", [tenant_id, environment_id])).rows[0].epoch;
                        const permitted = (await admin.query(select, [
                            agent_world_js_1.COMPANY,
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
                        ])).rows[0].page.rows.find((r) => r.entry_kind === 'posting');
                        strict_1.default.equal(permitted.source_type_id, type);
                        strict_1.default.equal(permitted.record_id, recordId);
                        strict_1.default.equal(permitted.source_header_revision, '1');
                    }
                    finally {
                        await admin.query('ROLLBACK');
                    }
                });
                await t.test('the group ceiling returns no partial footer', async () => {
                    await admin.query('BEGIN');
                    try {
                        await admin.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
              SELECT $1,$2,$3,gen_random_uuid(),'A'||i,'northstar.ledger:role.cash','Account '||i FROM generate_series(1,501) i`, [tenant_id, environment_id, agent_world_js_1.COMPANY]);
                        const answer = await admin.query(select, [
                            agent_world_js_1.COMPANY,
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
                        strict_1.default.deepEqual(answer.rows[0].page, { kind: 'narrow' });
                    }
                    finally {
                        await admin.query('ROLLBACK');
                    }
                });
                await t.test('the report sees the snapshot at statement entry', async () => {
                    const prior = (await report(agent_world_js_1.COMPANY, false, null, null, 'CAD'))
                        .summary;
                    // Feed the writing CTE into the read. The writer advances its command
                    // counter, but a STABLE report still reads the original statement snapshot.
                    const r = await admin.query(`WITH posted AS MATERIALIZED (SELECT ${write} AS id)
            SELECT platform.ledger_report_page($2,$1,$8,$9,false,'2026-10-15',NULL,NULL,'CAD',false,'ordinary',NULL,
              CASE WHEN posted.id IS NOT NULL THEN 50 ELSE 1 END) AS page FROM posted`, [
                        ...postArgs(agent_world_js_1.COMPANY, { civil: '2026-10-14' }, 123, 'CAD'),
                        fence,
                        epoch,
                    ]);
                    strict_1.default.deepEqual(r.rows[0].page.summary, prior, 'report mixed snapshots within a statement');
                    strict_1.default.notDeepEqual((await report(agent_world_js_1.COMPANY, false, null, null, 'CAD')).summary, prior);
                });
            }
            finally {
                client.release();
            }
        }
        finally {
            admin.release();
            await runtime.end();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
