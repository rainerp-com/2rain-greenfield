"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-343 (estimate 142 s)
/**
 * RUNNING-CHARGE-2 on PostgreSQL, a record billed from its unit's hand-over to
 * its return: before the hand-over the page says why there is no figure, a
 * corrected return shows at the next look, a drafted charge that the
 * correction made stale is owed again and not counted twice, and 25 such
 * rows read within the page's time.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const charge_so_far_reads_js_1 = require("../helpers/charge-so-far-reads.js");
/** The grant to read an agreement's bookings, beside its quote's own. */
const BOOKINGS = 'custom_agreement_bookings';
(0, node_test_1.default)('RUNNING-CHARGE-2: the charge so far of time billed from hand-over to return', { timeout: 1_200_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('charge-so-far-possession', { possession: { maxBackdateDays: 2 }, chargeColumn: true }, { daily: '30' }, async (w) => {
        const { read, charge, drafted } = (0, charge_so_far_reads_js_1.chargeReads)(w);
        const rental = await (0, charge_so_far_reads_js_1.chargeRentals)(w);
        await t.test('no hand-over: the reason; returned: the time held, drafted once, then billed', async () => {
            const { s, start, back } = await rental('Juniper', 6);
            const id = s.hire.recordId;
            const none = (0, charge_so_far_reads_js_1.cellsOf)(await read([id]))[id];
            strict_1.default.ok(none.status === 'refused', JSON.stringify(none));
            strict_1.default.match(none.reason, /No hand-over is recorded/u);
            await back(await start());
            const owed = await charge(id);
            strict_1.default.deepEqual([owed.billed, owed.unbilled], ['0.00', '180.00']);
            strict_1.default.equal(await w.generate(id), 'succeeded');
            strict_1.default.equal(await drafted(s), (0, charge_so_far_reads_js_1.cents)(owed.unbilled));
            const billed = await charge(id);
            strict_1.default.deepEqual([billed.billed, billed.unbilled, billed.total], ['180.00', '0.00', '180.00']);
        });
        await t.test('a unit still out: every closed week shows, and Generate drafts them one by one', async () => {
            const { s, start } = await rental('Larch', 0);
            await start();
            const id = s.hire.recordId;
            // Out for 20 days: two whole weeks have closed.
            const out = await charge(id);
            strict_1.default.deepEqual([out.billed, out.unbilled], ['0.00', '420.00'], 'every closed week must be in the part not yet billed');
            // One press drafts one closed week; the total never moves.
            for (const [billed, unbilled] of [
                ['210.00', '210.00'],
                ['420.00', '0.00'],
                ['420.00', '0.00'],
            ]) {
                strict_1.default.equal(await w.generate(id), 'succeeded');
                strict_1.default.equal(await drafted(s), (0, charge_so_far_reads_js_1.cents)(billed));
                const now = await charge(id);
                strict_1.default.deepEqual([now.billed, now.unbilled, now.total], [billed, unbilled, '420.00']);
            }
        });
        await t.test('a return recorded after a draft: the stale draft is owed again, once', async () => {
            const { s, start, back } = await rental('Maple', 8);
            const out = await start();
            const id = s.hire.recordId;
            strict_1.default.equal(await w.generate(id), 'succeeded');
            strict_1.default.equal(await drafted(s), 21000n);
            await back(out);
            const now = await charge(id);
            strict_1.default.deepEqual([now.billed, now.unbilled, now.total], ['0.00', '240.00', '240.00'], 'the eight days held, the stale draft not counted beside them');
            strict_1.default.equal(await w.generate(id), 'succeeded');
            strict_1.default.equal(await w.generate(id), 'succeeded');
            strict_1.default.equal(await drafted(s), 24000n);
            strict_1.default.equal((await charge(id)).billed, '240.00');
        });
        const ids = [];
        await t.test('25 rows read within 3 seconds', async () => {
            while (ids.length < 25) {
                const { s, start, back } = await rental(`Row ${String(ids.length)}`, 6);
                await back(await start());
                ids.push(s.hire.recordId);
            }
            const timings = [];
            for (let run = 0; run < 4; run += 1) {
                const started = node_perf_hooks_1.performance.now();
                const cells = (0, charge_so_far_reads_js_1.cellsOf)(await read(ids));
                timings.push(node_perf_hooks_1.performance.now() - started);
                for (const id of ids) {
                    const cell = cells[id];
                    strict_1.default.ok(cell.status === 'charge' && cell.total === '180.00', JSON.stringify(cell));
                }
            }
            t.diagnostic(`25 charges from use: ${timings.map((ms) => ms.toFixed(0)).join(', ')} ms`);
            strict_1.default.ok(Math.max(...timings) < 3_000, timings.join(', '));
        });
        await t.test('without the bookings permission nothing is shown, and looking at 25 rows records no denial', async () => {
            const denials = async () => (await w.pool.query("SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome = 'DENIED'")).rows[0].n;
            const pages = await (0, charge_so_far_reads_js_1.chargePages)(w);
            await (0, charge_so_far_reads_js_1.permissionGrant)(w, BOOKINGS, true);
            try {
                const before = await denials();
                const seen = await read(ids);
                strict_1.default.equal(await denials(), before, 'looking at a list must record no denied read');
                strict_1.default.deepEqual(seen, { status: 'withheld' }, 'a person without the bookings permission must not see the figure');
                strict_1.default.doesNotMatch(await pages.list(), /Charge so far/u);
                strict_1.default.doesNotMatch(await pages.record(ids[0]), /Charge so far/u);
            }
            finally {
                await (0, charge_so_far_reads_js_1.permissionGrant)(w, BOOKINGS, false);
                await pages.close();
            }
            strict_1.default.equal((await charge(ids[0])).total, '180.00');
        });
    });
});
