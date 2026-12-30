"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-472 (estimate 279 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
// RETURN-PART-2: "Part of a slip can come back" goes live on a record type in
// use through the staff Builder's own form, review and approval, and is then
// not offered again. (Jobs are an example only.)
const ns = 'northstar.app:';
const JOBS = ns + 'entity.custom_jobs';
(0, node_test_1.default)('part returns are published through review on a type in use', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, handle, visit, builder } = session;
        const base = async () => (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase');
        const document = async (label, more) => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: await base(),
            previewLabel: label,
            previewLink: ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewLines: 'Work lines',
            previewValue: 'Quantity',
            previewType: 'exactDecimal',
            previewStock: 'demandAndTakeWithCost',
            ...more,
        });
        /** The binding version of the live return of one record type. */
        const returns = async (local) => (await pool.query(`SELECT DISTINCT o#>>'{documentPosting,bindingVersion}' AS version
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links l USING (tenant_id,environment_id,release_id)
               JOIN platform.tenant_release_chunk_links c USING (tenant_id,environment_id,release_id,projection_instance_id)
               JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
              CROSS JOIN LATERAL jsonb_array_elements(convert_from(b.canonical_bytes,'UTF8')::jsonb->'operations') o
              WHERE l.projection_family_id='northstar.compiler:projection-family.operation-catalog'
                AND o->>'operationId'=$1`, [`${ns}operation.custom_${local}_lines_stock_return_put_back`])).rows.map((row) => row.version);
        const jobs = await (0, staff_customer_credit_js_1.publishThroughReview)(session, await document('Jobs', {}), 'whole returns');
        await (0, staff_planning_session_js_1.planGrant)(f, jobs.permissions)(ns + 'permission.custom_jobs_read');
        strict_1.default.deepEqual(await returns('jobs'), ['documentStock/v3']);
        const plain = await visit(builder);
        strict_1.default.match(plain.html, /name="previewAddPartReturns" value="yes"/u);
        await (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(plain.html, 'previewBase'),
            previewLabel: 'Jobs',
            previewAdd: JOBS,
            previewAddPartReturns: 'yes',
        }), 'part returns on a type in use');
        strict_1.default.deepEqual(await returns('jobs'), ['documentStock/v7']);
        const after = await visit(builder);
        strict_1.default.match(after.html, /Jobs already has [^.]*part of a slip/u);
        strict_1.default.doesNotMatch(after.html, /name="previewAddPartReturns"/u);
    }, { drafts: true });
});
