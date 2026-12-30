"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-151 (estimate 478 s)
// STORAGE-ON-1 (BATCH-250C review N1), on the staff path: two companies of one
// deployment, each with its own owner, drafting service and staff worker, on
// the same shared tables.
//  A. company A's choice field waits for a decision nobody takes; company B
//     sends its own choice field: it is prepared, approved and goes live
//     (measured before the fix: STORAGE_REFUSED, "give the field another
//     label", which does not help);
//  B. company B's number field is approved before A's next choice field is
//     prepared; its go-live succeeds (measured before the fix: "missing
//     managed constraint", counted as a refusal and given up);
//  4. a table somebody holds makes a review wait, never refuses it;
//  C. A's waiting reviews are still good: the last one goes live too.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_second_company_js_1 = require("../helpers/staff-second-company.js");
const field = (entity, definition) => ({
    kind: 'addField',
    entity: `northstar.app:entity.${entity}`,
    field: definition,
    screens: 'record',
});
const choice = (label, options) => ({
    type: 'choice',
    label,
    options,
});
(0, node_test_1.default)("one company's undecided storage review stops no other company of the deployment", async () => {
    let ids;
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { port } = new URL(f.review.databaseUrl('postgres'));
        const a = await (0, staff_second_company_js_1.firstCompany)(f);
        const b = await (0, staff_second_company_js_1.secondCompany)(f, ids, {
            host: '127.0.0.1',
            port: Number(port),
            database: 'postgres',
        });
        // A. Company A's choice field is prepared; nobody decides.
        const dock = await a.send(field('location', choice('Dock state', ['Open', 'Shut'])));
        strict_1.default.deepEqual(await a.pass(), ['PREPARED']);
        const bay = await b.send(field('location', choice('Bay state', ['Free', 'Taken'])));
        // Step 4: somebody holds the shared table (a long read or an open save).
        // The review waits for the next pass and spends no attempt.
        const holder = await f.pool.connect();
        try {
            await holder.query('BEGIN');
            await holder.query(`LOCK TABLE north_star_module."${f.locationTable}" IN ACCESS SHARE MODE`);
            strict_1.default.deepEqual(await b.pass(), ['RETRY'], 'a table somebody holds refused the review instead of waiting');
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
        strict_1.default.deepEqual((await f.pool.query(`SELECT status, attempts FROM platform.staff_customize_review_requests
              WHERE patch_id = $1`, [bay])).rows, [{ status: 'REQUESTED', attempts: 0 }], 'a table somebody holds spent an attempt');
        strict_1.default.deepEqual(await b.pass(), ['PREPARED'], "another company's undecided review refused this company's change");
        await b.approve(bay);
        strict_1.default.deepEqual(await b.activations(), ['SWAPPED_VERIFIED'], "another company's undecided review stopped this company's go-live");
        // C. A's review, decided after B went live, still goes live.
        await a.approve(dock);
        strict_1.default.deepEqual(await a.activations(), ['SWAPPED_VERIFIED'], 'a review that waited while another company went live is lost');
        // B. B's number field is approved, then A's next choice is prepared.
        const weight = await b.send(field('location', { type: 'number', label: 'Dock weight' }));
        strict_1.default.deepEqual(await b.pass(), ['PREPARED']);
        await b.approve(weight);
        await a.send(field('location', choice('Lane state', ['Clear', 'Busy'])));
        strict_1.default.deepEqual(await a.pass(), ['PREPARED']);
        strict_1.default.deepEqual(await b.activations(), ['SWAPPED_VERIFIED'], "a review another company sent later stopped this company's approved go-live");
    }, {
        drafts: true,
        afterInstall: async (installed) => {
            ids = await (0, staff_second_company_js_1.installSecondCompany)(installed);
        },
    });
});
