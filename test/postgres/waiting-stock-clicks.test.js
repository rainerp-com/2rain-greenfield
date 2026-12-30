"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-582 (estimate 200 s)
/**
 * WAITING-STOCK-1 in Chromium: a person confirms an arrival that names no
 * record. Its page says for whom what came is held, with a link; the record's
 * page says the same; what is let go there goes to the next record in line.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
/** A business whose owner published `change`, and a manager's own page. */
async function clicked(slug, base, change, work) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(base, change, slug, connection, pool);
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
            await work({ w, tab, o, page });
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
(0, node_test_1.default)('WAITING-STOCK-1: an arrival says for whom it is held, and the next in line gets what is let go', { timeout: 900_000 }, () => clicked('waiting-stock-clicks', (0, part_for_record_designs_js_1.withOrderingFor)(), (0, part_for_record_designs_js_1.waitsChange)('Draft'), async ({ w, tab, o, page }) => {
    const { truck, held } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
    const pump = await w.item('PUMP');
    const k = await w.job('Job K', [[pump, '4']]);
    const l = await w.job('Job L', [[pump, '4']]);
    const arrival = await truck(pump, '6');
    await o.visit(page(part_for_record_designs_js_1.ARRIVAL, arrival));
    strict_1.default.doesNotMatch(await o.text(), /Held from what came here/u);
    await o.press('Receive stock');
    await o.press('Confirm Receive stock');
    strict_1.default.deepEqual(await held(k, l), [4, 2]);
    await o.visit(page(part_for_record_designs_js_1.ARRIVAL, arrival));
    strict_1.default.match(await o.text(), /Held from what came here It was ordered for no record, so it is held for the lines that waited longest\. 4 EA Sample PUMP for Job K, line 1\. Nobody else can take it\. 2 EA Sample PUMP for Job L, line 1\. Nobody else can take it\./u, 'the page of the arrival does not say what was held and for whom');
    await tab
        .locator('[data-known="northstar.supply:source.given"] a', {
        hasText: 'Job K',
    })
        .click();
    strict_1.default.equal(await o.heading(), 'Job K');
    strict_1.default.match(await o.text(), /Line 1 · Sample PUMP: 4 EA here and held for this record\. Nobody else can take it\./u);
    await o.press('Let go: line 1, 4 EA');
    await o.press('Release');
    await o.press('Confirm Release');
    strict_1.default.match(await o.text(), /Release complete\./u);
    strict_1.default.match(await o.text(), /Held for the next in line What was let go is held for the lines that waited longest\. 2 EA Sample PUMP for Job L, line 1\./u, 'after letting go nobody is told who has it now');
    strict_1.default.deepEqual(await held(k, l), [0, 4], 'what a person let go came back, or did not go to the next line');
    await o.visit(page(part_for_record_designs_js_1.JOB, l.recordId));
    strict_1.default.match(await o.text(), /4 EA here and held for this record\./u);
    await o.visit(page(part_for_record_designs_js_1.ARRIVAL, arrival));
    strict_1.default.match(await o.text(), /4 EA Sample PUMP for Job K, line 1\. Since then: Let go before it was taken\./u);
}));
(0, node_test_1.default)('WAITING-STOCK-1: where Open holds, a hold of free stock is let go at Open, and a count says who gives way', { timeout: 1_500_000 }, () => {
    const base = (0, part_for_record_designs_js_1.withoutOrderingFor)(true);
    return clicked('waiting-stock-clicks-open', base, (0, part_for_record_designs_js_1.orderingChange)(base), async ({ w, o, page }) => {
        await w.publish((0, part_for_record_designs_js_1.waitsChange)('Draft'));
        const { bring, held, counted } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        const seal = await w.item('SEAL');
        const [k, l] = [
            await w.job('Job K', [[seal, '4']], true),
            await w.job('Job L', [[seal, '4']], true),
        ];
        await bring(seal, '6');
        strict_1.default.deepEqual(await held(k, l), [4, 2]);
        await w.move(part_for_record_designs_js_1.JOB, k.recordId, 'open');
        await o.visit(page(part_for_record_designs_js_1.JOB, k.recordId));
        await o.press('Let go: line 1, 4 EA');
        await o.press('Release');
        await o.press('Confirm Release');
        strict_1.default.match(await o.text(), /Release complete\./u);
        strict_1.default.deepEqual(await held(k, l), [0, 4], 'at Open nobody could let go on the page');
        // 6 are here, L has 4 of them: a count that finds 3 needs 1 of L's,
        // which holds them in two parts, as they came to it.
        const count = await counted(seal, '3');
        await o.visit(page('stock_count', count.recordId));
        strict_1.default.match(await o.inDialog('Post', 'Confirm Post'), /the youngest line first: Job L, line 1: 1 of the 2 EA held\./u, 'the page of a count does not say whose hold gives way');
        strict_1.default.match(await o.inDialog('Confirm Post'), /Post: done/u);
        strict_1.default.deepEqual(await held(k, l), [0, 3]);
    });
});
