import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { actualReceiptBooks } from './actual-receipt-books.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { createMaterial } from './staff-preview-client.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import {
  checkStockChoices,
  prepareStockAccounts,
  receivingAccounts,
} from './staff-stock-choices.js';
import { staffStockSetup } from './staff-stock-setup.js';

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
  // FROM-BLANK-JOURNEYS-1: the owner chooses the Canadian starter chart.
  chart: 'individual' | 'canada-v2' = 'individual',
) {
  const item = await createMaterial(f, handle);
  const operationId = ns + 'operation.' + receipt + '_action_receive_stock';
  let selected: { asset: string; clearing: string } | undefined;
  let owned: Record<string, string> | undefined;
  if (owner) {
    owned = await prepareStockAccounts(f, handle, owner, {
      startDate: '2020-01-01',
      operations: [operationId],
      additional: chart === 'canada-v2' ? chart : [],
      secondAsset: true,
      receiveOnly: chart === 'canada-v2',
    });
    assert.ok(owned.inventory_asset && owned.accrued_liability);
    selected = {
      asset: owned.inventory_asset,
      clearing: owned.accrued_liability,
    };
  }
  const books = await actualReceiptBooks(
    f.pool,
    { t: f.realm.tenantId, e: f.realm.environmentId },
    selected,
    !!owner,
    f.debts,
  );
  // The owner, not a database operator, chooses the accounts and enables
  // the receipt (STOCK-ACCOUNT-SETUP-1).
  const setup = owner ? await staffStockSetup(f, handle, owner) : undefined;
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

  if (setup && owned && selected) {
    // The owner's second inventory account and the clearing account, by the
    // codes the owner gave them (or the starter chart's).
    const codeOf = async (account: string) =>
      (
        await f.pool.query<{ code: string }>(
          `SELECT account_code AS code FROM platform.ledger_accounts
            WHERE (tenant_id,environment_id,company_id,account_id)=($1,$2,$3,$4)`,
          [f.realm.tenantId, f.realm.environmentId, f.company, account],
        )
      ).rows[0]!.code;
    await setup({
      operation: operationId,
      inventory: await codeOf(selected.asset),
      clearing: await codeOf(selected.clearing),
    });
    // After the owner's setup, the same slots are fixed on them.
    await checkStockChoices(
      f.pool,
      f.realm,
      f.company,
      [operationId],
      chart === 'canada-v2' ? receivingAccounts(owned) : owned,
      'assigned',
    );
  } else await books.enable(operationId);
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
  return { order, orderLine, delivery, deliveryLine, item, accounts: owned };
}
