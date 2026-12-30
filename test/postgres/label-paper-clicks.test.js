"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-737 (estimate 300 s)
/**
 * SCAN-1 slice 3 in Chromium and over HTTP, on a record type no line of the
 * program names: a tea house makes a label for its kettles in Customize and
 * prints it from a kettle's page. The label has the kettle's own name and its
 * own code. A kettle without a code gets none, another company's kettle is told
 * to nobody, who may not open papers prints none, and no label is kept.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const postgres_js_1 = require("../helpers/postgres.js");
const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const ENTITY = `${N}entity.${KETTLES}`;
const DESIGN = [
    {
        kind: 'addRecordType',
        label: 'Kettles',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    { kind: 'declareRecordCodes', entity: ENTITY, codes: 'addAndMake' },
];
(0, node_test_1.default)('a tea house makes a label for its kettles and prints it, by clicking', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('label-paper-clicks', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        await pool.query(`ALTER DATABASE ${String(c.database)} SET north_star.isolated_document_demo = 'on'`);
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(DESIGN),
            databaseUrl,
            documentDemoScanner: true,
            port: 0,
            tenantSlug: 'label-paper-clicks',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const second = (0, node_crypto_1.randomUUID)();
            const opened = await world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [`${N}field.legal_entity_name`]: 'Second tea house',
                    [`${N}field.legal_entity_code`]: 'SECOND',
                    [`${N}field.legal_entity_is_default`]: false,
                    [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(opened.outcome, 'succeeded', JSON.stringify(opened));
            const kettle = async (name, code, company = agent_world_js_1.COMPANY) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${KETTLES}_create`, {
                    recordId,
                    legalEntityId: company,
                    values: { [`${N}field.${KETTLES}_name`]: name },
                    relations: {},
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                if (code)
                    await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordCodes.add(view, company, { entityId: ENTITY, recordId }, code));
                return recordId;
            };
            const red = await kettle('Red kettle', 'KT-100');
            const blue = await kettle('Blue kettle', 'KT-200');
            const bare = await kettle('Bare kettle', null);
            const theirs = await kettle('Their kettle', 'KT-900', second);
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const loaded = () => page.waitForLoadState('load', { timeout: 180_000 });
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            let path = '';
            await t.test('made in Customize, and read by who approves it', async () => {
                await page.goto(`${app.baseUrl}/?customize=1&documentTemplate=${encodeURIComponent(ENTITY)}`);
                await page
                    .getByRole('link', { name: 'New label with its code' })
                    .click();
                await loaded();
                await page.getByLabel('Name of the label').fill('Kettle tag');
                await page
                    .locator('select[name="pageSize"]')
                    .selectOption({ label: '57 x 32 mm' });
                await page.getByLabel('Its code as bars').check();
                await page.getByLabel('Heading').fill('Tea house');
                await page.getByLabel('Field 1').selectOption({ index: 1 });
                await page.getByRole('button', { name: 'Draft label' }).click();
                await loaded();
                const review = await said();
                strict_1.default.match(review, /labels of 57 x 32 mm/u);
                strict_1.default.match(review, /code of the record as a QR code/u);
                strict_1.default.match(review, /not kept with the record, sent or signed/u);
                for (const step of ['Approve', 'Activate now']) {
                    await page
                        .getByRole('button', { name: step, exact: true })
                        .first()
                        .click({ timeout: 180_000 });
                    await loaded();
                }
            });
            await t.test('printed from the page of a kettle', async () => {
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${red}&${N}parameter.${KETTLES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                const link = page.locator('a', {
                    hasText: 'Print label: Kettle tag',
                });
                path = (await link.getAttribute('href'));
                strict_1.default.ok(path.includes('mode=labels'), path);
                // A label is not made as a paper that stays.
                strict_1.default.equal(await page.locator('[data-document-generate]').count(), 0);
            });
            const print = async (change = () => { }, as = 'manager', method = 'GET') => {
                const url = new URL(path, app.baseUrl);
                change(url.searchParams);
                const answer = await fetch(url, {
                    method,
                    headers: {
                        cookie: `northstar-demo-actor=${as}`,
                        origin: app.baseUrl,
                    },
                });
                const bytes = Buffer.from(await answer.arrayBuffer());
                return {
                    status: answer.status,
                    text: answer.status === 200
                        ? (0, document_pdf_text_js_1.documentPdfText)(bytes)
                        : bytes.toString('utf8'),
                    pages: bytes.toString('latin1').match(/\/Type \/Page\b/gu)
                        ?.length,
                };
            };
            await t.test('it says its own name and its own code', async () => {
                const one = await print();
                strict_1.default.equal(one.status, 200, one.text);
                strict_1.default.equal(one.pages, 1);
                for (const words of ['Tea house', 'Red kettle', 'KT-100'])
                    strict_1.default.ok(one.text.includes(words), one.text);
                // Two kettles, two of each: four labels, in the order asked for.
                const four = await print((query) => {
                    query.append('record', blue);
                    query.set('copies', '2');
                });
                strict_1.default.equal(four.status, 200, four.text);
                strict_1.default.equal(four.pages, 4);
                strict_1.default.ok(four.text.indexOf('KT-100') < four.text.indexOf('KT-200'));
                const many = await print((query) => query.set('copies', '51'));
                strict_1.default.equal(many.status, 422);
                strict_1.default.match(many.text, /At most 50 labels/u);
            });
            await t.test('a button over the ticked kettles opens their labels, and another one makes codes', async () => {
                const putButton = async (does, label) => {
                    await page.goto(`${app.baseUrl}/?customize`);
                    const form = page.locator('form').filter({
                        has: page.getByText('Add a button', { exact: true }),
                    });
                    await form.locator('select[name=popup]').selectOption({
                        label: 'Kettles — one action (over the ticked rows)',
                    });
                    await form
                        .getByRole('button', { name: 'Choose fields' })
                        .click();
                    await loaded();
                    await page.getByLabel('Button label').fill(label);
                    await page
                        .getByLabel('What it does on each ticked row')
                        .selectOption({ label: `${does} (each by itself)` });
                    await page.getByLabel('When one row is refused').selectOption({
                        label: 'The others are done: each row by itself',
                    });
                    await page
                        .getByRole('button', { name: 'Draft button' })
                        .click({ timeout: 120_000 });
                    await loaded();
                    const review = await said();
                    for (const step of ['Approve', 'Activate now']) {
                        await page
                            .getByRole('button', { name: step, exact: true })
                            .first()
                            .click({ timeout: 180_000 });
                        await loaded();
                    }
                    return review;
                };
                strict_1.default.match(await putButton('Print labels', 'Tags for these'), /it asks for no yes/u);
                await putButton('Make a code', 'Codes for these');
                const tick = async (...names) => {
                    await page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_list&${N}parameter.${KETTLES}_list_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                    for (const name of names)
                        await page
                            .locator('tr[data-record-id]', { hasText: name })
                            .getByRole('checkbox')
                            .check();
                };
                const press = async (name) => {
                    await page
                        .getByRole('button', { name, exact: true })
                        .first()
                        .click();
                    await loaded();
                };
                await tick('Red kettle', 'Blue kettle', 'Bare kettle');
                await press('Tags for these');
                const answer = await said();
                strict_1.default.match(answer, /Left out Bare kettle: .*no code yet/u);
                strict_1.default.match(answer, /Open Kettle tag: 2 rows/u);
                const paper = await fetch(new URL((await page
                    .locator('[data-tick-paper]')
                    .getAttribute('href')), app.baseUrl), { headers: { cookie: 'northstar-demo-actor=manager' } });
                const words = (0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await paper.arrayBuffer()));
                for (const code of ['KT-100', 'KT-200'])
                    strict_1.default.ok(words.includes(code), words);
                strict_1.default.ok(!words.includes('Bare kettle'), words);
                // An act that writes keeps its yes.
                const spare = await kettle('Spare kettle', null);
                const codes = async () => (await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordCodes.codesOf(view, agent_world_js_1.COMPANY, {
                    entityId: ENTITY,
                    recordId: spare,
                }))).codes.length;
                await tick('Spare kettle');
                await press('Codes for these');
                strict_1.default.equal(await codes(), 0);
                await press('Confirm: Codes for these, 1 row');
                strict_1.default.match(await said(), /Done: 1 row/u);
                strict_1.default.equal(await codes(), 1);
            });
            await t.test('a label with our address: its QR code is larger, its words are the code', async () => {
                await page.goto(`${app.baseUrl}/?customize=1&documentTemplate=${encodeURIComponent(ENTITY)}`);
                await page
                    .getByRole('link', { name: 'New label with its code' })
                    .click();
                await loaded();
                await page.getByLabel('Name of the label').fill('Phone tag');
                await page
                    .getByLabel('Its code as a QR code', { exact: true })
                    .uncheck();
                await page
                    .getByLabel('Instead: a QR code with your address')
                    .check();
                await page.getByLabel('Heading').fill('Tea house');
                await page.getByRole('button', { name: 'Draft label' }).click();
                await loaded();
                strict_1.default.match(await said(), /address/u);
                for (const step of ['Approve', 'Activate now']) {
                    await page
                        .getByRole('button', { name: step, exact: true })
                        .first()
                        .click({ timeout: 180_000 });
                    await loaded();
                }
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${red}&${N}parameter.${KETTLES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                const href = await page
                    .locator('a', { hasText: 'Print label: Phone tag' })
                    .getAttribute('href');
                const paper = await fetch(new URL(href, app.baseUrl), {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                });
                strict_1.default.equal(paper.status, 200);
                const words = (0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await paper.arrayBuffer()));
                strict_1.default.ok(words.includes('KT-100'), words);
            });
            await t.test('none without a code, none of another company, none kept, none for who may not', async () => {
                const none = await print((query) => query.set('record', bare));
                strict_1.default.equal(none.status, 409);
                strict_1.default.match(none.text, /has no code yet/u);
                const mixed = await print((query) => query.append('record', bare));
                strict_1.default.match(mixed.text, /Label 2 of 2: .*Nothing was printed/u);
                const other = await print((query) => query.set('record', theirs));
                strict_1.default.equal(other.status, 404);
                strict_1.default.doesNotMatch(other.text, /Their|KT-900/u);
                const both = await print((query) => query.append('record', theirs));
                strict_1.default.equal(both.status, 404);
                strict_1.default.doesNotMatch(both.text, /Their|KT-900/u);
                const kept = await print((query) => {
                    query.set('mode', 'generate');
                    query.set('retryKey', (0, node_crypto_1.randomUUID)());
                }, 'manager', 'POST');
                strict_1.default.equal(kept.status, 422, kept.text);
                strict_1.default.match(kept.text, /not kept with the record/u);
                // The right to open papers taken away: no label, and no name.
                const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = statement_timestamp()
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id, m.environment_id, m.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                    AND m.principal_id = $1 AND g.permission_id = 'northstar.documents:permission.download' AND g.revoked_at IS NULL`, [
                    await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve(view.principalId)),
                ]);
                strict_1.default.ok(rowCount, 'there was no such right before');
                const closed = await print();
                strict_1.default.equal(closed.status, 404, closed.text);
                strict_1.default.doesNotMatch(closed.text, /Red kettle|KT-100/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
