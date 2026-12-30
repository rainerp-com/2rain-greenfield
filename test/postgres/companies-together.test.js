"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-730 (estimate 90 s)
/**
 * INTERCO-REPORT-1: a rental company and a repair shop put together. Every
 * figure is worked out by hand in the brief; every name and amount is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const companies_together_world_js_1 = require("../helpers/companies-together-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
/** "code label: a company each | between | together". */
const said = ({ code, label, companies, between, together }) => `${`${code} ${label}`.trim()}: ${companies.join(' ')} | ${between} | ${together}`;
const sum = ({ companies, between, together }) => `${companies.join(' ')} | ${between} | ${together}`;
const totals = (answer) => ({
    income: sum(answer.income.income),
    cost: sum(answer.income.cost),
    result: sum(answer.income.result),
});
(0, node_test_1.default)('INTERCO-REPORT-1: figures', { timeout: 900_000 }, async (t) => {
    const slug = 'companies-together';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const w = await (0, companies_together_world_js_1.companiesTogetherWorld)(pool, databaseUrl, slug);
        try {
            const { rental, shop } = await (0, companies_together_world_js_1.rentalAndShop)(w);
            const both = [rental, shop];
            const plain = {
                income: '5000.00 3000.00 | 0.00 | 8000.00',
                cost: '1200.00 1400.00 | 0.00 | 2600.00',
                result: '3800.00 1600.00 | 0.00 | 5400.00',
            };
            await t.test('rent 5,000.00 and repairs 3,000.00: together 8,000.00, 2,600.00, 5,400.00, and nothing owed', async () => {
                const answer = await w.figures(both);
                strict_1.default.deepEqual(totals(answer), plain);
                strict_1.default.deepEqual(answer.balance.lines.map(said), [
                    '1000 Bank: 3300.00 2100.00 | 0.00 | 5400.00',
                    '1910 Owed by partner: 500.00 0.00 | -500.00 | 0.00',
                    '2510 Owed to partner: 0.00 500.00 | -500.00 | 0.00',
                    'Earnings not yet closed: 3800.00 1600.00 | 0.00 | 5400.00',
                ]);
                strict_1.default.equal(sum(answer.balance.assets), '3800.00 2100.00 | -500.00 | 5400.00');
                strict_1.default.equal(sum(answer.balance.claims), '3800.00 2100.00 | -500.00 | 5400.00');
                strict_1.default.equal(answer.balance.balanced, true);
                strict_1.default.deepEqual(answer.owed.map((row) => [
                    row.owed,
                    row.saysOwed,
                    row.saysOwing,
                    row.difference,
                ]), [[rental.id, '500.00', '500.00', null]]);
                strict_1.default.deepEqual(answer.steps, []);
            });
            await t.test('an account stands in one line only with the same code, name and kind', async () => {
                const { income } = await w.figures(both);
                strict_1.default.deepEqual(income.lines.map(said), [
                    '4000 Rent: 5000.00 0.00 | 0.00 | 5000.00',
                    '4000 Repairs: 0.00 3000.00 | 0.00 | 3000.00',
                    '6000 Running costs: 1200.00 900.00 | 0.00 | 2100.00',
                    '6100 Rent of the shop: 0.00 500.00 | 0.00 | 500.00',
                ]);
                strict_1.default.deepEqual(income.lines.map((line) => line.only), [rental.id, shop.id, null, shop.id]);
            });
            await t.test("a company's column is its own statement, to the cent", async () => {
                const answer = await w.figures(both, {
                    from: '2026-02-11',
                    through: '2026-02-28',
                });
                for (const [n, company] of both.entries())
                    for (const statement of ['income', 'balance']) {
                        const own = await w.as(async (view) => {
                            const client = await pool.connect();
                            try {
                                await client.query('BEGIN');
                                await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...w.scope, view.principalId]);
                                return (await client.query('SELECT platform.ledger_statement_page($1,$2,$3,$4,$5,$6,$7,NULL,NULL) AS a', [
                                    company.id,
                                    view.release.releaseId,
                                    view.pointer.fence,
                                    view.entryPolicyVersion,
                                    statement,
                                    '2026-02-28',
                                    '2026-02-11',
                                ])).rows[0].a.rows;
                            }
                            finally {
                                await client.query('ROLLBACK');
                                client.release();
                            }
                        });
                        strict_1.default.deepEqual(answer[statement].lines
                            .filter((line) => line.companies[n] !== '0.00')
                            .map((line) => [
                            line.code,
                            line.companies[n].replace('.', ''),
                        ])
                            .sort(), own
                            .filter((row) => row.current !== '0')
                            .map((row) => [row.code, row.current])
                            .sort());
                    }
            });
            let fee = '';
            await t.test('a management fee of 300.00 by the step: the result stays 5,400.00, and the 300.00 are listed', async () => {
                fee = await w.step(rental, shop, '300.00', '2026-03-10', [
                    '4900',
                    '6900',
                ]);
                const answer = await w.figures(both);
                strict_1.default.deepEqual(totals(answer), {
                    income: '5300.00 3000.00 | -300.00 | 8000.00',
                    cost: '1200.00 1700.00 | -300.00 | 2600.00',
                    result: '4100.00 1300.00 | 0.00 | 5400.00',
                });
                strict_1.default.deepEqual(answer.steps, [
                    {
                        day: '2026-03-10',
                        undone: false,
                        income: {
                            company: rental.id,
                            code: '4900',
                            label: 'Management fees',
                            amount: '300.00',
                        },
                        cost: {
                            company: shop.id,
                            code: '6900',
                            label: 'Management fees',
                            amount: '300.00',
                        },
                    },
                ]);
                strict_1.default.equal(answer.balance.balanced, true);
                // Before the day of the step nothing is taken out.
                const before = await w.figures(both, {
                    from: '2026-01-01',
                    through: '2026-03-09',
                });
                strict_1.default.deepEqual([totals(before), before.steps], [plain, []]);
            });
            await t.test('one side is made to differ: the difference stands there with its direction, in no other line', async () => {
                await w.entry(shop, '2026-03-20', [
                    ['2510', 'D', 5000],
                    ['1000', 'C', 5000],
                ]);
                const answer = await w.figures(both);
                strict_1.default.deepEqual(answer.owed, [
                    {
                        owed: rental.id,
                        owing: shop.id,
                        saysOwed: '800.00',
                        saysOwing: '750.00',
                        difference: '50.00',
                        signed: '50.00',
                        accounts: [true, true],
                    },
                ]);
                strict_1.default.equal(sum(answer.balance.assets), '4100.00 2050.00 | -800.00 | 5350.00');
                strict_1.default.equal(sum(answer.balance.claims), '4100.00 2050.00 | -750.00 | 5400.00');
                strict_1.default.deepEqual([answer.balance.left, answer.balance.balanced], ['0.00', true]);
                // The other direction by itself: 50.00 too little there does not
                // cancel 50.00 too much here.
                await w.entry(shop, '2026-03-21', [
                    ['1910', 'D', 5000],
                    ['1000', 'C', 5000],
                ]);
                const two = await w.figures(both);
                strict_1.default.deepEqual(two.owed.map((row) => [row.owed, row.signed]), [
                    [rental.id, '50.00'],
                    [shop.id, '50.00'],
                ], 'two differences in opposite directions were put together');
                await w.entry(shop, '2026-03-22', [
                    ['2510', 'C', 5000],
                    ['1910', 'C', 5000],
                    ['1000', 'D', 10000],
                ]);
            });
            await t.test('the step is undone: every figure is back', async () => {
                await w.undo(rental, fee, '2026-04-02');
                const answer = await w.figures(both);
                strict_1.default.deepEqual(totals(answer), plain);
                strict_1.default.deepEqual(answer.owed.map((row) => [row.saysOwed, row.difference]), [['500.00', null]]);
                strict_1.default.deepEqual(answer.steps.map((s) => [s.day, s.undone, s.income.amount]), [
                    ['2026-03-10', false, '300.00'],
                    ['2026-04-02', true, '-300.00'],
                ]);
                // Each entry in the period of its own day.
                const april = await w.figures(both, {
                    from: '2026-04-01',
                    through: '2026-04-30',
                });
                strict_1.default.deepEqual(totals(april), {
                    income: '-300.00 0.00 | 300.00 | 0.00',
                    cost: '0.00 -300.00 | 300.00 | 0.00',
                    result: '-300.00 300.00 | 0.00 | 0.00',
                });
            });
            await t.test('a cost passed on as a cost counts once already: nothing is taken out', async () => {
                const passed = await w.step(rental, shop, '40.00', '2026-04-10', [
                    '6000',
                    '6000',
                ]);
                const answer = await w.figures(both);
                strict_1.default.deepEqual(totals(answer), {
                    income: '5000.00 3000.00 | 0.00 | 8000.00',
                    cost: '1160.00 1440.00 | 0.00 | 2600.00',
                    result: '3840.00 1560.00 | 0.00 | 5400.00',
                });
                strict_1.default.equal(answer.steps.length, 2);
                await w.undo(rental, passed, '2026-04-11');
            });
            await t.test('a third company that is not chosen: what is owed to it stays', async () => {
                const yard = await w.company('Yard West', [
                    ['1000', 'cash', 'Bank'],
                    ['6000', 'expense', 'Running costs'],
                ]);
                await w.account(rental.id, [
                    '1920',
                    'other_current_asset',
                    'Owed by the yard',
                ]);
                await w.account(rental.id, [
                    '2520',
                    'other_current_liability',
                    'Owed to the yard',
                ]);
                await w.task('intercompany_designate', rental.id, {
                    counterpartyCode: yard.code,
                    dueFromCode: '1920',
                    dueToCode: '2520',
                });
                await w.task('intercompany_designate', yard.id, {
                    counterpartyCode: rental.code,
                    dueFromCode: '1910',
                    dueToCode: '2510',
                });
                await w.step(yard, rental, '75.00', '2026-05-01', ['1000', '6000']);
                const answer = await w.figures(both);
                strict_1.default.deepEqual(answer.balance.lines
                    .filter(({ code }) => code === '2520')
                    .map(said), ['2520 Owed to the yard: 75.00 0.00 | 0.00 | 75.00'], 'what is owed to a company that is not chosen was taken out');
                strict_1.default.equal(answer.balance.balanced, true);
                strict_1.default.ok(!JSON.stringify(answer).includes(yard.id));
                const three = await w.figures([...both, yard]);
                strict_1.default.deepEqual(three.owed.map((row) => [row.owed, row.owing, row.saysOwed]), [
                    [rental.id, shop.id, '500.00'],
                    [yard.id, rental.id, '75.00'],
                ]);
                // The shop and the yard set no accounts for each other: it is said.
                strict_1.default.deepEqual(three.unset, [[shop.id, yard.id]]);
                strict_1.default.equal(three.balance.balanced, true);
            });
            await t.test('another currency, or books not started: refused by name, without a figure', async () => {
                const delta = await w.company('Delta', [
                    ['1000', 'cash', 'Bank'],
                    ['4000', 'revenue', 'Rent'],
                ]);
                await w.entry(delta, '2026-02-01', [
                    ['1000', 'D', 7777],
                    ['4000', 'C', 7777],
                ], 'USD');
                const mixed = await w.read([rental, delta]);
                strict_1.default.deepEqual(mixed, {
                    kind: 'currencies',
                    companies: [
                        { company: rental.id, currencies: ['CAD'] },
                        { company: delta.id, currencies: ['USD'] },
                    ],
                });
                const fresh = await w.company('Fresh', [], { books: false });
                strict_1.default.deepEqual(await w.read([rental, fresh]), {
                    kind: 'booksNotStarted',
                    companies: [fresh.id],
                });
            });
            await t.test('one company, and days that are none', async () => {
                const kind = async (...input) => (await w.read(...input)).kind;
                strict_1.default.equal(await kind([rental, rental]), 'fewer');
                strict_1.default.equal(await kind(both, { from: '2026-02-30', through: companies_together_world_js_1.YEAR.through }), 'badDate');
                strict_1.default.equal(await kind(both, { from: '2026-03-02', through: '2026-03-01' }), 'wrongDays');
            });
        }
        finally {
            await w.app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
