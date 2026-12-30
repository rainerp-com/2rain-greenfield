"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-301 (estimate 116 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const fixed_assets_js_1 = require("../../packages/domain/src/bookkeeping/fixed-assets.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
// FIXED-ASSETS-WIRING-1: the fixed-asset register through the product's own
// gateway and company page, on companies the owner built through it. The
// accounts are chosen, two bought assets are put in service (one backdated),
// three months are depreciated (one on the company page), one month is
// corrected (reversed and posted again), one asset is disposed of at the loss
// the review showed, and the ledger ties to the cent. Each act consumes the
// person's single-use grant and leaves one SUCCEEDED trust invocation: the
// audit row. The fixed-asset permissions are explicit-only: no "all" role
// holds them, so the test names them on a role for the demo manager (and
// never relies on how the demo manager is set up otherwise: owner ruling F).
// Then, on company B: an asset put in service by mistake is withdrawn and its
// line put in service again; a run line refused, posted by nobody else and
// finished by a replay; an unexpected error on one line that stops no other;
// a run left unfinished as a stopped process leaves it, shown on the review,
// stopping Close and finished by a new run; and the engine's own refusal of
// a run line at another amount (owner rulings C, D, E and G).
const NS = 'northstar.app:';
const op = (step) => `${NS}operation.bookkeeping_fixed_asset_${step}`;
const APP = (name) => `${NS}permission.bookkeeping_fixed_asset_${name}`;
const LEDGER = (name) => `northstar.ledger:permission.assets_${name}`;
const RESOURCE = 'northstar.ledger:capability.fixed_assets';
(0, node_test_1.default)('fixed assets through the gateway and the company page', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('fixed-assets-product', async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'fixed-assets-product';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            tenantSlug: slug,
        });
        const runtime = new pg_1.default.Pool({
            ...c,
            user: 'north_star_runtime',
            max: 2,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
            const pin = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release, p.fence::text AS fence
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id WHERE tn.slug = $1`, [slug])).rows[0];
            const { tenant, environment } = pin;
            const manager = (await pool.query(`SELECT m.principal_id::text AS principal FROM platform.current_policy_memberships m
               JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
               WHERE (m.tenant_id, m.environment_id) = ($1,$2) AND r.role_key = 'local-demo-manager'
                 AND m.revoked_at IS NULL AND r.revoked_at IS NULL LIMIT 1`, [tenant, environment])).rows[0].principal;
            const master = (await pool.query(`SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
               FROM platform.tenant_release_projection_links projection
               JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
               CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
               WHERE (projection.tenant_id, projection.environment_id, projection.release_id) = ($1,$2,$3)
                 AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                 AND v ? 'legalEntityMaster'`, [tenant, environment, pin.release])).rows[0];
            const revisionOf = async (company) => Number((await pool.query(`SELECT ${JSON.stringify(master.column)}::text AS revision FROM north_star_module.${JSON.stringify(master.tableName)}
                   WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, company])).rows[0].revision);
            const member = async (roleKey) => (await pool.query(`SELECT m.principal_id::text AS principal FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                 WHERE (m.tenant_id, m.environment_id) = ($1,$2) AND r.role_key = $3
                   AND m.revoked_at IS NULL AND r.revoked_at IS NULL LIMIT 1`, [tenant, environment, roleKey])).rows[0].principal;
            const buyer = await member('local-demo-full-release');
            const settled = (pending) => pending.then((result) => result.outcome, (error) => String(error.message));
            /** One company Task through the gateway, confirmed by the actor. */
            const task = async (local, company, args, options = {}) => settled(world.invoke(local, {
                recordId: company,
                expectedRevision: options.revision ?? (await revisionOf(company)),
                arguments: args,
            }, {
                ...(options.actor && { actor: options.actor }),
                ...(options.idempotencyKey && {
                    idempotencyKey: options.idempotencyKey,
                }),
            }));
            const count = async (sql, params) => Number((await pool.query(sql, params)).rows[0].n);
            const entries = (company) => count('SELECT count(*) AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [tenant, environment, company]);
            const runs = (company) => count('SELECT count(*) AS n FROM platform.fixed_asset_runs WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [tenant, environment, company]);
            /** SUCCEEDED trust invocations (audit rows) of `operation`. */
            const audited = (operation) => count(`SELECT count(*) AS n FROM platform.ledger_approval_grants g
               JOIN platform.trust_action_invocations i
                 ON (i.tenant_id,i.environment_id,i.invocation_id)=(g.tenant_id,g.environment_id,g.invocation_id)
               WHERE (g.tenant_id,g.environment_id,g.operation_id)=($1,$2,$3) AND i.outcome='SUCCEEDED'`, [tenant, environment, operation]);
            /** Net debit minus credit of an account, in minor units. */
            const balance = async (company, code) => count(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END), 0) AS n
               FROM platform.ledger_lines l JOIN platform.ledger_accounts a
                 ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
               WHERE (l.tenant_id,l.environment_id,l.company_id,a.account_code)=($1,$2,$3,$4)`, [tenant, environment, company, code]);
            /** One statement as the runtime role with `principal` signed in. */
            const asRuntime = async (principal, sql, params) => {
                const client = await runtime.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenant, environment, principal]);
                    return (await client.query(sql, params)).rows[0]?.r;
                }
                finally {
                    client.release();
                }
            };
            /**
             * One call as the runtime role with `principal` signed in, after
             * optional owner `setup` statements, all in one transaction that is
             * rolled back: its outcome ('succeeded' or the refusal) and nothing
             * else. A probe of a guard leaves no trace even when the guard is
             * mutated away, so a control's red stays in its own subtest.
             */
            const probe = async (principal, sql, params, setup = []) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    for (const [statement, values] of setup)
                        await client.query(statement, values);
                    await client.query('SET LOCAL ROLE north_star_runtime');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [tenant, environment, principal]);
                    return await client.query(sql, params).then(() => 'succeeded', (error) => String(error.message));
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            /** A refusal's message, or 'succeeded'. */
            const refusal = (pending) => pending.then(() => 'succeeded', (error) => String(error.message));
            /** A review read as the manager. */
            const review = async (company, kind, args) => (await asRuntime(manager, 'SELECT platform.fixed_asset_review($1,$2,$3,$4,$5) AS r', [company, pin.release, pin.fence, kind, JSON.stringify(args)]));
            const runIds = async (company) => new Set((await pool.query('SELECT run_id::text AS id FROM platform.fixed_asset_runs WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [tenant, environment, company])).rows.map((r) => r.id));
            /** The run confirmed since `before` (exactly one). */
            const newRun = async (company, before) => {
                const fresh = [...(await runIds(company))].filter((id) => !before.has(id));
                strict_1.default.equal(fresh.length, 1, 'expected one new run');
                return fresh[0];
            };
            const assetIdOf = async (company, number) => (await pool.query('SELECT asset_id::text AS id FROM platform.fixed_asset_numbers WHERE (tenant_id,environment_id,company_id,asset_number)=($1,$2,$3,$4)', [tenant, environment, company, number])).rows[0].id;
            /** Lines of confirmed runs of `company` still to post. */
            const openLines = (company) => count(`SELECT count(*) AS n FROM platform.fixed_asset_run_lines l
               JOIN platform.fixed_assets a USING (tenant_id,environment_id,company_id,asset_id)
               WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND a.disposed_on IS NULL AND a.withdrawn_at IS NULL
                 AND NOT EXISTS (SELECT FROM platform.fixed_asset_depreciations d
                   WHERE (d.tenant_id,d.environment_id,d.company_id,d.asset_id,d.period_index,d.generation)
                       = (l.tenant_id,l.environment_id,l.company_id,l.asset_id,l.period_index,l.generation))`, [tenant, environment, company]);
            const digestOf = async (company, month) => String((await review(company, 'run', { month })).digest);
            /**
             * The company page's own review step of a fixed-asset Task (the
             * composed taskInputReview the page calls), as the manager, with
             * the typed values by argument name: what it binds and shows, by
             * argument name, or its refusal.
             */
            const actions = (0, fixed_assets_js_1.bookkeepingFixedAssetActions)((kind, name) => `${NS}${kind}.${name}`);
            const pageReview = async (step, company, typed) => {
                const action = actions.find((x) => x.actionId === `${NS}action.bookkeeping_fixed_asset_${step}`);
                const inputId = (argument) => `${NS}input.bookkeeping_fixed_asset_${step}_${argument.replace(/[A-Z]/gu, (c) => '_' + c.toLowerCase())}`;
                const result = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.taskInputReview.review(view, action, company, Object.fromEntries(Object.entries(typed).map(([k, v]) => [inputId(k), v]))));
                strict_1.default.ok(result, 'the page has no review for ' + step);
                if (result.kind !== 'reviewed')
                    return { refused: String(result.message) };
                const byArgument = (values) => Object.fromEntries(Object.entries(values).map(([id, v]) => [
                    id
                        .slice(inputId('').length)
                        .replace(/_([a-z])/gu, (_m, c) => c.toUpperCase()),
                    v,
                ]));
                return {
                    bound: byArgument(result.inputs),
                    shown: byArgument(result.shown),
                };
            };
            // Two companies the owner builds through the product.
            const company = async (code, extra) => {
                const id = (0, node_crypto_1.randomUUID)();
                const made = await world.invoke('legal_entity_create', {
                    recordId: id,
                    relations: {},
                    values: {
                        [NS + 'field.legal_entity_name']: `Company ${code}`,
                        [NS + 'field.legal_entity_code']: code,
                        [NS + 'field.legal_entity_is_default']: false,
                        [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                strict_1.default.equal(await task('bookkeeping_books_start_set', id, {
                    date: '2026-01-01',
                    expectedPrior: '',
                }), 'succeeded');
                for (const [code2, kind] of [
                    ['1000', 'cash'],
                    ['1500', 'fixed_asset'],
                    ['1590', 'accumulated_depreciation'],
                    ['6100', 'expense'],
                    ['6900', 'other_expense'],
                    ...extra,
                ])
                    strict_1.default.equal(await task('bookkeeping_account_put', id, {
                        code: code2,
                        kind,
                        label: `Account ${code2}`,
                        active: 'yes',
                        expectedLabel: '',
                        expectedActive: '',
                    }), 'succeeded');
                return id;
            };
            const a = await company('FA-A', []);
            const b = await company('FA-B', [
                ['1595', 'accumulated_depreciation'],
            ]);
            // The purchase: two machines bought for cash on 2026-08-15, one
            // entry with two cost lines (1,000.00 and 1,200.00).
            const accountOf = async (id, code) => (await pool.query('SELECT account_id::text AS id FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)', [tenant, environment, id, code])).rows[0].id;
            /** A cash purchase on 1500 dated 2026-08-15; its entry number. */
            const buy = async (id, amounts) => {
                const client = await pool.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [tenant, environment]);
                    await client.query('BEGIN');
                    const asset = await accountOf(id, '1500');
                    const entry = (await client.query("SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS id", [
                        pin.release,
                        id,
                        JSON.stringify({ civil: '2026-08-15' }),
                        JSON.stringify([
                            ...amounts.map((amount) => ({
                                accountId: asset,
                                side: 'D',
                                amount,
                            })),
                            {
                                accountId: await accountOf(id, '1000'),
                                side: 'C',
                                amount: amounts.reduce((x, y) => x + y, 0),
                            },
                        ]),
                        JSON.stringify({
                            operationReceiptId: (0, node_crypto_1.randomUUID)(),
                            entryOrdinal: 1,
                        }),
                    ])).rows[0].id;
                    await client.query('COMMIT');
                    return (await pool.query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE entry_id=$1', [entry])).rows[0].n;
                }
                finally {
                    client.release();
                }
            };
            const purchase = await buy(a, [100000, 120000]);
            await t.test('no role holds a fixed-asset permission without naming it', async () => {
                // The full role is refused before any permission is named. (The
                // demo manager is not asked: how it is set up is not this
                // test's rule, owner ruling F.)
                strict_1.default.match(await task('bookkeeping_fixed_asset_accounts', a, {
                    accumulatedAccountCode: '1590',
                    expenseAccountCode: '6100',
                    disposalAccountCode: '6900',
                }, { actor: 'buyer' }), /current policy denied operation/u, 'the full role chose fixed asset accounts without the permission');
                // The published-role rule: "all" (the shipped Admin) holds none
                // of the three app permissions and no fixed-asset engine grant;
                // a role naming them holds both.
                const grants = async (selection) => (await pool.query(`SELECT north_star_internal.staff_selected_grants(app.definition,$3::jsonb,false) AS g
                     FROM north_star_internal.staff_verified_app($1,$2) app`, [tenant, environment, JSON.stringify(selection)])).rows[0]?.g ?? null;
                const all = await grants('all');
                strict_1.default.ok(all, 'no verified design to derive roles from');
                const held = new Set(all.map(([permission]) => permission));
                for (const name of ['configure', 'depreciate', 'dispose']) {
                    strict_1.default.ok(!held.has(APP(name)) && !held.has(LEDGER(name)), `an all role received a fixed-asset permission: ${name}`);
                }
                const named = new Set((await grants([APP('depreciate')])).map(([p]) => p));
                strict_1.default.ok(named.has(APP('depreciate')));
                strict_1.default.ok(named.has(LEDGER('depreciate')));
                strict_1.default.ok(!named.has(LEDGER('dispose')));
            });
            // The owner names the three permissions on a role for the manager.
            const role = (0, node_crypto_1.randomUUID)();
            await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, role, 'test-names-fixed-assets']);
            for (const name of ['configure', 'depreciate', 'dispose'])
                for (const grant of [
                    [APP(name), NS + 'entity.legal_entity'],
                    [LEDGER(name), RESOURCE],
                ])
                    await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, role, ...grant]);
            await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES ($1,$2,gen_random_uuid(),$3,$4)', [tenant, environment, manager, role]);
            await t.test('accounts are chosen in the company, never from another company', async () => {
                // Chosen first, so a refusal below never leaves the company
                // without accounts for the subtests after it.
                strict_1.default.equal(await task('bookkeeping_fixed_asset_accounts', a, {
                    accumulatedAccountCode: '1590',
                    expenseAccountCode: '6100',
                    disposalAccountCode: '6900',
                }), 'succeeded');
                // 1595 exists only in company B.
                strict_1.default.match(await task('bookkeeping_fixed_asset_accounts', a, {
                    accumulatedAccountCode: '1595',
                    expenseAccountCode: '6100',
                    disposalAccountCode: '6900',
                }), /fixedAsset\.accountUnknown: 1595/u, "another company's account was chosen");
                // A cost account is not an accumulated-depreciation account.
                strict_1.default.match(await task('bookkeeping_fixed_asset_accounts', a, {
                    accumulatedAccountCode: '1500',
                    expenseAccountCode: '6100',
                    disposalAccountCode: '6900',
                }), /fixedAsset\.accountRefused/u);
                strict_1.default.equal(await audited(op('accounts')), 1);
            });
            await t.test('a posted cost line is put in service, backdated, in its own company only', async () => {
                // Company B has no accounts chosen and no such entry.
                strict_1.default.match(await task('bookkeeping_fixed_asset_register', b, {
                    description: 'Machine',
                    entryNumber: purchase,
                    lineNumber: '1',
                    inService: '2026-09-01',
                    lifeMonths: '12',
                    residual: '100.00',
                }), /fixedAsset\.accountsNotSet/u);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_accounts', b, {
                    accumulatedAccountCode: '1595',
                    expenseAccountCode: '6100',
                    disposalAccountCode: '6900',
                }), 'succeeded');
                strict_1.default.match(await task('bookkeeping_fixed_asset_register', b, {
                    description: 'Machine',
                    entryNumber: purchase,
                    lineNumber: '1',
                    inService: '2026-09-01',
                    lifeMonths: '12',
                    residual: '100.00',
                }), /fixedAsset\.costLineRefused/u, "another company's purchase was put in service");
                const before = await entries(a);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_register', a, {
                    description: 'Machine',
                    entryNumber: purchase,
                    lineNumber: '1',
                    inService: '2026-09-01',
                    lifeMonths: '12',
                    residual: '100.00',
                }), 'succeeded');
                strict_1.default.equal(await entries(a), before, 'registration posted');
                const register = (await review(a, 'register', {}))
                    .register;
                strict_1.default.deepEqual(register.map((r) => [
                    r.assetNumber,
                    r.costShown,
                    r.netShown,
                    r.status,
                ]), [[1, '1000.00', '1000.00', 'in service']]);
            });
            await t.test('a run posts exactly what the review showed, once', async () => {
                const before = await entries(a);
                const september = await digestOf(a, '2026-09');
                const key = (0, node_crypto_1.randomUUID)();
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', a, { month: '2026-09', digest: september }, { idempotencyKey: key }), 'succeeded');
                strict_1.default.equal(await entries(a), before + 1);
                strict_1.default.equal(await balance(a, '6100'), 7500);
                strict_1.default.equal(await balance(a, '1590'), -7500);
                // The same confirmation again posts nothing.
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', a, { month: '2026-09', digest: september }, { idempotencyKey: key }), 'succeeded');
                strict_1.default.equal(await entries(a), before + 1);
                // A second run of the same month posts nothing and keeps no run.
                const runsBefore = await runs(a);
                const again = await task('bookkeeping_fixed_asset_run', a, {
                    month: '2026-09',
                    digest: await digestOf(a, '2026-09'),
                });
                strict_1.default.match(again, /fixedAsset\.nothingDue/u, 'a second run of the same month was confirmed: ' + again);
                strict_1.default.equal(await entries(a), before + 1);
                strict_1.default.equal(await runs(a), runsBefore);
                strict_1.default.equal(await audited(op('run')), 1);
            });
            await t.test('a confirmation made on an older review posts nothing', async () => {
                // October is reviewed with one asset; then a second machine is
                // put in service from October. The old review is refused.
                const seen = await digestOf(a, '2026-10');
                strict_1.default.equal(await task('bookkeeping_fixed_asset_register', a, {
                    description: 'Lathe',
                    entryNumber: purchase,
                    lineNumber: '2',
                    inService: '2026-10-01',
                    lifeMonths: '6',
                    residual: '',
                }), 'succeeded');
                const before = await entries(a);
                const stale = await task('bookkeeping_fixed_asset_run', a, {
                    month: '2026-10',
                    digest: seen,
                });
                strict_1.default.match(stale, /fixedAsset\.reviewChanged/u, 'a run posted assets the person did not review: ' + stale);
                strict_1.default.equal(await entries(a), before);
                const plan = await review(a, 'run', { month: '2026-10' });
                strict_1.default.deepEqual(plan.rows.map((r) => [
                    r.assetNumber,
                    r.status,
                    r.shown,
                ]), [
                    [1, 'due', '75.00'],
                    [2, 'due', '200.00'],
                ]);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', a, {
                    month: '2026-10',
                    digest: String(plan.digest),
                }), 'succeeded');
                strict_1.default.equal(await entries(a), before + 2);
            });
            await t.test('the company page reviews every asset and amount before posting November', async () => {
                const cookie = 'northstar-demo-actor=manager';
                const page = `${app.baseUrl}/?${new URLSearchParams({
                    surface: NS + 'surface.legal_entity_detail',
                    record: a,
                }).toString()}`;
                const visit = async (form) => {
                    const response = await fetch(page, {
                        redirect: 'manual',
                        headers: {
                            cookie,
                            ...(form && {
                                'content-type': 'application/x-www-form-urlencoded',
                            }),
                        },
                        ...(form && { method: 'POST', body: form.toString() }),
                    });
                    return { status: response.status, html: await response.text() };
                };
                const formWith = (html, marker) => {
                    const forms = [
                        ...html.matchAll(/<form\b[^>]*>.*?<\/form>/gsu),
                    ].filter((m) => m[0].includes(marker));
                    strict_1.default.equal(forms.length, 1, 'expected one form with ' + marker);
                    return forms[0][0];
                };
                const decoded = (v) => v
                    .replaceAll('&quot;', '"')
                    .replaceAll('&#39;', "'")
                    .replaceAll('&lt;', '<')
                    .replaceAll('&gt;', '>')
                    .replaceAll('&amp;', '&');
                const fieldsOf = (form) => {
                    const fields = new URLSearchParams();
                    for (const input of form.matchAll(/<input\b[^>]*>/gu)) {
                        const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
                        if (name === undefined)
                            continue;
                        fields.set(decoded(name), decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''));
                    }
                    return fields;
                };
                const opened = await visit();
                strict_1.default.equal(opened.status, 200, 'the company page did not load');
                const action = NS + 'action.bookkeeping_fixed_asset_run';
                const taskPage = await visit(fieldsOf(formWith(opened.html, `name="compositionAction" value="${action}"`)));
                strict_1.default.equal(taskPage.status, 200, 'the run Task did not open');
                const typed = fieldsOf(formWith(taskPage.html, 'name="taskToken"'));
                typed.set(NS + 'input.bookkeeping_fixed_asset_run_month', '2026-11');
                typed.set('taskStage', 'prepare');
                const reviewed = await visit(typed);
                strict_1.default.equal(reviewed.status, 200, reviewed.html.slice(0, 400));
                const text = decoded(reviewed.html);
                strict_1.default.ok(text.includes('Depreciation for 2026-11: #1 Machine: 75.00 CAD posts (debit 6100, credit 1590); #2 Lathe: 200.00 CAD posts (debit 6100, credit 1590)'), 'the review did not show every asset and amount');
                strict_1.default.ok(text.includes('Register: #1 Machine'));
                const before = await entries(a);
                const fields = fieldsOf(formWith(reviewed.html, 'name="preparedId"'));
                fields.set('taskStage', 'confirm');
                const confirmed = await visit(fields);
                strict_1.default.equal(confirmed.status, 200, confirmed.html.slice(0, 400));
                strict_1.default.equal(await entries(a), before + 2, 'the page run did not post both');
            });
            await t.test('a month is corrected by its exact reversal and posted again', async () => {
                const before = await entries(a);
                const reverse = async () => task('bookkeeping_fixed_asset_run', a, {
                    month: '2026-11',
                    digest: await digestOf(a, '2026-11'),
                    reverseAssetNumber: '1',
                });
                strict_1.default.equal(await reverse(), 'succeeded');
                strict_1.default.equal(await entries(a), before + 1);
                strict_1.default.equal(await balance(a, '6100'), 7500 * 2 + 20000 * 2);
                // Posted again by a confirmation with its own key.
                const key = (0, node_crypto_1.randomUUID)();
                const revision = await revisionOf(a);
                const runsBefore = await runIds(a);
                const repost = {
                    month: '2026-11',
                    digest: await digestOf(a, '2026-11'),
                };
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', a, repost, {
                    idempotencyKey: key,
                    revision,
                }), 'succeeded');
                const run = await newRun(a, runsBefore);
                strict_1.default.equal(await entries(a), before + 2);
                // Reversed again; then that confirmation is replayed (an API
                // retry, a page retry). It posts nothing: its line was spent.
                strict_1.default.equal(await reverse(), 'succeeded');
                strict_1.default.equal(await entries(a), before + 3);
                const replayed = await task('bookkeeping_fixed_asset_run', a, repost, { idempotencyKey: key, revision });
                strict_1.default.equal(await entries(a), before + 3, 'a replayed confirmation re-posted a reversed month');
                // Its line, posted straight through the run (rolled back),
                // refuses: the line names generation 2, which was reversed.
                const direct = await probe(manager, 'SELECT platform.fixed_asset_run_post($1,$2,$3)', [a, run, await assetIdOf(a, 1)]);
                strict_1.default.equal(await balance(a, '6100'), 7500 * 2 + 20000 * 2);
                // A new review and confirmation posts it again.
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', a, {
                    month: '2026-11',
                    digest: await digestOf(a, '2026-11'),
                }), 'succeeded');
                strict_1.default.equal(await entries(a), before + 4);
                strict_1.default.equal(await balance(a, '6100'), 7500 * 3 + 20000 * 2);
                // Checked last, so a red here leaves the books as they would be.
                strict_1.default.equal(replayed, 'succeeded', 'a replay after a reversal was not quiet: ' + replayed);
                strict_1.default.match(direct, /fixedAsset\.reviewChanged/u, 'a spent run line re-posted a reversed month: ' + direct);
            });
            await t.test('a disposal posts the loss the review showed and the ledger ties to the cent', async () => {
                const seen = await review(a, 'dispose', {
                    assetNumber: '1',
                    date: '2026-12-05',
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                });
                strict_1.default.equal(seen.gain, '-75.00');
                strict_1.default.equal(seen.proceedsCode, '1000');
                // The review applies the engine's order rules: a disposal in
                // October, with October and November posted, is named.
                strict_1.default.match(await refusal(review(a, 'dispose', {
                    assetNumber: '1',
                    date: '2026-10-05',
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                })), /fixedAsset\.laterPeriodPosted/u);
                strict_1.default.match(await task('bookkeeping_fixed_asset_dispose', a, {
                    assetNumber: '1',
                    date: '2026-12-05',
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                    expectedGain: '-70.00',
                }), /fixedAsset\.previewChanged/u, 'a disposal posted a gain or loss other than the review showed');
                // Another company's asset number is not this company's asset.
                strict_1.default.match(await task('bookkeeping_fixed_asset_dispose', b, {
                    assetNumber: '1',
                    date: '2026-12-05',
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                    expectedGain: '-75.00',
                }), /fixedAsset\.assetUnknown: 1/u, "another company's asset was disposed of");
                strict_1.default.equal(await task('bookkeeping_fixed_asset_dispose', a, {
                    assetNumber: '1',
                    date: '2026-12-05',
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                    expectedGain: '-75.00',
                }), 'succeeded');
                // Cost 2,200.00 less the machine; the lathe's two months stay
                // accumulated; three machine months, one reversal and its
                // re-post, two lathe months; a 75.00 loss; 700.00 received.
                strict_1.default.equal(await balance(a, '1500'), 120000);
                strict_1.default.equal(await balance(a, '1590'), -40000);
                strict_1.default.equal(await balance(a, '6100'), 62500);
                strict_1.default.equal(await balance(a, '6900'), 7500);
                strict_1.default.equal(await balance(a, '1000'), -150000);
                strict_1.default.equal(await count(`SELECT coalesce(sum(CASE side WHEN 'D' THEN amount ELSE -amount END),0) AS n FROM platform.ledger_lines
                   WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, [tenant, environment, a]), 0);
                const register = (await review(a, 'register', {}))
                    .register;
                strict_1.default.deepEqual(register.map((r) => [
                    r.assetNumber,
                    r.accumulatedShown,
                    r.netShown,
                    r.status,
                ]), [
                    [1, '225.00', '0.00', 'disposed'],
                    [2, '400.00', '800.00', 'in service'],
                ]);
                strict_1.default.equal(await audited(op('dispose')), 1);
                strict_1.default.equal(await audited(op('register')), 2);
                strict_1.default.equal(await audited(op('accounts')), 2);
                // Nothing reached company B's books.
                strict_1.default.equal(await entries(b), 0);
            });
            await t.test('a closed month refuses; nothing is posted into another month', async () => {
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, `UPDATE platform.ledger_companies SET closed_through='2026-11-30'
                 WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, [tenant, environment, a]);
                const before = await entries(a);
                strict_1.default.match(await task('bookkeeping_fixed_asset_run', a, {
                    month: '2026-11',
                    digest: await digestOf(a, '2026-11'),
                    reverseAssetNumber: '2',
                }), /ledger\.closedBooks/u);
                strict_1.default.equal(await entries(a), before);
            });
            // Company B: its own purchase of three machines, and a second
            // expense account so its assets can differ in where they post.
            const putAccount = (code, active, prior) => task('bookkeeping_account_put', b, {
                code,
                kind: 'expense',
                label: `Account ${code}`,
                active,
                expectedLabel: prior === '' ? '' : `Account ${code}`,
                expectedActive: prior,
            });
            strict_1.default.equal(await putAccount('6150', 'yes', ''), 'succeeded');
            const bought = await buy(b, [60000, 120000, 30000]);
            const putInService = (line, extra = {}) => task('bookkeeping_fixed_asset_register', b, {
                description: `Machine ${line}`,
                entryNumber: bought,
                lineNumber: line,
                inService: '2026-09-01',
                lifeMonths: '12',
                residual: '',
                ...extra,
            });
            /** Close company B's books through `date` on its company page. */
            const close = (date, expectedPrior = '') => task('bookkeeping_books_close', b, {
                date,
                expectedPrior,
                span: 'period',
                acknowledged: '',
            });
            await t.test('an asset put in service by mistake is withdrawn, keeping its history', async () => {
                // Three months of life typed instead of twelve.
                strict_1.default.equal(await putInService('1', { lifeMonths: '3' }), 'succeeded');
                strict_1.default.match(await putInService('1'), /fixedAsset\.costLineRegistered/u);
                // A withdrawal names only the asset.
                strict_1.default.match(await task('bookkeeping_fixed_asset_register', b, {
                    description: 'Machine 1',
                    withdrawAssetNumber: '1',
                }), /fixedAsset\.invalidTerms/u);
                const seen = await review(b, 'withdraw', { assetNumber: '1' });
                strict_1.default.equal(seen.cost, '600.00');
                const before = await entries(b);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_register', b, {
                    withdrawAssetNumber: '1',
                }), 'succeeded');
                strict_1.default.equal(await entries(b), before, 'a withdrawal posted');
                strict_1.default.match(await task('bookkeeping_fixed_asset_register', b, {
                    withdrawAssetNumber: '1',
                }), /fixedAsset\.withdrawn/u);
                // The engine never depreciates it, even when asked directly
                // (a probe, rolled back).
                const direct = await probe(manager, 'SELECT platform.fixed_asset_depreciate($1,$2,$3,$4)', [b, await assetIdOf(b, 1), '2026-09', 20000]);
                strict_1.default.equal(await entries(b), before);
                // Its line goes in service again, correctly, as number 2.
                strict_1.default.equal(await putInService('1'), 'succeeded');
                const register = (await review(b, 'register', {}))
                    .register;
                strict_1.default.deepEqual(register.map((r) => [r.assetNumber, r.costShown, r.status]), [
                    [1, '600.00', 'withdrawn'],
                    [2, '600.00', 'in service'],
                ]);
                // A withdrawn asset has no net value on the books.
                strict_1.default.deepEqual(register.map((r) => [r.assetNumber, r.netShown]), [
                    [1, '0.00'],
                    [2, '600.00'],
                ], 'a withdrawn asset shows a net value');
                // The engine never disposes of it either, even when asked
                // directly (a probe, rolled back): the asset row's guard.
                const scrapped = await probe(manager, 'SELECT platform.fixed_asset_dispose($1,$2,$3)', [
                    b,
                    await assetIdOf(b, 1),
                    JSON.stringify({
                        date: '2026-09-05',
                        proceeds: '0',
                        proceedsAccountId: null,
                        expectedGain: '-60000',
                    }),
                ]);
                const plan = await review(b, 'run', { month: '2026-09' });
                strict_1.default.deepEqual(plan.rows.map((r) => r.assetNumber), [2], 'a withdrawn asset is in the run');
                // Three more audit rows: the mistake, its withdrawal, the fix.
                strict_1.default.equal(await audited(op('register')), 2 + 3);
                strict_1.default.match(direct, /fixedAsset\.withdrawn/u, 'a withdrawn asset was depreciated: ' + direct);
                strict_1.default.match(scrapped, /fixedAsset\.withdrawn/u, 'a withdrawn asset was disposed of: ' + scrapped);
                // An asset with depreciation posted (company A's lathe, two
                // months) is not taken back. Last: nothing after reads A.
                const lathe = await task('bookkeeping_fixed_asset_register', a, {
                    withdrawAssetNumber: '2',
                });
                strict_1.default.match(lathe, /fixedAsset\.depreciationLive/u, 'an asset with depreciation posted was withdrawn: ' + lathe);
            });
            await t.test('a refused run line is named, nobody else posts it, Close waits and a replay finishes it', async () => {
                // Asset 3 posts to 6150, which is then made inactive: the run
                // confirms (the review does not read accounts) and that line is
                // refused by the engine; the other line posts.
                strict_1.default.equal(await task('bookkeeping_fixed_asset_accounts', b, {
                    accumulatedAccountCode: '1595',
                    expenseAccountCode: '6150',
                    disposalAccountCode: '6900',
                }), 'succeeded');
                strict_1.default.equal(await putInService('2'), 'succeeded');
                strict_1.default.equal(await putAccount('6150', 'no', 'yes'), 'succeeded');
                const before = await entries(b);
                const auditedBefore = await audited(op('run'));
                const key = (0, node_crypto_1.randomUUID)();
                const revision = await revisionOf(b);
                const confirm = {
                    month: '2026-09',
                    digest: await digestOf(b, '2026-09'),
                };
                const runsBefore = await runIds(b);
                const first = await task('bookkeeping_fixed_asset_run', b, confirm, {
                    idempotencyKey: key,
                    revision,
                });
                strict_1.default.match(first, /fixedAsset\.runIncomplete: 1 of 2 not posted \(fixedAsset\.accountRefused/u);
                const run = await newRun(b, runsBefore);
                strict_1.default.equal(await entries(b), before + 1);
                strict_1.default.equal(await balance(b, '6100'), 5000);
                strict_1.default.equal(await balance(b, '6150'), 0);
                strict_1.default.equal(await openLines(b), 1);
                // The run review shows the unfinished run and how to finish it.
                const plan = await review(b, 'run', { month: '2026-09' });
                strict_1.default.deepEqual(plan.unfinished.map((u) => [
                    u.runId,
                    u.count,
                    u.byViewer,
                    u.assetNumbers,
                ]), [[run, 1, true, [3]]]);
                // Closing September refuses and names the run: the books'
                // closed-through date moved directly, rolled back (the Close
                // Task's own refusal is the stopped-process subtest's).
                const closing = await (async () => {
                    const client = await pool.connect();
                    try {
                        await client.query('BEGIN');
                        return await client
                            .query("UPDATE platform.ledger_companies SET closed_through='2026-09-30' WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)", [tenant, environment, b])
                            .then(() => 'succeeded', (error) => String(error.message));
                    }
                    finally {
                        await client.query('ROLLBACK');
                        client.release();
                    }
                })();
                // Another person holding the permission cannot post or read it.
                const other = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, other, 'test-names-depreciate']);
                for (const grant of [
                    [APP('depreciate'), NS + 'entity.legal_entity'],
                    [LEDGER('depreciate'), RESOURCE],
                ])
                    await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, other, ...grant]);
                await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES ($1,$2,gen_random_uuid(),$3,$4)', [tenant, environment, buyer, other]);
                strict_1.default.equal(await putAccount('6150', 'yes', 'no'), 'succeeded');
                const third = await assetIdOf(b, 3);
                const stolen = await probe(buyer, 'SELECT platform.fixed_asset_run_post($1,$2,$3)', [b, run, third]);
                strict_1.default.equal(await entries(b), before + 1);
                strict_1.default.match(await refusal(asRuntime(buyer, 'SELECT platform.fixed_asset_run_pending($1,$2) AS r', [b, run])), /fixedAsset\.runUnavailable/u);
                // The replay of the same confirmation posts the rest, once.
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', b, confirm, {
                    idempotencyKey: key,
                    revision,
                }), 'succeeded');
                strict_1.default.equal(await entries(b), before + 2);
                strict_1.default.equal(await balance(b, '6150'), 10000);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', b, confirm, {
                    idempotencyKey: key,
                    revision,
                }), 'succeeded');
                strict_1.default.equal(await entries(b), before + 2);
                strict_1.default.equal(await openLines(b), 0);
                // One confirmation, one audit row, however many replays.
                strict_1.default.equal(await audited(op('run')), auditedBefore + 1);
                strict_1.default.equal(await close('2026-09-30'), 'succeeded');
                // Checked last, so a red here leaves the books as they would be.
                strict_1.default.match(closing, new RegExp(`ledger\\.closeDepreciationUnfinished: the depreciation run ${run} of 2026-09`, 'u'), 'September could be closed with a run not posted: ' + closing);
                strict_1.default.match(stolen, /fixedAsset\.runUnavailable/u, 'another person posted the run: ' + stolen);
            });
            await t.test('an in-service month that is closed is refused, naming the first open month', async () => {
                strict_1.default.match(await putInService('3', { inService: '2026-09-20' }), /fixedAsset\.inServiceClosed: 2026-10/u, 'an asset was put in service in a closed month');
                const seen = await refusal(review(b, 'put', {
                    entryNumber: bought,
                    lineNumber: '3',
                    inService: '2026-09-20',
                }));
                strict_1.default.match(seen, /fixedAsset\.inServiceClosed: 2026-10/u);
                // The first open month itself is taken (reviewed only).
                strict_1.default.equal((await review(b, 'put', {
                    entryNumber: bought,
                    lineNumber: '3',
                    inService: '2026-10-01',
                })).cost, '300.00');
                strict_1.default.equal((await review(b, 'register', {})).register
                    .length, 3);
            });
            await t.test('an unexpected error on one run line is recorded and the other lines still post', async () => {
                // A fault on the first line (in posting order) of October.
                const [first, second] = [
                    await assetIdOf(b, 2),
                    await assetIdOf(b, 3),
                ].sort();
                await pool.query(`CREATE FUNCTION public.fixed_asset_test_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                   IF NEW.asset_id = '${first}'::uuid THEN RAISE EXCEPTION 'connection lost (injected)'; END IF;
                   RETURN NEW; END $$`);
                await pool.query('CREATE TRIGGER fixed_asset_test_fault BEFORE INSERT ON platform.fixed_asset_depreciations FOR EACH ROW EXECUTE FUNCTION public.fixed_asset_test_fault()');
                const before = await entries(b);
                const key = (0, node_crypto_1.randomUUID)();
                const revision = await revisionOf(b);
                const confirm = {
                    month: '2026-10',
                    digest: await digestOf(b, '2026-10'),
                };
                let outcome;
                try {
                    outcome = await task('bookkeeping_fixed_asset_run', b, confirm, {
                        idempotencyKey: key,
                        revision,
                    });
                }
                finally {
                    await pool.query('DROP TRIGGER fixed_asset_test_fault ON platform.fixed_asset_depreciations');
                    await pool.query('DROP FUNCTION public.fixed_asset_test_fault()');
                }
                // The gateway's own fault path (the fault's text is not shown
                // to the person); the line itself stays recorded as not posted
                // on the run, which the review shows below.
                strict_1.default.match(outcome, /semantic operation execution failed/u);
                strict_1.default.equal(await count(`SELECT count(*) AS n FROM platform.fixed_asset_depreciations
                   WHERE (tenant_id,environment_id,company_id,asset_id,period_index)=($1,$2,$3,$4,2) AND reversed_at IS NULL`, [tenant, environment, b, second]), 1, 'the line after the failing one was not posted');
                strict_1.default.equal(await entries(b), before + 1);
                strict_1.default.equal(await openLines(b), 1);
                const plan = await review(b, 'run', { month: '2026-10' });
                strict_1.default.equal(plan.unfinished[0].count, 1);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', b, confirm, {
                    idempotencyKey: key,
                    revision,
                }), 'succeeded');
                strict_1.default.equal(await entries(b), before + 2);
                strict_1.default.equal(await openLines(b), 0);
            });
            await t.test('the engine refuses a run line at any amount but the schedule', async () => {
                // A confirmation step that wrote a wrong amount for November:
                // the engine refuses it at posting and nothing posts (the run
                // and its line are written and the post tried in one rolled
                // back transaction).
                const plan = await review(b, 'run', { month: '2026-11' });
                const row = plan.rows.find((r) => r.assetNumber === 2);
                strict_1.default.equal(row.status, 'due');
                const doctored = (0, node_crypto_1.randomUUID)();
                const before = await entries(b);
                const posted = await probe(manager, 'SELECT platform.fixed_asset_run_post($1,$2,$3)', [b, doctored, row.assetId], [
                    [
                        `INSERT INTO platform.fixed_asset_runs(tenant_id,environment_id,company_id,run_id,month,confirmed_digest,principal_id,invocation_id,confirmed_at,release_id,fence)
                     VALUES ($1,$2,$3,$4,'2026-11',$5,$6,gen_random_uuid(),clock_timestamp(),$7,$8)`,
                        [
                            tenant,
                            environment,
                            b,
                            doctored,
                            plan.digest,
                            manager,
                            pin.release,
                            pin.fence,
                        ],
                    ],
                    [
                        `INSERT INTO platform.fixed_asset_run_lines(tenant_id,environment_id,company_id,run_id,asset_id,period_index,generation,amount)
                     VALUES ($1,$2,$3,$4,$5,$6,1,$7)`,
                        [
                            tenant,
                            environment,
                            b,
                            doctored,
                            row.assetId,
                            row.periodIndex,
                            Number(row.amount) + 1,
                        ],
                    ],
                ]);
                strict_1.default.match(posted, /fixedAsset\.previewChanged/u, 'a run line posted an amount the schedule does not hold: ' +
                    posted);
                strict_1.default.equal(await entries(b), before);
            });
            await t.test('a run a stopped process left unposted is shown, stops Close and is finished by a new run', async () => {
                // What a process that stops right after the confirmation
                // commits leaves behind: the run and its lines, nothing posted.
                const plan = await review(b, 'run', { month: '2026-11' });
                const due = plan.rows.filter((r) => r.status === 'due');
                strict_1.default.equal(due.length, 2);
                const stopped = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.fixed_asset_runs(tenant_id,environment_id,company_id,run_id,month,confirmed_digest,principal_id,invocation_id,confirmed_at,release_id,fence)
                 VALUES ($1,$2,$3,$4,'2026-11',$5,$6,gen_random_uuid(),clock_timestamp(),$7,$8)`, [
                    tenant,
                    environment,
                    b,
                    stopped,
                    plan.digest,
                    manager,
                    pin.release,
                    pin.fence,
                ]);
                for (const row of due)
                    await pool.query(`INSERT INTO platform.fixed_asset_run_lines(tenant_id,environment_id,company_id,run_id,asset_id,period_index,generation,amount)
                   VALUES ($1,$2,$3,$4,$5,$6,1,$7)`, [
                        tenant,
                        environment,
                        b,
                        stopped,
                        row.assetId,
                        row.periodIndex,
                        row.amount,
                    ]);
                const shown = await review(b, 'run', { month: '2026-11' });
                strict_1.default.deepEqual(shown.unfinished.map((u) => [
                    u.runId,
                    u.count,
                ]), [[stopped, 2]]);
                const closing = await close('2026-11-30', '2026-09-30');
                strict_1.default.match(closing, new RegExp(`ledger\\.closeDepreciationUnfinished: the depreciation run ${stopped} of 2026-11`, 'u'), 'November closed with a run not posted: ' + closing);
                const before = await entries(b);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', b, {
                    month: '2026-11',
                    digest: String(shown.digest),
                }), 'succeeded');
                strict_1.default.equal(await entries(b), before + 2);
                strict_1.default.equal(await openLines(b), 0);
                strict_1.default.equal(await close('2026-11-30', '2026-09-30'), 'succeeded');
            });
            await t.test('an asset scrapped with no sale proceeds: the review shows the loss, the confirmation posts it', async () => {
                // Company B's machine #2 (600.00, three months posted to 1595)
                // thrown away on 2026-12-05: proceeds and account left empty.
                const typed = {
                    assetNumber: '2',
                    date: '2026-12-05',
                    proceeds: '',
                    proceedsAccountCode: '',
                };
                const seen = await pageReview('dispose', b, typed);
                strict_1.default.ok(!('refused' in seen), 'an asset could not be scrapped without proceeds: ' +
                    JSON.stringify(seen));
                strict_1.default.equal(seen.bound.expectedGain, '-450.00');
                strict_1.default.match(seen.shown.expectedGain, /proceeds 0\.00 CAD: loss 450\.00 to account 6900/u);
                strict_1.default.doesNotMatch(seen.shown.expectedGain, / into /u);
                const read = await review(b, 'dispose', {
                    assetNumber: '2',
                    date: '2026-12-05',
                });
                strict_1.default.equal(read.proceedsCode, null);
                strict_1.default.equal(read.gain, '-450.00');
                const before = {
                    entries: await entries(b),
                    cost: await balance(b, '1500'),
                    accumulated: await balance(b, '1595'),
                    loss: await balance(b, '6900'),
                    cash: await balance(b, '1000'),
                };
                strict_1.default.equal(await task('bookkeeping_fixed_asset_dispose', b, {
                    ...typed,
                    expectedGain: seen.bound.expectedGain,
                }), 'succeeded');
                strict_1.default.equal(await entries(b), before.entries + 1);
                strict_1.default.equal(await balance(b, '1500'), before.cost - 60000);
                strict_1.default.equal(await balance(b, '1595'), before.accumulated + 15000);
                strict_1.default.equal(await balance(b, '6900'), before.loss + 45000);
                strict_1.default.equal(await balance(b, '1000'), before.cash);
                strict_1.default.equal(await count(`SELECT coalesce(sum(CASE side WHEN 'D' THEN amount ELSE -amount END),0) AS n FROM platform.ledger_lines
                   WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, [tenant, environment, b]), 0);
                const register = (await review(b, 'register', {}))
                    .register;
                strict_1.default.deepEqual(register
                    .filter((r) => r.assetNumber === 2)
                    .map((r) => [r.accumulatedShown, r.netShown, r.status]), [['150.00', '0.00', 'disposed']]);
            });
            // Company C: a third company, for every optional input of the four
            // Tasks and a run confirmation racing a Close.
            const c3 = await company('FA-C', []);
            const bought3 = await buy(c3, [120000, 60000]);
            strict_1.default.equal(await task('bookkeeping_fixed_asset_accounts', c3, {
                accumulatedAccountCode: '1590',
                expenseAccountCode: '6100',
                disposalAccountCode: '6900',
            }), 'succeeded');
            await t.test('every optional input of the four Tasks, with and without a value', async () => {
                // Set fixed asset accounts: its three inputs are all required.
                const put = {
                    description: 'Press',
                    entryNumber: bought3,
                    lineNumber: '1',
                    inService: '2026-08-15',
                    lifeMonths: '12',
                    residual: '',
                    withdrawAssetNumber: '',
                };
                // Put asset in service: every input is optional on the page.
                const withoutResidual = await pageReview('register', c3, put);
                strict_1.default.match(withoutResidual.shown?.entryNumber ?? '', /debit 1200\.00 CAD; residual 0\.00$/u, JSON.stringify(withoutResidual));
                const withResidual = await pageReview('register', c3, {
                    ...put,
                    residual: '100.00',
                });
                strict_1.default.match(withResidual.shown?.entryNumber ?? '', /residual 100\.00$/u);
                const terms = /Fill in the description/u;
                for (const missing of ['description', 'lifeMonths', 'inService'])
                    strict_1.default.match((await pageReview('register', c3, { ...put, [missing]: '' }))
                        .refused ?? '', terms, 'putting in service reviewed without ' + missing);
                for (const missing of ['entryNumber', 'lineNumber'])
                    strict_1.default.match((await pageReview('register', c3, { ...put, [missing]: '' }))
                        .refused ?? '', /No such line/u, 'putting in service reviewed without ' + missing);
                // The confirmation refuses what the review refuses.
                strict_1.default.match(await task('bookkeeping_fixed_asset_register', c3, {
                    ...put,
                    lifeMonths: '',
                }), /fixedAsset\.invalidTerms/u);
                // Residual absent (null) and present.
                strict_1.default.equal(await task('bookkeeping_fixed_asset_register', c3, {
                    ...put,
                    residual: null,
                    withdrawAssetNumber: null,
                }), 'succeeded');
                strict_1.default.equal(await task('bookkeeping_fixed_asset_register', c3, {
                    ...put,
                    description: 'Drill',
                    lineNumber: '2',
                    lifeMonths: '6',
                    residual: '100.00',
                }), 'succeeded');
                // The withdrawal: the asset number alone, never with the rest.
                strict_1.default.match((await pageReview('register', c3, {
                    ...put,
                    withdrawAssetNumber: '2',
                })).refused ?? '', terms, 'a withdrawal reviewed with the other inputs filled');
                const withdraw = await pageReview('register', c3, {
                    withdrawAssetNumber: '2',
                });
                strict_1.default.match(withdraw.shown?.withdrawAssetNumber ?? '', /^Takes back asset #2 Drill \(cost 600\.00 CAD/u);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_register', c3, {
                    description: '',
                    entryNumber: '',
                    lineNumber: '',
                    inService: '',
                    lifeMonths: '',
                    residual: '',
                    withdrawAssetNumber: '2',
                }), 'succeeded');
                // Depreciate fixed assets: the review code empty, typed as
                // shown, typed otherwise; the asset number empty and filled.
                const run = await pageReview('run', c3, { month: '2026-08' });
                const digest = run.bound?.digest ?? '';
                strict_1.default.equal(digest, await digestOf(c3, '2026-08'));
                strict_1.default.match(run.shown?.digest ?? '', /#1 Press: 100\.00 CAD posts \(debit 6100, credit 1590\)/u);
                strict_1.default.ok(!(await pageReview('run', c3, {
                    month: '2026-08',
                    digest,
                })).refused);
                strict_1.default.match((await pageReview('run', c3, {
                    month: '2026-08',
                    digest: '0'.repeat(64),
                })).refused ?? '', /Something changed since you reviewed this run/u);
                const before = await entries(c3);
                strict_1.default.match(await task('bookkeeping_fixed_asset_run', c3, {
                    month: '2026-08',
                    digest: null,
                    reverseAssetNumber: null,
                }), /fixedAsset\.reviewChanged/u);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', c3, {
                    month: '2026-08',
                    digest,
                    reverseAssetNumber: '',
                }), 'succeeded');
                strict_1.default.equal(await entries(c3), before + 1);
                strict_1.default.match((await pageReview('run', c3, { month: '2026-08' })).refused ??
                    '', /^Nothing is due for 2026-08/u);
                const undo = await pageReview('run', c3, {
                    month: '2026-08',
                    reverseAssetNumber: '1',
                });
                strict_1.default.match(undo.shown?.reverseAssetNumber ?? '', /reverses asset #1 month 1 on 2026-08-31: debit 1590 100\.00, credit 6100 100\.00 CAD/u);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', c3, {
                    month: '2026-08',
                    digest: undo.bound.digest,
                    reverseAssetNumber: '1',
                }), 'succeeded');
                strict_1.default.equal(await balance(c3, '6100'), 0);
                strict_1.default.equal(await task('bookkeeping_fixed_asset_run', c3, {
                    month: '2026-08',
                    digest: await digestOf(c3, '2026-08'),
                }), 'succeeded');
                strict_1.default.equal(await balance(c3, '6100'), 10000);
                // Dispose of asset (reviews only: September stays due for the
                // next subtest): proceeds and account each empty and filled,
                // the gain or loss empty, typed as shown and typed otherwise.
                const sale = { assetNumber: '1', date: '2026-09-05' };
                for (const proceeds of ['', '0.00']) {
                    const scrap = await pageReview('dispose', c3, {
                        ...sale,
                        proceeds,
                        proceedsAccountCode: '',
                    });
                    strict_1.default.equal(scrap.bound?.expectedGain, '-1100.00', 'a scrap with proceeds "' +
                        proceeds +
                        '" was not reviewed: ' +
                        JSON.stringify(scrap));
                }
                const sold = await pageReview('dispose', c3, {
                    ...sale,
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                });
                strict_1.default.equal(sold.bound?.expectedGain, '-400.00');
                strict_1.default.match(sold.shown?.expectedGain ?? '', /proceeds 700\.00 CAD into 1000 · Account 1000: loss 400\.00/u);
                for (const [proceeds, account] of [
                    ['700.00', ''],
                    ['', '1000'],
                    ['0.00', '1000'],
                ])
                    strict_1.default.match((await pageReview('dispose', c3, {
                        ...sale,
                        proceeds,
                        proceedsAccountCode: account,
                    })).refused ?? '', /Type the account the proceeds were received into/u, `proceeds "${proceeds}" with account "${account}"`);
                strict_1.default.equal((await pageReview('dispose', c3, {
                    ...sale,
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                    expectedGain: '-400.00',
                })).bound?.expectedGain, '-400.00');
                strict_1.default.match((await pageReview('dispose', c3, {
                    ...sale,
                    proceeds: '700.00',
                    proceedsAccountCode: '1000',
                    expectedGain: '-399.00',
                })).refused ?? '', /The gain or loss is -400\.00, not -399\.00/u);
                const kept = await entries(c3);
                strict_1.default.match(await task('bookkeeping_fixed_asset_dispose', c3, {
                    ...sale,
                    proceeds: null,
                    proceedsAccountCode: null,
                    expectedGain: null,
                }), /fixedAsset\.invalidDisposal/u);
                strict_1.default.equal(await entries(c3), kept);
                const register = (await review(c3, 'register', {}))
                    .register;
                strict_1.default.deepEqual(register.map((r) => [r.assetNumber, r.netShown, r.status]), [
                    [1, '1100.00', 'in service'],
                    [2, '0.00', 'withdrawn'],
                ], 'the register shows a withdrawn asset with a net value');
            });
            await t.test('a run confirmation and a Close of its month never cross (two sessions)', async () => {
                const digest = await digestOf(c3, '2026-09');
                const before = {
                    runs: await runs(c3),
                    entries: await entries(c3),
                };
                // Session 1, a Close of September in progress: it holds the
                // company's books row as Close does (FOR UPDATE) and has moved
                // closed-through, not yet committed. (The audited Close event
                // is skipped: the row lock is what this subtest is about.)
                const closing = await pool.connect();
                let outcome;
                try {
                    await closing.query('BEGIN');
                    const pid = (await closing.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
                    await closing.query('SELECT FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) FOR UPDATE', [tenant, environment, c3]);
                    await closing.query('SET LOCAL session_replication_role = replica');
                    await closing.query("UPDATE platform.ledger_companies SET closed_through='2026-09-30' WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)", [tenant, environment, c3]);
                    // Session 2, the run confirmation of September.
                    const pending = task('bookkeeping_fixed_asset_run', c3, {
                        month: '2026-09',
                        digest,
                    });
                    let waited = false;
                    for (let i = 0; i < 100 && !waited; i += 1) {
                        waited =
                            (await count("SELECT count(*) AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND pid <> $1 AND datname = current_database()", [pid])) > 0;
                        if (!waited)
                            await new Promise((resolve) => setTimeout(resolve, 100));
                    }
                    strict_1.default.ok(waited, 'the run confirmation did not wait');
                    await closing.query('COMMIT');
                    outcome = await pending;
                }
                finally {
                    await closing.query('ROLLBACK').catch(() => undefined);
                    closing.release();
                }
                strict_1.default.equal(await runs(c3), before.runs, 'a run was confirmed into a month a Close was closing: ' +
                    outcome);
                strict_1.default.match(outcome, /ledger\.closedBooks/u);
                strict_1.default.equal(await entries(c3), before.entries);
                strict_1.default.equal(await openLines(c3), 0);
            });
        }
        finally {
            await runtime.end();
            await app.close();
        }
    });
});
