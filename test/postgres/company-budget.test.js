"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-308 (estimate 120 s)
/**
 * BUDGET-CHARTS-1: a budget beside the income statement, over the served
 * application: exact figures, one company, only for a person who may read
 * it, and nothing at all where there is none.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const company_budget_world_js_1 = require("../helpers/company-budget-world.js");
const APRIL = { from: '2026-04-01', asOf: '2026-04-30' };
const cells = (s, at = 0) => s.tables[at].rows.map((r) => r.cells);
const PLAIN = [
    '2026-04-01 to 2026-04-30',
    '2026-03-02 to 2026-03-31',
    'Change',
];
(0, node_test_1.default)('a budget beside the income statement', { timeout: 900_000 }, async (t) => {
    await (0, company_budget_world_js_1.withBudgetWorld)(async (w) => {
        await w.post('2026-04-10', [
            ['1000', 'D', 1_000_000],
            ['4000', 'C', 1_000_000],
        ]);
        await w.post('2026-04-20', [
            ['6000', 'D', 90_000],
            ['1000', 'C', 90_000],
        ]);
        await t.test('without a row the statement is as it was', async () => {
            const s = await w.statement(APRIL);
            strict_1.default.deepEqual(s.tables[0].columns.slice(4), PLAIN);
            strict_1.default.ok(!JSON.stringify(s).includes('udget'));
        });
        const income = await w.budget('4000', '2026-04-01', '12000');
        await w.budget('6000', '2026-04-30', '800');
        await w.budget('6000', '2026-05-01', '5000');
        await t.test('10,000.00 against 12,000.00 and 900.00 against 800.00', async () => {
            const s = await w.statement(APRIL);
            strict_1.default.deepEqual(cells(s).map((r) => [r[2], ...r.slice(4, 7)]), [
                [
                    '4000',
                    '10000.00',
                    '12000.00',
                    '-2000.00, less income than budgeted',
                ],
                ['6000', '900.00', '800.00', '100.00 over budget'],
            ], 'the figures beside the statement are wrong');
            strict_1.default.deepEqual(cells(s, 1)[2].slice(1, 5), [
                'Result',
                '9100.00',
                '11200.00',
                '-2100.00, worse than budgeted',
            ]);
        });
        await t.test('an account with a budget and no posting has its row', async () => {
            const row = await w.budget('4100', '2026-04-15', '25.5');
            const s = await w.statement(APRIL);
            strict_1.default.deepEqual(cells(s).map((r) => [r[2], r[3], r[4], r[5]]), [
                ['4000', 'revenue 4000', '10000.00', '12000.00'],
                ['4100', 'revenue 4100', '0.00', '25.50'],
                ['6000', 'expense 6000', '900.00', '800.00'],
            ]);
            await w.archive(row);
            strict_1.default.equal(cells(await w.statement(APRIL)).length, 2);
        });
        await t.test('half a month, one record and the balance sheet compare nothing', async () => {
            const half = await w.statement({ ...APRIL, asOf: '2026-04-20' });
            strict_1.default.equal(half.tables[0].columns.length, 7);
            strict_1.default.ok(half.notes.some((n) => n.includes('not made of whole months')));
            const sheet = await w.statement(APRIL, 'manager', 'bookkeeping_balance_sheet');
            strict_1.default.ok(sheet && !JSON.stringify(sheet).includes('udget'));
        });
        await t.test('two rows for one month: no figure, and the reason', async () => {
            const twice = await w.budget('4000', '2026-04-02', '12000');
            const s = await w.statement(APRIL);
            strict_1.default.deepEqual(s.tables[0].columns.slice(4), PLAIN, 'a budget counted twice was shown');
            strict_1.default.ok(s.notes.some((n) => n.includes('more than one row for account 4000')));
            await w.archive(twice);
        });
        await t.test('who may not read the budget sees the statement and no trace', async () => {
            const give = await w.rolesFor('buyer');
            await give({
                company: w.f.scope,
                without: ['custom_budget_row_read'],
            });
            await w.readsBooks('buyer');
            const before = await w.denials();
            const s = await w.statement(APRIL, 'buyer');
            strict_1.default.ok(s, 'the statement itself was hidden');
            strict_1.default.ok(!JSON.stringify(s).includes('udget'), 'a person without the right read the budget');
            strict_1.default.equal(await w.denials(), before, 'looking was recorded as refused');
            await give({ company: w.f.scope });
            await w.readsBooks('buyer');
            strict_1.default.equal((await w.statement(APRIL, 'buyer')).tables[0].columns[5], 'Budget');
        });
        await t.test('the last row archived: as before the budget', async () => {
            await w.archive(income);
            const s = await w.statement(APRIL);
            strict_1.default.deepEqual(cells(s)[0].slice(4, 7), [
                '10000.00',
                'No budget',
                '',
            ]);
        });
    });
});
