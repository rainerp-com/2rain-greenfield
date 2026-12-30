"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-127 (estimate 507 s)
/**
 * BATCH-254: one action that waits for the customer's signature
 * (SIGNED-MOVE-1) and for an approval (APPROVAL-FORM-2). Both must hold. The
 * approval covers the record's documents as they are, so the order is: sign
 * first, then ask. The record type is a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const signed_design_js_1 = require("../helpers/signed-design.js");
const signed_record_js_1 = require("../helpers/signed-record.js");
const id = (suffix) => 'northstar.app:' + suffix;
const LOCAL = 'custom_order_form';
const ACCEPT = id(`operation.${LOCAL}_action_accept`);
(0, node_test_1.default)('an action with a signature and an approval needs both: sign first, then ask', { timeout: 1_200_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('signed-move-approval', async (f) => {
        await f.enroll();
        const design = (0, signed_design_js_1.signedDesign)(LOCAL, 'Order Form', false);
        await f.live({ kind: 'changeSet', patches: design.patches });
        const link = (0, customer_link_js_1.draftCustomerLink)((await f.customize.service.targets()).customerLinkTargets ?? [], {
            kind: 'declareCustomerLink',
            revisionId: design.revisionId,
            label: 'Send for signature',
            contactRelationId: design.customer,
            maximumLifetimeHours: 2,
            signatureFieldId: design.slot,
        });
        await f.live(link);
        await f.live({
            kind: 'requireApproval',
            entity: id('entity.' + LOCAL),
            action: 'Accept',
            requesterMayDecide: true,
        });
        const { tenantId, environmentId } = f.staff;
        for (const [permission, resource] of [
            ...design.printed.map((field) => [
                field.replace(':field.', ':permission.customer_disclose_'),
                field,
            ]),
            ...['view', 'download'].map((name) => [
                'northstar.documents:permission.' + name,
                'northstar.documents:resource.attachments',
            ]),
        ])
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
        const { request, sign } = (0, signed_record_js_1.signerOf)(f);
        const revisionOf = async (record) => (await f.world.read(LOCAL, record)).revision;
        const move = async (record, action) => {
            try {
                return (await f.world.invoke(`${LOCAL}_action_${action}`, {
                    recordId: record,
                    expectedRevision: await revisionOf(record),
                })).outcome;
            }
            catch (error) {
                return String(error.code);
            }
        };
        const offered = async (name) => {
            const { recordId } = await f.world.create(LOCAL, { name }, { customer: f.morgan });
            strict_1.default.equal(await move(recordId, 'offer'), 'succeeded');
            return recordId;
        };
        const printAndSign = async (record) => sign(await request(link.definitionId, record, (await f.publish(record, LOCAL, design.templateId)).versionId));
        const approvals = f.app.runtime.recordApprovals;
        const askAndApprove = async (record) => {
            const expectedRevision = await revisionOf(record);
            await f.app.runtime.entry.run({}, async (view) => {
                const asked = await approvals.submit(view, ACCEPT, { recordId: record, expectedRevision }, customer_link_fixture_js_1.company);
                strict_1.default.equal(await approvals.decide(view, asked, 'APPROVED', 'Checked'), 'decided');
            });
        };
        const UNSIGNED = 'MODULE_TRANSITION_GUARD_REFUSED';
        const UNAPPROVED = 'MODULE_MOVE_APPROVAL_REQUIRED';
        await t.test('signed, then approved: the action goes', async () => {
            const record = await offered('Signed then approved');
            await printAndSign(record);
            strict_1.default.equal(await move(record, 'accept'), UNAPPROVED, 'a signature stood in for the approval');
            await askAndApprove(record);
            strict_1.default.equal(await move(record, 'accept'), 'succeeded');
        });
        await t.test('approved but not signed: refused', async () => {
            const record = await offered('Approved only');
            await askAndApprove(record);
            strict_1.default.equal(await move(record, 'accept'), UNSIGNED, 'an approval stood in for the signature');
        });
        await t.test('approved, then signed: the approval is asked for again', async () => {
            const record = await offered('Approved then signed');
            await askAndApprove(record);
            await printAndSign(record);
            strict_1.default.equal(await move(record, 'accept'), UNAPPROVED, 'an approval given before the signed document was used');
            await askAndApprove(record);
            strict_1.default.equal(await move(record, 'accept'), 'succeeded');
        });
    });
});
