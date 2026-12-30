"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-589 (estimate 95 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const job_months_world_js_1 = require("../helpers/job-months-world.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
// JOB-MARK-1: a cost paid for several months, for one job. A workshop insures
// the machine of one repair for a year; a hire firm pays a yard for one hire.
const YEAR = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
    `2025-${String(i + 1).padStart(2, '0')}`,
    10_000,
]));
(0, node_test_1.default)('a bill line over several months keeps its job', { timeout: 1_200_000 }, async (t) => {
    await (0, job_months_world_js_1.withJobMonths)('job-months-bill', 'bill', async (w) => {
        await t.test('1,200.00 for 12 months on job J: 100.00 a month on J, 1,200.00 after a year', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Repair 17');
            const bill = await w.document('fee_note', owner, '2025-01-10', [
                { amount: '1200', from: '2025-01-01', months: 12, job: J },
                { amount: '30', job: J },
                { amount: '7' },
            ]);
            strict_1.default.match(await w.said(bill
                .review()
                .then(({ summary }) => Promise.reject(Error(summary)))), new RegExp(`booked as a cost on Record ${J} in 12 monthly shares`, 'u'));
            const issued = await w.said(bill.issue('1237'));
            strict_1.default.equal(issued, 'admitted', `a line for a job over months cannot be issued: ${issued}`);
            strict_1.default.deepEqual(await w.books(owner, { J }), {
                '1400 -': 120_000,
                '2000 -': -123_700,
                '6000 -': 700,
                '6000 J': 3_000,
            }, 'the job is on the wrong lines of the issue');
            const review = await w.press(job_months_world_js_1.RUN, owner);
            strict_1.default.deepEqual(review.rows, [
                [
                    '6000 northstar.ledger:role.expense, for Repair 17',
                    '100.00',
                    '',
                ],
                ['1400 northstar.ledger:role.prepaid_expense', '', '100.00'],
            ], 'the month a person confirms does not name its job');
            await w.runAll(owner, 11);
            strict_1.default.deepEqual(await w.byMonth(owner, J), { ...YEAR, '2025-01': 13_000 }, 'a month was not booked on its job');
            strict_1.default.deepEqual(await w.books(owner, { J }), {
                '2000 -': -123_700,
                '6000 -': 700,
                '6000 J': 123_000,
            });
        });
        await t.test('the undo of a month takes the job with it', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Hire 4');
            const bill = await w.document('fee_note', owner, '2025-01-10', [
                { amount: '1200', from: '2025-01-01', months: 12, job: J },
            ]);
            await bill.issue('1200');
            await w.runAll(owner, 2);
            strict_1.default.deepEqual(await w.byMonth(owner, J), {
                '2025-01': 10_000,
                '2025-02': 10_000,
            }, 'two months are not on their job');
            await w.press(job_months_world_js_1.REVERSE, owner);
            strict_1.default.deepEqual(await w.books(owner, { J }), { '1400 -': 110_000, '2000 -': -120_000, '6000 J': 10_000 }, 'the undo left the job behind');
            await w.press(job_months_world_js_1.REVERSE, owner);
            await bill.void();
            strict_1.default.deepEqual(await w.books(owner, { J }), {});
        });
        await t.test('an early end books the rest on the job, once', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Repair 18');
            const K = await w.job(owner, 'Repair 19');
            // Months that are not due yet: this year and the next ones.
            const first = `${String(new Date().getUTCFullYear() + 1)}-01-01`;
            const bill = await w.document('fee_note', owner, '2025-01-10', [
                { amount: '1200', from: first, months: 12, job: J },
                { amount: '600', from: first, months: 6, job: K },
                { amount: '60', from: first, months: 6 },
            ]);
            await bill.issue('1860');
            const review = await w.press(job_months_world_js_1.RUN, owner, bill.recordId);
            strict_1.default.deepEqual(review.rows.map((row) => row.join(' | ')).sort(), [
                '1400 northstar.ledger:role.prepaid_expense |  | 1860.00',
                '6000 northstar.ledger:role.expense | 60.00 | ',
                '6000 northstar.ledger:role.expense, for Repair 18 | 1200.00 | ',
                '6000 northstar.ledger:role.expense, for Repair 19 | 600.00 | ',
            ], 'the early end does not show each job by itself');
            const booked = {
                '2000 -': -186_000,
                '6000 -': 6_000,
                '6000 J': 120_000,
                '6000 K': 60_000,
            };
            strict_1.default.deepEqual(await w.books(owner, { J, K }), booked, 'the rest of a bill was not booked on its jobs');
            await w.press(job_months_world_js_1.REVERSE, owner);
            strict_1.default.deepEqual(await w.books(owner, { J, K }), {
                '1400 -': 186_000,
                '2000 -': -186_000,
            });
        });
        await t.test('cents: 100.00 over 3 months for two jobs, each job whole', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Repair 20');
            const K = await w.job(owner, 'Repair 21');
            const bill = await w.document('fee_note', owner, '2025-01-10', [
                { amount: '100', from: '2025-01-01', months: 3, job: J },
                { amount: '100', from: '2025-01-01', months: 3, job: K },
            ]);
            await bill.issue('200');
            await w.runAll(owner, 3);
            for (const one of [J, K])
                strict_1.default.deepEqual(await w.byMonth(owner, one), {
                    '2025-01': 3_333,
                    '2025-02': 3_333,
                    '2025-03': 3_334,
                }, 'a job did not get its own 100.00');
        });
        await t.test('a job archived after the bill keeps its months; one archived before refuses the bill', async () => {
            const owner = await w.company();
            const J = await w.job(owner, 'Hire 5');
            const lines = [
                { amount: '1200', from: '2025-01-01', months: 12, job: J },
            ];
            const bill = await w.document('fee_note', owner, '2025-01-10', lines);
            const late = await w.document('fee_note', owner, '2025-01-10', lines);
            await bill.issue('1200');
            await w.archive(J);
            const run = await w.said(w.press(job_months_world_js_1.RUN, owner));
            strict_1.default.equal(run, 'admitted', `an archived job stops the month for the whole company: ${run}`);
            strict_1.default.deepEqual(await w.byMonth(owner, J), { '2025-01': 10_000 }, 'the month of an archived job is not on it');
            strict_1.default.match(await w.said(late.issue('1200')), /^A line names a record that is archived/u, 'a job archived before the bill was taken');
            strict_1.default.deepEqual(await w.byMonth(owner, J), { '2025-01': 10_000 });
        });
        await t.test('a job of another company is refused, and nothing is booked', async () => {
            const owner = await w.company();
            const elsewhere = await w.company();
            const J = await w.job(owner, 'Hire 6');
            const foreign = await w.job(elsewhere, 'Hire 7');
            const bill = await w.document('fee_note', owner, '2025-01-10', [
                { amount: '120', from: '2025-01-01', months: 12, job: J },
            ]);
            strict_1.default.notEqual(await w.said(w.document('fee_note', owner, '2025-01-10', [
                { amount: '120', from: '2025-01-01', months: 12, job: foreign },
            ])), 'admitted', 'a line took a job of another company');
            // Behind the page: the check of the issue itself.
            const hold = (id) => w.said(w.trusted([
                [
                    "SELECT set_config('north_star.principal_id',$1,true)",
                    [w.principal],
                ],
                [
                    `SELECT north_star_internal.ledger_recognition_hold_records(p.release_id,$1,
                     jsonb_build_array(jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject',
                       'entityId',$2::text,'recordId',$3::text)))) FROM platform.active_release_pointers p
                    WHERE (p.tenant_id,p.environment_id)=($4,$5)`,
                    [owner, ledger_cost_object_fixture_js_1.UNIT, id, ...w.scope],
                ],
            ]));
            strict_1.default.equal(await hold(J), 'admitted');
            strict_1.default.match(await hold(foreign), /not in this company/u, 'the months of a bill may name a job of another company');
            await bill.issue('120');
            strict_1.default.deepEqual(await w.byMonth(elsewhere, foreign), {});
        });
    });
});
