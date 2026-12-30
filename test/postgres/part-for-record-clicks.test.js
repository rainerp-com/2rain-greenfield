"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-536 (estimate 225 s)
/**
 * PART-FOR-JOB-1, review round 1, in Chromium: two forms are open for the same
 * need. The second is asked before anything is written, by name and figure;
 * nothing is saved until the yes; then the record and both orders say how much
 * of each will be held. A held part is let go from the record's page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
(0, node_test_1.default)('PART-FOR-JOB-1: a second order for the same need is asked about before it is saved', { timeout: 900_000 }, async () => {
    const base = (0, part_for_record_designs_js_1.withoutOrderingFor)();
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-clicks', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(base, (0, part_for_record_designs_js_1.orderingChange)(base), 'part-for-record-clicks', connection, pool);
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
            const o = (0, owner_clicks_js_1.ownerClicks)(await context.newPage(), w.origin, w.origin);
            const page = (type, recordId) => `${w.origin}/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.${type}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`]: w.scope[2],
            }).toString()}`;
            const orders = async () => (await pool.query(`SELECT count(*)::int AS n FROM ${w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)).name}`)).rows[0].n;
            const pump = await w.item('PUMP');
            const job = await w.job('Job 14', [[pump, '3']]);
            await o.visit(page(part_for_record_designs_js_1.JOB, job.recordId));
            // Bob's form opens with 3; meanwhile Ann saves her order for them.
            await o.press('Order for this');
            const first = await w.order('PO-7', [
                { item: pump, quantity: '2', for: job.lines[0] },
            ]);
            const before = await orders();
            await o.fill('Name', 'PO-8');
            await o.fill('Currency', 'CAD');
            await o.choose('Supplier', 'Supplier', 'Supplier A');
            await o.fill('Line 1 unit rate', '1');
            await o.fill('Line 1 amount', '3');
            await o.press('Save draft');
            strict_1.default.match(await o.text(), /Nothing was saved yet\. This orders more than is needed: Job 14, line 1 · Sample PUMP: still needs 3, with 2 already coming on PO-7\. 2 of the 3 on this order would be free stock\. Lower or remove the line, or press “Order them anyway”\./u, 'the second order for the same need is saved without a word');
            strict_1.default.equal(await orders(), before, 'something was written first');
            // Ann's order grows meanwhile: that is another question.
            w.succeeded(await w.world.invoke(`${part_for_record_designs_js_1.ORDER}_lines_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: w.scope[2],
                values: {
                    [`${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_lines_line_number`]: '9',
                    [`${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_lines_description`]: 'More',
                    [`${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_lines_requested`]: '1',
                    [`${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_lines_unit`]: 'EA',
                    [`${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_lines_unit_rate`]: '1',
                    [`${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_lines_amount`]: '1',
                },
                relations: {
                    [`${part_for_record_designs_js_1.ns}relation.${part_for_record_designs_js_1.ORDER}_lines_parent`]: (await w.order('PO-7b', [], true)).recordId,
                    [`${part_for_record_designs_js_1.ns}relation.${part_for_record_designs_js_1.ORDER}_lines_product`]: pump,
                    [`${part_for_record_designs_js_1.ns}relation.${part_for_record_designs_js_1.ORDER}_lines_for_jobs`]: job.lines[0],
                },
            }));
            await o.press('Order them anyway');
            strict_1.default.match(await o.text(), /with 3 already coming on PO-7, PO-7b\. 3 of the 3 on this order would be free stock\./u, 'a yes to other figures was taken for these');
            await o.press('Order them anyway');
            strict_1.default.equal(await o.heading(), 'PO-8');
            strict_1.default.match(await o.text(), /for Job 14, line 1\. It still needs 3, and 6 are coming for it, on other orders too\. What comes first is held: at most 3 of this line; the rest is free stock\./u);
            await o.visit(page(part_for_record_designs_js_1.JOB, job.recordId));
            strict_1.default.match(await o.text(), /Line 1 · Sample PUMP: 6 EA still to come, and it needs 3 EA\./u);
            await w.receive(await w.arrival('Truck', first.recordId, [
                {
                    item: pump,
                    quantity: '2',
                    origin: first.lines[0],
                    cost: '1',
                },
            ]));
            await o.visit(page(part_for_record_designs_js_1.JOB, job.recordId));
            await o.press('Let go: line 1, 2 EA');
            await o.press('Release');
            await o.press('Confirm Release');
            strict_1.default.match(await o.text(), /Release complete\./u);
            strict_1.default.equal(await w.heldFor(job.lines[0]), 0);
            await o.visit(page(part_for_record_designs_js_1.JOB, job.recordId));
            strict_1.default.doesNotMatch(await o.text(), /held for this record|Let go/u);
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
