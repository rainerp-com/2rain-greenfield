"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-89 (estimate 579 s)
// STORAGE-RETIRE-2 (review F2). On the real review path an approver's "No"
// is a review that lapses or is withdrawn: there is no decline outcome. The
// staff worker then expires the generation, but the preparation row stays,
// and a preparation with no approval was read as a live root for ever. The
// revised design was then refused. Reproduced here through the staff worker:
//  1. a choice field prepared for review (Open, On hold), then lapsed (past
//     its recorded expiry), then sent again as Open, Paused, is prepared and
//     goes live (measured before the fix: STORAGE_REFUSED, LIVE_SET_SHAPE_
//     CONFLICT, because the lapsed preparation was still a live root);
//  2. the same with a withdrawn review;
//  0. BATCH-250C (review R4): a record type revised after a lapse, through
//     the staff worker: with other lines it goes live; with another link of
//     its own its table held the admission probes, so the same label is
//     refused at once with the plain next step and another label goes live;
// The race of an approval against a lapse is staff-review-lapse-race.test.ts.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:fs/promises");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
/** A choice field on an existing record type (the approver asks for other
 *  options; the author sends the same field again). */
const choiceField = (label, entity, options) => ({
    kind: 'addField',
    entity: ns + entity,
    field: { type: 'choice', label, options },
    screens: 'record',
});
(0, node_test_1.default)('a choice field whose review lapsed or was withdrawn is sent again with other options and goes live', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        strict_1.default.ok(review);
        const { pool, realm } = f;
        const { tenantId, environmentId } = realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const base = async () => {
            const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
            strict_1.default.ok(live);
            return {
                pointerId: live.pointerId,
                releaseId: live.releaseId,
                fence: live.fence,
            };
        };
        const drafted = async (change) => {
            const outcome = await review.drafting.draftStaffPreview(change, owner, await base());
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            return outcome;
        };
        const request = async (patch) => review.drafting.requestStaffReview(patch, owner, await base());
        const pass = async () => (await review.prepareRequested()).map((outcome) => outcome.status === 'REFUSED' ? outcome.code : outcome.status);
        const requestRow = async (patch) => (await pool.query(`SELECT request_id, generation_id, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`, [patch])).rows[0];
        const goesLive = async (patch) => {
            const row = await requestRow(patch);
            strict_1.default.ok(row.preparation_id, 'no review was prepared');
            await review.approve(row.preparation_id, owner.principalId);
            strict_1.default.deepEqual((await review.activations()).map((outcome) => outcome.status), ['SWAPPED_VERIFIED'], 'the revised design did not go live');
        };
        const roots = async () => (await pool.query(`SELECT set_config('north_star.tenant_id', $1, false),
                    set_config('north_star.environment_id', $2, false)`, [tenantId, environmentId]),
            await pool.query(`SELECT release_id::text FROM north_star_internal.module_storage_read_kernel_live_roots($1,$2)`, [tenantId, environmentId])).rows.map((row) => row.release_id);
        /** The review window and the generation's own recorded expiry pass. */
        const lapse = async (patch) => {
            const row = await requestRow(patch);
            await pool.query(`UPDATE platform.staff_customize_review_requests
              SET updated_at = clock_timestamp() - interval '24 hours'
            WHERE request_id = $1`, [row.request_id]);
            await pool.query(`UPDATE north_star_internal.module_storage_generations
              SET created_at = clock_timestamp() - interval '25 hours',
                  expires_at = clock_timestamp() - interval '1 hour'
            WHERE generation_id = $1`, [row.generation_id]);
        };
        // 0. BATCH-250C (review R4 / item 5): a record type (a linked
        // document with its lines) whose review lapsed, sent again revised.
        // The worker's admission check stored probe records in the prepared
        // tables, so they have held rows and are never converged. Since
        // ROLLBACK-DRIFT-2 its other lines get an ID of their own, so the same
        // label is prepared at once and goes live, and so does the record type
        // under another label.
        const authored = JSON.parse(await (0, promises_1.readFile)('apps/web/release/app.authored.json', 'utf8'));
        const palletMove = (label, valueLabel, more = {}) => (0, index_js_1.draftLinkedDocument)(authored, ns + 'entity.location', label, 'exactDecimal', { valueLabel, linesLabel: 'Pallets', ...more });
        const pallet = await drafted(palletMove('Pallet move', 'Weight'));
        await request(pallet.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED']);
        await lapse(pallet.patchId);
        strict_1.default.deepEqual(await pass(), []);
        strict_1.default.ok(!(await roots()).includes(pallet.releaseId), 'a lapsed review that can never go live is still a live root');
        const palletAgain = await drafted(palletMove('Pallet move', 'Count'));
        await request(palletAgain.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED'], 'a record type whose review lapsed was refused when sent again with other lines');
        await goesLive(palletAgain.patchId);
        const relabelled = await drafted(palletMove('Pallet transfer', 'Count'));
        await request(relabelled.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED']);
        await goesLive(relabelled.patchId);
        // Its own table keeps its ID: with another link of its own the table that
        // held the probes lacks a column, and it is never converged. Measured
        // before the fix: a database error, retried, finally INTERNAL.
        const crates = await drafted(palletMove('Crate move', 'Weight'));
        await request(crates.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED']);
        await lapse(crates.patchId);
        strict_1.default.deepEqual(await pass(), []);
        const cratesFor = (label) => palletMove(label, 'Weight', {
            headerReference: { target: ns + 'entity.party', label: 'Haulier' },
        });
        const cratesAgain = await drafted(cratesFor('Crate move'));
        await request(cratesAgain.patchId);
        strict_1.default.deepEqual(await pass(), ['STORAGE_REFUSED'], 'a refused record type that held rows was not refused with its plain next step');
        const cratesElse = await drafted(cratesFor('Crate transfer'));
        await request(cratesElse.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED']);
        await goesLive(cratesElse.patchId);
        // 1. Lapsed. "Dock state" (Open, On hold) is prepared; nobody decides.
        const first = await drafted(choiceField('Dock state', 'entity.location', ['Open', 'On hold']));
        await request(first.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED']);
        await lapse(first.patchId);
        // The next pass releases its storage (the generation is EXPIRED).
        strict_1.default.deepEqual(await pass(), []);
        strict_1.default.ok(!(await roots()).includes(first.releaseId), 'a lapsed review that can never go live is still a live root');
        // The approver had asked for "Paused"; the author sends it again.
        const revised = await drafted(choiceField('Dock state', 'entity.location', ['Open', 'Paused']));
        await request(revised.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED'], 'a choice field whose review lapsed was refused when sent again revised');
        await goesLive(revised.patchId);
        // 2. Withdrawn. "Yard state" is prepared, then withdrawn by its author.
        const yard = await drafted(choiceField('Yard state', 'entity.item', ['Open', 'Sealed']));
        await request(yard.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED']);
        strict_1.default.equal(await review.drafting.withdrawStaffReview(yard.patchId, owner), true);
        strict_1.default.deepEqual(await pass(), []);
        const yardAgain = await drafted(choiceField('Yard state', 'entity.item', ['Open', 'Locked']));
        await request(yardAgain.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED'], 'a choice field whose review was withdrawn was refused when sent again revised');
        await goesLive(yardAgain.patchId);
        // 3. Review F8: a refused storage review tells its author the plain
        // next step, and names nothing of another company.
        const sentence = (0, customization_service_js_1.staffReviewRequestSentence)({
            status: 'REFUSED',
            refusalCode: 'STORAGE_REFUSED',
            requestedAt: new Date(0).toISOString(),
            reviewerAvailable: true,
        });
        strict_1.default.match(sentence, /another label/u);
        strict_1.default.doesNotMatch(sentence, /generation|[0-9a-f]{8}-[0-9a-f]{4}/u);
    }, { drafts: true });
});
