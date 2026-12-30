"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-563 (estimate 237 s)
/**
 * PART-FOR-JOB-1, review round 2, in Chromium: an order's form is judged as
 * the order will be saved. A line replaced by a new one, and two lines made
 * one, are not asked about; what is really over is asked about once, and one
 * Save after the yes writes all of it. When a write refuses a later line, the
 * page says what is saved, what is not and what to press.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
(0, node_test_1.default)('PART-FOR-JOB-1: an order is asked about as it will be saved, and saved after one yes', { timeout: 900_000 }, async () => {
    const base = (0, part_for_record_designs_js_1.withoutOrderingFor)();
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-form', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(base, (0, part_for_record_designs_js_1.orderingChange)(base), 'part-for-record-form', connection, pool);
        let browser;
        try {
            const installed = [
                test_1.chromium.executablePath(),
                '/opt/pw-browsers/chromium',
                '/usr/bin/google-chrome',
            ].find((path) => (0, node_fs_1.existsSync)(path));
            browser = await test_1.chromium.launch({
                ...(installed ? { executablePath: installed } : {}),
            });
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const tab = await context.newPage();
            const o = (0, owner_clicks_js_1.ownerClicks)(tab, w.origin, w.origin);
            const page = (type, recordId) => `${w.origin}/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.${type}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`]: w.scope[2],
            }).toString()}`;
            const lines = w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`));
            /** The order's live lines for the job's line, smallest first. */
            const ordered = async (order, line) => (await pool.query(`SELECT trim_scale(${lines.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`))})::text AS n
                   FROM ${lines.name}
                  WHERE ${lines.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_parent`))} = $1
                    AND ${lines.link((0, part_for_record_designs_js_1.relation)(part_for_record_designs_js_1.FOR_JOB))} = $2
                    AND archived_at IS NULL ORDER BY 1`, [order, line])).rows.map(({ n }) => n);
            // a. Three replaced by a new three: nothing is over.
            const pump = await w.item('PUMP');
            const a = await w.job('Job A', [[pump, '3']]);
            const first = await w.order('PO-A', [{ item: pump, quantity: '3', for: a.lines[0] }], true);
            await o.visit(page(part_for_record_designs_js_1.ORDER, first.recordId));
            await o.press('Edit');
            await o.press('×');
            await o.press('Add line');
            await o.fill('Line 2 description', 'New');
            await o.choose('Line 2 product', 'Sample', 'Sample PUMP');
            await o.fill('Line 2 requested', '3');
            await o.fill('Line 2 unit', 'EA');
            await o.fill('Line 2 unit rate', '1');
            await o.fill('Line 2 amount', '3');
            await o.choose('Line 2 for jobs', 'Par', (0, owner_clicks_js_1.lineOf)('Part'));
            await o.press('Save draft');
            strict_1.default.doesNotMatch(await o.text(), /more than is needed/u, 'a line that is replaced is counted beside the new one');
            await o.press('Confirm removal and save');
            strict_1.default.equal(await o.heading(), 'PO-A');
            strict_1.default.deepEqual(await ordered(first.recordId, a.lines[0]), ['3']);
            // b. Three and two for one need become one line of five.
            const b = await w.job('Job B', [[pump, '5']]);
            const second = await w.order('PO-B', [
                { item: pump, quantity: '3', for: b.lines[0] },
                { item: pump, quantity: '2', for: b.lines[0] },
            ], true);
            await o.visit(page(part_for_record_designs_js_1.ORDER, second.recordId));
            await o.press('Edit');
            await o.fill('Line 1 requested', '5');
            await tab
                .getByRole('button', { name: 'Remove line 2', exact: true })
                .click();
            await o.press('Save draft');
            await o.press('Confirm removal and save');
            strict_1.default.equal(await o.heading(), 'PO-B');
            strict_1.default.deepEqual(await ordered(second.recordId, b.lines[0]), ['5']);
            // c. One raised to two, and a new line of two, for a need of three.
            const c = await w.job('Job C', [[pump, '3']]);
            const third = await w.order('PO-C', [{ item: pump, quantity: '1', for: c.lines[0] }], true);
            const addTo = async () => {
                await o.visit(page(part_for_record_designs_js_1.JOB, c.recordId));
                await tab
                    .locator('main a[href*="orderFor="]', { hasText: 'PO-C' })
                    .click();
                strict_1.default.match(await o.heading(), /^Edit/u);
            };
            await addTo();
            await o.fill('Line 1 requested', '2');
            await o.fill('Line 2 unit rate', '1');
            await o.fill('Line 2 amount', '2');
            await o.press('Save draft');
            strict_1.default.match(await o.text(), /Nothing was saved yet\. This orders more than is needed: Job C, line 1 · Sample PUMP: still needs 3, with 2 already coming on this order\. 1 of the 2 on this line would be free stock\./u);
            strict_1.default.deepEqual(await ordered(third.recordId, c.lines[0]), ['1']);
            await o.press('Order them anyway');
            strict_1.default.equal(await o.heading(), 'PO-C', 'one Save after the yes does not write all of it');
            strict_1.default.deepEqual(await ordered(third.recordId, c.lines[0]), [
                '2',
                '2',
            ]);
            // A buyer who may not read reservations is not asked by the form;
            // the write refuses the line, and the page tells what is saved.
            const d = await w.job('Job D', [[pump, '2']], false, 'Part for D');
            await w.order('PO-D', [
                { item: pump, quantity: '2', for: d.lines[0] },
            ]);
            const fourth = await w.order('PO-E', [{ item: pump, quantity: '1' }], true);
            const { orderedFor } = w.runtime;
            const asks = orderedFor.beyond;
            orderedFor.beyond = () => Promise.resolve({ extras: [], keys: [] });
            try {
                await o.visit(page(part_for_record_designs_js_1.ORDER, fourth.recordId));
                await o.press('Edit');
                await o.fill('Line 1 requested', '4');
                await o.press('Add line');
                await o.fill('Line 2 description', 'Second');
                await o.choose('Line 2 product', 'Sample', 'Sample PUMP');
                await o.fill('Line 2 requested', '1');
                await o.fill('Line 2 unit', 'EA');
                await o.fill('Line 2 unit rate', '1');
                await o.fill('Line 2 amount', '1');
                await o.choose('Line 2 for jobs', 'Part', (0, owner_clicks_js_1.lineOf)('Part for D'));
                await o.press('Save draft');
                strict_1.default.match(await o.text(), /covered already.*This line was not saved\. To order it all the same, save it again\. Saved: Line 1\. Not saved: Line 2\. To order all the same, press “Save draft” again/u, 'the page does not say what is saved and what is not');
                strict_1.default.doesNotMatch(await o.text(), /Nothing was saved/u);
                await o.press('Save draft');
                strict_1.default.equal(await o.heading(), 'PO-E');
                strict_1.default.deepEqual(await ordered(fourth.recordId, d.lines[0]), [
                    '1',
                ]);
            }
            finally {
                orderedFor.beyond = asks;
            }
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
