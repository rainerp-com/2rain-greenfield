"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-589 (estimate 95 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const job_months_world_js_1 = require("../helpers/job-months-world.js");
// JOB-MARK-1: income earned over months, for one job. A service firm sells a
// year of care for one installation; a hire firm sells months of one hire.
// Income goes by days (ADR-0093 section 4), so the months follow their length.
(0, node_test_1.default)('an invoice line over several months keeps its job', { timeout: 1_200_000 }, async (t) => {
    await (0, job_months_world_js_1.withJobMonths)('job-months-invoice', 'invoice', async (w) => {
        /** Revenue is a credit: the figures of a job are below zero. */
        const quarter = {
            '2025-01': -31_000,
            '2025-02': -28_000,
            '2025-03': -31_000,
        };
        await t.test('900.00 over January to March on job J: each month on J, 900.00 in all', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Installation 9');
            const invoice = await w.document('fee_note', owner, '2025-01-01', [
                { amount: '900', from: '2025-01-01', months: 3, job: J },
                { amount: '50' },
            ]);
            const issued = await w.said(invoice.issue('950'));
            strict_1.default.equal(issued, 'admitted', `an invoice line for a job over months cannot be issued: ${issued}`);
            strict_1.default.deepEqual(await w.books(owner, { J }), {
                '1100 -': 95_000,
                '2400 -': -90_000,
                '4000 -': -5_000,
            });
            await w.runAll(owner, 3);
            strict_1.default.deepEqual(await w.byMonth(owner, J), quarter, 'earned income was not booked on its job');
            await w.press(job_months_world_js_1.REVERSE, owner);
            strict_1.default.deepEqual(await w.byMonth(owner, J), { '2025-01': -31_000, '2025-02': -28_000 }, 'the undo left the job behind');
        });
        await t.test('an invoice voided after a month: the job goes back to nothing', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Hire 12');
            const invoice = await w.document('fee_note', owner, '2025-01-01', [
                { amount: '900', from: '2025-01-01', months: 3, job: J },
            ]);
            await invoice.issue('900');
            await w.press(job_months_world_js_1.RUN, owner);
            await invoice.void();
            await w.archive(J);
            for (;;)
                if ((await w.said(w.press(job_months_world_js_1.RUN, owner))) !== 'admitted')
                    break;
            strict_1.default.deepEqual(await w.books(owner, { J }), {}, 'a voided invoice left its months on the job');
        });
        await t.test('a credit note for the same job shortens its months; one for another job, or for none, is refused in words', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Installation 10');
            const K = await w.job(owner, 'Installation 11');
            const invoice = await w.document('fee_note', owner, '2025-01-01', [
                { amount: '900', from: '2025-01-01', months: 3, job: J },
            ]);
            await invoice.issue('900');
            for (const job of [K, undefined]) {
                const wrong = await w.document('credit_note', owner, '2025-01-01', [{ amount: '300', ...(job && { job }) }], invoice.recordId);
                strict_1.default.match(await w.said(wrong.issue('300')), /do not all name that same one/u, 'a credit for another job was taken off the months of this one');
            }
            const credit = await w.document('credit_note', owner, '2025-01-01', [{ amount: '300', job: J }], invoice.recordId);
            await credit.issue('300');
            await w.runAll(owner, 3);
            strict_1.default.deepEqual(await w.books(owner, { J, K }), { '1100 -': 60_000, '4000 J': -60_000 }, 'the job does not hold 900.00 less the credit of 300.00');
        });
        await t.test('without a job the plan of a run names none', async () => {
            const owner = await w.company();
            const invoice = await w.document('fee_note', owner, '2025-01-01', [
                { amount: '900', from: '2025-01-01', months: 3 },
            ]);
            await invoice.issue('900');
            const [row] = await w.trusted([
                [
                    "SELECT north_star_internal.ledger_recognition_plan($1,'CAD','2025-01-31') AS plan",
                    [owner],
                ],
            ]);
            strict_1.default.deepEqual(row.plan.legs.map((leg) => Object.keys(leg).sort()), [
                ['accountId', 'amount', 'roleId', 'side'],
                ['accountId', 'amount', 'roleId', 'side'],
            ], 'a run without a job reads another plan than before');
        });
    });
});
