"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-682 (estimate 220 s)
/**
 * PAPER-NAMES-1, clicked: the owner designs a packing slip and a work order on
 * the Customize form, choosing fields of linked records by the words of the
 * lists, reads what the approver reads, approves and goes live; a person opens
 * the slip and the job and makes both papers.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const paper_names_design_js_1 = require("../helpers/paper-names-design.js");
const postgres_js_1 = require("../helpers/postgres.js");
const TYPES = [paper_names_design_js_1.SLIP_TYPES, paper_names_design_js_1.JOB_TYPES].map((patches) => {
    const result = (0, index_js_1.parseCustomizationPatch)({ kind: 'changeSet', patches });
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
});
/** Where a person wants to look at the pages and papers; unset in CI. */
const SHOW = process.env.PAPER_NAMES_SHOW;
(0, node_test_1.default)('a person designs a packing slip and a work order by clicking, and makes both', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('paper-names-clicks', async ({ connection: c, pool }) => {
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'paper-names-clicks',
            compiledApplication: (0, combined_business_js_1.installableRelease)(TYPES),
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
                deviceScaleFactor: SHOW ? 2 : 1,
            });
            const faults = [];
            page.on('pageerror', (error) => faults.push(error.message));
            const main = page.locator('main');
            const show = async (name, of = page) => {
                if (!SHOW)
                    return;
                (0, node_fs_1.mkdirSync)(SHOW, { recursive: true });
                await of.screenshot({
                    path: (0, node_path_1.join)(SHOW, `${name}.png`),
                    fullPage: name.startsWith('form'),
                });
            };
            const design = async (type, name, fields, table, words) => {
                await page.goto(`${app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: (0, paper_names_design_js_1.entity)(type) }).toString()}`);
                const form = page.locator('[data-customize-form="addDocumentTemplateRevision"]');
                await form.getByLabel('Template name').fill(name);
                await form
                    .getByLabel('Document kind')
                    .selectOption({ label: 'Work order' });
                await form.getByLabel('Heading', { exact: true }).fill(name);
                for (const [index, label] of fields.entries())
                    await form
                        .locator(`select[name="field_${String(index)}"]`)
                        .selectOption({ label: `${label} (custom ${type} get)` });
                if (table) {
                    const lines = form.locator('details').filter({
                        has: page.locator('summary', { hasText: 'Line table' }),
                    });
                    await lines.locator('summary').click();
                    await lines.getByLabel('Table heading').fill(table.heading);
                    for (const [index, label] of table.columns.entries())
                        await lines
                            .locator(`select[name="column_${String(index)}"]`)
                            .selectOption({ label: `Lines · ${label}` });
                }
                await show(`form-${type}`);
                await form
                    .getByRole('button', { name: 'Draft template revision' })
                    .click({ timeout: 120_000 });
                const told = await main.innerText();
                for (const one of words)
                    strict_1.default.ok(told.includes(one), `${one} in:\n${told}`);
                await show(`approver-${type}`);
                await main
                    .getByRole('button', { name: 'Approve' })
                    .click({ timeout: 180_000 });
                await main
                    .getByRole('button', { name: 'Activate now' })
                    .click({ timeout: 180_000 });
                strict_1.default.match(await main.innerText(), /The change is live/u);
            };
            await design('slip', 'Packing slip', ['Name', 'Client · Name', 'Client · Address', 'Request · Name'], {
                heading: 'In the box',
                columns: ['Quantity', 'Part · SKU', 'Part · Item name'],
            }, [
                '“Client · Address”',
                'rights of the person who makes the paper',
                'never reads those records again',
            ]);
            await design('job', 'Work order', [
                'Name',
                'Machine · Serial number',
                'Machine · Site · Name',
                'Machine · Site · Address',
            ], null, ['“Machine · Site · Name”', 'then Site, linked by']);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const filter = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke('item_create', {
                recordId: filter,
                values: {
                    'northstar.app:field.item_name': 'Filter 10 inch',
                    'northstar.app:field.item_sku': 'F-10',
                    'northstar.app:field.item_base_unit': 'EA',
                },
                relations: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const add = async (...[local, values, links]) => (await world.create(`custom_${local}`, values, links)).recordId;
            const client = await add('client', {
                name: 'Maple Farm',
                address: '12 Hill Road',
            });
            const request = await add('request', { name: 'Order 7' }, { client });
            await add('request_lines', { line_number: '1', quantity: '6' }, { parent: request, part: filter });
            const slip = await add('slip', { name: 'Slip 1' }, { client, request });
            await add('slip_lines', { line_number: '1', quantity: '3' }, { parent: slip, part: filter });
            const site = await add('site', {
                name: 'North barn',
                address: '4 Mill Lane',
            });
            const machine = await add('machine', { name: 'Loader 7', serial_number: 'SN-4471' }, { site });
            const job = await add('job', { name: 'Job 9' }, { machine });
            const makes = async (type, record) => {
                await page.goto(`${app.baseUrl}/?${new URLSearchParams({
                    surface: `northstar.app:surface.custom_${type}_detail`,
                    record,
                    [`northstar.app:parameter.custom_${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                }).toString()}`);
                const panel = page.locator('details[data-documents]');
                await panel.locator('summary').click();
                await panel.getByRole('button', { name: 'Generate PDF' }).click();
                await page.getByText('PDF attached.').waitFor();
                await show(`record-${type}`);
                const { rows } = await pool.query(`SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                USING (tenant_id,environment_id,owner_scope,digest) WHERE v.record_id=$1`, [record]);
                strict_1.default.equal(rows.length, 1);
                if (SHOW)
                    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(SHOW, `${type}.pdf`), rows[0].bytes);
                return (0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes);
            };
            const packing = await makes('slip', slip);
            for (const one of [
                'Client · Name: Maple Farm',
                'Client · Address: 12 Hill Road',
                'Request · Name: Order 7',
                'F-10',
                'Filter 10 inch',
            ])
                strict_1.default.ok(packing.includes(one), `${one} in:\n${packing}`);
            const box = packing.slice(packing.indexOf('In the box'));
            strict_1.default.match(box, /(^|\D)3(\D|$)/u);
            strict_1.default.doesNotMatch(box, /(^|\D)6(\D|$)/u);
            const work = await makes('job', job);
            for (const one of [
                'Machine · Serial number: SN-4471',
                'Machine · Site · Name: North barn',
                'Machine · Site · Address: 4 Mill Lane',
            ])
                strict_1.default.ok(work.includes(one), `${one} in:\n${work}`);
            strict_1.default.deepEqual(faults, []);
        }
        finally {
            await browser?.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
