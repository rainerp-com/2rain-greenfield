"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-184 (estimate 439 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customer_statement_js_1 = require("../../packages/canonical-model/src/customer-statement.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const open_item_detail_js_1 = require("../../packages/canonical-model/src/open-item-detail.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customer_statement_fixture_js_1 = require("../helpers/customer-statement-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const open_item_account_fixture_js_1 = require("../helpers/open-item-account-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const actor = (name = 'manager') => ({
    headers: { cookie: `northstar-demo-actor=${name}` },
});
const digest = (bytes) => (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
const table = (entity) => 'north_star_module.' + (0, pg_1.escapeIdentifier)((0, storage_js_1.physicalNameFor)('table', entity));
(0, node_test_1.default)('customer statement publication is retained and authorized', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('customer-statements', async ({ pool, connection }) => {
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const fixture = (0, open_item_account_fixture_js_1.accountFixture)();
        const options = {
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            port: 0,
            compiledApplication: (0, open_item_fixture_js_1.installableOpenItems)(fixture.authored, fixture.bindings),
            tenantSlug: 'customer-statements',
            documentDemoScanner: true,
        };
        const template = (0, customer_statement_fixture_js_1.customerStatementTemplate)(agent_world_js_1.COMPANY);
        const alternate = (0, customer_statement_fixture_js_1.customerStatementTemplate)(agent_world_js_1.COMPANY, 'counter_statement');
        let app = await (0, composition_root_js_1.startComposedApplication)(options);
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const { service } = opened;
            const draft = await service.draft({
                kind: 'changeSet',
                patches: [template, alternate].map((revision) => ({
                    ...revision,
                    kind: 'addDocumentTemplateRevision',
                    schemaVersion: 'northstar.document-template-revision/v1',
                    previousRevisionId: null,
                })),
            }, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
            if (draft.status !== 'drafted')
                throw new Error('Expected a statement release');
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
            const { tenantId, environmentId } = app.runtime.identity;
            const run = (work, who = 'manager') => app.runtime.entry.run(actor(who), (view) => {
                strict_1.default.ok(app.runtime.documents?.statements);
                return work(app.runtime.documents.statements, view);
            });
            const grant = (0, customer_statement_js_1.statementIssuePermission)(open_item_account_fixture_js_1.balanceSurface);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants
           (tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
         WHERE (tenant_id,environment_id)=($1,$2) AND role_key IN ('local-demo-manager','local-demo-full-release')
         ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE SET revoked_at=NULL`, [tenantId, environmentId, grant, open_item_account_fixture_js_1.balanceSurface]);
            const world = () => (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const account = async (title) => {
                const result = await world().invoke('custom_account_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    relations: {},
                    values: { [open_item_fixture_js_1.NS + ':field.custom_account_name']: title },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                strict_1.default.ok(result.readBack);
                return result.readBack;
            };
            // The calendar day is read through the customer's own (empty) account,
            // so the other company's rows are never counted before a subtest
            // builds them.
            const aspen = (await account('Aspen')).recordId;
            const current = await app.runtime.entry.run(actor(), (view) => app.runtime.queryGateway.invokeOpenItemDetail(view, (0, open_item_detail_js_1.openItemDetailQueryId)(open_item_account_fixture_js_1.balanceSurface), agent_world_js_1.COMPANY, aspen));
            strict_1.default.equal(current.kind, 'accounts');
            if (current.kind !== 'accounts')
                throw new Error('Expected the company calendar');
            const day = current.horizon.businessDate;
            const due = new Date(Date.parse(day) - 31 * 86400000)
                .toISOString()
                .slice(0, 10);
            const issue = async (party, local, amount, when, issueNow = true) => {
                const entity = open_item_fixture_js_1.NS + ':entity.custom_' + local;
                const declaration = fixture.authored.openItems.find((item) => item.entityId === entity);
                const recordId = (0, node_crypto_1.randomUUID)();
                const enteredAmount = amount.replace(/\.00$/u, '');
                const made = await world().invoke('custom_' + local + '_create', {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [open_item_fixture_js_1.NS + ':field.custom_' + local + '_name']: local,
                        [declaration.currencyFieldId]: 'CAD',
                        ...(declaration.amountFieldId && {
                            [declaration.amountFieldId]: enteredAmount,
                        }),
                        ...(when && { [declaration.dueDateFieldId]: when }),
                    },
                    relations: { [declaration.counterpartyRelationId]: party },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                if (issueNow) {
                    const lines = declaration.lines
                        ? [
                            await world().create('custom_' + local + '_lines', { line_number: '1', item: 'Work', amount: enteredAmount }, { parent: recordId }),
                        ]
                        : [];
                    const head = await world().read('custom_' + local, recordId);
                    const result = await world().invoke('custom_' + local + '_action_issue', {
                        recordId,
                        expectedRevision: head.revision,
                        arguments: {
                            total: amount,
                            ...(declaration.lines && {
                                lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(lines),
                            }),
                        },
                    });
                    strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                }
                return recordId;
            };
            const apply = async (kind, source, target, amount) => {
                const { revision } = await world().read('custom_' + kind, source);
                const result = await world().invoke(kind === 'receipt'
                    ? 'custom_receipt_application_create'
                    : 'custom_credit_application_create', {
                    recordId: source,
                    expectedRevision: revision,
                    arguments: {
                        lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target, amount }],
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const selection = (partyId, templateId = template.templateId) => ({
                surfaceId: open_item_account_fixture_js_1.balanceSurface,
                companyId: agent_world_js_1.COMPANY,
                partyId,
                currency: 'CAD',
                templateId,
            });
            const review = (target) => run((gateway, view) => gateway.review(view, target));
            const capture = (target, digestValue, occurrence = (0, node_crypto_1.randomUUID)(), predecessor = null) => run((gateway, view) => gateway.capture(view, target, digestValue, occurrence, predecessor, (0, document_gateway_js_1.documentDeadline)()));
            const publish = (id, who = 'manager') => run((gateway, view) => gateway.publish(view, agent_world_js_1.COMPANY, id, (0, document_gateway_js_1.documentDeadline)()), who);
            const download = (id) => fetch(new URL('/documents?' +
                new URLSearchParams({
                    mode: 'statement-download',
                    company: agent_world_js_1.COMPANY,
                    record: id,
                }), app.baseUrl), actor());
            const copies = (id) => pool.query('SELECT version_id,digest FROM platform.document_versions WHERE (tenant_id,environment_id,owner_scope,entity_id,record_id)=($1,$2,$3,$4,$5)', [tenantId, environmentId, agent_world_js_1.COMPANY, customer_statement_js_1.STATEMENT_ENTITY, id]);
            const clerkId = await app.runtime.entry.run(actor(), async (view) => view.principalId);
            const direct = async (work) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, clerkId]);
                    await client.query('SET LOCAL ROLE north_star_runtime');
                    return await work(client);
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            const counts = async () => (await pool.query(`SELECT (SELECT count(*) FROM ${table(open_item_fixture_js_1.APPLICATION)}) AS applications,
           (SELECT count(*) FROM ${table(open_item_fixture_js_1.CREDIT_APPLICATION)}) AS credits,
           (SELECT count(*) FROM platform.ledger_entries) AS journal,
           (SELECT count(*) FROM ${table(open_item_fixture_js_1.NS + ':entity.inventory_movement')}) AS movements`)).rows[0];
            const lift = await issue(aspen, 'fee_note', '1200.00', due);
            await issue(aspen, 'fee_note', '240.00', day);
            const cash = await issue(aspen, 'receipt', '700.00');
            const credit = await issue(aspen, 'credit_note', '150.00');
            await apply('receipt', cash, lift, '600.00');
            await apply('credit_note', credit, lift, '150.00');
            const aspenSelection = selection(aspen);
            const reviewed = await review(aspenSelection);
            strict_1.default.deepEqual([reviewed.net, reviewed.charges, reviewed.credit, reviewed.overdue], ['590.00', '690.00', '100.00', '450.00']);
            let original = '';
            let publishedBytes = Buffer.alloc(0);
            await t.test('identical captures and two recovering clerks share the published version', async () => {
                const before = await counts();
                const occurrence = (0, node_crypto_1.randomUUID)();
                const ids = await Promise.all([
                    capture(aspenSelection, reviewed.digest, occurrence),
                    capture(aspenSelection, reviewed.digest, occurrence),
                ]);
                strict_1.default.equal(ids[0], ids[1], 'an identical occurrence produced two captures');
                original = ids[0];
                strict_1.default.equal((await download(original)).status, 404, 'an unscanned capture appeared issued');
                strict_1.default.equal((await copies(original)).rowCount, 0);
                const replacement = {
                    ...template,
                    revisionId: template.revisionId.replace(/_1$/u, '_2'),
                    layout: template.layout.map((block) => block.kind === 'heading'
                        ? { ...block, text: 'Updated customer layout' }
                        : block),
                };
                const edited = await service.draft({
                    ...replacement,
                    kind: 'addDocumentTemplateRevision',
                    schemaVersion: 'northstar.document-template-revision/v1',
                    previousRevisionId: template.revisionId,
                }, 'visualBuilder');
                strict_1.default.equal(edited.status, 'drafted', JSON.stringify(edited));
                await service.approve(edited.patchId);
                await service.activate(edited.patchId);
                const companies = table(open_item_fixture_js_1.NS + ':entity.legal_entity');
                const companyName = (0, pg_1.escapeIdentifier)((0, storage_js_1.physicalNameFor)('column', open_item_fixture_js_1.NS + ':field.legal_entity_name'));
                await pool.query(`UPDATE ${companies} SET ${companyName}=$4,revision=revision+1
                  WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`, [tenantId, environmentId, agent_world_js_1.COMPANY, 'North Updated']);
                // Restart after capture and before publication, with a revised
                // template and printed company identity active.
                await app.close();
                app = await (0, composition_root_js_1.startComposedApplication)(options);
                const raced = await Promise.allSettled([
                    publish(original),
                    publish(original, 'buyer'),
                ]);
                // Both original responses are lost. Both original principals recover by capture ID.
                const receipts = await Promise.all([
                    publish(original),
                    publish(original, 'buyer'),
                ]);
                const reply = await download(original);
                strict_1.default.equal(reply.status, 200);
                publishedBytes = Buffer.from(await reply.arrayBuffer());
                const versions = await copies(original);
                strict_1.default.ok(raced.every(({ status }) => status === 'fulfilled'), 'a concurrent second publisher did not get the winner receipt');
                strict_1.default.deepEqual(receipts[0], receipts[1], 'recovering clerks got different versions');
                strict_1.default.equal(versions.rowCount, 1, 'one capture published multiple versions');
                strict_1.default.equal(digest(publishedBytes), versions.rows[0].digest);
                strict_1.default.deepEqual(await counts(), before, 'statement issuance wrote settlement, ledger or stock');
                const text = (0, document_pdf_text_js_1.documentPdfText)(publishedBytes);
                strict_1.default.match(text, /Aspen/u);
                strict_1.default.ok(text.includes(reviewed.company), 'recovery replaced the reviewed company identity');
                strict_1.default.doesNotMatch(text, /North Updated|Updated customer layout/u, 'recovery used the active template or brand');
                strict_1.default.match(text, /590\.00/u);
                strict_1.default.match(text, /690\.00/u);
                strict_1.default.match(text, /100\.00 credit/u);
                strict_1.default.match(text, /450\.00 debit/u);
                strict_1.default.match(text, /RC-000001\nNo document\s+date\nNo due date/u);
                strict_1.default.match(text, /FN-000001[\s\S]+FN-000002[\s\S]+RC-000001/u, 'PDF rows did not follow their retained ordinal');
            });
            await t.test('reprint preserves the 450 line and the browser issues a linked correction', async () => {
                strict_1.default.ok(original);
                await apply('receipt', cash, lift, '100.00');
                const currentReview = await review(aspenSelection);
                strict_1.default.equal(currentReview.overdue, '350.00');
                const downloaded = await download(original);
                strict_1.default.equal(downloaded.status, 200);
                const bytes = Buffer.from(await downloaded.arrayBuffer());
                strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(bytes), /450\.00 debit/u, 'the original 450 line changed on reprint');
                strict_1.default.equal(digest(bytes), digest(publishedBytes), 'reprint changed the published SHA-256');
                const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                    ? { channel: 'chrome' }
                    : {});
                try {
                    const context = await browser.newContext({
                        javaScriptEnabled: false,
                        viewport: { width: 390, height: 844 },
                    });
                    await context.addCookies([
                        {
                            name: 'northstar-demo-actor',
                            value: 'manager',
                            url: app.baseUrl,
                        },
                    ]);
                    const page = await context.newPage();
                    page.setDefaultTimeout(30_000);
                    const accountUrl = new URL('/?' +
                        new URLSearchParams({
                            surface: open_item_account_fixture_js_1.balanceSurface,
                            collectionCompany: agent_world_js_1.COMPANY,
                            account: aspen,
                            currency: 'CAD',
                        }), app.baseUrl);
                    await page.goto(accountUrl.href);
                    const reviewLink = page
                        .getByRole('link', {
                        name: 'Review corrected edition · Customer Statement',
                        exact: true,
                    })
                        .first();
                    await reviewLink
                        .waitFor({ timeout: 30_000 })
                        .catch(async () => {
                        const html = await page.content();
                        const at = html.indexOf('customer-statement-actions');
                        throw new Error('DIAG ' +
                            html.slice(Math.max(0, at - 1500), at + 1500) +
                            ' BOX ' +
                            JSON.stringify(await reviewLink.boundingBox()));
                    });
                    await reviewLink.click();
                    const preview = page.getByRole('link', {
                        name: 'Open preview PDF',
                    });
                    const url = await preview.getAttribute('href');
                    strict_1.default.ok(url);
                    const response = await context.request.get(new URL(url, app.baseUrl).href);
                    strict_1.default.equal(response.status(), 200, await response.text());
                    strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(await response.body()), /350\.00 debit/u);
                    await page
                        .getByRole('button', {
                        name: 'Issue corrected edition',
                        exact: true,
                    })
                        .click();
                    const correctedEntry = page.getByRole('listitem').filter({
                        hasText: /Edition 2 · Corrected edition · Issued/u,
                    });
                    await correctedEntry
                        .getByRole('link', { name: 'Download original PDF' })
                        .waitFor();
                    const history = await run((gateway, view) => gateway.history(view, agent_world_js_1.COMPANY, open_item_fixture_js_1.ACCOUNT, aspen, 'CAD'));
                    strict_1.default.deepEqual(history.map(({ edition, predecessor, issued }) => [
                        edition,
                        predecessor,
                        issued,
                    ]), [
                        [2, original, true],
                        [1, null, true],
                    ]);
                    const correction = await download(history[0].id);
                    strict_1.default.equal(correction.status, 200);
                    const corrected = Buffer.from(await correction.arrayBuffer());
                    strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(corrected), /350\.00 debit/u);
                    strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(corrected), /Edition 2/u);
                    strict_1.default.notEqual(digest(corrected), digest(publishedBytes));
                    await strict_1.default.rejects(capture(aspenSelection, currentReview.digest, (0, node_crypto_1.randomUUID)(), original), /edition already exists/u);
                }
                finally {
                    await browser.close();
                }
            });
            await t.test('two issued definitions compete for one business edition', async () => {
                const { recordId: customer } = await account('Competing definitions');
                await issue(customer, 'receipt', '75.00');
                const first = selection(customer);
                const other = selection(customer, alternate.templateId);
                const [firstReview, otherReview] = await Promise.all([
                    review(first),
                    review(other),
                ]);
                const attempts = await Promise.allSettled([
                    capture(first, firstReview.digest),
                    capture(other, otherReview.digest),
                ]);
                strict_1.default.equal(attempts.filter(({ status }) => status === 'fulfilled').length, 1, 'two definitions both claimed edition one');
                const denied = attempts.find((attempt) => attempt.status === 'rejected');
                strict_1.default.match(String(denied?.reason), /edition already exists/u);
            });
            await t.test('issue and void commits respect the capture snapshot', async () => {
                for (const action of ['issue', 'void']) {
                    const { recordId: customer } = await account('Race ' + action);
                    await issue(customer, 'fee_note', '140.00', due);
                    const receipt = await issue(customer, 'receipt', '15.00', undefined, action === 'void');
                    const head = await world().read('custom_receipt', receipt);
                    const target = selection(customer);
                    const before = await review(target);
                    const lock = await pool.connect();
                    let raced;
                    try {
                        await lock.query('BEGIN');
                        const charge = table(open_item_fixture_js_1.NS + ':entity.custom_fee_note');
                        await lock.query(`LOCK TABLE ${charge} IN ACCESS EXCLUSIVE MODE`);
                        const capturing = Promise.allSettled([
                            capture(target, before.digest),
                        ]);
                        const deadline = performance.now() + 30_000;
                        for (;;) {
                            const pending = await pool.query("SELECT 1 FROM pg_locks WHERE relation=$1::regclass AND mode='AccessShareLock' AND NOT granted", [charge]);
                            if (pending.rowCount)
                                break;
                            strict_1.default.ok(performance.now() < deadline, 'capture did not reach the locked source');
                            await new Promise((resolve) => setTimeout(resolve, 5));
                        }
                        const moved = await world().invoke('custom_receipt_action_' + action, {
                            recordId: receipt,
                            expectedRevision: head.revision,
                            arguments: action === 'issue' ? { total: '15.00' } : {},
                        });
                        strict_1.default.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
                        await lock.query('COMMIT');
                        raced = await capturing;
                    }
                    finally {
                        await lock.query('ROLLBACK');
                        lock.release();
                    }
                    const winner = raced[0];
                    if (winner.status === 'rejected')
                        throw winner.reason;
                    const stored = await pool.query('SELECT header FROM platform.customer_statement_captures WHERE capture_id=$1', [winner.value]);
                    strict_1.default.equal(stored.rows[0].header.net, before.net, 'capture mixed rows from both sides of the commit');
                    strict_1.default.notEqual((await review(target)).net, before.net);
                    await publish(winner.value);
                    await strict_1.default.rejects(capture(target, before.digest, (0, node_crypto_1.randomUUID)(), winner.value), /changed\. Review the statement again/u, 'stale review committed changed customer figures');
                }
            });
            await t.test('company scope and hidden credit refuse an incomplete customer copy', async () => {
                const south = (0, node_crypto_1.randomUUID)();
                const other = await world().invoke('legal_entity_create', {
                    recordId: south,
                    relations: {},
                    values: {
                        [open_item_fixture_js_1.NS + ':field.legal_entity_code']: 'SOUTH',
                        [open_item_fixture_js_1.NS + ':field.legal_entity_name']: 'South',
                        [open_item_fixture_js_1.NS + ':field.legal_entity_is_default']: false,
                        [open_item_fixture_js_1.NS + ':field.legal_entity_status']: open_item_fixture_js_1.NS + ':option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(other.outcome, 'succeeded', JSON.stringify(other));
                const customer = (await account('Shared company customer'))
                    .recordId;
                const target = selection(customer);
                const credit = await issue(customer, 'receipt', '77.00');
                const relation = table(open_item_fixture_js_1.RECEIPT);
                const names = await pool.query("SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum", [relation]);
                const columns = names.rows.map(({ attname }) => attname);
                await pool.query(`INSERT INTO ${relation} (${columns.map(pg_1.escapeIdentifier)})
                SELECT ${columns.map((column) => (column === 'legal_entity_id' ? '$1::uuid' : (0, pg_1.escapeIdentifier)(column)))}
                FROM ${relation} WHERE (legal_entity_id,record_id)=($2,$3)`, [south, agent_world_js_1.COMPANY, credit]);
                strict_1.default.equal((await review(target)).credit, '77.00', 'South credit leaked into the North statement');
                await strict_1.default.rejects(review({ ...target, companyId: south }), /statement is unavailable/u);
                // North's frozen statement is invisible when asked for under South.
                const northCapture = await capture(target, (await review(target)).digest);
                await publish(northCapture);
                const readHeader = (company) => direct((client) => client.query("SELECT platform.read_statement_header($1,$2,'view') AS capture", [company, northCapture]));
                const readBytes = (company) => direct((client) => client.query('SELECT * FROM platform.download_customer_statement($1,$2)', [company, northCapture]));
                strict_1.default.ok((await readHeader(agent_world_js_1.COMPANY)).rows[0].capture, 'North could not read its own statement header');
                strict_1.default.equal((await readBytes(agent_world_js_1.COMPANY)).rowCount, 1, 'North could not read its own statement bytes');
                strict_1.default.equal((await readHeader(south)).rows[0].capture, null, 'North capture was readable under South');
                strict_1.default.equal((await readBytes(south)).rowCount, 0, 'North capture bytes were readable under South');
                const permission = (0, declared_report_js_1.reportColumnPermission)(open_item_fixture_js_1.NS + ':field.custom_receipt_balance');
                const revoke = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
               WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL RETURNING role_id`, [tenantId, environmentId, permission]);
                strict_1.default.ok(revoke.rowCount);
                await strict_1.default.rejects(review(target), /statement is unavailable/u, 'hidden credit was omitted from a customer copy');
                await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
               WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND role_id=ANY($4::uuid[])`, [
                    tenantId,
                    environmentId,
                    permission,
                    revoke.rows.map((r) => r.role_id),
                ]);
            });
            await t.test('PDF contains 100 rows and refuses 101 by name', async () => {
                const { recordId: customer } = await account('Large account');
                const first = await issue(customer, 'receipt', '1.00');
                await cloneReceipts(pool, fixture.authored, first, 2, 100);
                const target = selection(customer);
                const exact = await review(target);
                strict_1.default.equal(exact.lineCount, 100);
                const id = await capture(target, exact.digest);
                await publish(id);
                const reply = await download(id);
                strict_1.default.equal(reply.status, 200);
                const text = (0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await reply.arrayBuffer()));
                strict_1.default.match(text, /credit on account/u);
                for (let row = 2; row <= 100; row++)
                    strict_1.default.ok(text.includes('CAP-' + String(row).padStart(3, '0')), 'PDF omitted receipt ' + row);
                await cloneReceipts(pool, fixture.authored, first, 101, 101);
                await strict_1.default.rejects(review(target), /at most 100 lines\.$/u);
            });
            await t.test('a company name with a slash issues and publishes', async () => {
                const companies = table(open_item_fixture_js_1.NS + ':entity.legal_entity');
                const companyName = (0, pg_1.escapeIdentifier)((0, storage_js_1.physicalNameFor)('column', open_item_fixture_js_1.NS + ':field.legal_entity_name'));
                const rename = (name) => pool.query(`UPDATE ${companies} SET ${companyName}=$4,revision=revision+1
                    WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`, [tenantId, environmentId, agent_world_js_1.COMPANY, name]);
                await rename('North O/A');
                try {
                    const { recordId: customer } = await account('Slash customer');
                    await issue(customer, 'fee_note', '65.00', due);
                    const target = selection(customer);
                    const id = await capture(target, (await review(target)).digest);
                    await publish(id);
                    const reply = await download(id);
                    strict_1.default.equal(reply.status, 200, 'a slash in the company name');
                    strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await reply.arrayBuffer())), /North O\/A/u);
                }
                finally {
                    await rename('North Updated');
                }
            });
            await t.test('a statement the PDF cannot print is refused before its edition is claimed', async () => {
                const { recordId: customer } = await account('Łódź Rentals');
                await issue(customer, 'fee_note', '90.00', due);
                const target = selection(customer);
                const reviewedName = await review(target);
                await strict_1.default.rejects(capture(target, reviewedName.digest), /cannot render/u, 'an unprintable statement claimed an edition');
                const claimed = await pool.query('SELECT 1 FROM platform.customer_statement_captures WHERE party_id=$1', [customer]);
                strict_1.default.equal(claimed.rowCount, 0, 'an edition was left pending');
            });
            await t.test('one occurrence replays its capture and refuses different input', async () => {
                const { recordId: customer } = await account('Replay customer');
                await issue(customer, 'fee_note', '55.00', due);
                const target = selection(customer);
                const reviewedReplay = await review(target);
                const occurrence = (0, node_crypto_1.randomUUID)();
                const first = await capture(target, reviewedReplay.digest, occurrence);
                strict_1.default.equal(await capture(target, reviewedReplay.digest, occurrence), first, 'a replayed occurrence made a second capture');
                await strict_1.default.rejects(capture(target, '0'.repeat(64), occurrence), /different input/u, 'one occurrence accepted different input');
            });
            await t.test('rollback retains original PDF and a revoked originating amount blocks every reader', async () => {
                const retired = await service.draft({
                    kind: 'retireDocumentTemplate',
                    schemaVersion: 'northstar.document-template-retire/v1',
                    templateId: template.templateId,
                    previousRevisionId: template.revisionId.replace(/_1$/u, '_2'),
                }, 'visualBuilder');
                strict_1.default.equal(retired.status, 'drafted', JSON.stringify(retired));
                await service.approve(retired.patchId);
                await service.activate(retired.patchId);
                const afterRetire = await download(original);
                strict_1.default.equal(afterRetire.status, 200);
                strict_1.default.equal(digest(Buffer.from(await afterRetire.arrayBuffer())), digest(publishedBytes), 'the issued PDF changed after its template was retired');
                const previous = (await service.status()).activeReleaseRoot;
                await service.rollback();
                strict_1.default.notEqual((await service.status()).activeReleaseRoot, previous);
                const restored = await download(original);
                strict_1.default.equal(restored.status, 200);
                strict_1.default.equal(digest(Buffer.from(await restored.arrayBuffer())), digest(publishedBytes), 'the issued PDF changed after rollback');
                const getHeader = () => direct((client) => client.query("SELECT platform.read_statement_header($1,$2,'view') AS capture", [agent_world_js_1.COMPANY, original]));
                const getChildren = () => direct((client) => client.query("SELECT ordinal,line FROM platform.read_statement_children($1,$2,'view')", [agent_world_js_1.COMPANY, original]));
                const getPdf = () => direct((client) => client.query('SELECT * FROM platform.download_customer_statement($1,$2)', [agent_world_js_1.COMPANY, original]));
                strict_1.default.ok((await getHeader()).rows[0].capture);
                strict_1.default.equal((await getChildren()).rowCount, 3);
                strict_1.default.equal((await getPdf()).rowCount, 1);
                const permission = (0, declared_report_js_1.reportColumnPermission)(open_item_fixture_js_1.NS + ':field.custom_fee_note_balance');
                const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
           WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)`, [tenantId, environmentId, permission]);
                strict_1.default.ok(revoked.rowCount);
                strict_1.default.equal((await getHeader()).rows[0].capture, null, 'frozen header exposed the revoked amount');
                strict_1.default.equal((await getChildren()).rowCount, 0, 'frozen children exposed the revoked amount');
                strict_1.default.equal((await getPdf()).rowCount, 0, 'revoked reader obtained the published PDF bytes');
                strict_1.default.equal((await download(original)).status, 404);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
async function cloneReceipts(pool, authored, original, start, end) {
    const relation = table(open_item_fixture_js_1.RECEIPT);
    const names = await pool.query("SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum", [relation]);
    const item = authored.openItems.find((entry) => entry.entityId === open_item_fixture_js_1.RECEIPT);
    const number = (0, storage_js_1.physicalNameFor)('column', item.numberFieldId);
    const columns = names.rows.map(({ attname }) => attname);
    const values = columns.map((column) => column === 'record_id'
        ? 'gen_random_uuid()'
        : column === number
            ? "'CAP-' || lpad(series::text,3,'0')"
            : (0, pg_1.escapeIdentifier)(column));
    await pool.query(`INSERT INTO ${relation} (${columns.map(pg_1.escapeIdentifier)})
     SELECT ${values} FROM ${relation} CROSS JOIN generate_series($2::int,$3::int) series
     WHERE record_id=$1`, [original, start, end]);
}
