"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-259 (estimate 390 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_other_approver_js_1 = require("../helpers/staff-other-approver.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const ns = 'northstar.app:';
// BATCH-250B (OWNER-JOURNEYS-5 review R4/F4): an owner waits for a go-live
// on Customize, and the request list there fetches the same page every few
// seconds. Customize opened while the worker switches the release must serve
// the old or the new release, never "Page not found". Against the deployed
// staff ERP and worker processes, the test opens Customize in four loops at
// once, before, across and after each of two go-lives (two designs, each
// approved and made live by the worker), and requires every answer to be the
// page.
(0, node_test_1.default)('Customize answers with the page on every request across a go-live, never Page not found (F4)', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, builder, tenantId, environmentId } = session;
        strict_1.default.ok(review);
        const author = session.actor.principalId;
        // The deployment's own worker process (1-second passes) prepares each
        // review and makes each approved design live.
        const worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
        review.onClose(async () => {
            await worker.stop();
        });
        await (0, staff_other_approver_js_1.anotherApprover)(pool, { tenantId, environmentId });
        const serving = async () => (await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, session.actor))?.releaseId;
        const answers = [];
        for (const n of [1, 2]) {
            // The owner designs a bill and payment and sends it for review.
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
                previewLabel: `Bill ${String(n)}`,
                previewType: 'text',
                previewPayableTarget: ns + 'entity.party',
                previewBillPrefix: 'B' + String(n),
                previewPayment: `Payment ${String(n)}`,
                previewPaymentPrefix: 'P' + String(n),
                previewAllocation: `Allocation ${String(n)}`,
            });
            const preview = await visit(builder, form);
            strict_1.default.equal(preview.status, 200, 'expected a bill preview');
            form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
            const saved = await visit(builder, form);
            strict_1.default.equal(saved.status, 200, 'expected a saved proposal');
            form.delete('previewSave');
            const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
            form.set('previewReview', token);
            strict_1.default.match((await visit(builder, form)).html, /Sent for review/u);
            let preparation;
            for (const wait = Date.now() + 90_000; !preparation;) {
                preparation = (await pool.query(`SELECT preparation_id FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, token.split('.')[0]])).rows[0]?.preparation_id;
                strict_1.default.ok(preparation || Date.now() < wait, 'the staff worker prepared no review in 90 s');
                if (!preparation)
                    await new Promise((r) => setTimeout(r, 500));
            }
            // Four loops open Customize before the approval, while the worker
            // makes the design live, and five times more each after.
            const before = await serving();
            let phase = 'before ' + String(n);
            const deadline = Date.now() + 240_000;
            const loop = async () => {
                for (let after = 0; after < 5;) {
                    const at = phase;
                    const page = await visit(builder);
                    // A request started before the switch ended and answered after
                    // it began spans the switch.
                    answers.push({
                        status: page.status,
                        at: at === phase ? at : 'across ' + String(n),
                        shows: /<h1[^>]*>([^<]*)</u.exec(page.html)?.[1] ?? '',
                    });
                    if (phase.startsWith('after'))
                        after++;
                    strict_1.default.ok(Date.now() < deadline, `${phase}: not done in 240 s; worker: ${worker.output().slice(-1500)}`);
                }
            };
            const loops = Promise.all(Array.from({ length: 4 }, loop));
            while (answers.filter((a) => a.at === phase).length < 4)
                await new Promise((r) => setTimeout(r, 50));
            // From the approval on, the worker may switch at any moment.
            phase = 'during ' + String(n);
            const { attempt } = await review.approve(preparation, author);
            while ((await serving()) === before) {
                strict_1.default.ok(Date.now() < deadline, `${phase}: the design did not go live; worker: ${worker.output().slice(-1500)}`);
                await new Promise((r) => setTimeout(r, 50));
            }
            phase = 'after ' + String(n);
            await loops;
            const outcome = await pool.query(`SELECT status FROM platform.release_activation_verification_receipts
            WHERE activation_attempt_id=$1`, [attempt]);
            strict_1.default.deepEqual(outcome.rows.map((row) => row.status), ['SWAPPED_VERIFIED']);
        }
        const counted = {};
        for (const answer of answers)
            counted[answer.at] = (counted[answer.at] ?? 0) + 1;
        t.diagnostic('openings by phase: ' + JSON.stringify(counted));
        strict_1.default.ok(answers.filter((a) => /^(?:during|across) /u.test(a.at)).length >= 4, 'Customize was opened across the switches');
        strict_1.default.deepEqual(answers.filter((a) => a.status !== 200 || a.shows !== 'Customize'), [], `every one of ${String(answers.length)} openings shows Customize`);
    }, { drafts: true, deployed: true });
});
// The cause (BATCH-250B): between the swap and its verification the physical
// release pointer is one generation ahead of the verified one the ERP serves,
// and the Customize page read its definition only where the two agree, so it
// answered "Page not found". Here the pointer is moved ahead exactly so (past
// its swap trigger, as the switch does it before verifying) and Customize is
// opened: it shows the page from the verified release it serves. BATCH-250
// (review W1): Save pressed on that page, in that state, is refused under the
// release lock and stores nothing.
(0, node_test_1.default)('Customize is shown, not Page not found, while the release pointer waits for its verification', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, visit, builder, tenantId, environmentId } = session;
        strict_1.default.ok(review);
        const opened = await visit(builder);
        strict_1.default.equal(opened.status, 200);
        const design = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(session.handle),
            previewBase: (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'),
            previewLabel: 'Shelf note',
            previewType: 'text',
        });
        const patches = async () => (await pool.query(`SELECT patch_id FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 ORDER BY patch_id`, [tenantId, environmentId])).rows;
        const stored = await patches();
        const before = await session.active();
        const pointer = (await pool.query(`SELECT release_id, fence::text FROM platform.active_release_pointers
            WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId])).rows[0];
        strict_1.default.equal(pointer.release_id, before.release);
        // A release admitted for this environment other than the live one
        // stands in for the candidate being switched to.
        const other = (await pool.query(`SELECT release.release_id FROM platform.tenant_releases release
             JOIN platform.tenant_release_admissions admission
               USING (tenant_id, environment_id, release_id)
            WHERE release.tenant_id=$1 AND release.environment_id=$2
              AND release.release_id <> $3
            LIMIT 1`, [tenantId, environmentId, before.release])).rows[0]?.release_id;
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(`UPDATE platform.active_release_pointers
              SET release_id = coalesce($3, release_id), fence = fence + 1
            WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId, other ?? null]);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        // The ERP still serves the verified generation; Customize opens on it.
        const during = await visit(builder);
        strict_1.default.equal(during.status, 200, 'Customize answered ' + String(during.status) + ' during the switch');
        strict_1.default.equal(/<h1[^>]*>([^<]*)</u.exec(during.html)?.[1], 'Customize');
        const preview = await visit(builder, design);
        strict_1.default.equal(preview.status, 200, 'expected a preview during the switch');
        design.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
        const saved = await visit(builder, design);
        strict_1.default.deepEqual(await patches(), stored, 'a save during the switch stored a draft');
        strict_1.default.match(saved.html, /<h2>Not saved<\/h2><p>A change is still going live\. Try again in a minute\.<\/p><p>Nothing was saved\.<\/p>/u, 'the save was not refused as still going live');
        strict_1.default.equal(saved.status, 409);
    }, { drafts: true });
});
