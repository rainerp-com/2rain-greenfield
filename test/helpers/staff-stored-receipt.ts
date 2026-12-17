import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { actualReceiptBooks } from './actual-receipt-books.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import {
  provisionStaffBookkeeper,
  staffStartBooks,
  staffPutAccounts,
} from './staff-books-start.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { createMaterial } from './staff-preview-client.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { checkStockChoices } from './staff-stock-choices.js';

const ns = 'northstar.app:';
const source = 'custom_source_requests';
const receipt = 'custom_arrivals';

// Keep the order rate distinct from the receipt cost so the match can
// distinguish the ordered amount from the posted clearing entitlement.
//
// With `owner` (the signed-in principal), the owner starts the books and
// creates the stock accounts on the released company record page ("Set
// books start" and "Put account") under a temporary, company-scoped
// bookkeeping role that is revoked before any stock moves. Only the stock designation and route enablement stay
// privileged fixture steps. Without `owner` the older fixture path is kept.
export async function storePostedReceipt(
  f: BrowserStaffFixture,
  handle: string,
  supplier?: string,
  owner?: string,
) {
  const item = await createMaterial(f, handle);
  const operationId = ns + 'operation.' + receipt + '_action_receive_stock';
  let selected: { asset: string; clearing: string } | undefined;
  let owned: Record<string, string> | undefined;
  if (owner) {
    const setup = await provisionStaffBookkeeper(
      f.pool,
      f.realm,
      owner,
      f.company,
    );
    try {
      const accounts = await staffStartBooks(
        f,
        handle,
        owner,
        f.company,
        '2020-01-01',
        [
          { code: '1200', kind: 'inventory_asset', label: 'Goods on hand' },
          {
            code: '2100',
            kind: 'accrued_liability',
            label: 'Goods received not billed',
          },
        ],
        'form',
      );
      assert.ok(accounts.inventory_asset && accounts.accrued_liability);
      const check = (chosen: Record<string, string>, other?: string) =>
        checkStockChoices(
          f.pool,
          f.realm,
          f.company,
          [operationId],
          chosen,
          'unassigned',
          other,
        );
      await check(accounts);

      // The same owner adds another eligible account through the company form.
      // Neither creation order nor the order of the UUIDs decides where to post.
      const second = await staffPutAccounts(
        f,
        handle,
        owner,
        f.company,
        [{ code: '1210', kind: 'inventory_asset', label: 'Goods in storage' }],
        'form',
      );
      assert.ok(second.inventory_asset);
      assert.notEqual(second.inventory_asset, accounts.inventory_asset);
      owned = { ...accounts, inventory_asset: second.inventory_asset };
      await check(owned, accounts.inventory_asset);
      // The fixture still performs the assignment. books.check compares every
      // posted journal line to these exact IDs, including the CAD 20 debit.
      selected = {
        asset: second.inventory_asset,
        clearing: accounts.accrued_liability,
      };
    } finally {
      await setup.revoke();
    }
  }
  const books = await actualReceiptBooks(
    f.pool,
    { t: f.realm.tenantId, e: f.realm.environmentId },
    selected,
  );
  // After the privileged enrolment, the same slots are fixed on them.
  if (owned)
    await checkStockChoices(
      f.pool,
      f.realm,
      f.company,
      [operationId],
      owned,
      'assigned',
    );
  const { create, invoke } = await staffStockCommands(f, handle);
  const order = await create(
    source,
    { name: 'Request 1', currency: 'CAD' },
    { location: f.locationId, ...(supplier && { supplier }) },
  );
  const orderLine = await create(
    source + '_lines',
    {
      description: 'First request line',
      line_number: '1',
      requested: '5',
      unit: 'EA',
      unit_rate: '7',
      amount: '35',
    },
    { parent: order, product: item },
  );
  await invoke(source + '_action_open', {
    recordId: order,
    expectedRevision: 1,
  });

  // Prior UTC day at noon stays within the Edmonton posting window.
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - 1);
  const delivery = randomUUID();
  await invoke(receipt + '_create', {
    recordId: delivery,
    legalEntityId: f.company,
    values: {
      [ns + 'field.' + receipt + '_name']: 'First delivery',
      [ns + 'field.' + receipt + '_currency']: 'CAD',
      [ns + 'field.' + receipt + '_received_at']: {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: day.toISOString().slice(0, 10) + 'T12:00',
      },
    },
    relations: {
      [ns + 'relation.' + receipt + '_location']: f.locationId,
      [ns + 'relation.' + receipt + '_source']: order,
    },
  });
  const deliveryLine = await create(
    receipt + '_lines',
    {
      description: 'First batch',
      line_number: '1',
      arrived: '5',
      unit: 'EA',
      unit_cost: '4',
    },
    {
      parent: delivery,
      product: item,
      stock_location: f.locationId,
      origin: orderLine,
    },
  );
  await invoke(receipt + '_action_mark_ready', {
    recordId: delivery,
    expectedRevision: 1,
  });

  await books.enable(operationId);
  const {
    entry,
    operationGateway,
    invoke: post,
  } = await staffBillingCommands(f, handle);
  const { review, grant } = await entry.run({}, (view) =>
    operationGateway.prepareIssueConfirmation(
      view,
      operationId,
      delivery,
      f.company,
    ),
  );
  await post({
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
    operationId,
    input: review.input,
    confirmationGrant: grant,
    idempotencyKey: randomUUID(),
  });
  await books.check(
    { id: delivery, line: deliveryLine },
    item,
    ns + 'entity.' + receipt,
  );
  return { order, orderLine, delivery, deliveryLine, item };
}
