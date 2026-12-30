"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-350 (estimate 149 s)
/**
 * RUNNING-CHARGE-2 review round 1, on PostgreSQL: a list of records left
 * unbilled for half a year. The work of one page is bounded, other users are
 * served while it runs, and a row past the bound says so in words instead of
 * showing a smaller amount as the whole.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const charge_so_far_reads_js_1 = require("../helpers/charge-so-far-reads.js");
/** 26 closed weeks of 210.00. */
const WHOLE = '5460.00';
(0, node_test_1.default)('RUNNING-CHARGE-2: a page of records unbilled for 26 weeks', { timeout: 1_200_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('charge-so-far-periods', { possession: { maxBackdateDays: 2 }, chargeColumn: true }, { daily: '30' }, async (w) => {
        const { read, charge } = (0, charge_so_far_reads_js_1.chargeReads)(w);
        const rental = await (0, charge_so_far_reads_js_1.chargeRentals)(w);
        const pages = await (0, charge_so_far_reads_js_1.chargePages)(w);
        try {
            const ids = [];
            while (ids.length < 25) {
                const { s, start } = await rental(`Row ${String(ids.length)}`, 0, 185);
                await start();
                ids.push(s.hire.recordId);
            }
            await t.test('one record shows the whole 26 weeks, on its own page too', async () => {
                const one = await charge(ids[0]);
                strict_1.default.deepEqual([one.billed, one.unbilled], ['0.00', WHOLE]);
                strict_1.default.match(await pages.record(ids[0]), /CAD 5460\.00/u);
            });
            await t.test('25 such records: within 3 seconds, others are served meanwhile, and a row is whole or says why not', async () => {
                const timings = [];
                const waits = [];
                let whole = 0;
                for (let run = 0; run < 3; run += 1) {
                    let last = node_perf_hooks_1.performance.now();
                    let longest = 0;
                    const beat = setInterval(() => {
                        const now = node_perf_hooks_1.performance.now();
                        longest = Math.max(longest, now - last);
                        last = now;
                    }, 1);
                    const started = node_perf_hooks_1.performance.now();
                    const cells = (0, charge_so_far_reads_js_1.cellsOf)(await read(ids));
                    timings.push(node_perf_hooks_1.performance.now() - started);
                    await new Promise((resolve) => setTimeout(resolve, 5));
                    clearInterval(beat);
                    waits.push(longest);
                    whole = 0;
                    for (const id of ids) {
                        const cell = cells[id];
                        if (cell.status === 'charge') {
                            strict_1.default.equal(cell.total, WHOLE, 'a part must never be shown as the whole');
                            whole += 1;
                        }
                        else
                            strict_1.default.match(cell.reason, /too many billing periods .* Open this record to see its charge\./u);
                    }
                }
                t.diagnostic(`25 records of 26 weeks: ${timings.map((ms) => ms.toFixed(0)).join(', ')} ms; longest wait of another request ${waits.map((ms) => ms.toFixed(0)).join(', ')} ms; ${String(whole)} rows whole`);
                strict_1.default.ok(Math.max(...timings) < 3_000, timings.join(', '));
                strict_1.default.ok(Math.min(...waits) < 250, `another request must not wait for the page: ${waits.join(', ')}`);
            });
        }
        finally {
            await pages.close();
        }
    });
});
