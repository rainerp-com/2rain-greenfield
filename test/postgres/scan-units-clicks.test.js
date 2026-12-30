"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-725 (estimate 200 s)
/**
 * SCAN-1 in Chromium: the code of one unit is that unit. Its number goes along
 * to the line: into the box a line has for it, and where there is none that is
 * said. The same unit is on a list once; a batch is counted on. On a record type
 * nobody here has heard of, by a scan on its form and by a button on its page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const opening_acts_js_1 = require("../../packages/postgres-provider/src/opening-acts.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const numbers_many_world_js_1 = require("../helpers/numbers-many-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const scan_buttons_js_1 = require("../helpers/scan-buttons.js");
const scanner_keys_js_1 = require("../helpers/scanner-keys.js");
const BASKETS = 'custom_baskets';
const design = () => {
    const own = [
        {
            kind: 'addRecordType',
            label: 'Baskets',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLineTable',
            entity: (0, part_for_record_designs_js_1.entity)(BASKETS),
            label: 'Lent',
            fields: [
                { label: 'Note', type: 'text' },
                { label: 'How many', type: 'decimal', scale: 0 },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(`${BASKETS}_lines`),
            target: (0, part_for_record_designs_js_1.entity)('item'),
            label: 'Thing',
        },
        { kind: 'declareRecordCodes', entity: (0, part_for_record_designs_js_1.entity)('item'), codes: 'addAndMake' },
    ].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), (0, finish_world_js_1.finishDesign)());
    return [
        {
            page: `${part_for_record_designs_js_1.ns}surface.${BASKETS}_detail`,
            act: 'countLine',
            label: 'Lend one',
            scanned: 'what',
        },
        {
            page: `${part_for_record_designs_js_1.ns}surface.item_detail`,
            act: 'takeOffCode',
            label: 'Take off',
        },
    ].reduce((release, button) => (0, part_for_record_designs_js_1.changed)(release, (0, scan_buttons_js_1.buttonOn)(release, button)), own);
};
(0, node_test_1.default)('the code of one unit is that unit, once; a batch is counted on', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('scan-units-clicks', async ({ connection, pool }) => {
        const w = await (0, numbers_many_world_js_1.numbersManySteps)(await (0, finish_world_js_1.finishSteps)(await (0, part_for_record_world_js_1.partForRecordService)(design(), undefined, 'scan-units-clicks', connection, pool), pool), pool);
        const { page, close } = await (0, happened_world_js_1.clicksOn)(w.origin);
        page.setDefaultTimeout(30_000);
        try {
            const drill = await w.followed('DRILL', 'unit');
            const oil = await w.followed('OIL', 'batch');
            const coded = (recordId, code, trackingNumber) => w.runtime.entry.run(w.manager, (view) => w.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, {
                entityId: (0, part_for_record_designs_js_1.entity)('item'),
                recordId,
                ...(trackingNumber && { trackingNumber }),
            }, code));
            await coded(drill, 'LABEL-7', 'D-7');
            await coded(drill, 'LABEL-8', 'D-8');
            await coded(drill, 'ANY-DRILL');
            await coded(oil, 'CAN-1', 'O-1');
            await coded(oil, 'CAN-2', 'O-2');
            /** Scans and reads what is said of it, on the page or by the page. */
            const scan = async (code, words) => {
                await (0, scanner_keys_js_1.scannerTypes)(page, code);
                const told = page
                    .locator('[data-scan-did], [data-scan-said]')
                    .filter({ hasText: words })
                    .first();
                await told
                    .waitFor()
                    .catch(async () => strict_1.default.fail(`${code}: ${(await page.locator('[data-scan-did], [data-scan-said]').allInnerTexts()).join(' / ')}`));
            };
            const form = (of) => page.goto(`${w.origin}/?surface=${part_for_record_designs_js_1.ns}surface.${of}_form&${part_for_record_designs_js_1.ns}parameter.${of}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            /** What each line has in these boxes, by the end of their names. */
            const lines = (...boxes) => page
                .locator('tr[data-draft-line]')
                .evaluateAll((all, ends) => all.map((row) => ends.map((end) => [...row.querySelectorAll('input')].find(({ name }) => name.endsWith(end))?.value ?? '-')), boxes);
            await t.test('lines without a box for the number: each unit once, and that is said', async () => {
                await form(BASKETS);
                await scan('LABEL-7', /D-7: line 1, How many 1, added/u);
                strict_1.default.match(await page.locator('[data-scan-did]').innerText(), /no box for the number D-7, so it is not saved with them/u);
                await scan('LABEL-7', /D-7 is on this list already, on line 1/u);
                strict_1.default.deepEqual(await lines('_how_many'), [['1']]);
                await scan('LABEL-8', /D-8: line 1, How many 2/u);
                await scan('LABEL-7', /D-7 is on this list already/u);
                await scan('ANY-DRILL', /DRILL.*: line 1, How many 3/u);
                await scan('CAN-1', /O-1: line 2, How many 1/u);
                await scan('CAN-1', /O-1: line 2, How many 2/u);
                strict_1.default.deepEqual(await lines('_how_many'), [['3'], ['2']]);
                // Taken back, a unit may come again.
                await form(BASKETS);
                await scan('LABEL-7', /D-7: line 1, How many 1/u);
                await scan('LABEL-8', /D-8: line 1, How many 2/u);
                await page.getByRole('button', { name: 'Undo' }).click();
                await page
                    .locator('[data-scan-did]', { hasText: 'taken back' })
                    .waitFor();
                await scan('LABEL-8', /D-8: line 1, How many 2/u);
                // One taken off by hand: which one, nobody said, so either may
                // come back. One more by hand takes none off.
                const many = page.locator('input[name$="_how_many"]').first();
                await many.fill('1');
                await scan('LABEL-7', /D-7: line 1, How many 2/u);
                await many.fill('3');
                await scan('LABEL-7', /D-7 is on this list already/u);
            });
            await t.test('by a button of the page: the number goes along to the form', async () => {
                const { recordId } = await w.world.create(BASKETS, {
                    name: 'Garden basket',
                });
                const detail = `${w.origin}/?surface=${part_for_record_designs_js_1.ns}surface.${BASKETS}_detail&record=${recordId}&${part_for_record_designs_js_1.ns}parameter.${BASKETS}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`;
                await page.goto(detail);
                await scan('LABEL-7', /D-7: line 1, How many 1/u);
                strict_1.default.match(page.url(), /count=/u);
                await scan('LABEL-7', /D-7 is on this list already/u);
                strict_1.default.deepEqual(await lines('_how_many'), [['1']]);
                // Saved and opened again, it is still that one unit.
                await page
                    .getByRole('button', { name: /^Save/u })
                    .first()
                    .click();
                await page.waitForURL((url) => !url.search.includes('count='));
                await page.goto(detail);
                await scan('LABEL-7', /D-7 is on this list already, on line 1/u);
                strict_1.default.deepEqual(await lines('_how_many'), [['1']]);
                await scan('LABEL-8', /D-8: line 1, How many 2/u);
                // What was not saved is not on it.
                await page.goto(detail);
                await scan('LABEL-8', /D-8: line 1, How many 2/u);
            });
            await t.test('a record answer that could not have been offered is refused', async () => {
                const { recordId } = await w.world.create(BASKETS, {
                    name: 'Forged basket',
                });
                const engine = (0, opening_acts_js_1.countLineEngine)(w.runtime.queryGateway, w.runtime.recordCodes);
                const answered = (what) => w.runtime.entry.run(w.manager, (view) => engine.read(view, {
                    entityId: (0, part_for_record_designs_js_1.entity)(BASKETS),
                    company: agent_world_js_1.COMPANY,
                    recordId,
                    rowId: null,
                }, { what }, { filled: true, search: {} }));
                // One that is not there, one of another type, and no record.
                for (const what of [(0, node_crypto_1.randomUUID)(), recordId, 'DRILL']) {
                    const read = await answered(what);
                    strict_1.default.equal(read.kind, 'refused', JSON.stringify(read));
                    strict_1.default.equal(read.reason, 'noPlace');
                }
                strict_1.default.equal((await answered(drill)).kind, 'opens');
            });
            await t.test('lines with a box for the number: a line for each, filled', async () => {
                await form(finish_world_js_1.FINISHED);
                const boxes = ['_lot_or_serial_number', '_quantity'];
                await scan('LABEL-7', /D-7: line 1, Quantity 1, added/u);
                await scan('LABEL-7', /D-7 is on this list already, on line 1/u);
                await scan('LABEL-8', /D-8: line 2, Quantity 1, added/u);
                await scan('CAN-1', /O-1: line 3, Quantity 1, added/u);
                await scan('CAN-1', /O-1: line 3, Quantity 2/u);
                await scan('CAN-2', /O-2: line 4, Quantity 1, added/u);
                strict_1.default.deepEqual(await lines(...boxes), [
                    ['D-7', '1'],
                    ['D-8', '1'],
                    ['O-1', '2'],
                    ['O-2', '1'],
                ]);
                // The code of the thing itself names no unit, so none is made up.
                await scan('ANY-DRILL', /by its own number\. It was not counted/u);
                strict_1.default.equal((await lines(...boxes)).length, 4);
            });
            await t.test('the page of an item with 203 codes: its own first, and any other by looking for it', async () => {
                const units = Array.from({ length: 200 }, (_, at) => `U-${String(at + 1).padStart(3, '0')}`);
                for (let at = 0; at < units.length; at += 8)
                    await Promise.all(units
                        .slice(at, at + 8)
                        .map((unit) => coded(drill, `TAG-${unit}`, unit)));
                const open = () => page.goto(`${w.origin}/?surface=${part_for_record_designs_js_1.ns}surface.item_detail&record=${drill}`);
                await open();
                const part = page.locator('[data-known="northstar.codes:source.live"]');
                const rows = part.locator('[data-known-row]');
                strict_1.default.equal(await rows.count(), 200);
                strict_1.default.match(await rows.first().innerText(), /ANY-DRILL/u);
                strict_1.default.match(await part.innerText(), /There are more codes/u);
                await part.getByRole('searchbox').fill('U-200');
                await part.getByRole('button', { name: 'Look' }).click();
                await page.waitForLoadState('load');
                strict_1.default.equal(await rows.count(), 1);
                strict_1.default.ok(page.url().includes(drill), page.url());
                await rows.getByRole('button', { name: /^Take off/u }).click();
                await page
                    .locator('[data-step-review] button')
                    .click()
                    .catch(async () => strict_1.default.fail(`${page.url()}: ${await page.locator('main').innerText()}`));
                await page.locator('[data-step-done]').first().waitFor();
                await open();
                await part.getByRole('searchbox').fill('U-200');
                await part.getByRole('button', { name: 'Look' }).click();
                await page.waitForLoadState('load');
                strict_1.default.match(await part.innerText(), /No code here has “U-200” on it/u);
            });
        }
        finally {
            await close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
