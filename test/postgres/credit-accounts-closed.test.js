"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-655 (estimate 200 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const line_account_world_js_1 = require("../helpers/line-account-world.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:entity.';
const creditOf = (type) => ({
    target: ns + type,
    applicationLabel: 'Use less',
    prefix: 'LS',
    creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
});
/** What the form shows and answers, and what the worker and SQL do with it. */
async function form(f) {
    const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
    const { visit, builder, handle, review, actor, pool } = session;
    const opened = (await visit(builder)).html;
    const preview = async (type, role) => (await visit(builder, new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)(opened, 'previewBase'),
        previewLabel: 'Less',
        previewReceiptTarget: ns + type,
        previewReceiptPrefix: 'LS',
        previewApplication: 'Use less',
        previewCreditRole: role,
        previewType: 'text',
    }))).html;
    /** The same change, brought past the page: [the worker, the database]. */
    const past = async (type) => {
        const live = await session.active();
        const drafted = await review.drafting.draftStaffPreview((0, index_js_1.draftSettlement)(live.definition, 'Less', creditOf(type)), actor, live.generation);
        strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
        const { patchId } = drafted;
        const { rows } = await pool.query(`SELECT north_star_internal.staff_change_admitted($1,$2,k.channel,convert_from(k.payload,'UTF8')::jsonb) AS admitted
         FROM platform.customization_patches k WHERE k.patch_id=$3`, [session.tenantId, session.environmentId, patchId]);
        await review.drafting.requestStaffReview(patchId, actor, live.generation);
        return [
            (await review.prepareRequested()).map(({ code }) => code),
            rows[0].admitted,
        ];
    };
    return { opened, preview, past };
}
const offered = new RegExp(`<option value="${record_members_js_1.CREDIT_INVOICE_LINES}"`, 'u');
// BATCH-276, the ruling on CREDIT-LINE-ACCOUNT-1: a credit that lowers the
// account each of its lines was billed to waits for a ruling that names it.
(0, node_test_1.default)('line by line, a supplier’s bill and an invoice whose lines choose are refused at the page, at the press and in SQL', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { opened, preview, past } = await form(f);
        strict_1.default.doesNotMatch(opened, offered, 'the page offers what is closed');
        for (const [type, label] of [
            [line_account_world_js_1.SUPPLIER_BILL, 'Supplier bill'],
            [staff_held_money_js_1.BILL, 'Customer bill'],
        ]) {
            const why = `Line by line, ${label} cannot be credited here. ${staff_review_kinds_js_1.STAFF_PRICE_PART_CLOSED}`;
            strict_1.default.ok(opened.includes(why), `the page does not say: ${why}`);
            const answer = await preview(type, record_members_js_1.CREDIT_INVOICE_LINES);
            strict_1.default.ok(answer.includes(`<p role="alert">${why}</p>`), 'the press is not refused in one sentence');
            strict_1.default.doesNotMatch(answer, /name="previewSave"/u);
            strict_1.default.deepEqual(await past(type), [['KIND_NOT_ADMITTED'], false], `${label}: a closed credit was admitted past the page`);
        }
        // Against one account, as before.
        strict_1.default.doesNotMatch(await preview(staff_held_money_js_1.BILL, line_account_world_js_1.REVENUE), /role="alert"/u, 'a credit against one account is refused');
    }, { drafts: true, initial: (0, line_account_world_js_1.lineAccountInitial)('plain') });
});
(0, node_test_1.default)('line by line, an invoice of one account is credited from the form as before', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { opened, preview, past } = await form(f);
        strict_1.default.match(opened, offered, 'the page lost what it offered');
        strict_1.default.doesNotMatch(opened, /cannot be credited here/u);
        strict_1.default.doesNotMatch(await preview(staff_held_money_js_1.BILL, record_members_js_1.CREDIT_INVOICE_LINES), /role="alert"/u);
        const [, admitted] = await past(staff_held_money_js_1.BILL);
        strict_1.default.equal(admitted, true, 'the database refuses what the form did');
    }, { drafts: true, initial: (0, staff_credit_lines_js_1.billInitial)() });
});
