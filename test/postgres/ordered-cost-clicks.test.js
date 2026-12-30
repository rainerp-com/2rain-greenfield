"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-157 (estimate 471 s)
/**
 * SMALL-GAPS-271, REPAIR S33 by clicking, in a real browser: an owner says in
 * Customize that what is ordered counts for a job while the order is open,
 * reads what that means, puts it live, opens the order with its own button and
 * finds 120.00 on the job, under its own name and with a way to the order.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)('an owner lets ordered work count for a job, and reads it there', { timeout: 900_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('ordered-cost-clicks', async ({ connection, pool }) => {
    const authored = (0, ordered_cost_designs_js_1.orderedCostBase)();
    const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'ordered-cost-clicks',
        compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored)),
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
    try {
        const w = await (0, part_for_record_world_js_1.partForRecordStepsOf)(app.runtime, connection, pool);
        const grinding = await w.item('GRIND', {
            inventory_policy: `${agent_world_js_1.NS}:option.item_inventory_policy_non_stocked`,
        });
        const job = await w.job('Pump of Birch Dairy', [[grinding, '1']], true);
        const order = await w.order('Order 7', [
            {
                item: grinding,
                quantity: '1',
                rate: '120',
                for: job.lines[0],
            },
        ], true);
        page.setDefaultTimeout(480_000);
        await page.goto(`${app.baseUrl}/?customize`);
        const offered = page
            .getByRole('group', { name: 'Ordered cost', exact: true })
            .last();
        await offered.getByLabel('On').selectOption({
            label: 'Jobs: what is ordered on Orders (For Jobs)',
        });
        await offered.getByRole('button', { name: 'Continue' }).click();
        const choose = page.locator('main');
        await choose
            .getByLabel('What an ordered line comes to')
            .selectOption({ label: 'Amount' });
        await choose.getByLabel('Open', { exact: true }).check();
        if (process.env.ORDERED_SHOTS)
            await page.screenshot({
                path: `${process.env.ORDERED_SHOTS}-form.png`,
                fullPage: true,
            });
        await choose
            .getByRole('button', { name: /^(?:Draft|Review)/u })
            .click();
        const said = (await page.locator('[data-customize-diff]').innerText()).replace(/\s+/gu, ' ');
        strict_1.default.match(said, /A page of Jobs shows, beside the posted cost, what is ordered for the record and not billed: “Amount” of every line of Orders whose “For Jobs” names it, while the order is Open\./u);
        await page
            .getByRole('button', { name: 'Approve', exact: true })
            .click();
        await page.getByRole('button', { name: 'Activate now' }).click();
        await page.locator('[data-customize-result="activated"]').waitFor();
        const address = (type, record) => `${app.baseUrl}/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${type}_detail`,
            record,
            [`${agent_world_js_1.NS}:parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`;
        await o.visit(address(ordered_cost_designs_js_1.JOB, job.recordId));
        strict_1.default.match(await o.text(), /Nothing is ordered for this record that is not billed\./u);
        await o.visit(address(ordered_cost_designs_js_1.ORDER, order.recordId));
        await (0, three_in_one_js_1.move)(o, 'Open');
        await o.visit(address(ordered_cost_designs_js_1.JOB, job.recordId));
        strict_1.default.match(await o.text(), /Posted cost Ordered, not billed Posted and ordered together CAD 0\.00 120\.00 120\.00/iu);
        if (process.env.ORDERED_SHOTS)
            await page.screenshot({
                path: `${process.env.ORDERED_SHOTS}-job.png`,
                fullPage: true,
            });
        await o.open('Entry, Order 7: 120.00 CAD');
        strict_1.default.equal(await o.heading(), 'Order 7');
    }
    finally {
        await close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
