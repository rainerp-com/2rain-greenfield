"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-306 (estimate 120 s)
/**
 * BATCH-272, the second join: open bills from the old system (MOVE-IN-1) on
 * types that have sales tax (SALES-TAX-T3A, T7A) and tax rules (T4A). They are
 * no sale of these books: no rule is asked for them, and the tax report (T8)
 * stays as it is, also when one is taken back. Invented: tax A 10 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const move_in_design_js_1 = require("../helpers/move-in-design.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const taxed = (local, rules = false) => ({
    name: `Tax on ${local}`,
    draft: () => ({
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: `${move_in_design_js_1.NS}entity.${local}`,
        ...(rules && { rules: { places: [] } }),
    }),
});
(0, node_test_1.default)('BATCH-272: open bills on types with tax are no sale and no purchase', { timeout: 900_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('batch-272-opening', async ({ connection, pool }) => {
    const w = await (0, move_in_world_js_1.moveInWorld)(connection, pool, 'batch-272-opening', (0, three_in_one_setup_js_1.composeSteps)([
        ...move_in_design_js_1.MOVE_IN_STEPS,
        taxed(move_in_design_js_1.INVOICE, true),
        taxed(move_in_design_js_1.BILL),
    ]));
    try {
        await w.party('C-01', 'Aspen');
        await w.party('S-01', 'Cedar Supply');
        await w.books();
        await (0, sales_tax_world_js_1.taxCatalog)(pool, [...w.scope, agent_world_js_1.COMPANY]);
        const report = () => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
            const answer = await w.app.runtime.taxReport.read(view, {
                company: agent_world_js_1.COMPANY,
                from: '2026-01-01',
                through: '2026-12-31',
            });
            strict_1.default.ok(answer.kind === 'report', JSON.stringify(answer));
            strict_1.default.equal(answer.ties, true, JSON.stringify(answer.broken));
            return answer.taxes;
        });
        const before = await report();
        await t.test('1,500.00 owed by a customer and 450.00 to a supplier: no rule is asked, and the report stays', async () => {
            for (const [type, who, number, amount] of [
                [move_in_design_js_1.INVOICE, 'Aspen', 'INV-71', '1500.00'],
                [move_in_design_js_1.BILL, 'Cedar Supply', 'S-9', '450.00'],
            ]) {
                const read = await w.read(type, [
                    [
                        type === move_in_design_js_1.INVOICE ? 'Customer' : 'Supplier',
                        'Number',
                        'Date',
                        'Due date',
                        'Amount left',
                    ],
                    [who, number, '2025-11-20', '2025-12-20', amount],
                ]);
                strict_1.default.equal(read.status, 200, read.text.slice(0, 900));
                strict_1.default.match(read.text, /Tax inside an open one is not worked out/u);
                const done = await w.confirm(type, read);
                strict_1.default.equal(done.status, 200, done.text.slice(0, 900));
                strict_1.default.match(done.text, /Added 1 record/u);
            }
            strict_1.default.deepEqual(await w.net(), {
                1100: 150_000,
                2000: -45_000,
                3900: -105_000,
            });
            strict_1.default.deepEqual(await report(), before, 'it stands in the report');
            const { rows } = await pool.query('SELECT FROM platform.document_tax_assessments');
            strict_1.default.equal(rows.length, 0);
        });
        await t.test('taken back: nothing of it was tax', async () => {
            const [open] = await w.world.list(`${move_in_design_js_1.NS}query.${move_in_design_js_1.INVOICE}_list`);
            const done = await w.world.invoke(`${move_in_design_js_1.INVOICE}_action_void`, {
                recordId: open.recordId,
                expectedRevision: (await w.world.read(move_in_design_js_1.INVOICE, open.recordId))
                    .revision,
                arguments: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            strict_1.default.deepEqual(await w.net(), { 2000: -45_000, 3900: 45_000 });
            strict_1.default.deepEqual(await report(), before);
        });
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
