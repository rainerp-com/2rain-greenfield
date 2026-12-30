"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-341 (estimate 130 s)
/**
 * BUDGET-CHARTS-1, round 2: rows that lack a part, a budget for some of the
 * months, many accounts and many rows, a budget that cannot be read whole,
 * and who may open the page for pasted rows.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const company_budget_fixture_js_1 = require("../helpers/company-budget-fixture.js");
const company_budget_world_js_1 = require("../helpers/company-budget-world.js");
const many_rows_js_1 = require("../helpers/many-rows.js");
const optional = (0, company_budget_fixture_js_1.budgetType)();
for (const field of optional.fields)
    field.required = false;
const APRIL = { from: '2026-04-01', asOf: '2026-04-30' };
(0, node_test_1.default)('a budget at its limits', { timeout: 900_000 }, async (t) => {
    await (0, company_budget_world_js_1.withBudgetWorld)(async (w) => {
        await w.post('2026-04-20', [
            ['6000', 'D', 600_000],
            ['1000', 'C', 600_000],
        ]);
        const cells = async (inquiry) => {
            const s = await w.statement(inquiry);
            strict_1.default.ok(s, 'the income statement was lost');
            return {
                notes: s.notes.join(' | '),
                lines: s.tables[0].rows.map((r) => [
                    r.cells[2],
                    ...r.cells.slice(4, 7),
                ]),
                columns: s.tables[0].columns,
            };
        };
        await t.test('three of six months are not compared with six', async () => {
            for (const month of ['01', '02', '03'])
                await w.budget('6000', `2026-${month}-01`, '1000');
            const { lines } = await cells({
                from: '2026-01-01',
                asOf: '2026-06-30',
            });
            strict_1.default.deepEqual(lines, [
                [
                    '6000',
                    '6000.00',
                    '3000.00 for 3 of 6 months',
                    'Not compared: no budget for 2026-04; 2026-05; 2026-06',
                ],
            ]);
        });
        await t.test('a row without its amount and one without its month are named', async () => {
            await w.budget('6000', '2026-04-01', '5000');
            await w.budgetOf({ account: '6000', month: '2026-04-02' });
            await w.budgetOf({ account: '6000', amount: '900' });
            const { notes, lines } = await cells(APRIL);
            strict_1.default.deepEqual(lines, [
                ['6000', '6000.00', '5000.00', '1000.00 over budget'],
            ]);
            strict_1.default.match(notes, /2 rows of “Budget row” lack the account/u);
        });
        await t.test('the fifty-fifth account without a posting has its name', async () => {
            for (let n = 1; n <= 55; n += 1)
                await w.client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                    w.f.scope,
                    (0, node_crypto_1.randomUUID)(),
                    `7${String(n).padStart(3, '0')}`,
                    'northstar.ledger:role.expense',
                    `Cost ${String(n)}`,
                ]);
            await w.budget('7055', '2026-04-01', '10');
            const { lines } = await cells(APRIL);
            strict_1.default.deepEqual(lines[1], [
                '7055',
                '0.00',
                '10.00',
                '10.00 under budget',
            ]);
        });
        await t.test('two thousand rows are read in their own time', async (inner) => {
            const one = await w.budget('6000', '2025-01-01', '1');
            await (0, many_rows_js_1.manyRows)(w.f.pool, await (0, many_rows_js_1.tableOf)(w.f.pool, one.recordId), 2000);
            const began = performance.now();
            const { lines } = await cells(APRIL);
            inner.diagnostic(`read in ${String(Math.round(performance.now() - began))} ms`);
            strict_1.default.equal(lines[0][2], '5000.00');
        });
        await t.test('a budget that cannot be read in time leaves the statement whole', async () => {
            const one = await w.budget('6000', '2025-03-01', '1');
            const { name } = await (0, many_rows_js_1.tableOf)(w.f.pool, one.recordId);
            await w.client.query('BEGIN');
            try {
                await w.client.query(`LOCK TABLE north_star_module."${name}" IN ACCESS EXCLUSIVE MODE`);
                const { notes, lines, columns } = await cells(APRIL);
                strict_1.default.equal(columns.length, 7);
                strict_1.default.equal(lines[0][1], '6000.00');
                strict_1.default.match(notes, /it could not be read just now/u);
            }
            finally {
                await w.client.query('ROLLBACK');
            }
        });
        await t.test('too many rows cost the comparison and never the statement', async () => {
            const one = await w.budget('6000', '2025-02-01', '1');
            await (0, many_rows_js_1.manyRows)(w.f.pool, await (0, many_rows_js_1.tableOf)(w.f.pool, one.recordId), 4000);
            const { notes, lines, columns } = await cells(APRIL);
            strict_1.default.equal(columns.length, 7);
            strict_1.default.equal(lines[0][1], '6000.00', 'the posted figures were lost');
            strict_1.default.match(notes, /Budget not shown: /u);
        });
        await t.test('pasting asks for the right to read and to add', async () => {
            const give = await w.rolesFor('buyer');
            const { baseUrl } = w.f.app;
            // Its page is the block “Records from a file” (IMPORT-BOOKS-1),
            // which answers as if there were none.
            const page = new URLSearchParams({
                importFile: 'northstar.app:surface.custom_budget_row_list',
                importCompany: w.f.scope,
            });
            const ask = async (text) => (await fetch(`${baseUrl}/?${page.toString()}`, {
                redirect: 'manual',
                headers: {
                    cookie: 'northstar-demo-actor=buyer',
                    origin: new URL(baseUrl).origin,
                },
                ...(text && {
                    method: 'POST',
                    body: new URLSearchParams({
                        importAction: 'paste',
                        pasted: text,
                    }),
                }),
            })).status;
            await give({ company: w.f.scope });
            strict_1.default.equal(await ask(), 200);
            for (const without of [
                'custom_budget_row_create',
                'custom_budget_row_read',
            ]) {
                await give({ company: w.f.scope, without: [without] });
                strict_1.default.equal(await ask(), 404, `the page opened without ${without}`);
                strict_1.default.equal(await ask('6000\t2030-01\t1.00'), 404);
            }
        });
    }, (0, company_budget_fixture_js_1.budgetRelease)([optional, company_budget_fixture_js_1.newBudget]));
});
