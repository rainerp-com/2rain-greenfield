"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-740 (estimate 350 s)
/**
 * SCAN-1 slice 3 in Chromium: goods come in by batch and by unit. The company
 * makes a list of what came in, by clicking, ticks its rows, makes their codes
 * with one yes and prints one label for each batch and unit with no yes at all,
 * for that writes nothing. A row without a code is left out by name. The item is
 * shared by all companies, and what batches one has is told to no other.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const ITEM = (0, line_stock_fixture_js_1.ent)('item').replace('custom_', '');
const coded = {
    kind: 'declareRecordCodes',
    entity: ITEM,
    codes: 'addAndMake',
};
const applied = (0, line_stock_fixture_js_1.applyChain)([(0, line_stock_fixture_js_1.hostChange)(), coded]);
strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
const label = (0, document_template_draft_js_1.draftDocumentTemplate)((0, linked_paper_design_js_1.paperTargets)(applied.authored), {
    kind: 'addDocumentTemplateRevision',
    entity: ITEM,
    templateEdit: {
        label: 'Shelf tag',
        documentKind: 'label',
        codes: ['qr'],
        fields: [(0, line_stock_fixture_js_1.fld)('item_name').replace('custom_', '')],
    },
});
(0, node_test_1.default)('what came in gets its codes and its labels, one for each batch and unit', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('arrived-labels-clicks', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'arrived-labels', { documents: true, lineStock: false });
        const { o, page, close } = await (0, happened_world_js_1.clicksOn)(w.app.baseUrl);
        try {
            await w.ship({ kind: 'changeSet', patches: [coded, label] });
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            const owner = await (0, daily_stock_world_js_1.managerIsOwner)(w, pool, scope);
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
            const make = (0, tracked_documents_js_1.itemsOf)(w);
            const oil = await make('batch', 'OIL');
            const drill = await make('unit', 'DRILL');
            await (0, tracked_documents_js_1.comesIn)(w.world, oil, w.van, [
                ['O-1', '5'],
                ['O-2', '5'],
            ]);
            // Another batch, that came in on two days.
            const wax = await make('batch', 'WAX');
            for (const quantity of ['3', '4'])
                await (0, tracked_documents_js_1.comesIn)(w.world, wax, w.van, [['W-1', quantity]]);
            await (0, tracked_documents_js_1.comesIn)(w.world, drill, w.van, [['D-7', '1']]);
            page.setDefaultTimeout(30_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const loaded = () => page.waitForLoadState('load', { timeout: 180_000 });
            await t.test('the list, by one press in Customize', async () => {
                await page.goto(`${w.app.baseUrl}/?customize`);
                const picker = page.locator('[data-customize-form="saveListView"]');
                await picker.evaluate((element) => {
                    for (let at = element; at; at = at.parentElement)
                        if (at instanceof HTMLDetailsElement)
                            at.open = true;
                });
                await picker.locator('select').selectOption({
                    label: 'New list: What came in, by lot or number',
                });
                await picker.getByRole('button', { name: 'Set up view' }).click();
                await loaded();
                await page
                    .getByRole('button', {
                    name: 'Draft “What came in”',
                    exact: true,
                })
                    .click();
                await loaded();
                const review = await said();
                strict_1.default.match(review, /A new list, "What came in", in the menu/u);
                strict_1.default.match(review, /the button “Print labels”/u);
                strict_1.default.match(review, /Nothing is changed, kept or sent, so it asks for no yes/u);
                for (const step of ['Approve', 'Activate now']) {
                    await page
                        .getByRole('button', { name: step, exact: true })
                        .first()
                        .click({ timeout: 180_000 });
                    await loaded();
                }
            });
            const openList = async () => {
                await page.goto(w.app.baseUrl);
                await page
                    .locator('nav[data-nav-memory] details')
                    .evaluateAll((groups) => {
                    for (const group of groups)
                        group.open = true;
                });
                await page
                    .getByRole('navigation', { name: 'Release navigation' })
                    .getByRole('link', { name: 'What came in', exact: true })
                    .first()
                    .click();
                await loaded();
            };
            const tick = async (...names) => {
                for (const name of names)
                    await page
                        .locator('tr[data-record-id]', { hasText: name })
                        .getByRole('checkbox')
                        .check();
            };
            await t.test('a code for each ticked batch and unit, after one yes', async () => {
                await openList();
                strict_1.default.match(await said(), /OIL, O-1.*/u);
                await tick('OIL, O-1', 'DRILL, D-7');
                await o.press('Make their codes');
                const review = await said();
                strict_1.default.match(review, /2 rows/u);
                strict_1.default.match(review, /OIL, O-1/u);
                await o.press('Confirm: Make their codes, 2 rows');
                strict_1.default.match(await said(), /Done: 2 rows/u);
                // Another one of the batch would be one too many.
                await openList();
                await tick('OIL, O-1');
                await o.press('Make their codes');
                strict_1.default.match(await said(), /has a code already/u);
            });
            const codesOf = (company) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => (await w.app.runtime.recordCodes.codesOf(view, company, {
                entityId: ITEM,
                recordId: oil,
            })).codes.map(({ code, trackingNumber }) => ({
                code,
                trackingNumber,
            })));
            await t.test('two receipts of one batch, ticked together, make one code', async () => {
                await openList();
                const rows = page.locator('tr[data-record-id]', {
                    hasText: 'WAX, W-1',
                });
                strict_1.default.equal(await rows.count(), 2);
                for (const row of await rows.all())
                    await row.getByRole('checkbox').check();
                await o.press('Make their codes');
                await o.press('Confirm: Make their codes, 2 rows');
                const answer = await said();
                strict_1.default.match(answer, /has a code already/u);
                const { codes } = (await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => w.app.runtime.recordCodes.codesOf(view, agent_world_js_1.COMPANY, {
                    entityId: ITEM,
                    recordId: wax,
                })));
                strict_1.default.equal(codes.length, 1, answer);
            });
            let paper = '';
            await t.test('their labels open with no yes; what has no code is named', async () => {
                await openList();
                await tick('OIL, O-1', 'OIL, O-2', 'DRILL, D-7');
                await o.press('Print labels');
                const answer = await said();
                strict_1.default.match(answer, /Left out OIL, O-2: .*no code yet/u);
                strict_1.default.match(answer, /Open Shelf tag: 2 rows/u);
                strict_1.default.equal(await page.getByRole('button', { name: /Confirm/u }).count(), 0);
                paper = (await page
                    .locator('[data-tick-paper]')
                    .getAttribute('href'));
            });
            const print = async (path) => {
                const answer = await fetch(new URL(path, w.app.baseUrl), {
                    headers: { ...line_stock_world_js_1.MANAGER.headers, origin: w.app.baseUrl },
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
            await t.test('each label says its own number and code', async () => {
                const { status, text, pages } = await print(paper);
                strict_1.default.equal(status, 200, text);
                strict_1.default.equal(pages, 2);
                const [one] = await codesOf(agent_world_js_1.COMPANY);
                strict_1.default.equal(one.trackingNumber, 'O-1');
                for (const words of ['OIL', 'No. O-1', 'No. D-7', one.code])
                    strict_1.default.ok(text.includes(words), `${words}: ${text}`);
            });
            await t.test('the item is shared, the batch is not: another company learns nothing of it', async () => {
                const second = (0, node_crypto_1.randomUUID)();
                const opened = await w.world.invoke('legal_entity_create', {
                    recordId: second,
                    relations: {},
                    values: {
                        [`${line_stock_world_js_1.NS}field.legal_entity_name`]: 'Second company',
                        [`${line_stock_world_js_1.NS}field.legal_entity_code`]: 'SECOND',
                        [`${line_stock_world_js_1.NS}field.legal_entity_is_default`]: false,
                        [`${line_stock_world_js_1.NS}field.legal_entity_status`]: `${line_stock_world_js_1.NS}option.legal_entity_status_active`,
                    },
                });
                strict_1.default.equal(opened.outcome, 'succeeded');
                const { recordCodes } = w.app.runtime;
                const code = (await codesOf(agent_world_js_1.COMPANY))[0].code;
                const find = (company) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => recordCodes.find(view, company, code));
                strict_1.default.deepEqual((await find(agent_world_js_1.COMPANY)).map((one) => one.trackingNumber), ['O-1']);
                strict_1.default.deepEqual(await find(second), []);
                strict_1.default.deepEqual(await codesOf(second), []);
                const there = new URL(paper, w.app.baseUrl);
                there.searchParams.set('company', second);
                const refused = await print(there.href);
                strict_1.default.notEqual(refused.status, 200);
                strict_1.default.ok(!refused.text.includes(code), refused.text);
                // The same words may be a code of the other company as well.
                await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => recordCodes.add(view, second, { entityId: ITEM, recordId: oil, trackingNumber: 'X-9' }, code));
                strict_1.default.deepEqual((await codesOf(agent_world_js_1.COMPANY)).map((one) => one.trackingNumber), ['O-1']);
            });
        }
        finally {
            await close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
