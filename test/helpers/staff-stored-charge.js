"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.storedChargeInitial = storedChargeInitial;
exports.stockBillInitial = stockBillInitial;
exports.storeChargeDraft = storeChargeDraft;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const builder_incoming_match_js_1 = require("./builder-incoming-match.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const staff_priced_receipt_js_1 = require("./staff-priced-receipt.js");
const bill = 'custom_supplier_bill';
const excludePermissions = ['issue', 'void'].map((action) => 'northstar.app:permission.' + bill + '_action_' + action);
// The linked charge is fixture configuration. The signed-in Builder cannot
// publish this combination of order and delivery links yet.
function storedChargeInitial() {
    const { authored } = (0, builder_incoming_match_js_1.pricedChargeSetup)('staff');
    return {
        authored,
        compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored)),
        excludePermissions,
    };
}
// Install a separate fixture with the normal issue permission so a policy
// denial cannot stand in for the ledger's stock expense refusal.
function stockBillInitial() {
    const { receiptSource } = (0, builder_incoming_match_js_1.pricedReceiptSetup)('staffWithSupplier');
    const draft = (0, index_js_2.draftReceiptPayable)(receiptSource, 'Supplier bill', {
        account: 'northstar.app:entity.party',
        target: 'northstar.app:entity.custom_arrivals_lines',
        product: 'northstar.app:entity.item',
        prefix: 'SB',
        comparison: {
            orderAccountRelationId: 'northstar.app:relation.custom_source_requests_supplier',
            orderUnitPriceFieldId: 'northstar.app:field.custom_source_requests_lines_unit_rate',
        },
    });
    strict_1.default.ok(draft);
    const proposal = (0, index_js_2.preparePatchForRecording)(draft);
    const attempt = (patch) => (0, index_js_2.applyCustomizationPatches)(receiptSource, [patch], undefined, true);
    const applied = attempt(proposal);
    strict_1.default.ok(applied.status === 'applied');
    const candidate = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    const pinned = (0, index_js_2.pinCompiledPostings)(proposal, candidate);
    strict_1.default.ok(pinned);
    const replay = attempt(pinned);
    strict_1.default.ok(replay.status === 'applied');
    const { authored } = replay;
    return {
        authored,
        compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored)),
    };
}
async function storeChargeDraft(f, handle, path, ids, active) {
    const { definition, generation } = await active();
    const preview = (0, builder_incoming_match_js_1.previewReceiptCharge)(definition, path);
    const actionPermissions = [
        preview.issueOperationId,
        preview.voidOperationId,
    ].map((id) => definition.operations.find((op) => op.operationId === id)?.permission
        .targetId);
    strict_1.default.deepEqual(actionPermissions, excludePermissions);
    const { tenantId, environmentId } = f.realm;
    const actions = await f.pool.query(`SELECT permission_id FROM platform.current_policy_permission_grants
      WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=ANY($3::text[]) AND revoked_at IS NULL`, [tenantId, environmentId, actionPermissions]);
    strict_1.default.deepEqual(actions.rows, [], 'the draft fixture granted issue or void');
    const { create } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
    const account = await create('party', { number: 'S-02', name: 'Supplier B' });
    const recordId = await create(bill, { name: 'First delivery', currency: 'CAD' }, { account });
    const lineId = await create(bill + '_lines', {
        line_number: '1',
        item: 'First batch',
        billed: '5',
        unit: 'EA',
        price: '5',
        amount: '25',
    }, { parent: recordId, request: ids.orderLine, delivery: ids.deliveryLine });
    return { recordId, lineId, generation, preview, account };
}
