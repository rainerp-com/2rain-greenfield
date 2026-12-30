"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-156 (estimate 7 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const fixed_asset_depreciation_js_1 = require("../../packages/canonical-model/src/fixed-asset-depreciation.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const fixed_asset_service_js_1 = require("../../packages/postgres-provider/src/fixed-asset-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
// FIXED-ASSETS-1. One tenant and environment, two companies. Cost lines are
// posted through the journal writer as the owner (a cash purchase); every
// fixed-asset call runs as north_star_runtime with a principal whose published
// role grants exactly the permissions under test.
const role = (name) => `northstar.ledger:role.${name}`;
const RESOURCE = 'northstar.ledger:capability.fixed_assets';
const permission = (name) => `northstar.ledger:permission.${name}`;
const ENTITY = 'example.office:entity.equipment';
(0, node_test_1.default)('fixed assets and depreciation', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('fixed-assets', async ({ pool, connection }) => {
        const tenant = (0, node_crypto_1.randomUUID)(), environment = (0, node_crypto_1.randomUUID)(), owner = (0, node_crypto_1.randomUUID)(), clerk = (0, node_crypto_1.randomUUID)(), releaseId = (0, node_crypto_1.randomUUID)(), revision = (0, node_crypto_1.randomUUID)();
        const runtime = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 3,
        });
        const admin = await pool.connect();
        try {
            await admin.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [tenant, environment]);
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            await admin.query("INSERT INTO platform.tenants(id,slug) VALUES ($1,'assets')", [tenant]);
            await admin.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'assets')", [tenant, environment]);
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId: tenant,
                timeZone: 'America/Vancouver',
                boundary: '00:00',
            });
            await admin.query(`INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,normalization_profile_version,
          canonicalization_profile_version,hash_algorithm,content_hash,desired_state,provenance,created_by)
          VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`, [tenant, revision, owner]);
            await admin.query(`INSERT INTO platform.release_artifact_blobs VALUES(repeat('a',64),'releaseManifest','fixture',
          'application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`);
            await admin.query(`INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
          compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
          VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',repeat('a',64),repeat('b',64),gen_random_uuid(),$5)`, [tenant, environment, releaseId, revision, owner]);
            await admin.query('UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE tenant_id=$1 AND environment_id=$2', [tenant, environment, releaseId]);
            const company = async () => {
                const c = {
                    id: (0, node_crypto_1.randomUUID)(),
                    cash: (0, node_crypto_1.randomUUID)(),
                    equipment: (0, node_crypto_1.randomUUID)(),
                    accumulated: (0, node_crypto_1.randomUUID)(),
                    expense: (0, node_crypto_1.randomUUID)(),
                    disposal: (0, node_crypto_1.randomUUID)(),
                    revenue: (0, node_crypto_1.randomUUID)(),
                    equipment2: (0, node_crypto_1.randomUUID)(),
                    clearing: (0, node_crypto_1.randomUUID)(),
                    payable: (0, node_crypto_1.randomUUID)(),
                    accumulated2: (0, node_crypto_1.randomUUID)(),
                };
                await admin.query('SELECT north_star_internal.ledger_provision_company($1)', [c.id]);
                await admin.query("SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')", [c.id]);
                for (const [account, code, kind] of [
                    [c.cash, '1000', 'cash'],
                    [c.equipment, '1500', 'fixed_asset'],
                    [c.accumulated, '1590', 'accumulated_depreciation'],
                    [c.equipment2, '1510', 'fixed_asset'],
                    [c.clearing, '1050', 'undeposited_funds'],
                    [c.payable, '2000', 'payable'],
                    [c.accumulated2, '1591', 'accumulated_depreciation'],
                    [c.revenue, '4000', 'revenue'],
                    [c.expense, '6100', 'expense'],
                    [c.disposal, '6900', 'other_expense'],
                ])
                    await admin.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [c.id, account, code, role(kind), `Account ${code}`]);
                return c;
            };
            const a = await company();
            const b = await company();
            // A purchase already in the books: Dr equipment / Cr cash.
            const purchase = async (c, day, amount) => (await admin.query("SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS id", [
                releaseId,
                c.id,
                JSON.stringify({ civil: day }),
                JSON.stringify([
                    { accountId: c.equipment, side: 'D', amount },
                    { accountId: c.cash, side: 'C', amount },
                ]),
                JSON.stringify({
                    operationReceiptId: (0, node_crypto_1.randomUUID)(),
                    entryOrdinal: 1,
                }),
            ])).rows[0].id;
            // The writer allows one entry per transaction; each purchase is its own.
            const newPurchase = async (c, day, amount) => {
                await admin.query('BEGIN');
                try {
                    const id = await purchase(c, day, amount);
                    await admin.query('COMMIT');
                    return id;
                }
                catch (error) {
                    await admin.query('ROLLBACK');
                    throw error;
                }
            };
            // Published roles: the owner holds all three permissions in both
            // companies; the clerk may depreciate in company A only.
            const grant = async (principal, permissions, legalEntity) => {
                const policyRole = (0, node_crypto_1.randomUUID)();
                await admin.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, policyRole, `role-${policyRole}`]);
                for (const p of permissions)
                    await admin.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, policyRole, permission(p), RESOURCE]);
                await admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [tenant, environment, principal, policyRole, legalEntity]);
            };
            await grant(owner, ['assets_configure', 'assets_depreciate', 'assets_dispose'], null);
            await grant(clerk, ['assets_depreciate'], a.id);
            const as = async (principal, work) => {
                const client = await runtime.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenant, environment, principal]);
                    return await work(client);
                }
                finally {
                    client.release();
                }
            };
            const call = (principal, sql, params) => as(principal, async (client) => {
                const row = (await client.query(`SELECT ${sql} AS r`, params)).rows[0];
                return row.r;
            });
            const service = new fixed_asset_service_js_1.PostgresFixedAssetService(runtime);
            const ownerContext = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId: tenant,
                environmentId: environment,
                principalId: owner,
            })).enter({});
            const terms = (c, entry, extra = {}) => ({
                entityId: ENTITY,
                recordId: (0, node_crypto_1.randomUUID)(),
                sourceEntryId: entry,
                sourceLineNumber: 1,
                residual: '0',
                inService: '2026-03-15',
                lifeMonths: 3,
                method: 'straightLine',
                accumulatedAccountId: c.accumulated,
                expenseAccountId: c.expense,
                disposalAccountId: c.disposal,
                ...extra,
            });
            const register = (c, asset, body, principal = owner) => call(principal, 'platform.fixed_asset_register($1,$2,$3)', [
                c.id,
                asset,
                JSON.stringify(body),
            ]);
            const depreciate = (c, asset, month, amount, principal = owner) => call(principal, 'platform.fixed_asset_depreciate($1,$2,$3,$4)', [
                c.id,
                asset,
                month,
                amount,
            ]);
            const reverse = (c, asset, month) => call(owner, 'platform.fixed_asset_reverse_depreciation($1,$2,$3)', [
                c.id,
                asset,
                month,
            ]);
            const dispose = (c, asset, body) => call(owner, 'platform.fixed_asset_dispose($1,$2,$3)', [
                c.id,
                asset,
                JSON.stringify(body),
            ]);
            const balance = async (c, account) => Number((await admin.query(`SELECT coalesce(sum(CASE side WHEN 'D' THEN amount ELSE -amount END),0) AS net
                 FROM platform.ledger_lines WHERE company_id=$1 AND account_id=$2`, [c.id, account])).rows[0].net);
            const entryCount = async (c) => Number((await admin.query('SELECT count(*) AS n FROM platform.ledger_entries WHERE company_id=$1', [c.id])).rows[0].n);
            const linesOf = async (entry) => (await admin.query('SELECT account_id, side, amount FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number', [entry])).rows.map((l) => [l.account_id, l.side, Number(l.amount)]);
            const costA = await newPurchase(a, '2026-03-10', 100_000);
            const assetA = (0, node_crypto_1.randomUUID)();
            await t.test('the SQL schedule and the canonical schedule agree to the minor unit', async () => {
                for (const [depreciable, life] of [
                    [100_000, 3],
                    [20_000, 3],
                    [4, 6],
                    [1, 3],
                    [123_457, 36],
                    [9_999_999, 121],
                    [7, 4],
                ]) {
                    const sql = (await admin.query('SELECT array_agg(north_star_internal.fixed_asset_straight_line($1,$2,k) ORDER BY k) AS amounts FROM generate_series(1,$2) k', [depreciable, life])).rows[0].amounts.map(BigInt);
                    strict_1.default.deepEqual(sql, Array.from({ length: life }, (_, i) => (0, fixed_asset_depreciation_js_1.straightLinePeriod)(BigInt(depreciable), life, i + 1)));
                    strict_1.default.equal(sql.reduce((x, y) => x + y, 0n), BigInt(depreciable));
                }
            });
            await t.test('registration links an already posted cost line and posts nothing', async () => {
                const before = await entryCount(a);
                await strict_1.default.rejects(register(a, assetA, terms(a, costA), clerk), /fixedAsset.permissionDenied/u);
                // The credit line of the purchase is not a cost.
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), {
                    ...terms(a, costA),
                    sourceLineNumber: 2,
                }), /fixedAsset.costLineRefused/u);
                // The accumulated account must be a fixed-asset account of the company.
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), {
                    ...terms(a, costA),
                    accumulatedAccountId: b.accumulated,
                }), /fixedAsset.accountRefused/u);
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), {
                    ...terms(a, costA),
                    residual: '100000',
                }), /fixedAsset.invalidTerms/u);
                const body = terms(a, costA);
                const result = await register(a, assetA, body);
                strict_1.default.deepEqual(result, {
                    assetId: assetA,
                    cost: '100000',
                    replayed: false,
                });
                strict_1.default.deepEqual(await register(a, assetA, body), {
                    assetId: assetA,
                    cost: '100000',
                    replayed: true,
                });
                // The same cost line never becomes a second asset.
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, costA)), /fixedAsset.costLineRegistered/u);
                strict_1.default.equal(await entryCount(a), before, 'registration posted an entry');
                strict_1.default.equal(await balance(a, a.equipment), 100_000);
            });
            await t.test('a period posts once, in order, at the previewed amount, and replays', async () => {
                const preview = await service.preview(ownerContext, a.id, '2026-03', 'depreciate');
                strict_1.default.deepEqual(preview.assets.map((row) => [
                    row.assetId,
                    row.periodIndex,
                    row.amount,
                    row.status,
                ]), [[assetA, 1, '33333', 'due']]);
                await strict_1.default.rejects(depreciate(a, assetA, '2026-03', 33_334), /fixedAsset.previewChanged/u);
                await strict_1.default.rejects(depreciate(a, assetA, '2026-04', 33_333), /fixedAsset.periodSkipped/u);
                await strict_1.default.rejects(depreciate(a, assetA, '2026-02', 0), /fixedAsset.notInService/u);
                const first = await depreciate(a, assetA, '2026-03', 33_333, clerk);
                strict_1.default.equal(first.replayed, false);
                strict_1.default.deepEqual(await linesOf(String(first.entryId)), [
                    [a.expense, 'D', 33_333],
                    [a.accumulated, 'C', 33_333],
                ]);
                const count = await entryCount(a);
                const again = await depreciate(a, assetA, '2026-03', 33_333);
                strict_1.default.equal(again.replayed, true);
                strict_1.default.equal(again.entryId, first.entryId);
                strict_1.default.equal(await entryCount(a), count, 'a replay wrote an entry');
                const date = (await admin.query("SELECT to_char(accounting_date,'YYYY-MM-DD') AS d FROM platform.ledger_entries WHERE entry_id=$1", [first.entryId])).rows[0].d;
                strict_1.default.equal(date, '2026-03-31');
            });
            await t.test('two concurrent runs of one asset and period post exactly once', async () => {
                const results = await Promise.all([
                    depreciate(a, assetA, '2026-04', 33_333),
                    depreciate(a, assetA, '2026-04', 33_333),
                ]);
                strict_1.default.deepEqual(results.map((r) => r.replayed).sort(), [
                    false,
                    true,
                ]);
                strict_1.default.equal(results[0].entryId, results[1].entryId);
                strict_1.default.equal(await balance(a, a.accumulated), -66_666);
            });
            await t.test('the final period absorbs the remainder and nothing posts past the life', async () => {
                const last = await depreciate(a, assetA, '2026-05', 33_334);
                strict_1.default.equal(last.amount, '33334');
                await strict_1.default.rejects(depreciate(a, assetA, '2026-06', 0), /fixedAsset.fullyDepreciated/u);
                strict_1.default.equal(await balance(a, a.accumulated), -100_000);
                strict_1.default.equal(await balance(a, a.expense), 100_000);
                const read = await service.read(ownerContext, a.id);
                strict_1.default.equal(read[0].netBookValue, '0');
                strict_1.default.equal(read[0].periodsPosted, 3);
            });
            await t.test('a reversing run mirrors the newest period and the period can post again', async () => {
                await strict_1.default.rejects(reverse(a, assetA, '2026-04'), /fixedAsset.laterPeriodPosted/u);
                const original = (await admin.query('SELECT entry_id FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND period_index=3', [assetA])).rows[0].entry_id;
                const run = await service.runReversal(ownerContext, a.id, '2026-05');
                strict_1.default.deepEqual(run.refused, []);
                strict_1.default.equal(run.posted.length, 1);
                const mirror = String(run.posted[0].reversalEntryId);
                strict_1.default.deepEqual(await linesOf(mirror), [
                    [a.expense, 'C', 33_334],
                    [a.accumulated, 'D', 33_334],
                ]);
                strict_1.default.notEqual(mirror, original);
                strict_1.default.equal(await balance(a, a.accumulated), -66_666);
                // A second reversing run finds nothing to reverse.
                const rerun = await service.runReversal(ownerContext, a.id, '2026-05');
                strict_1.default.equal(rerun.posted.length, 0);
                const redo = await service.runDepreciation(ownerContext, a.id, '2026-05');
                strict_1.default.equal(redo.posted.length, 1);
                strict_1.default.equal(await balance(a, a.accumulated), -100_000);
                const generations = (await admin.query('SELECT generation, reversed_at IS NULL AS live FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND period_index=3 ORDER BY generation', [assetA])).rows;
                strict_1.default.deepEqual(generations, [
                    { generation: 1, live: false },
                    { generation: 2, live: true },
                ]);
            });
            await t.test('a closed period refuses depreciation and its reversal', async () => {
                const cost = await newPurchase(a, '2026-01-05', 120_000);
                const asset = (0, node_crypto_1.randomUUID)();
                await register(a, asset, terms(a, cost, {
                    inService: '2026-01-05',
                    lifeMonths: 12,
                    residual: '0',
                }));
                await depreciate(a, asset, '2026-01', 10_000);
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(admin, "UPDATE platform.ledger_companies SET closed_through='2026-02-28' WHERE company_id=$1", [a.id]);
                try {
                    await strict_1.default.rejects(depreciate(a, asset, '2026-02', 10_000), /ledger.closedBooks/u);
                    await strict_1.default.rejects(reverse(a, asset, '2026-01'), /ledger.closedBooks/u);
                    strict_1.default.equal((await admin.query('SELECT 1 FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND reversed_at IS NULL', [asset])).rowCount, 1);
                }
                finally {
                    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(admin, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [a.id]);
                }
            });
            await t.test('disposal removes cost and accumulated depreciation and books the loss', async () => {
                const cost = await newPurchase(a, '2026-01-10', 120_000);
                const asset = (0, node_crypto_1.randomUUID)();
                await register(a, asset, terms(a, cost, { inService: '2026-01-10', lifeMonths: 12 }));
                await depreciate(a, asset, '2026-01', 10_000);
                const sale = {
                    date: '2026-03-20',
                    proceeds: '90000',
                    proceedsAccountId: a.cash,
                    expectedGain: '-20000',
                };
                // February is not depreciated yet.
                await strict_1.default.rejects(dispose(a, asset, sale), /fixedAsset.periodSkipped/u);
                // A reversed February stays in history and never counts.
                await depreciate(a, asset, '2026-02', 10_000);
                await reverse(a, asset, '2026-02');
                await depreciate(a, asset, '2026-02', 10_000);
                await strict_1.default.rejects(dispose(a, asset, sale), /fixedAsset.previewChanged/u);
                const done = await dispose(a, asset, {
                    ...sale,
                    expectedGain: '-10000',
                });
                strict_1.default.equal(done.accumulated, '20000');
                strict_1.default.deepEqual(await linesOf(String(done.entryId)), [
                    [a.equipment, 'C', 120_000],
                    [a.accumulated, 'D', 20_000],
                    [a.cash, 'D', 90_000],
                    [a.disposal, 'D', 10_000],
                ]);
                // Nothing of this asset is left on the asset or accumulated accounts.
                const left = (await admin.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0) AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
                WHERE l.company_id=$1 AND l.account_id IN ($2,$3) AND (x.entry_id=$4 OR x.record_id=$5)`, [
                    a.id,
                    a.equipment,
                    a.accumulated,
                    cost,
                    (await admin.query('SELECT record_id FROM platform.fixed_assets WHERE asset_id=$1', [asset])).rows[0].record_id,
                ])).rows[0].net;
                strict_1.default.equal(Number(left), 0);
                await strict_1.default.rejects(depreciate(a, asset, '2026-03', 10_000), /fixedAsset.disposed/u);
                await strict_1.default.rejects(reverse(a, asset, '2026-02'), /fixedAsset.disposed/u);
                const replay = await dispose(a, asset, {
                    ...sale,
                    expectedGain: '-10000',
                });
                strict_1.default.equal(replay.replayed, true);
                strict_1.default.equal(replay.entryId, done.entryId);
            });
            await t.test('a small amount over many periods posts zeros and stops at residual', async () => {
                // A cost of 0.05 with residual 0.01 over six months: 0.04 to spread.
                const cost = await newPurchase(a, '2026-01-02', 5);
                const asset = (0, node_crypto_1.randomUUID)();
                await register(a, asset, terms(a, cost, {
                    inService: '2026-01-02',
                    lifeMonths: 6,
                    residual: '1',
                }));
                // Each month runs the whole company: preview, then post what is due.
                const amounts = [];
                for (const month of ['01', '02', '03', '04', '05', '06']) {
                    const run = await service.runDepreciation(ownerContext, a.id, `2026-${month}`);
                    strict_1.default.deepEqual(run.refused, []);
                    amounts.push(run.posted.find((row) => row.assetId === asset).amount);
                }
                strict_1.default.deepEqual(amounts, ['1', '1', '1', '1', '0', '0']);
                const read = (await service.read(ownerContext, a.id)).find((r) => r.assetId === asset);
                strict_1.default.equal(read.netBookValue, '1');
                strict_1.default.equal((await admin.query('SELECT 1 FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND entry_id IS NOT NULL', [asset])).rowCount, 4);
            });
            await t.test('the database admits one live depreciation per asset and period', async () => {
                const live = (await admin.query('SELECT * FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND period_index=1', [assetA])).rows[0];
                await strict_1.default.rejects(admin.query(`INSERT INTO platform.fixed_asset_depreciations (tenant_id, environment_id, company_id, asset_id, period_index,
                 generation, period_end, currency_code, amount, entry_id, posted_by, posted_at)
               VALUES ($1,$2,$3,$4,1,99,$5,'CAD',$6,$7,$8,now())`, [
                    tenant,
                    environment,
                    a.id,
                    assetA,
                    live.period_end,
                    live.amount,
                    live.entry_id,
                    owner,
                ]), /fixed_asset_depreciations_live/u);
            });
            await t.test('a company-scoped grant does not reach another company', async () => {
                const cost = await newPurchase(b, '2026-03-01', 30_000);
                const asset = (0, node_crypto_1.randomUUID)();
                await register(b, asset, terms(b, cost));
                await strict_1.default.rejects(depreciate(b, asset, '2026-03', 10_000, clerk), /fixedAsset.permissionDenied/u);
                // A cost line of company B is refused in company A.
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, cost)), /fixedAsset.costLineRefused/u);
                // An asset of company B is not found through company A.
                await strict_1.default.rejects(depreciate(a, asset, '2026-03', 10_000), /fixedAsset.unavailable/u);
                await strict_1.default.rejects(call(clerk, 'platform.fixed_asset_preview($1,$2,$3)', [
                    b.id,
                    '2026-03',
                    'depreciate',
                ]), /fixedAsset.permissionDenied/u);
            });
            // One journal entry in its own transaction, as the owner.
            const writeEntry = async (c, kind, dateBasis, lines, provenance, original = null) => {
                await admin.query('BEGIN');
                try {
                    const id = (await admin.query("SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,'CAD',$5,$6,$7) AS id", [
                        releaseId,
                        c.id,
                        kind,
                        JSON.stringify(dateBasis),
                        lines === null ? null : JSON.stringify(lines),
                        JSON.stringify(provenance),
                        original,
                    ])).rows[0].id;
                    await admin.query('COMMIT');
                    return id;
                }
                catch (error) {
                    await admin.query('ROLLBACK');
                    throw error;
                }
            };
            // A supplier bill as the open-item engine posts it, and its void (the
            // writer's exact mirror on the same source record).
            const BILL = 'example.office:entity.bill';
            const bill = (c, record, day, amount) => writeEntry(c, 'posting', { civil: day }, [
                {
                    accountId: c.equipment,
                    roleId: role('fixed_asset'),
                    side: 'D',
                    amount,
                },
                {
                    accountId: c.payable,
                    roleId: role('payable'),
                    side: 'C',
                    amount,
                },
            ], {
                sourceTypeId: BILL,
                recordId: record,
                sourceHeaderRevision: 1,
                sourceLineSetVersion: 0,
                ruleId: 'example.office:rule.bill',
                ruleVersion: 1,
                reasonCode: 'openItem.issue',
            });
            const voidBill = (c, record, day, issue) => writeEntry(c, 'posting', { civil: day }, null, {
                sourceTypeId: BILL,
                recordId: record,
                sourceHeaderRevision: 2,
                sourceLineSetVersion: 0,
                ruleId: 'example.office:rule.bill',
                ruleVersion: 1,
                reasonCode: 'openItem.void',
            }, issue);
            await t.test('a voided bill line is not a cost and cannot be registered', async () => {
                const record = (0, node_crypto_1.randomUUID)();
                const issue = await bill(a, record, '2026-04-02', 100_000);
                await voidBill(a, record, '2026-04-03', issue);
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, issue, { inService: '2026-04-05' })), /fixedAsset.costLineRefused/u);
            });
            await t.test('a manual purchase reversed by a scheduled reversal cannot be registered', async () => {
                const cost = await newPurchase(a, '2026-04-06', 50_000);
                await admin.query(`INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id,
               currency_code, reverse_on, state) VALUES ($1,$2,$3,$4,'CAD','2026-04-07','due')`, [tenant, environment, a.id, cost]);
                await writeEntry(a, 'reversal', { civil: '2026-04-07' }, null, { reversesEntryId: cost }, cost);
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, cost, { inService: '2026-04-08' })), /fixedAsset.costLineRefused/u);
            });
            await t.test('the bill of an asset cannot be voided, in service or disposed of', async () => {
                const record = (0, node_crypto_1.randomUUID)();
                const issue = await bill(a, record, '2026-04-02', 60_000);
                const asset = (0, node_crypto_1.randomUUID)();
                await register(a, asset, terms(a, issue, { inService: '2026-04-02', lifeMonths: 6 }));
                const before = await entryCount(a);
                await strict_1.default.rejects(voidBill(a, record, '2026-04-03', issue), /fixedAsset.sourceCapitalized/u);
                strict_1.default.equal(await entryCount(a), before, 'the void was written');
                // Its cost left the books with the disposal; a void would take it out again.
                await dispose(a, asset, {
                    date: '2026-04-03',
                    proceeds: '0',
                    expectedGain: '-60000',
                });
                const kept = await balance(a, a.equipment);
                await strict_1.default.rejects(voidBill(a, record, '2026-04-04', issue), /fixedAsset.sourceDisposed/u);
                strict_1.default.equal(await balance(a, a.equipment), kept);
                // The same for a journal entry and a reversal scheduled behind the
                // register's back (it takes no entry that waits for one).
                const typed = await newPurchase(a, '2026-04-05', 12_000);
                const machine = (0, node_crypto_1.randomUUID)();
                await register(a, machine, terms(a, typed, { inService: '2026-04-05', lifeMonths: 6 }));
                await dispose(a, machine, {
                    date: '2026-04-05',
                    proceeds: '0',
                    expectedGain: '-12000',
                });
                await admin.query(`INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id,
               currency_code, reverse_on, state) VALUES ($1,$2,$3,$4,'CAD','2026-04-06','due')`, [tenant, environment, a.id, typed]);
                // Books in that state stop the migration, instead of a month that
                // can never be closed.
                const stop = /^DO \$\$[\s\S]*?END \$\$;/mu.exec((0, node_fs_1.readFileSync)('db/migrations/0344_asset_void_guard.sql', 'utf8'));
                strict_1.default.ok(stop);
                await strict_1.default.rejects(admin.query(stop[0]), /fixedAsset\.reversalWaits: 1 asset/u);
                await strict_1.default.rejects(writeEntry(a, 'reversal', { civil: '2026-04-06' }, null, { reversesEntryId: typed }, typed), /fixedAsset.sourceDisposed/u);
                strict_1.default.equal(await balance(a, a.equipment), kept);
            });
            await t.test('an accumulated-depreciation line is never a cost', async () => {
                // A manual journal that debits accumulated depreciation (no
                // fixed-asset rule): only the account kind refuses it.
                const entry = await writeEntry(a, 'manual', { civil: '2026-04-09' }, [
                    { accountId: a.accumulated2, side: 'D', amount: 33_334 },
                    { accountId: a.cash, side: 'C', amount: 33_334 },
                ], { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 });
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, entry, { inService: '2026-04-09' })), /fixedAsset.accountRefused/u);
                // The Dr-accumulated line of a depreciation reversal of this block.
                const reversal = (await admin.query('SELECT reversal_entry_id FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND reversal_entry_id IS NOT NULL', [assetA])).rows[0].reversal_entry_id;
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, reversal, {
                    sourceLineNumber: 2,
                    inService: '2026-05-31',
                })), /fixedAsset.costLineRefused/u);
                // An accumulated account must be of the accumulated-depreciation kind.
                const cost = await newPurchase(a, '2026-04-10', 10_000);
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, cost, {
                    inService: '2026-04-10',
                    accumulatedAccountId: a.equipment2,
                })), /fixedAsset.accountRefused/u);
            });
            await t.test('disposal proceeds never land on an asset account', async () => {
                const cost = await newPurchase(a, '2026-01-12', 120_000);
                const asset = (0, node_crypto_1.randomUUID)();
                await register(a, asset, terms(a, cost, { inService: '2026-01-12', lifeMonths: 12 }));
                await depreciate(a, asset, '2026-01', 10_000);
                await depreciate(a, asset, '2026-02', 10_000);
                const sale = {
                    date: '2026-03-20',
                    proceeds: '90000',
                    expectedGain: '-10000',
                };
                const before = await entryCount(a);
                // Its own cost account, its own accumulated account, and another
                // fixed-asset account (a trade-in) are all refused.
                for (const account of [a.equipment, a.accumulated, a.equipment2])
                    await strict_1.default.rejects(dispose(a, asset, { ...sale, proceedsAccountId: account }), /fixedAsset.accountRefused/u);
                strict_1.default.equal(await entryCount(a), before, 'a disposal was written');
                // A clearing account is accepted; a retry with other terms is refused.
                const done = await dispose(a, asset, {
                    ...sale,
                    proceedsAccountId: a.clearing,
                });
                strict_1.default.equal(done.replayed, false);
                strict_1.default.equal(await balance(a, a.equipment2), 0);
                await strict_1.default.rejects(dispose(a, asset, { ...sale, proceedsAccountId: a.cash }), /fixedAsset.disposed/u);
                await strict_1.default.rejects(dispose(a, asset, {
                    ...sale,
                    proceedsAccountId: a.clearing,
                    expectedGain: '-9999',
                }), /fixedAsset.disposed/u);
                const replay = await dispose(a, asset, {
                    ...sale,
                    proceedsAccountId: a.clearing,
                });
                strict_1.default.equal(replay.replayed, true);
                // A disposed asset has no book value left.
                const read = (await service.read(ownerContext, a.id)).find((r) => r.assetId === asset);
                strict_1.default.equal(read.netBookValue, '0');
                strict_1.default.equal(read.disposedOn, '2026-03-20');
            });
            await t.test('terms and dates outside the books are refused with a name', async () => {
                const cost = await newPurchase(a, '2026-04-15', 12_000);
                // In service before the cost was booked.
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), terms(a, cost, { inService: '2026-04-14' })), /fixedAsset.inServiceBeforeCost/u);
                const body = terms(a, cost, {
                    inService: '2026-04-15',
                    lifeMonths: 120,
                });
                const asset = (0, node_crypto_1.randomUUID)();
                await register(a, asset, body);
                // The same record a second time.
                const other = await newPurchase(a, '2026-04-15', 12_000);
                await strict_1.default.rejects(register(a, (0, node_crypto_1.randomUUID)(), {
                    ...terms(a, other, { inService: '2026-04-15' }),
                    recordId: body.recordId,
                }), /fixedAsset.recordRegistered/u);
                // A month after the current business month.
                const now = new Date();
                const ahead = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1));
                const month = `${ahead.getUTCFullYear()}-${String(ahead.getUTCMonth() + 1).padStart(2, '0')}`;
                await strict_1.default.rejects(depreciate(a, asset, month, 100), /fixedAsset.futurePeriod/u);
                await depreciate(a, asset, '2026-04', 100);
                // A disposal dated after today.
                await strict_1.default.rejects(dispose(a, asset, {
                    date: `${ahead.getUTCFullYear()}-${String(ahead.getUTCMonth() + 1).padStart(2, '0')}-02`,
                    proceeds: '0',
                    expectedGain: '0',
                }), /fixedAsset.invalidDisposal/u);
            });
            await t.test('a zero period in a closed month is refused like any posting', async () => {
                // 0.02 over six months: the second month rounds to zero.
                const cost = await newPurchase(a, '2026-01-03', 2);
                const asset = (0, node_crypto_1.randomUUID)();
                await register(a, asset, terms(a, cost, { inService: '2026-01-03', lifeMonths: 6 }));
                await depreciate(a, asset, '2026-01', 0);
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(admin, "UPDATE platform.ledger_companies SET closed_through='2026-02-28' WHERE company_id=$1", [a.id]);
                try {
                    await strict_1.default.rejects(depreciate(a, asset, '2026-02', 0), /ledger.closedBooks/u);
                }
                finally {
                    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(admin, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [a.id]);
                }
            });
            await t.test('the schema refuses a cost line of another company whatever writes it', async () => {
                const cost = await newPurchase(b, '2026-03-02', 30_000);
                await strict_1.default.rejects(admin.query(`INSERT INTO platform.fixed_assets (tenant_id, environment_id, company_id, asset_id, entity_id, record_id,
                 currency_code, cost, residual, in_service, life_months, method, asset_account_id, accumulated_account_id,
                 expense_account_id, disposal_account_id, source_entry_id, source_line_number, registered_by, registered_at)
               VALUES ($1,$2,$3,gen_random_uuid(),$4,gen_random_uuid(),'CAD',30000,0,'2026-03-02',3,'straightLine',
                 $5,$6,$7,$8,$9,1,$10,now())`, [
                    tenant,
                    environment,
                    a.id,
                    ENTITY,
                    a.equipment,
                    a.accumulated,
                    a.expense,
                    a.disposal,
                    cost,
                    owner,
                ]), /foreign key/u);
            });
            await t.test('the register and its history refuse update and delete', async () => {
                await strict_1.default.rejects(admin.query('UPDATE platform.fixed_assets SET residual=1 WHERE asset_id=$1', [assetA]), /fixedAsset.immutable/u);
                await strict_1.default.rejects(admin.query('DELETE FROM platform.fixed_asset_depreciations WHERE asset_id=$1', [assetA]), /fixedAsset.immutable/u);
                await strict_1.default.rejects(as(owner, (client) => client.query('SELECT * FROM platform.fixed_assets')), /permission denied/u);
            });
            const withDifference = async () => {
                const c = await company();
                const difference = (0, node_crypto_1.randomUUID)();
                await admin.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                    c.id,
                    difference,
                    '5100',
                    role('purchase_price_variance'),
                    'Price difference',
                ]);
                return { c, difference };
            };
            await t.test('SUPPLIER-CREDIT-1: depreciation never reaches Price difference', async () => {
                const { c, difference } = await withDifference();
                const cost = await newPurchase(c, '2026-03-10', 30_000);
                // An asset cannot even be set up to depreciate there.
                await strict_1.default.rejects(register(c, (0, node_crypto_1.randomUUID)(), terms(c, cost, { expenseAccountId: difference })), /fixedAsset\.accountRefused/u, 'depreciation may reach Price difference');
            });
            await t.test('SUPPLIER-CREDIT-1: an opening entry never reaches Price difference', async () => {
                const { c, difference } = await withDifference();
                const before = await entryCount(c);
                await strict_1.default.rejects(admin.query("SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL)", [
                    releaseId,
                    c.id,
                    JSON.stringify({ civil: '2025-12-31' }),
                    JSON.stringify([
                        { accountId: difference, side: 'D', amount: 500 },
                        { accountId: c.cash, side: 'C', amount: 500 },
                    ]),
                    JSON.stringify({
                        operationReceiptId: (0, node_crypto_1.randomUUID)(),
                        entryOrdinal: 1,
                    }),
                ]), /ledger\.originClaimRequired/u, 'an opening entry reached Price difference');
                strict_1.default.equal(await entryCount(c), before);
                strict_1.default.equal(await balance(c, difference), 0);
            });
            await t.test('the canonical schedule matches the posted history', async () => {
                const posted = (await admin.query('SELECT amount FROM platform.fixed_asset_depreciations WHERE asset_id=$1 AND reversed_at IS NULL ORDER BY period_index', [assetA])).rows.map((r) => BigInt(r.amount));
                strict_1.default.deepEqual(posted, (0, fixed_asset_depreciation_js_1.depreciationSchedule)({
                    cost: 100000n,
                    residual: 0n,
                    lifeMonths: 3,
                    method: 'straightLine',
                    inService: '2026-03-15',
                }));
            });
        }
        finally {
            admin.release();
            await runtime.end();
        }
    });
});
