"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-475 (estimate 277 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const open_item_detail_js_1 = require("../../packages/canonical-model/src/open-item-detail.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const open_item_account_fixture_js_1 = require("../helpers/open-item-account-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const table = (entity) => 'north_star_module.' + (0, pg_1.escapeIdentifier)((0, storage_js_1.physicalNameFor)('table', entity));
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
async function withClerkPage(baseUrl, visit) {
    const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {});
    try {
        const context = await browser.newContext({
            javaScriptEnabled: false,
            viewport: { width: 390, height: 844 },
        });
        await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
        ]);
        context.setDefaultTimeout(10000);
        await visit(await context.newPage());
    }
    finally {
        await browser.close();
    }
}
async function writableColumns(pool, rel) {
    return (await pool.query("SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum", [rel])).rows.map((c) => c.attname);
}
function issueFor(world, authored, aspen, company = agent_world_js_1.COMPANY) {
    return async (local, amount, date, currency = 'CAD', issueNow = true) => {
        const issuedAmount = Number(amount).toFixed(2);
        const id = (0, node_crypto_1.randomUUID)(), entity = open_item_fixture_js_1.NS + ':entity.custom_' + local;
        const decl = authored.openItems.find((i) => i.entityId === entity);
        const values = {
            [open_item_fixture_js_1.NS + ':field.custom_' + local + '_name']: local,
            [decl.currencyFieldId]: currency,
        };
        if (decl.amountFieldId)
            values[decl.amountFieldId] = amount;
        if (date)
            values[decl.dueDateFieldId] = date;
        const draft = await world.invoke('custom_' + local + '_create', {
            recordId: id,
            legalEntityId: company,
            values,
            relations: { [decl.counterpartyRelationId]: aspen },
        });
        strict_1.default.equal(draft.outcome, 'succeeded', JSON.stringify(draft));
        if (!issueNow)
            return id;
        const lines = [];
        if (decl.lines) {
            const added = await world.create('custom_' + local + '_lines', { line_number: '1', item: 'Work', amount }, { parent: id });
            lines.push({
                recordId: added.recordId,
                revision: added.revision,
            });
        }
        const head = await world.read('custom_' + local, id);
        const issued = await world.invoke('custom_' + local + '_action_issue', {
            recordId: id,
            expectedRevision: head.revision,
            arguments: {
                total: issuedAmount,
                ...(decl.lines && {
                    lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(lines),
                }),
            },
        });
        strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
        return id;
    };
}
(0, node_test_1.default)('live declared accounts and their item drill-through', { timeout: 900000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('open-item-accounts', async ({ pool, connection }) => {
        const { authored, bindings } = (0, open_item_account_fixture_js_1.accountFixture)();
        const release = (0, open_item_fixture_js_1.installableOpenItems)(authored, bindings);
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            port: 0,
            compiledApplication: release,
            tenantSlug: 'open-item-accounts',
        });
        try {
            const northCompany = (0, node_crypto_1.randomUUID)();
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), undefined, undefined, northCompany);
            const { tenantId, environmentId } = app.runtime.identity;
            const queryId = (0, open_item_detail_js_1.openItemDetailQueryId)(open_item_account_fixture_js_1.balanceSurface);
            const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
            const reportQueryId = (0, open_item_detail_js_1.agingReportSource)((0, open_item_detail_js_1.declaredOpenItemDetails)(definition)[0]).queryId;
            const run = (company = String(northCompany)) => app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invokeOpenItemDetail(view, queryId, company));
            const south = (0, node_crypto_1.randomUUID)();
            for (const [id, code] of [
                [northCompany, 'NORTH'],
                [south, 'SOUTH'],
            ]) {
                const other = await world.invoke('legal_entity_create', {
                    recordId: id,
                    relations: {},
                    values: {
                        [open_item_fixture_js_1.NS + ':field.legal_entity_code']: code,
                        [open_item_fixture_js_1.NS + ':field.legal_entity_name']: code,
                        [open_item_fixture_js_1.NS + ':field.legal_entity_is_default']: false,
                        [open_item_fixture_js_1.NS + ':field.legal_entity_status']: open_item_fixture_js_1.NS + ':option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(other.outcome, 'succeeded', JSON.stringify(other));
            }
            // These offsets differ by exactly 24 hours, irrespective of the runner clock.
            for (const [company, zone] of [
                [northCompany, 'Etc/GMT+12'],
                [south, 'Pacific/Fiji'],
            ])
                await pool.query("SELECT north_star_internal.business_calendar_put($1,$2,$3,'-infinity',$4,'00:00',1::smallint,1::smallint)", [tenantId, environmentId, company, zone]);
            const empty = await run();
            strict_1.default.ok(empty.kind === 'accounts', JSON.stringify(empty));
            const day = empty.horizon.businessDate;
            const due = new Date(Date.parse(day) - 31 * 86400000)
                .toISOString()
                .slice(0, 10);
            const created = await world.invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [open_item_fixture_js_1.NS + ':field.custom_account_name']: 'Aspen' },
            });
            strict_1.default.equal(created.outcome, 'succeeded');
            const aspen = created.readBack.recordId;
            const issue = issueFor(world, authored, aspen, northCompany);
            async function apply(local, source, target, amount) {
                const head = await world.read('custom_' + local, source);
                const applicationId = (0, node_crypto_1.randomUUID)();
                const result = await world.invoke('custom_' +
                    (local === 'receipt' ? 'receipt' : 'credit') +
                    '_application_create', {
                    recordId: source,
                    expectedRevision: head.revision,
                    arguments: {
                        lines: [
                            {
                                applicationId,
                                target,
                                amount: Number(amount).toFixed(2),
                            },
                        ],
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return applicationId;
            }
            const lift = await issue('fee_note', '1200', due), repair = await issue('fee_note', '240', day);
            const cash = await issue('receipt', '700'), credit = await issue('credit_note', '150');
            await apply('receipt', cash, lift, '600');
            const available = await run();
            strict_1.default.ok(available.kind === 'accounts', JSON.stringify(available));
            const note = available.accounts[0]?.details.find((d) => d.recordId === credit);
            strict_1.default.equal(note?.residual, '150.00');
            strict_1.default.equal(note?.side, 'credit');
            await apply('credit_note', credit, lift, '150');
            await issue('receipt', '12', undefined, 'USD');
            await issue('receipt', '999', undefined, 'CAD', false);
            const voided = await issue('receipt', '42');
            strict_1.default.equal((await world.invoke('custom_receipt_action_void', {
                recordId: voided,
                expectedRevision: (await world.read('custom_receipt', voided))
                    .revision,
                arguments: {},
            })).outcome, 'succeeded');
            const observe = async () => {
                const result = await run();
                strict_1.default.ok(result.kind === 'accounts', JSON.stringify(result));
                return result.accounts.find((a) => a.partyId === aspen && a.currency === 'CAD');
            };
            const counts = async () => (await pool.query(`SELECT (SELECT count(*) FROM ${table(open_item_fixture_js_1.APPLICATION)}) AS applications,
          (SELECT count(*) FROM ${table(open_item_fixture_js_1.CREDIT_APPLICATION)}) AS credits,
          (SELECT count(*) FROM platform.ledger_entries) AS journal,
          (SELECT count(*) FROM ${table(open_item_fixture_js_1.NS + ':entity.inventory_movement')}) AS movements`)).rows;
            await t.test('clerk drills from currency totals to their exact sources without writing', async () => {
                const before = await counts();
                const a = await observe();
                strict_1.default.deepEqual([a.debit, a.credit, a.net, a.overdue], ['690.00', '100.00', '590.00', '450.00'], 'Aspen includes one signed residual from each open item');
                strict_1.default.equal(a.details.length, 3, 'draft, settled and void items are excluded');
                const usd = await run();
                strict_1.default.ok(usd.kind === 'accounts');
                strict_1.default.equal(usd.accounts.find((a) => a.currency === 'USD')?.net, '-12.00');
                strict_1.default.equal(usd.coverage.kind, 'releasedPopulation');
                strict_1.default.equal(usd.coverage.company, northCompany);
                const snapshot = usd.aging;
                strict_1.default.equal(snapshot.horizon.readInstant, usd.horizon.readInstant);
                const report = await app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                    queryId: reportQueryId,
                    company: northCompany,
                    parameters: {},
                    pageSize: 50,
                }));
                strict_1.default.ok(report.kind === 'page', JSON.stringify(report));
                strict_1.default.deepEqual('coverage' in report && report.coverage, usd.coverage, 'the declared subtotal must carry its coverage into REPORTS');
                strict_1.default.deepEqual(report.totals, snapshot.totals);
                strict_1.default.deepEqual(report.groups, snapshot.groups);
                strict_1.default.deepEqual(report.totals
                    .find((r) => r.partition.kind === 'currency' &&
                    r.partition.code === 'CAD')
                    ?.cells.slice(0, 4)
                    .map((c) => c.value), ['690.00', '100.00', '590.00', '450.00']);
                const customerExport = await app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                    queryId: reportQueryId,
                    company: northCompany,
                    parameters: {},
                    pageSize: 50,
                    export: { resultDigest: report.resultDigest },
                }));
                strict_1.default.deepEqual(customerExport, { kind: 'unavailable' }, 'declared-only coverage cannot issue customer output');
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', open_item_account_fixture_js_1.balanceSurface);
                url.searchParams.set('collectionCompany', northCompany);
                await withClerkPage(app.baseUrl, async (page) => {
                    await page.goto(url.href);
                    const cad = page
                        .getByRole('row')
                        .filter({ hasText: 'Aspen' })
                        .filter({ hasText: 'CAD' });
                    strict_1.default.match(await cad.innerText(), /590\.00/u);
                    await cad.getByRole('link', { name: 'Aspen' }).click();
                    const detail = page.getByRole('table', {
                        name: 'Items explaining the balance',
                    });
                    strict_1.default.equal(await detail.locator('tbody tr').count(), 3);
                    strict_1.default.match(await detail.innerText(), /Due today/u);
                    await detail.getByRole('link', { name: /FN-000001/u }).click();
                    strict_1.default.equal(new URL(page.url()).searchParams.get('record'), lift);
                });
                strict_1.default.deepEqual(await counts(), before, 'statement reads created a business effect');
            });
            await t.test('receipt issue and allocation have distinct effects on aging', async () => {
                const allocation = await apply('receipt', cash, lift, '100');
                const a = await observe();
                strict_1.default.deepEqual([a.net, a.overdue], ['590.00', '350.00']);
                const unapply = await world.invoke('custom_receipt_application_archive', {
                    recordId: cash,
                    expectedRevision: (await world.read('custom_receipt', cash))
                        .revision,
                    arguments: { applicationIds: [allocation] },
                });
                strict_1.default.equal(unapply.outcome, 'succeeded', JSON.stringify(unapply));
                strict_1.default.equal((await observe()).overdue, '450.00');
                await apply('receipt', cash, lift, '100');
                const payment = await issue('receipt', '350');
                const b = await observe();
                strict_1.default.deepEqual([b.net, b.overdue, b.credit], ['240.00', '350.00', '350.00']);
                await apply('receipt', payment, lift, '350');
                const c = await observe();
                strict_1.default.deepEqual([c.net, c.overdue, c.credit], ['240.00', '0.00', '0.00']);
            });
            await t.test('payment between source reads appears only on refresh', async () => {
                const draft = await issue('receipt', '35', undefined, 'CAD', false);
                const head = await world.read('custom_receipt', draft);
                const locker = await pool.connect();
                try {
                    await locker.query('BEGIN');
                    await locker.query(`LOCK TABLE ${table(open_item_fixture_js_1.NOTE)} IN ACCESS EXCLUSIVE MODE`);
                    const before = run();
                    const deadline = performance.now() + 5000;
                    for (;;) {
                        const waiting = await pool.query("SELECT FROM pg_locks WHERE relation=$1::regclass AND mode='AccessShareLock' AND NOT granted", [table(open_item_fixture_js_1.NOTE)]);
                        if (waiting.rowCount)
                            break;
                        strict_1.default.ok(performance.now() < deadline, 'statement never reached the locked source');
                        await new Promise((resolve) => setTimeout(resolve, 5));
                    }
                    const payment = await world.invoke('custom_receipt_action_issue', {
                        recordId: draft,
                        expectedRevision: head.revision,
                        arguments: { total: '35.00' },
                    });
                    strict_1.default.equal(payment.outcome, 'succeeded', JSON.stringify(payment));
                    await locker.query('COMMIT');
                    const prior = await before;
                    strict_1.default.ok(prior.kind === 'accounts', JSON.stringify(prior));
                    strict_1.default.equal((await observe()).net, '205.00');
                    const undo = await world.invoke('custom_receipt_action_void', {
                        recordId: draft,
                        expectedRevision: (await world.read('custom_receipt', draft))
                            .revision,
                        arguments: {},
                    });
                    strict_1.default.equal(undo.outcome, 'succeeded', JSON.stringify(undo));
                    strict_1.default.equal(prior.accounts.find((a) => a.currency === 'CAD')?.net, '240.00', 'a payment committed between source reads entered the earlier account');
                }
                finally {
                    await locker.query('ROLLBACK');
                    locker.release();
                }
            });
            await t.test('two companies share customer and item IDs but use their own residual and calendar', async () => {
                // Explicitly copy a valid issued record into a second company under the
                // same primary-key suffix. OPEN-ITEM's write gateway refuses ambiguous owners.
                const rel = table(open_item_fixture_js_1.NOTE);
                const columns = await writableColumns(pool, rel);
                const amountColumns = ['balance', 'total', 'subtotal'].map((f) => (0, storage_js_1.physicalNameFor)('column', (0, open_item_fixture_js_1.note)(f)));
                const copy = columns.map((c) => c === 'legal_entity_id'
                    ? '$1::uuid'
                    : amountColumns.includes(c)
                        ? '75.00'
                        : (0, pg_1.escapeIdentifier)(c));
                await pool.query(`INSERT INTO ${rel} (${columns.map(pg_1.escapeIdentifier)}) SELECT ${copy} FROM ${rel} WHERE legal_entity_id=$2 AND record_id=$3`, [south, northCompany, repair]);
                const north = await run(), other = await run(south);
                strict_1.default.ok(north.kind === 'accounts' && other.kind === 'accounts');
                const a = north.accounts.find((a) => a.currency === 'CAD'), b = other.accounts[0];
                strict_1.default.equal(a.details.length, 1, 'the other company contributed a colliding item');
                strict_1.default.equal(b.details[0].recordId, repair);
                strict_1.default.equal(other.coverage.company, south);
                strict_1.default.equal(other.coverage.kind, 'releasedPopulation');
                strict_1.default.notEqual(north.horizon.calendarId, other.horizon.calendarId, 'the owning company calendar is required');
                strict_1.default.deepEqual([a.details[0].age, b.details[0].age], [0, 1], 'the same due date follows each owning calendar');
                // Resolve both calendars at the exact same X4 instant (including DST).
                const at = north.horizon.readInstant;
                const civil = await pool.query(`SELECT
                north_star_internal.business_day($1,$2,c,$3)::text AS day
                FROM unnest($4::uuid[]) WITH ORDINALITY AS companies(c,ord) ORDER BY ord`, [tenantId, environmentId, at, [northCompany, south]]);
                strict_1.default.deepEqual(civil.rows.map((r) => r.day), [north.horizon.businessDate, other.horizon.businessDate]);
                strict_1.default.equal(b.overdue, '75.00');
                await withClerkPage(app.baseUrl, async (page) => {
                    for (const [company, amount] of [
                        [northCompany, '240.00'],
                        [south, '75.00'],
                    ]) {
                        const url = new URL('/', app.baseUrl);
                        url.search = new URLSearchParams({
                            surface: open_item_account_fixture_js_1.balanceSurface,
                            collectionCompany: company,
                            account: aspen,
                            currency: 'CAD',
                        }).toString();
                        await page.goto(url.href);
                        const items = page.getByRole('table', {
                            name: 'Items explaining the balance',
                        });
                        strict_1.default.match(await items.innerText(), new RegExp(amount.replace('.', '\\.')));
                        await items.getByRole('link').click();
                        strict_1.default.equal(new URL(page.url()).searchParams.get('record'), repair);
                        const balance = page
                            .locator('[data-composition-fields] div')
                            .filter({ has: page.getByText('Balance', { exact: true }) })
                            .locator('dd');
                        if (!(await balance.isVisible()))
                            await page
                                .getByText('More details', { exact: true })
                                .click();
                        strict_1.default.equal(await balance.innerText(), amount + ' CAD');
                    }
                });
            });
            await t.test('a hidden credit withholds the account without exposing its existence', async () => {
                const permission = (0, declared_report_js_1.reportColumnPermission)((0, open_item_fixture_js_1.receipt)('balance'));
                // AGEING-STATEMENTS-1: the dated page adds up the same amounts.
                const dated = () => app.runtime.entry.run(manager, (view) => app.runtime.openAccounts.read(view, {
                    direction: 'receivable',
                    company: northCompany,
                }));
                strict_1.default.equal((await dated()).kind, 'accounts');
                const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3', [tenantId, environmentId, permission]);
                strict_1.default.ok(revoked.rowCount);
                strict_1.default.deepEqual(await run(), { kind: 'unavailable' }, 'a hidden credit must withhold the account');
                strict_1.default.deepEqual(await dated(), { kind: 'unavailable' }, 'the dated page showed a total the account list refuses');
                strict_1.default.equal(await app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.previewReport(view, reportQueryId, northCompany)), false);
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('renamed milestone invoices and remittances use the same governed account reader', { timeout: 900000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('renamed-open-item-accounts', async ({ connection, pool }) => {
        const fixture = (0, open_item_account_fixture_js_1.accountFixture)();
        const renamed = JSON.parse(JSON.stringify(fixture)
            .replaceAll('custom_fee_note', 'custom_milestone_invoice')
            .replaceAll('custom_receipt', 'custom_remittance'));
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            port: 0,
            compiledApplication: (0, open_item_fixture_js_1.installableOpenItems)(renamed.authored, renamed.bindings),
            tenantSlug: 'renamed-accounts',
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const party = await world.invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: {
                    [open_item_fixture_js_1.NS + ':field.custom_account_name']: 'Fabrication client',
                },
            });
            strict_1.default.equal(party.outcome, 'succeeded');
            const issue = issueFor(world, renamed.authored, party.readBack.recordId);
            const invoice = await issue('milestone_invoice', '125');
            const remittance = await issue('remittance', '25');
            const result = await app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invokeOpenItemDetail(view, (0, open_item_detail_js_1.openItemDetailQueryId)(open_item_account_fixture_js_1.balanceSurface), agent_world_js_1.COMPANY));
            strict_1.default.ok(result.kind === 'accounts', JSON.stringify(result));
            strict_1.default.equal(result.accounts[0]?.net, '100.00');
            strict_1.default.deepEqual(new Set(result.accounts[0]?.details.map((row) => row.recordId)), new Set([invoice, remittance]));
            const other = await world.invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [open_item_fixture_js_1.NS + ':field.custom_account_name']: 'Birch' },
            });
            strict_1.default.equal(other.outcome, 'succeeded', JSON.stringify(other));
            const otherIssue = issueFor(world, renamed.authored, other.readBack.recordId);
            const settled = await otherIssue('milestone_invoice', '10');
            const payment = await otherIssue('remittance', '10');
            const applied = await world.invoke('custom_remittance_application_create', {
                recordId: payment,
                expectedRevision: (await world.read('custom_remittance', payment))
                    .revision,
                arguments: {
                    lines: [
                        {
                            applicationId: (0, node_crypto_1.randomUUID)(),
                            target: settled,
                            amount: '10.00',
                        },
                    ],
                },
            });
            strict_1.default.equal(applied.outcome, 'succeeded', JSON.stringify(applied));
            await t.test('a settled customer keeps their own empty balance view', async () => {
                const account = other.readBack.recordId;
                const url = new URL('/', app.baseUrl);
                url.search = new URLSearchParams({
                    surface: open_item_account_fixture_js_1.balanceSurface,
                    collectionCompany: agent_world_js_1.COMPANY,
                    account,
                }).toString();
                await withClerkPage(app.baseUrl, async (page) => {
                    strict_1.default.equal((await page.goto(url.href))?.status(), 200);
                    const balances = page.locator('.data-grid-slot');
                    strict_1.default.ok(await balances
                        .getByRole('heading', { name: 'Birch', exact: true })
                        .isVisible(), 'the empty balance view must name the selected customer');
                    strict_1.default.match(await balances.innerText(), /nothing owed/i);
                    for (const view of ['Overdue charges', 'All balances']) {
                        await balances
                            .getByRole('link', { name: view, exact: true })
                            .click();
                        strict_1.default.equal(new URL(page.url()).searchParams.get('account'), account);
                        strict_1.default.match(await balances.innerText(), /nothing owed/i);
                    }
                    await page.reload();
                    strict_1.default.ok(await balances
                        .getByRole('heading', { name: 'Birch', exact: true })
                        .isVisible());
                    strict_1.default.doesNotMatch(await balances.innerText(), /Fabrication client/);
                });
            });
            const rel = table(open_item_fixture_js_1.NS + ':entity.custom_milestone_invoice');
            const columns = await writableColumns(pool, rel);
            const number = (0, storage_js_1.physicalNameFor)('column', open_item_fixture_js_1.NS + ':field.custom_milestone_invoice_number');
            const copied = columns.map((c) => c === 'record_id'
                ? 'gen_random_uuid()'
                : c === number
                    ? "'SETTLED-' || n"
                    : (0, pg_1.escapeIdentifier)(c));
            await pool.query(`INSERT INTO ${rel} (${columns.map(pg_1.escapeIdentifier)}) SELECT ${copied} FROM ${rel} CROSS JOIN generate_series(1,99) n WHERE record_id=$1`, [settled]);
            await withClerkPage(app.baseUrl, async (page) => {
                const url = new URL('/', app.baseUrl);
                url.search = new URLSearchParams({
                    surface: open_item_account_fixture_js_1.balanceSurface,
                    collectionCompany: agent_world_js_1.COMPANY,
                }).toString();
                strict_1.default.equal((await page.goto(url.href))?.status(), 422);
                strict_1.default.ok(await page
                    .getByRole('link', { name: 'Fabrication client', exact: true })
                    .isVisible(), 'a bounded refusal must offer an authorized customer');
                await page
                    .getByRole('link', { name: 'Fabrication client', exact: true })
                    .click();
                strict_1.default.ok(await page
                    .getByRole('row')
                    .filter({ hasText: 'CAD' })
                    .isVisible(), 'the selected customer must have an independent candidate budget');
                await page
                    .getByRole('row')
                    .filter({ hasText: 'CAD' })
                    .getByRole('link', { name: 'Fabrication client' })
                    .click();
                strict_1.default.match(await page
                    .locator('dl')
                    .filter({ hasText: 'Net owed' })
                    .innerText(), /100\.00/u, 'unrelated settled invoices must not consume the selected account budget');
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('company directory counterparties respect the clerk company list', { timeout: 900000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('directory-open-item-accounts', async ({ connection, pool }) => {
        const { authored, bindings } = (0, open_item_account_fixture_js_1.accountFixture)(true);
        const surface = open_item_fixture_js_1.NS + ':surface.legal_entity_list';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            port: 0,
            compiledApplication: (0, open_item_fixture_js_1.installableOpenItems)(authored, bindings),
            tenantSlug: 'directory-accounts',
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const south = (0, node_crypto_1.randomUUID)();
            const company = await world.invoke('legal_entity_create', {
                recordId: south,
                relations: {},
                values: {
                    [open_item_fixture_js_1.NS + ':field.legal_entity_code']: 'SOUTH',
                    [open_item_fixture_js_1.NS + ':field.legal_entity_name']: 'South',
                    [open_item_fixture_js_1.NS + ':field.legal_entity_is_default']: false,
                    [open_item_fixture_js_1.NS + ':field.legal_entity_status']: open_item_fixture_js_1.NS + ':option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
            await issueFor(world, authored, agent_world_js_1.COMPANY)('fee_note', '10');
            const run = () => app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invokeOpenItemDetail(view, (0, open_item_detail_js_1.openItemDetailQueryId)(surface), agent_world_js_1.COMPANY));
            const { tenantId, environmentId } = app.runtime.identity;
            const principalId = await app.runtime.entry.run(manager, async (view) => view.principalId);
            const scopeMembership = (company) => pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL', [tenantId, environmentId, principalId, company]);
            strict_1.default.ok((await scopeMembership(agent_world_js_1.COMPANY)).rowCount);
            const own = await run();
            strict_1.default.ok(own.kind === 'accounts' && own.accounts[0]?.net === '10.00', JSON.stringify(own));
            const selected = new URL('/', app.baseUrl);
            selected.search = new URLSearchParams({
                surface,
                collectionCompany: agent_world_js_1.COMPANY,
                account: south,
            }).toString();
            const withoutItem = await fetch(selected, manager);
            await scopeMembership(null);
            await issueFor(world, authored, south)('fee_note', '240');
            const global = await run();
            strict_1.default.ok(global.kind === 'accounts' &&
                global.accounts.some((a) => a.partyTitle === 'South' && a.net === '240.00'), JSON.stringify(global));
            await scopeMembership(agent_world_js_1.COMPANY);
            await t.test('a restricted customer receives the same refusal with or without an open item', async () => {
                const withItem = await fetch(selected, manager);
                strict_1.default.deepEqual([withoutItem.status, withItem.status], [404, 404], 'the selected directory refusal must be independent of open items');
                for (const reply of [withoutItem, withItem]) {
                    strict_1.default.match(await reply.text(), /<p role="alert">View not available<\/p>/u);
                }
            });
            strict_1.default.deepEqual(await run(), { kind: 'unavailable' }, 'a clerk must not receive an account with a restricted directory counterparty');
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
