"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-520 (estimate 221 s)
/**
 * BATCH-265 (EXT-FIELDS-1, B2) on PostgreSQL, in the real sign-in: a change
 * drafted while its field was new, and sent for review after that field was
 * live in CAD and taken away again, is refused by the staff worker when it
 * prepares the review, before any storage is staged.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const customer_rate_fixture_js_1 = require("../helpers/customer-rate-fixture.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const rate = (code) => ({
    ...customer_rate_fixture_js_1.OWN_RATE_FIELD,
    field: { ...customer_rate_fixture_js_1.OWN_RATE_FIELD.field, currency: { kind: 'fixed', code } },
});
(0, node_test_1.default)('a review of a field whose amounts were typed in another currency is not prepared', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { pool, review, actor: owner } = await (0, staff_planning_session_js_1.planningSession)(f);
        const base = async () => {
            const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
            strict_1.default.ok(live);
            return {
                pointerId: live.pointerId,
                releaseId: live.releaseId,
                fence: live.fence,
            };
        };
        const drafted = async (code) => {
            const draft = await review.drafting.draftStaffPreview(rate(code), owner, await base());
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            return draft.patchId;
        };
        const before = await base();
        const usd = await drafted('USD');
        const cad = await drafted('CAD');
        const { preparationId } = await review.prepare(cad, owner, before);
        await review.approve(preparationId, owner.principalId);
        await review.activations();
        const live = await base();
        strict_1.default.notEqual(live.releaseId, before.releaseId, 'CAD is not live');
        // A signed-in owner cannot go back a version yet (Q13), so what going
        // back leaves is written by hand: the earlier release live again, at the
        // next fence, by a swap that was verified.
        const fence = live.fence + 1;
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            const attempt = (0, node_crypto_1.randomUUID)();
            for (const [table, id] of [
                ['release_activation_swap_receipts', 'swap_receipt_id'],
                [
                    'release_activation_verification_receipts',
                    'verification_receipt_id',
                ],
            ])
                strict_1.default.equal((await client.query(`INSERT INTO platform.${table}
                 SELECT (jsonb_populate_record(row,jsonb_build_object('${id}',gen_random_uuid(),'activation_attempt_id',$1::uuid,'fence',$2::bigint))).*
                   FROM platform.${table} row
                  WHERE pointer_id=$3 AND activated_release_id=$4 AND fence=$5`, [
                    attempt,
                    fence,
                    before.pointerId,
                    before.releaseId,
                    before.fence,
                ])).rowCount, 1);
            await client.query('UPDATE platform.active_release_pointers SET release_id=$1, fence=$2 WHERE pointer_id=$3', [before.releaseId, fence, before.pointerId]);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        strict_1.default.deepEqual(await base(), { ...before, fence });
        await review.drafting.requestStaffReview(usd, owner, {
            ...before,
            fence,
        });
        strict_1.default.deepEqual((await review.prepareRequested()).map((outcome) => outcome.status === 'REFUSED' ? outcome.code : outcome.status), ['STALE'], 'a review was prepared that brings CAD amounts back as USD');
        strict_1.default.equal((await pool.query(`SELECT FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 AND generation_id IS NOT NULL`, [usd])).rowCount, 0, 'storage was staged for it');
    }, { drafts: true });
});
