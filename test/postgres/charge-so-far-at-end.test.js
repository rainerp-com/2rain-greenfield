"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-297 (estimate 115 s)
/**
 * RUNNING-CHARGE-2 review round 1, on PostgreSQL: a price rule billed once,
 * when the unit comes back. While it is out, the list and the record page say
 * why the figure is 0.00; once all is billed, neither says that nothing is
 * due yet.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const charge_so_far_reads_js_1 = require("../helpers/charge-so-far-reads.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
(0, node_test_1.default)('RUNNING-CHARGE-2: the charge so far of a rule billed once, at the end', { timeout: 1_200_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('charge-so-far-at-end', { possession: { maxBackdateDays: 2 }, chargeColumn: true, atEnd: true }, { daily: '30' }, async (w) => {
        const { charge } = (0, charge_so_far_reads_js_1.chargeReads)(w);
        const rental = await (0, charge_so_far_reads_js_1.chargeRentals)(w);
        const pages = await (0, charge_so_far_reads_js_1.chargePages)(w);
        try {
            const { s, start, back } = await rental('Rowan', 8);
            const id = s.hire.recordId;
            const out = await start();
            await t.test('while it is out, 0.00 carries its reason', async () => {
                const cell = await charge(id);
                strict_1.default.equal(cell.total, '0.00');
                strict_1.default.equal(cell.atEnd, 'all');
                strict_1.default.match(await pages.list(), /data-figure-note>0\.00 billed, 0\.00 not yet billed\. Billed once, when it ends\.</u, 'the list must say why nothing is charged yet');
                const record = await pages.record(id);
                strict_1.default.match(record, /Billed once, when it ends\./u);
            });
            await t.test('back and fully billed: nothing says that no period is due yet', async () => {
                await back(out);
                const owed = await charge(id);
                strict_1.default.deepEqual([owed.unbilled, owed.atEnd, owed.nothingDueYet], ['240.00', null, false]);
                strict_1.default.equal(await w.generate(id), 'succeeded');
                const billed = await charge(id);
                strict_1.default.deepEqual([billed.billed, billed.unbilled], ['240.00', '0.00']);
                const record = await pages.record(id);
                strict_1.default.match(record, /CAD 240\.00/u);
                strict_1.default.doesNotMatch(record, /No billing period is due yet/u);
                strict_1.default.match(record, /Nothing more is due now\./u);
                strict_1.default.match(await pages.list(), /data-figure-note>240\.00 billed, 0\.00 not yet billed</u);
            });
            await t.test('MERGE-RECORDS-1: time that is not billed yet keeps its record from being merged away', async () => {
                const { runtime } = w.world;
                const mine = await rental('Rowan old', 8, 40);
                const recordId = mine.s.hire.recordId;
                const blockers = () => runtime.entry.run(charge_so_far_reads_js_1.buyer, async (view) => {
                    const answer = await runtime.recordMerges.preview(view, {
                        entityId: role_binding_fixture_js_1.AGREEMENT,
                        duplicateId: recordId,
                        keepId: id,
                    });
                    strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
                    return [
                        ...answer.guards,
                        ...answer.blockers.flatMap((group) => group.shown.map((one) => one.recordId)),
                    ];
                });
                await mine.back(await mine.start());
                strict_1.default.deepEqual(await blockers(), [recordId], '240.00 of time that was never billed was taken for finished');
                strict_1.default.equal(await w.generate(recordId), 'succeeded');
                strict_1.default.deepEqual(await blockers(), []);
                // A person who may not see the charge is told why it stops.
                const read = 'custom_agreement_billing_quote';
                await (0, charge_so_far_reads_js_1.permissionGrant)(w, read, true);
                try {
                    strict_1.default.deepEqual(await blockers(), ['chargesUnread']);
                }
                finally {
                    await (0, charge_so_far_reads_js_1.permissionGrant)(w, read, false);
                }
            });
        }
        finally {
            await pages.close();
        }
    });
});
