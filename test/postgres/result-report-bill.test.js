"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-593 (estimate 95 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const job_months_world_js_1 = require("../helpers/job-months-world.js");
const result_marks_world_js_1 = require("../helpers/result-marks-world.js");
const result_report_world_js_1 = require("../helpers/result-report-world.js");
// SHOP-RESULT-1B: the rent of two bills, months, and a second kind.
(0, node_test_1.default)('the cost of bills stands with the shop, or the department, they name', { timeout: 1_200_000 }, async (t) => {
    await (0, result_marks_world_js_1.withResultMarks)('result-report-bill', 'bill', async (w) => {
        const r = await (0, result_report_world_js_1.reportOf)(w);
        const DAY = '2025-01-10';
        const bill = (owner, line, links) => w.document('fee_note', owner, DAY, [line], undefined, undefined, links);
        await t.test('rent of two bills: North 200.00, South 100.00, and nothing after the void of one', async () => {
            const owner = await w.company();
            const North = await w.shop(owner, 'North');
            const South = await w.shop(owner, 'South');
            const rents = [
                await bill(owner, { amount: '200' }, { [result_marks_world_js_1.BILL_SHOP]: North }),
                await bill(owner, { amount: '100' }, { [result_marks_world_js_1.BILL_SHOP]: South }),
            ];
            await rents[0].issue('200');
            await rents[1].issue('100');
            strict_1.default.deepEqual((await r.byShop(owner)).line('6000'), {
                North: '200.00',
                South: '100.00',
                'Not marked': '0.00',
                'Whole company': '300.00',
            });
            await r.agrees(owner, 'after two bills');
            await rents[1].void();
            // The undo is dated today: the period of the bill keeps its cost.
            const ask = { ...result_report_world_js_1.PERIOD, asOf: '2099-12-31' };
            const { line, found } = await r.byShop(owner, ask);
            strict_1.default.deepEqual(line('6000'), {
                North: '200.00',
                South: '0.00',
                'Not marked': '0.00',
                'Whole company': '200.00',
            });
            await r.agrees(owner, 'after the void', ask);
            strict_1.default.equal(await r.opens(owner, found), 2);
        });
        await t.test('1,200.00 for North over 12 months: 300.00 of it by March, and back', async () => {
            const owner = await w.company();
            const North = await w.shop(owner, 'North');
            const paid = await bill(owner, { amount: '1200', from: '2025-01-01', months: 12 }, { [result_marks_world_js_1.BILL_SHOP]: North });
            await paid.issue('1200');
            await w.runAll(owner, 3);
            const ask = { ...result_report_world_js_1.PERIOD, asOf: '2025-03-31' };
            strict_1.default.equal((await r.byShop(owner, ask)).line('6000').North, '300.00');
            await r.agrees(owner, 'after three months', ask);
            await w.press(job_months_world_js_1.REVERSE, owner);
            const after = await r.agrees(owner, 'after a month taken back', ask);
            strict_1.default.ok(!after.notes.some((note) => note.startsWith('Not divided yet')), 'months that name a shop are called undivided');
            await w.press(job_months_world_js_1.RUN, owner);
            await r.agrees(owner, 'after the month again', ask);
        });
        await t.test('one kind at a time: the same cost by shop, and by department', async () => {
            const owner = await w.company();
            const North = await w.shop(owner, 'North');
            const service = await w.department('Service');
            await (await bill(owner, { amount: '25' }, { [result_marks_world_js_1.BILL_SHOP]: North, [result_marks_world_js_1.BILL_DEPARTMENT]: service })).issue('25');
            await (await bill(owner, { amount: '7' }, { [result_marks_world_js_1.BILL_DEPARTMENT]: service })).issue('7');
            const by = async (kind) => {
                const got = (await r.report(owner, { ...result_report_world_js_1.PERIOD, by: kind }));
                return {
                    columns: got.tables[0].columns.slice(4),
                    cost: got.tables[0].rows[1].cells.slice(4),
                    links: got.links.map(({ label }) => label),
                };
            };
            strict_1.default.deepEqual(await by('shop'), {
                columns: ['North', 'Not marked', 'Whole company'],
                cost: ['25.00', '7.00', '32.00'],
                links: ['Without columns', 'By Department'],
            });
            strict_1.default.deepEqual(await by('department'), {
                columns: ['Service', 'Not marked', 'Whole company'],
                cost: ['32.00', '0.00', '32.00'],
                links: ['Without columns', 'By Shop'],
            });
        });
    });
});
