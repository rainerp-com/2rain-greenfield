"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-777 (estimate 120 s)
/**
 * ROLE-PDF-1: "May make and open papers of records it reads whole" on a role
 * held in one company. A clerk makes the quote of a hire, a technician the
 * sheet of an own job. What they may not read makes no paper and opens none,
 * whoever made it, and nothing else comes with the tick.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const document_attachments_js_1 = require("../../packages/postgres-provider/src/document-attachments.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const role_papers_js_1 = require("../helpers/role-papers.js");
const parsed = (patch) => {
    const result = (0, index_js_1.parseCustomizationPatch)(patch);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const TYPES = parsed({ kind: 'changeSet', patches: role_papers_js_1.PAPER_TYPES });
const applied = (0, index_js_1.applyCustomizationPatches)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [TYPES], undefined, true);
strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
const targets = (0, targets_js_1.documentOffers)((0, catalog_definition_js_1.catalogDefinition)(applied.authored))
    .documentTemplateTargets ?? [];
const quote = (0, role_papers_js_1.paperOf)(targets, 'hire', role_papers_js_1.QUOTE);
const sheet = (0, role_papers_js_1.paperOf)(targets, 'job', role_papers_js_1.SHEET);
(0, node_test_1.default)('a role makes and opens papers of records it reads whole, and nothing else', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('role-papers', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, combined_business_js_1.installableRelease)([
            TYPES,
            ...[quote, sheet, ...role_papers_js_1.TECHNICIAN].map(parsed),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'role-papers',
        documentDemoScanner: true,
    });
    try {
        const { runtime } = app;
        const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database));
        const company = agent_world_js_1.COMPANY;
        const { add, as, at, documents, environmentId, farm, files, hold, inOrder, make, open, papers, party, person, refused, tenantId, whole, } = await (0, role_papers_js_1.rolePapers)({ pool, runtime, world });
        const target = await farm();
        let clerks;
        let managers;
        await t.test('the clerk makes the quote and opens it', async () => {
            await hold(role_papers_js_1.HIRE, ['makePapers']);
            clerks = await make(target, quote);
            whole(await open(target, clerks));
            managers = await make(target, quote, 'manager');
            // One that somebody else made is asked the same, and opens.
            const theirs = await open(target, managers);
            whole(theirs);
            strict_1.default.equal(await open(target, clerks), theirs);
            strict_1.default.deepEqual((await files(target)).sort(), [clerks.versionId, managers.versionId].sort());
        });
        await t.test('and nothing else comes with the tick', async () => {
            const photo = await add(target, 'manager');
            strict_1.default.ok((await files(target, 'manager')).includes(photo.versionId));
            strict_1.default.ok(!(await files(target)).includes(photo.versionId));
            await refused(open(target, photo), 404, role_papers_js_1.GONE);
            await refused(add(target), 404, role_papers_js_1.GONE);
            // Of the company nothing but its name on the paper.
            await strict_1.default.rejects(as((view) => runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${role_papers_js_1.NS}query.legal_entity_get`,
                arguments: { recordId: company },
            })), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            await refused(as((view) => documents.previewTemplate(view, target, quote.templateId, new AbortController().signal)), 403, document_attachments_js_1.PAPER_NOT_PREVIEWED);
            // The email of a paper is the one caller that nobody can answer.
            await refused(as((view) => documents.generate(view, target, quote.templateId, (0, node_crypto_1.randomUUID)(), new AbortController().signal)), 403, document_attachments_js_1.PAPER_NOT_EMAILED);
            // The other ticks do not bring it.
            await hold(role_papers_js_1.HIRE, ['addFiles', 'openFiles']);
            strict_1.default.deepEqual(await files(target), [photo.versionId]);
            await refused(open(target, clerks), 404, role_papers_js_1.GONE);
        });
        await t.test('a line, a linked name or a type that is not read makes no paper and opens none', async () => {
            const before = await papers();
            for (const [missing, choices, said] of [
                ['custom_hire_lines', ['makePapers'], role_papers_js_1.GONE],
                ['custom_client', ['makePapers'], role_papers_js_1.GONE],
                // With files too, it is told as it was before this tick.
                ['custom_client', ['makePapers', 'openFiles'], role_papers_js_1.NOT_SEEN],
            ]) {
                await hold(role_papers_js_1.HIRE.filter((one) => one !== missing), choices);
                await strict_1.default.rejects(make(target, quote), (error) => {
                    strict_1.default.ok(error instanceof document_gateway_js_1.DocumentRequestError, String(error));
                    strict_1.default.deepEqual([error.status, error.message], [403, document_attachments_js_1.PAPER_NOT_WHOLE]);
                    strict_1.default.equal(error.ask, undefined, 'a paper in part is offered');
                    return true;
                });
                strict_1.default.ok(!(await files(target)).includes(managers.versionId));
                await refused(open(target, managers), 404, said);
            }
            strict_1.default.equal(await papers(), before, 'a paper was kept');
            // The tick in one role, the type in another.
            await hold(role_papers_js_1.HIRE, []);
            await hold(role_papers_js_1.JOB, ['makePapers'], { alone: false });
            await refused(make(target, quote), 404, role_papers_js_1.GONE);
            await refused(open(target, managers), 404, role_papers_js_1.GONE);
            // Who holds everything is asked as before: what is left out is
            // named, and a second press makes it.
            strict_1.default.equal((await files(target, 'manager')).includes(clerks.versionId), true);
        });
        await t.test('by clicking, on the page of the hire', async () => {
            // A role names the read of its own company to work in it at all.
            const own = [...role_papers_js_1.HIRE, 'legal_entity'];
            await hold(own, ['makePapers']);
            const installed = [
                test_1.chromium.executablePath(),
                '/opt/pw-browsers/chromium',
                '/usr/bin/google-chrome',
            ].find((path) => (0, node_fs_1.existsSync)(path));
            const browser = await test_1.chromium.launch(installed ? { executablePath: installed } : {});
            try {
                const context = await browser.newContext();
                await context.addCookies([
                    {
                        name: 'northstar-demo-actor',
                        value: 'buyer',
                        url: app.baseUrl,
                    },
                ]);
                const page = await context.newPage();
                const faults = [];
                page.on('pageerror', (error) => faults.push(error.message));
                const panel = page.locator('details[data-documents]');
                const visit = async () => {
                    await page.goto(`${app.baseUrl}/?${new URLSearchParams({
                        surface: target.surfaceId,
                        record: target.recordId,
                        [`${role_papers_js_1.NS}parameter.custom_hire_get_legal_entity_scope`]: company,
                    }).toString()}`);
                    await panel.locator('summary').click();
                };
                await visit();
                const rows = panel.locator('[data-document-rows] li');
                await rows.first().waitFor();
                const before = await rows.count();
                await panel.getByRole('button', { name: 'Generate PDF' }).click();
                await page.getByText('PDF attached.').waitFor();
                await visit();
                await rows.nth(before).waitFor();
                strict_1.default.match(await rows.first().innerText(), /Quote Hire 7\.pdf/u);
                // The client taken away while the page is open: said in words.
                await hold(own.filter((one) => one !== 'custom_client'), ['makePapers']);
                await panel.getByRole('button', { name: 'Generate PDF' }).click();
                await page.getByText(document_attachments_js_1.PAPER_NOT_WHOLE).waitFor();
                strict_1.default.deepEqual(faults, []);
            }
            finally {
                await browser.close();
            }
        });
        await t.test('the technician: own jobs only', async () => {
            const me = await party('Sam Own', true);
            const colleague = await party('Robin Other');
            const job = async (name, technician) => {
                const { recordId } = await world.create('custom_job', { name, finding: 'Worn belt' }, { technician });
                await world.create('custom_job_lines', { line_number: '1', done: 'Belt changed' }, { parent: recordId });
                return at('job', recordId);
            };
            const [mine, theirs] = [
                await job('Job 1', me),
                await job('Job 2', colleague),
            ];
            const kept = await make(theirs, sheet, 'manager');
            await hold(role_papers_js_1.JOB, ['makePapers'], { key: 'technician' });
            const own = await make(mine, sheet);
            inOrder(await open(mine, own), [
                'Job 1',
                'Worn belt',
                'Belt changed',
            ]);
            strict_1.default.deepEqual(await files(mine), [own.versionId]);
            // Another's job, and one that does not exist, are refused alike.
            for (const other of [theirs, at('job', (0, node_crypto_1.randomUUID)())]) {
                await refused(make(other, sheet), 404, role_papers_js_1.GONE);
                await refused(files(other), 404, role_papers_js_1.GONE);
                await refused(open(other, kept), 404, role_papers_js_1.GONE);
            }
            await refused(open(mine, kept), 404, role_papers_js_1.GONE);
        });
        await t.test('two companies: a role of one makes none of the other', async () => {
            const otherId = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke('legal_entity_create', {
                recordId: otherId,
                values: {
                    [`${role_papers_js_1.NS}field.legal_entity_code`]: 'EAST',
                    [`${role_papers_js_1.NS}field.legal_entity_name`]: 'East company',
                    [`${role_papers_js_1.NS}field.legal_entity_status`]: `${role_papers_js_1.NS}option.legal_entity_status_active`,
                    [`${role_papers_js_1.NS}field.legal_entity_is_default`]: false,
                },
                relations: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const east = (0, agent_world_js_1.worldOver)(runtime, String(c.database), '', 'role-papers', otherId);
            const theirs = at('hire', (await east.create('custom_hire', {
                name: 'Hire E',
                price: '80.75',
            })).recordId, otherId);
            const kept = await make(theirs, quote, 'manager');
            await hold(role_papers_js_1.HIRE, ['makePapers'], { at: otherId });
            const made = await open(theirs, await make(theirs, quote));
            inOrder(made, ['East company', 'Hire E', '80.75']);
            await refused(make(target, quote), 404, role_papers_js_1.GONE);
            await refused(open(target, managers), 404, role_papers_js_1.GONE);
            await hold(role_papers_js_1.HIRE, ['makePapers']);
            strict_1.default.ok(!(await open(target, managers)).includes('East company'));
            await refused(make(theirs, quote), 404, role_papers_js_1.GONE);
            await refused(open(theirs, kept), 404, role_papers_js_1.GONE);
            await refused(files(theirs), 404, role_papers_js_1.GONE);
            // The read here, the tick there.
            await hold(role_papers_js_1.HIRE, []);
            await hold(role_papers_js_1.HIRE, ['makePapers'], { at: otherId, alone: false });
            await refused(make(target, quote), 404, role_papers_js_1.GONE);
        });
        await t.test('the tick taken off counts at the next press', async () => {
            const role = await hold(role_papers_js_1.HIRE, ['makePapers']);
            strict_1.default.ok((await files(target)).includes(managers.versionId));
            const off = () => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = now()
                WHERE role_id = $1 AND permission_id LIKE '%:permission.document_paper_%'`, [role]);
            const before = await papers();
            // Taken off while the page is open and the press is on its way.
            await strict_1.default.rejects(as(async (view) => {
                await off();
                return documents.generate(view, target, quote.templateId, (0, node_crypto_1.randomUUID)(), new AbortController().signal, undefined, null);
            }));
            await refused(make(target, quote), 404, role_papers_js_1.GONE);
            await refused(open(target, managers), 404, role_papers_js_1.GONE);
            await refused(files(target), 404, role_papers_js_1.GONE);
            strict_1.default.equal(await papers(), before);
        });
        await t.test('the database itself keeps to whole papers of this company', async () => {
            await hold(role_papers_js_1.HIRE, ['makePapers'], { key: 'desk' });
            // Jobs are read through another role, which has no tick.
            await hold(role_papers_js_1.JOB, [], { alone: false, key: 'desk' });
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)", [tenantId, environmentId, person]);
                const opens = async (change = 'v.generated_source') => (await client.query(`SELECT platform.document_paper_by_tick(${change},v.release_id,v.owner_scope,v.entity_id,v.record_id,false) AS opens
                       FROM platform.document_versions v WHERE v.version_id=$1`, [managers.versionId])).rows[0].opens;
                strict_1.default.equal(await opens(), true);
                strict_1.default.equal(await opens(`v.generated_source||'{"leftOut":["0"]}'`), false, 'a paper with parts left out opens');
                strict_1.default.equal(await opens(`jsonb_set(v.generated_source,'{companyBrandSource,rows,0,recordId}',to_jsonb(gen_random_uuid()))`), false, 'a paper with another company’s name opens');
                strict_1.default.equal(await opens(`jsonb_set(v.generated_source,'{companyBrandSource,fields}',(v.generated_source#>'{companyBrandSource,fields}')||'[{"fieldId":"${role_papers_js_1.NS}field.legal_entity_code"}]')`), false, 'more of the company than its name opens');
                const held = async (scope, of) => (await client.query("SELECT platform.document_fields($1,$2,'paper') IS NOT NULL AS held", [scope, of])).rows[0].held;
                strict_1.default.equal(await held(company, (0, role_papers_js_1.entity)('hire')), true);
                strict_1.default.equal(await held('shared', (0, role_papers_js_1.entity)('hire')), false);
                strict_1.default.equal(await held(company, (0, role_papers_js_1.entity)('job')), false);
                const names = async (of) => (await client.query('SELECT name FROM platform.document_paper_company($1,$2)', [company, of])).rows.length;
                strict_1.default.equal(await names((0, role_papers_js_1.entity)('hire')), 1);
                strict_1.default.equal(await names((0, role_papers_js_1.entity)('job')), 0, 'the name of the company is given without the tick');
                strict_1.default.equal(await held(company, 'northstar.documents:entity.customer_statement'), false);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        });
    }
    finally {
        await app.close();
    }
}));
