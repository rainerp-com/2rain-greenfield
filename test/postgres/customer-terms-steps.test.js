"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-364 (estimate 150 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL: one press of a list bills a job and issues
 * the invoice. Its draft has no due date yet, so the person and the approver
 * read the one Issue is about to store, whether it has passed, and what
 * changed when the days of the customer change in between.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const approval_linked_step_js_1 = require("../../apps/web/src/approval-linked-step.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const step_posting_fixture_js_1 = require("../helpers/step-posting-fixture.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
const ben = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const DAYS = `${agent_world_js_1.NS}:field.custom_client_days_to_pay`;
(0, node_test_1.default)('a list that issues tells the due date it is about to store', async (t) => {
    const [posting, tax] = (0, docgen_fixture_js_1.docgenBillPosting)();
    const plain = (0, step_posting_fixture_js_1.postingBefore)([tax, posting], { due: true, ways: true });
    const added = (0, index_js_1.applyCustomizationPatches)(plain, [
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'declareDueTerms',
            entity: docgen_fixture_js_1.DOCGEN_BILL.invoice,
            companyDays: '30',
            orders: [`${step_posting_fixture_js_1.ORDER} new`],
        }),
    ]);
    strict_1.default.ok(added.status === 'applied', JSON.stringify(added).slice(0, 900));
    const before = { ...added.authored, package: plain.package };
    const s = await (0, step_posting_world_js_1.stepPostingWorld)('customer-terms-steps', (0, step_posting_fixture_js_1.postingRelease)(before, (0, step_posting_fixture_js_1.settleSteps)(before)));
    await s.stock('100');
    await s.books();
    const parts = { kind: `${agent_world_js_1.NS}:option.custom_work_order_lines_kind_parts` };
    const agree = async (days) => {
        await s.press('client', 'update', s.client, { patch: { [DAYS]: days } });
    };
    /** Billed onto a draft dated 3 June, then one more line for the press. */
    const job = async (label) => {
        const { id } = await s.newOrder(label, [['1', '100']], parts);
        const invoice = await s.billByHand(label, id, {
            [step_posting_fixture_js_1.DOCUMENT_DATE]: '2026-06-03',
        });
        await s.create('work_order_lines', {
            line_number: '9',
            part: `${label} 9`,
            qty: '1',
            amount: '50',
            done_on: '2026-01-05',
            ...parts,
        }, { parent: id, item: s.item });
        return { id, invoice };
    };
    const due = async (invoice) => (await s.world.read('custom_invoice', invoice)).values[step_posting_fixture_js_1.DUE_DATE];
    await agree('14');
    await t.test('the page says it, that it passed, and what changed', async () => {
        const { id, invoice } = await job('T1');
        const shown = await s.page(id);
        strict_1.default.match(shown.text, /Total CAD 157\.50.*Document date: 2026-06-03\. Due date: 2026-06-17\./u);
        strict_1.default.doesNotMatch(shown.text, /No due date|as the Client says/u);
        strict_1.default.match(shown.text, /already overdue/u);
        const prepared = await s.review('work_order', 'finish', id);
        await agree('60');
        const refused = await s.confirm('work_order', 'finish', prepared);
        strict_1.default.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
        strict_1.default.match(refused.why, /What changed: the due date\./u);
        strict_1.default.equal((await s.left('T1', id)).stage, 'open');
        await (await s.page(id)).confirm();
        strict_1.default.equal((await s.left('T1', id)).stage, 'done');
        strict_1.default.equal(await due(invoice), '2026-08-02');
        await agree('14');
        strict_1.default.equal(await due(invoice), '2026-08-02');
    });
    await t.test('the approver reads it, and it is what is stored', async () => {
        const { runtime } = s.world;
        const approvals = runtime.recordApprovals;
        const [tenantId, environmentId, benId] = await runtime.entry.run(ben, async (view) => [view.tenantId, view.environmentId, view.principalId]);
        const roleId = (0, node_crypto_1.randomUUID)();
        await s.admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)`, [tenantId, environmentId, roleId, `ct-${roleId.slice(0, 8)}`]);
        await s.admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), benId, roleId, agent_world_js_1.COMPANY]);
        await s.admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
       SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, permission_id, resource_id FROM platform.current_policy_permission_grants
        WHERE revoked_at IS NULL AND (permission_id LIKE '%custom_invoice%read' OR permission_id LIKE '%custom_client%read'
           OR permission_id LIKE '%custom_work_order_read' OR permission_id LIKE '%custom_work_order_approve_settle')`, [tenantId, environmentId, roleId]);
        const { id, invoice } = await job('T2');
        const asked = await s.page(id, 'settle', { askApproval: 'yes' });
        strict_1.default.match(asked.text, /Approval asked for|waiting/u, asked.text);
        const request = await runtime.entry.run(ben, async (view) => (await approvals.worklist(view)).findLast((one) => one.recordId === id && one.status === 'PENDING'));
        const page = (0, step_posting_world_js_1.textOf)((0, approval_linked_step_js_1.recordApprovalSteps)([], request, () => 'Invoice', String, surface_composition_js_1.reviewPairs));
        strict_1.default.match(page, /Document date: 2026-06-03\. Due date: 2026-06-17\./u);
        strict_1.default.doesNotMatch(page, /No due date|as the Client says/u);
        strict_1.default.equal(await runtime.entry.run(ben, (view) => approvals.decide(view, request.approvalId, 'APPROVED', 'Checked')), 'decided');
        await (await s.page(id, 'settle')).confirm();
        strict_1.default.equal(await due(invoice), '2026-06-17');
    });
});
