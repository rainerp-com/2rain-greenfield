"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-698 (estimate 300 s)
/**
 * PICK-LIST-1, clicked in a real browser by the owner of a firm that hires out
 * and repairs: the choice is made once, from Customize; Monday's list has the
 * tool that goes out, the accessories of its hire and the parts of a repair;
 * the page to print; and stock typed in too late is refused in words.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const booked_number_world_js_1 = require("../helpers/booked-number-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const dayField = (type, label) => ({
    kind: 'addField',
    entity: (0, line_stock_fixture_js_1.ent)(type),
    field: { label, type: 'date' },
});
/** A hire's own lines: what goes along with the tool. */
const ACCESSORIES = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addLink',
            entity: (0, line_stock_fixture_js_1.ent)('visit'),
            label: 'Take from',
            target: `${line_stock_world_js_1.NS}entity.location`,
        },
        {
            kind: 'addLineTable',
            entity: (0, line_stock_fixture_js_1.ent)('visit'),
            label: 'Accessories',
            fields: [
                { label: 'Description', type: 'text' },
                { label: 'Qty', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, line_stock_fixture_js_1.ent)('visit_lines'),
            label: 'Item',
            target: `${line_stock_world_js_1.NS}entity.item`,
        },
        dayField('visit', 'Goes out on'),
        dayField('repair_order', 'Needed by'),
    ],
};
(0, node_test_1.default)('PICK-LIST-1 clicks', { timeout: 900_000 }, async (t) => {
    await (0, booked_number_world_js_1.withBookedNumbers)('owner-clicks-pick-list', async (w) => {
        const { line, world, pool, yard } = w;
        const scope = {
            tenantId: line.app.runtime.identity.tenantId,
            environmentId: line.app.runtime.identity.environmentId,
        };
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            await (0, daily_stock_world_js_1.managerIsOwner)(line, pool, scope);
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['pickList']);
            const saw = await (0, tracked_documents_js_1.itemsOf)(line)('unit', 'SAW');
            await (0, tracked_documents_js_1.comesIn)(world, saw, yard, [['S-1', '1']]);
            const unit = await w.tool('Saw 1', saw);
            const blade = await line.stockItem('BLADE', '5');
            const zone = 'America/Edmonton';
            const today = new Intl.DateTimeFormat('sv-SE', {
                timeZone: zone,
            }).format(new Date());
            const { visit } = await w.book(unit, 'Hire 9', undefined, true, {
                [(0, line_stock_fixture_js_1.rel)('visit_take_from')]: line.van,
            });
            const onDay = async (type, recordId, field) => line.succeeded(await world.invoke(`custom_${type}_update`, {
                recordId,
                expectedRevision: (await world.read(`custom_${type}`, recordId))
                    .revision,
                patch: {
                    [(0, line_stock_fixture_js_1.fld)(`${type}_${field}`)]: today,
                },
            }));
            await onDay('visit', visit, 'goes_out_on');
            line.succeeded(await world.invoke('custom_visit_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_stock_fixture_js_1.fld)('visit_lines_line_number')]: '1',
                    [(0, line_stock_fixture_js_1.fld)('visit_lines_qty')]: '4',
                },
                relations: {
                    [(0, line_stock_fixture_js_1.rel)('visit_lines_parent')]: visit,
                    [(0, line_stock_fixture_js_1.rel)('visit_lines_item')]: blade,
                },
            }));
            // Another saw is booked by a hire whose day nobody entered.
            await (0, tracked_documents_js_1.comesIn)(world, saw, yard, [['S-2', '1']]);
            await w.book(await w.tool('Saw 2', saw), 'Hire 10');
            const repair = await line.order('Repair 12', [
                { description: 'Blade', qty: '3', item: blade },
            ]);
            await onDay('repair_order', repair.recordId, 'needed_by');
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: line.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(15_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const card = (name) => page.locator('[data-pick-source]').filter({
                has: page.getByRole('heading', { name, exact: true }),
            });
            await t.test('the owner says once, from Customize, what the list is made of', async () => {
                await page.goto(`${line.app.baseUrl}/?customize`);
                await page
                    .getByRole('link', { name: 'What is to be taken from stock' })
                    .click();
                const names = await page
                    .locator('[data-pick-source] h2')
                    .allInnerTexts();
                strict_1.default.equal(names.length, 2, names.join());
                const repairs = card(names.find((name) => /repair/iu.test(name)));
                // Nothing ticked: said in words, nothing chosen.
                await repairs
                    .getByRole('button', { name: 'Put them on the list' })
                    .click();
                strict_1.default.match(await said(), /Tick at least one stage/u);
                await repairs.getByLabel('Open', { exact: true }).check();
                await repairs
                    .getByLabel('By this date')
                    .selectOption({ label: 'Needed by' });
                await repairs
                    .getByRole('button', { name: 'Put them on the list' })
                    .click();
                strict_1.default.match(await repairs.innerText(), /On the list\./u);
                const hires = card(names.find((name) => /visit/iu.test(name)));
                // Its one link to a place counts already.
                strict_1.default.match(await hires
                    .getByLabel(/^Where the booked .* are kept/u)
                    .locator('option:checked')
                    .innerText(), /kept at/iu);
                for (const box of await hires.getByRole('checkbox').all())
                    await box.check();
                await hires
                    .getByLabel('By this date')
                    .selectOption({ label: 'Goes out on' });
                await hires
                    .getByRole('button', { name: 'Put them on the list' })
                    .click();
                strict_1.default.match(await hires.innerText(), /On the list\./u);
            });
            await t.test('today: the saw, its hire’s accessories and the repair’s parts, one place or all', async () => {
                await page.goto((0, daily_stock_world_js_1.pickListUrl)(line.app.baseUrl));
                const blades = async () => (0, daily_stock_world_js_1.sheetRows)(await page.content()).filter(([, what]) => what === 'BLADE (BLADE)');
                // 4 and 3 needed, 5 there: the hire was entered first.
                const [row, ...others] = await blades();
                strict_1.default.deepEqual(row.slice(1), [
                    'BLADE (BLADE)',
                    `7 ${line.baseUnit}`,
                    '5',
                    '2',
                    'Hire 9 takes 4; Repair 12 takes 1 of 3',
                ]);
                strict_1.default.deepEqual(others, []);
                const out = page
                    .locator('tr[data-report-line]')
                    .filter({ hasText: 'Saw 1' });
                strict_1.default.match(await out.innerText(), /Hire 9.*Booked from/su);
                strict_1.default.doesNotMatch(await said(), /Saw 2/u);
                strict_1.default.match(await said(), /1 record has no day/u);
                await page.getByText('Only some: Place').click();
                await page.getByLabel(row[0], { exact: true }).check();
                await page.getByRole('button', { name: 'Show' }).last().click();
                await page.locator('input[name="only0"]:checked').waitFor();
                strict_1.default.equal((await blades()).length, 1);
                strict_1.default.equal(await out.count(), 0, 'the saw lies in the yard');
            });
            await t.test('what is printed has no buttons', async () => {
                const paper = page.locator('[data-source-report]');
                strict_1.default.match(await paper.innerText(), /Made \d{4}-\d\d-\d\d \d\d:\d\d/u);
                strict_1.default.equal(await paper.locator('form,button,input').count(), 0);
            });
            await t.test('a name opens its record, where Take is', async () => {
                await page
                    .getByRole('link', { name: 'Repair 12', exact: true })
                    .click();
                await page
                    .getByRole('heading', { name: /Repair 12/u })
                    .first()
                    .waitFor();
            });
            await t.test('stock typed in eight days late: the last day possible and the way out', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await world.create('inventory_transaction', {
                    actor_id: 'fixture',
                    effective_at: new Date(Date.now() - 8 * 86_400_000).toISOString(),
                    recorded_at: new Date().toISOString(),
                    reason_code: 'SETUP',
                    reason_narrative: 'Found the slip later',
                    source_id: recordId,
                    source_type: 'inventoryTransaction',
                    state: `${line_stock_world_js_1.NS}option.inventory_transaction_state_draft`,
                    type: `${line_stock_world_js_1.NS}option.inventory_transaction_type_adjustment`,
                }, {}, recordId);
                await world.create('inventory_transaction_line', {
                    item_id: blade,
                    to_location_id: line.van,
                    line_number: '1',
                    quantity: '1',
                    unit_id: line.baseUnit,
                }, { transaction: recordId });
                await page.goto(`${line.app.baseUrl}/?${new URLSearchParams({ surface: `${line_stock_world_js_1.NS}surface.inventory_transaction_detail`, record: recordId, [`${line_stock_world_js_1.NS}parameter.inventory_transaction_get_legal_entity_scope`]: agent_world_js_1.COMPANY }).toString()}`);
                const more = page.locator('.composition-record-actions:not([open]) > summary');
                const post = page.getByRole('button', {
                    name: 'Post',
                    exact: true,
                });
                if (!(await post.isVisible()) && (await more.count()))
                    await more.first().click();
                await post.click();
                const confirm = page.getByRole('button', {
                    name: 'Confirm Post',
                    exact: true,
                });
                const review = page.getByRole('button', {
                    name: 'Review Post',
                    exact: true,
                });
                await confirm.or(review).first().waitFor();
                if (!(await confirm.isVisible()))
                    await review.click();
                await confirm.click();
                await page
                    .getByText(/at most 7 days late/u)
                    .first()
                    .waitFor();
                const words = (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
                strict_1.default.match(words, /The last day possible today is \d{4}-\d\d-\d\d.*enter a stock count today/u);
                strict_1.default.doesNotMatch(words, /INVENTORY_BACKDATE/u);
            });
        }
        finally {
            await browser.close();
        }
    }, {
        more: [
            ACCESSORIES,
            (0, line_stock_fixture_js_1.lineStockMember)({ label: 'Visit', noun: 'accessories' }),
            daily_stock_world_js_1.PICKS,
        ],
    });
});
