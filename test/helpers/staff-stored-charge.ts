import assert from 'node:assert/strict';
import {
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import type { postedDeliveryPath } from '../../packages/canonical-model/src/posted-delivery.js';
import {
  customPermissionBindings,
  applyCustomizationPatches,
  draftReceiptPayable,
  preparePatchForRecording,
  pinCompiledPostings,
} from '../../packages/customization/src/index.js';
import {
  pricedChargeSetup,
  pricedReceiptSetup,
  previewReceiptCharge,
} from './builder-incoming-match.js';
import { rentalApplication } from './line-totals-fixture.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import type { planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';

const bill = 'custom_supplier_bill';
const excludePermissions = ['issue', 'void'].map(
  (action) => 'northstar.app:permission.' + bill + '_action_' + action,
);

// The linked charge is fixture configuration. The signed-in Builder cannot
// publish this combination of order and delivery links yet.
export function storedChargeInitial() {
  const { authored } = pricedChargeSetup('staff');
  return {
    authored,
    compiled: rentalApplication(authored, customPermissionBindings(authored)),
    excludePermissions,
  };
}

// Install a separate fixture with the normal issue permission so a policy
// denial cannot stand in for the ledger's stock expense refusal.
export function stockBillInitial() {
  const { receiptSource } = pricedReceiptSetup('staffWithSupplier');
  const draft = draftReceiptPayable(receiptSource, 'Supplier bill', {
    account: 'northstar.app:entity.party',
    target: 'northstar.app:entity.custom_arrivals_lines',
    product: 'northstar.app:entity.item',
    prefix: 'SB',
    comparison: {
      orderAccountRelationId:
        'northstar.app:relation.custom_source_requests_supplier',
      orderUnitPriceFieldId:
        'northstar.app:field.custom_source_requests_lines_unit_rate',
    },
  });
  assert.ok(draft);
  const proposal = preparePatchForRecording(draft);
  const attempt = (patch: typeof proposal) =>
    applyCustomizationPatches(receiptSource, [patch], undefined, true);
  const applied = attempt(proposal);
  assert.ok(applied.status === 'applied');
  const candidate = normalizeApplicationPackage(
    applied.authored as V6AuthoredApplicationPackage,
  );
  const pinned = pinCompiledPostings(proposal, candidate);
  assert.ok(pinned);
  const replay = attempt(pinned);
  assert.ok(replay.status === 'applied');
  const { authored } = replay;
  return {
    authored,
    compiled: rentalApplication(authored, customPermissionBindings(authored)),
  };
}

export async function storeChargeDraft(
  f: BrowserStaffFixture,
  handle: string,
  path: NonNullable<ReturnType<typeof postedDeliveryPath>>,
  ids: { orderLine: string; deliveryLine: string },
  active: Awaited<ReturnType<typeof planningSession>>['active'],
) {
  const { definition, generation } = await active();
  const preview = previewReceiptCharge(definition, path);
  const actionPermissions = [
    preview.issueOperationId,
    preview.voidOperationId,
  ].map(
    (id) =>
      definition.operations.find((op) => op.operationId === id)?.permission
        .targetId,
  );
  assert.deepEqual(actionPermissions, excludePermissions);
  const { tenantId, environmentId } = f.realm;
  const actions = await f.pool.query(
    `SELECT permission_id FROM platform.current_policy_permission_grants
      WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=ANY($3::text[]) AND revoked_at IS NULL`,
    [tenantId, environmentId, actionPermissions],
  );
  assert.deepEqual(actions.rows, [], 'the draft fixture granted issue or void');
  const { create } = await staffStockCommands(f, handle);
  const account = await create('party', { number: 'S-02', name: 'Supplier B' });
  const recordId = await create(
    bill,
    { name: 'First delivery', currency: 'CAD' },
    { account },
  );
  const lineId = await create(
    bill + '_lines',
    {
      line_number: '1',
      item: 'First batch',
      billed: '5',
      unit: 'EA',
      price: '5',
      amount: '25',
    },
    { parent: recordId, request: ids.orderLine, delivery: ids.deliveryLine },
  );
  return { recordId, lineId, generation, preview, account };
}
