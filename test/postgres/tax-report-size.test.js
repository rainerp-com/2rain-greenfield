"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-591 (estimate 90 s)
/**
 * SALES-TAX-T8, how much it can add up: 5,000 bills of two taxes with every
 * figure opened, and 20,000 refused with the longest period that works. The
 * bills are copies of an issued one, documents included. Figures are invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const tax_report_world_js_1 = require("../helpers/tax-report-world.js");
(0, node_test_1.default)('SALES-TAX-T8: many bills', { timeout: 900_000 }, async (t) => {
    const slug = 'tax-report-size';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const w = await (0, tax_report_world_js_1.taxReportWorld)(pool, databaseUrl, slug);
        try {
            const { id } = await w.company('Many');
            const seed = await w.issue('fee_note', '2026-01-01', [{ amount: '100' }], { company: id });
            const timed = async (request) => {
                const began = performance.now();
                const answer = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.taxReport.read(view, {
                    company: id,
                    from: '2026-01-01',
                    through: '2026-12-31',
                    ...request,
                }));
                return { answer, took: Math.round(performance.now() - began) };
            };
            // 100 a day: 50 days, 10,000 tax lines, the most it adds up.
            await w.copies(id, seed, [2, 5000], {
                from: '2026-01-01',
                perDay: 100,
            });
            await t.test('5,000 bills of two taxes: the report and every figure of it', async () => {
                const { answer, took } = await timed({});
                strict_1.default.ok(answer.kind === 'report', JSON.stringify(answer));
                strict_1.default.deepEqual(answer.taxes.map((r) => [r.taxed, r.collected]), [
                    ['500000.00', '50000.00'],
                    ['500000.00', '20000.00'],
                ]);
                strict_1.default.equal(answer.ties, true);
                strict_1.default.deepEqual(answer.unposted, { counts: [], rows: [] });
                const [first] = answer.accounts;
                const times = [`report ${String(took)}`];
                for (const behind of [
                    ...['all', 'sold', 'bare'].map((figure) => ({
                        figure,
                        tax: null,
                        account: null,
                    })),
                    ...[
                        'taxed',
                        'untaxed',
                        'collected',
                        'claimed',
                        'claimedByHand',
                        'difference',
                        'unclaimed',
                    ].map((figure) => ({ figure, tax: tax_report_world_js_1.TAX_A, account: null })),
                    ...['bills', 'hand', 'opening', 'movement'].map((figure) => ({ figure, tax: null, account: first.account })),
                ]) {
                    const one = await timed({
                        behind: { ...behind, currency: 'CAD' },
                    });
                    strict_1.default.equal(one.answer.kind, 'report', `${behind.figure} could not be opened`);
                    times.push(`${behind.figure} ${String(one.took)}`);
                }
                t.diagnostic(`5,000 bills, in ms: ${times.join(', ')}`);
            });
            await t.test('the last page of 100 holds the rest, and paper of 500 documents names each', async () => {
                const behind = {
                    figure: 'collected',
                    currency: 'CAD',
                    tax: tax_report_world_js_1.TAX_B,
                    account: null,
                };
                const { answer } = await timed({ behind, page: 100 });
                strict_1.default.ok(answer.kind === 'report');
                const { count, pages, sum, rows } = answer.behind;
                strict_1.default.deepEqual([count, pages, sum, rows.length], [5000, 100, '20000.00', 50]);
                const paper = await timed({
                    behind,
                    whole: true,
                    through: '2026-01-05',
                });
                strict_1.default.ok(paper.answer.kind === 'report');
                strict_1.default.equal(paper.answer.behind.rows.filter((r) => r.document?.number)
                    .length, 500);
                t.diagnostic(`500 documents named in ${String(paper.took)} ms`);
                strict_1.default.equal((await timed({ behind, whole: true })).answer.kind, 'tooManyRows', 'a part of the rows was given for paper as the whole');
            });
            await w.copies(id, seed, [5001, 20000], {
                from: '2026-01-01',
                perDay: 100,
            });
            await t.test('20,000 bills: no figure, and the longest period that works is named and works', async () => {
                const { answer, took } = await timed({});
                t.diagnostic(`20,000 bills refused in ${String(took)} ms`);
                strict_1.default.deepEqual(answer, { kind: 'narrow', from: '2026-01-01', longest: '2026-02-19' }, 'a part of the bills was shown as the whole');
                const works = await timed({ through: '2026-02-19' });
                strict_1.default.equal(works.answer.kind, 'report');
                strict_1.default.equal((await timed({ through: '2026-02-20' })).answer.kind, 'narrow', 'a part of the bills was shown as the whole');
                t.diagnostic(`its longest period read in ${String(works.took)} ms`);
            });
            await t.test('money received does not shorten the longest period that is named', async () => {
                const { id: company } = await w.company('Receipts');
                const bill = await w.issue('fee_note', '2026-01-01', [{ amount: '100', code: 'ONLY-A' }], { company });
                // 100 bills of one tax a day, and 200 receipts: day 100 still fits.
                await w.copies(company, bill, [2, 10_200], {
                    from: '2026-01-01',
                    perDay: 100,
                });
                strict_1.default.equal(await w.receipts(company, 2), 20_400);
                const ask = async (through) => (await timed({ company, through })).answer;
                const refused = await ask('2026-12-31');
                strict_1.default.deepEqual(refused, { kind: 'narrow', from: '2026-01-01', longest: '2026-04-10' }, 'the longest period is cut short by what the limit does not count');
                const works = await ask('2026-04-10');
                strict_1.default.ok(works.kind === 'report', JSON.stringify(works));
                strict_1.default.deepEqual([works.ties, works.sales[0].all, works.taxes[0].collected], [true, '1000000.00', '100000.00']);
                strict_1.default.equal((await ask('2026-04-11')).kind, 'narrow');
            });
        }
        finally {
            await w.app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
