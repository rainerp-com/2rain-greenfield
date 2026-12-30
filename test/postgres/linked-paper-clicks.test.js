"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-429 (estimate 300 s)
/**
 * PAPERS-LINKED-1, clicked: the owner designs the paper of a job on the
 * Customize form, reads what the approver reads, approves and goes live; a
 * person opens the job, sees its total and makes the paper with that total. One
 * who may not see the sections is asked first, and only a second press makes
 * the paper without them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const postgres_js_1 = require("../helpers/postgres.js");
const TYPES = (0, index_js_1.parseCustomizationPatch)({ kind: 'changeSet', patches: linked_paper_design_js_1.JOB.type });
(0, node_test_1.default)('a person designs a paper of linked records by clicking, and another makes it', { timeout: 900_000 }, async () => {
    strict_1.default.equal(TYPES.status, 'parsed', JSON.stringify(TYPES));
    await (0, postgres_js_1.withEphemeralPostgres)('linked-paper-clicks', async ({ connection: c, pool }) => {
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'linked-paper-clicks',
            compiledApplication: (0, combined_business_js_1.installableRelease)([
                TYPES.patch,
            ]),
            port: 0,
            documentDemoScanner: true,
        });
        const installed = [
            test_1.chromium.executablePath(),
            '/opt/pw-browsers/chromium',
            '/usr/bin/google-chrome',
        ].find((path) => (0, node_fs_1.existsSync)(path));
        let browser;
        try {
            browser = await test_1.chromium.launch(installed ? { executablePath: installed } : {});
            const page = await browser.newPage({
                viewport: { width: 1280, height: 900 },
            });
            const faults = [];
            page.on('pageerror', (error) => faults.push(error.message));
            const main = page.locator('main');
            await page.goto(`${app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: linked_paper_design_js_1.JOB.entity }).toString()}`);
            const form = page.locator('[data-customize-form="addDocumentTemplateRevision"]');
            const linked = form.locator('details').filter({
                has: page.locator('summary', { hasText: 'Records that link here' }),
            });
            const under = form.locator('details').filter({
                has: page.locator('summary', { hasText: 'Under the tables' }),
            });
            const section = (label) => ({
                label: `Section (Job) · ${label}`,
            });
            await form.getByLabel('Template name').fill('Job paper');
            await form.getByLabel('Heading', { exact: true }).fill('Our offer');
            await form
                .locator('select[name="field_0"]')
                .selectOption({ label: 'Name (custom job get)' });
            await linked.locator('summary').click();
            await linked.getByLabel('Table heading').fill('What we will build');
            for (const [name, label] of [
                ['linked_0', 'Name'],
                ['linked_1', 'Price'],
                ['linkedOrder', 'Position'],
                ['linkedSum', 'Price'],
            ])
                await linked
                    .locator(`select[name="${name}"]`)
                    .selectOption(section(label));
            await linked
                .locator('select[name="linkedLine_0"]')
                .selectOption({ label: 'Section (Job) · Parts · What' });
            await under.locator('summary').click();
            await under
                .locator('select[name="under_0"]')
                .selectOption({ label: 'Discount (custom job get)' });
            await under.locator('select[name="under_1"]').selectOption({
                label: 'Agreed total, worked out (custom job get)',
            });
            await form
                .getByRole('button', { name: 'Draft template revision' })
                .click({ timeout: 120_000 });
            const told = await main.innerText();
            for (const words of [
                'every record of Section that links here',
                'in order of “Position”',
                'adds up “Price” as “Total”',
                'Under each of them it shows Parts',
                'the figure “Agreed total”',
                'named to them first and left out only when they agree',
            ])
                strict_1.default.ok(told.includes(words), `${words} in:\n${told}`);
            await main
                .getByRole('button', { name: 'Approve' })
                .click({ timeout: 180_000 });
            await main
                .getByRole('button', { name: 'Activate now' })
                .click({ timeout: 180_000 });
            strict_1.default.match(await main.innerText(), /The change is live/u);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const job = (await world.create('custom_job', { name: 'Gate', discount: '-30' })).recordId;
            for (const [index, [name, price]] of [
                ['Posts', '2400'],
                ['Frame', '1500'],
                ['Doors', '700'],
            ].entries())
                await world.create('custom_section', { name: name, position: String(index), price: price }, { job });
            const open = async () => {
                await page.goto(`${app.baseUrl}/?${new URLSearchParams({
                    surface: 'northstar.app:surface.custom_job_detail',
                    record: job,
                    'northstar.app:parameter.custom_job_get_legal_entity_scope': agent_world_js_1.COMPANY,
                }).toString()}`);
                const panel = page.locator('details[data-documents]');
                await panel.locator('summary').click();
                return panel;
            };
            const press = (panel) => panel.getByRole('button', { name: 'Generate PDF' }).click();
            const papers = async () => (await pool.query(`SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                  USING (tenant_id,environment_id,owner_scope,digest)
                  WHERE v.record_id=$1 ORDER BY v.created_at`, [job])).rows.map(({ bytes }) => (0, document_pdf_text_js_1.documentPdfText)(bytes));
            const seen = await open();
            strict_1.default.match(await main.innerText(), /Agreed total\s+4,?570(?:\.00)?\s/u, 'the page says its total');
            await press(seen);
            await page.getByText('PDF attached.').waitFor();
            const [whole] = await papers();
            strict_1.default.ok(whole.includes('What we will build'), whole);
            strict_1.default.ok(whole.includes('Agreed total: 4,570.00'), whole);
            await pool.query("UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id='northstar.app:permission.custom_section_read' AND revoked_at IS NULL");
            const asked = await open();
            await press(asked);
            await page.getByText('This paper leaves out').waitFor();
            strict_1.default.match(await asked.locator('[data-documents-status]').innerText(), /“What we will build”, “Agreed total”\. Nothing was made\. Press Generate PDF again to make it without them\./u);
            strict_1.default.equal((await papers()).length, 1, 'made before the yes');
            await press(asked);
            await page.getByText('PDF attached.').waitFor();
            const [, without] = await papers();
            strict_1.default.ok(without.includes('Discount: -30.00'), without);
            strict_1.default.ok(!without.includes('Agreed total'), without);
            strict_1.default.deepEqual(faults, []);
        }
        finally {
            await browser?.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
