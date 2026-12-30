"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-577 (estimate 79 s)
// JOB-PROFITABILITY-2 (FIN-STATEMENTS): the income statement and balance sheet
// beside the period before, as outputs of the released journal inquiry: the
// same figures as the trial balance, one company only, and an income
// statement narrowed to one cost-object record.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const record_inquiry_js_1 = require("../../packages/runtime/src/record-inquiry.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
(0, node_test_1.default)('income statement and balance sheet beside the prior period', { timeout: 1_200_000 }, async (t) => {
    const slug = 'ledger-statements';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, open_item_fixture_js_1.applicationFromFixture)((0, ledger_cost_object_fixture_js_1.manualRepairDefinition)()),
            port: 0,
            tenantSlug: slug,
            databaseUrl,
        });
        const client = await pool.connect();
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
            const { tenantId, environmentId, principalId } = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
            }));
            await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenantId, environmentId, principalId]);
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(client, {
                tenantId,
                timeZone: 'UTC',
                boundary: '00:00',
            });
            const released = (await client.query('SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', [tenantId, environmentId])).rows[0].release_id;
            const second = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal((await world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [ns + 'field.legal_entity_code']: 'FSB',
                    [ns + 'field.legal_entity_name']: 'Second company',
                    [ns + 'field.legal_entity_is_default']: false,
                    [ns + 'field.legal_entity_status']: ns + 'option.legal_entity_status_active',
                },
            })).outcome, 'succeeded');
            const role = (0, node_crypto_1.randomUUID)();
            await client.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'statements')", [tenantId, environmentId, role]);
            await client.query("INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')", [tenantId, environmentId, role]);
            for (const company of [agent_world_js_1.COMPANY, second])
                await client.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [tenantId, environmentId, principalId, role, company]);
            // The same account IDs in both companies, so only the company
            // predicate keeps the second company's lines out.
            const account = {};
            for (const code of ['1000', '3000', '4000', '6000'])
                account[code] = (0, node_crypto_1.randomUUID)();
            for (const company of [agent_world_js_1.COMPANY, second]) {
                await client.query('SELECT north_star_internal.ledger_provision_company($1)', [company]);
                await client.query("SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')", [company]);
                for (const [code, kind] of [
                    ['1000', 'cash'],
                    ['3000', 'owner_equity'],
                    ['4000', 'revenue'],
                    ['6000', 'expense'],
                ])
                    await client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                        company,
                        account[code],
                        code,
                        'northstar.ledger:role.' + kind,
                        kind,
                    ]);
            }
            const unit = (0, node_crypto_1.randomUUID)(), otherUnit = (0, node_crypto_1.randomUUID)();
            await world.create('custom_unit', { name: 'Unit 17' }, {}, unit);
            await world.create('custom_unit', { name: 'Unit 18' }, {}, otherUnit);
            const write = async (company, day, lines) => client.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`, [
                released,
                company,
                JSON.stringify({ civil: day }),
                JSON.stringify(lines.map(([code, side, amount, on]) => ({
                    accountId: account[code],
                    side,
                    amount,
                    ...(on
                        ? {
                            costObject: {
                                dimensionId: 'costObject',
                                entityId: ledger_cost_object_fixture_js_1.UNIT,
                                recordId: on,
                            },
                        }
                        : {}),
                }))),
                { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            ]);
            await write(agent_world_js_1.COMPANY, '2026-01-10', [
                ['1000', 'D', 100000],
                ['3000', 'C', 100000],
            ]);
            await write(agent_world_js_1.COMPANY, '2026-02-05', [
                ['1000', 'D', 50000],
                ['4000', 'C', 50000, unit],
            ]);
            await write(agent_world_js_1.COMPANY, '2026-02-20', [
                ['6000', 'D', 20000, unit],
                ['1000', 'C', 20000],
            ]);
            await write(agent_world_js_1.COMPANY, '2026-03-05', [
                ['1000', 'D', 30000],
                ['4000', 'C', 30000],
            ]);
            await write(agent_world_js_1.COMPANY, '2026-03-15', [
                ['6000', 'D', 5000, otherUnit],
                ['1000', 'C', 5000],
            ]);
            // The second company's books must never reach the first's.
            await write(second, '2026-03-10', [
                ['1000', 'D', 999900],
                ['4000', 'C', 999900],
            ]);
            const report = async (local, inquiry) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const result = await app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: ns + 'query.' + local,
                    arguments: {
                        recordId: agent_world_js_1.COMPANY,
                        [ns + 'parameter.' + local + '_legal_entity_scope']: agent_world_js_1.COMPANY,
                        inquiry,
                    },
                });
                if (result.outcome !== 'exact')
                    return null;
                return record_inquiry_js_1.RecordInquirySchema.parse(result.records[0].values[ns + 'metric.' + local]);
            });
            const cells = (table) => table?.rows.map((r) => r.cells);
            await t.test('the income statement compares the period with the one before', async () => {
                const is = await report('bookkeeping_income_statement', {
                    from: '2026-03-01',
                    asOf: '2026-03-31',
                });
                strict_1.default.ok(is, 'the income statement was hidden');
                strict_1.default.equal(is.title, 'Income statement');
                strict_1.default.deepEqual(is.tables[0].columns.slice(4), [
                    '2026-03-01 to 2026-03-31',
                    '2026-01-29 to 2026-02-28',
                    'Change',
                ]);
                strict_1.default.deepEqual(cells(is.tables[0]), [
                    [
                        'CAD',
                        'Income',
                        '4000',
                        'revenue',
                        '300.00',
                        '500.00',
                        '-200.00',
                    ],
                    [
                        'CAD',
                        'Operating expenses',
                        '6000',
                        'expense',
                        '50.00',
                        '200.00',
                        '-150.00',
                    ],
                ], "another company's postings reached the statement");
                strict_1.default.deepEqual(cells(is.tables[1]), [
                    ['CAD', 'Income', '300.00', '500.00', '-200.00'],
                    ['CAD', 'Operating expenses', '50.00', '200.00', '-150.00'],
                    ['CAD', 'Result', '250.00', '300.00', '-50.00'],
                ]);
                strict_1.default.equal(is.tables[0].rows[0].drill?.queryId, ns + 'query.bookkeeping_gl_detail');
            });
            await t.test('an income statement narrowed to one record counts only its lines', async () => {
                const narrowed = await report('bookkeeping_income_statement', {
                    from: '2026-02-01',
                    asOf: '2026-03-31',
                    record: unit,
                });
                strict_1.default.ok(narrowed);
                strict_1.default.deepEqual(cells(narrowed.tables[1]), [
                    ['CAD', 'Income', '500.00', '0.00', '500.00'],
                    ['CAD', 'Operating expenses', '200.00', '0.00', '200.00'],
                    ['CAD', 'Result', '300.00', '0.00', '300.00'],
                ], 'the record filter let other lines in');
                strict_1.default.ok(narrowed.notes.includes('Only postings that name Unit 17 are counted'));
                // Unknown or not a cost object: hidden, never unfiltered.
                strict_1.default.equal(await report('bookkeeping_income_statement', {
                    record: (0, node_crypto_1.randomUUID)(),
                }), null);
                strict_1.default.equal(await report('bookkeeping_balance_sheet', { record: unit }), null);
            });
            await t.test('the balance sheet balances and agrees with the trial balance', async () => {
                const bs = await report('bookkeeping_balance_sheet', {
                    from: '2026-03-01',
                    asOf: '2026-03-31',
                });
                strict_1.default.ok(bs, 'the balance sheet was hidden');
                strict_1.default.deepEqual(cells(bs.tables[0]), [
                    [
                        'CAD',
                        'Current assets',
                        '1000',
                        'cash',
                        '1550.00',
                        '1300.00',
                        '250.00',
                    ],
                    [
                        'CAD',
                        'Equity',
                        '3000',
                        'owner_equity',
                        '1000.00',
                        '1000.00',
                        '0.00',
                    ],
                    [
                        'CAD',
                        'Equity',
                        '',
                        'Earnings not yet closed',
                        '550.00',
                        '300.00',
                        '250.00',
                    ],
                ], 'balance sheet figures differ from the ledger');
                strict_1.default.deepEqual(cells(bs.tables[1]), [
                    ['CAD', 'Current assets', '1550.00', '1300.00', ''],
                    ['CAD', 'Assets', '1550.00', '1300.00', ''],
                    ['CAD', 'Equity', '1550.00', '1300.00', ''],
                    ['CAD', 'Liabilities and equity', '1550.00', '1300.00', ''],
                    ['CAD', 'Difference', '0.00', '0.00', 'Balanced'],
                ], 'the balance sheet does not balance');
                const tb = await report('bookkeeping_trial_balance', {
                    asOf: '2026-03-31',
                });
                strict_1.default.deepEqual(cells(tb?.tables[0])?.find((r) => r[1] === '1000'), ['CAD', '1000', 'cash', 'asset', '1550.00', '0.00'], 'the balance sheet disagrees with the trial balance');
            });
        }
        finally {
            client.release();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
