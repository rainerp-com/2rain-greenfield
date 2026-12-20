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
import { linesOf, stateOf, yesterdayNoon } from './from-blank-journey.js';
import {
  assertColumns,
  assertShownRows,
  RECEIVE_PREVIEW_COLUMNS,
  type StaffPages,
} from './staff-record-pages.js';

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
  // OWNER-JOURNEYS-3: every entry, step and the stock posting on the
  // signed-in pages; the receipt preview is read from its page.
  pages?: StaffPages,
) {
  const item = pages
    ? await pages.createItem()
    : await createMaterial(f, handle);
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
  );
  // The owner, not a database operator, chooses the accounts and enables
  // the receipt (STOCK-ACCOUNT-SETUP-1).
  const setup = owner ? await staffStockSetup(f, handle, owner) : undefined;
  const ownerSetup = async (
    run: NonNullable<typeof setup>,
    chosen: Record<string, string>,
    picked: { asset: string; clearing: string },
  ) => {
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
    await run({
      operation: operationId,
      inventory: await codeOf(picked.asset),
      clearing: await codeOf(picked.clearing),
    });
    // After the owner's setup, the same slots are fixed on them.
    await checkStockChoices(
      f.pool,
      f.realm,
      f.company,
      [operationId],
      chart === 'canada-v2' ? receivingAccounts(chosen) : chosen,
      'assigned',
    );
  };
  if (pages)
    return {
      ...(await receiveOnPages(f, pages, item, supplier, operationId, {
        async ready() {
          if (setup && owned && selected)
            await ownerSetup(setup, owned, selected);
          else await books.enable(operationId);
        },
      }).then(async (stored) => {
        await books.check(
          { id: stored.delivery, line: stored.deliveryLine },
          item,
          ns + 'entity.' + receipt,
        );
        return stored;
      })),
      item,
      accounts: owned,
    };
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

  if (setup && owned && selected) await ownerSetup(setup, owned, selected);
  else await books.enable(operationId);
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

/**
 * OWNER-JOURNEYS-3. The same request and delivery entered on the signed-in
 * pages: the document editor for each header with its line, Open and Mark
 * ready on each record page, then Receive stock, whose preview is read from
 * its page and confirmed; the confirmed form sent again posts nothing more.
 */
async function receiveOnPages(
  f: BrowserStaffFixture,
  pages: StaffPages,
  item: string,
  supplier: string | undefined,
  operationId: string,
  before: { ready(): Promise<void> },
) {
  const here = { search: 'North depot', id: f.locationId };
  const product = { search: 'Seal kit', id: item };
  const order = await pages.enterDocument(
    'Source requests',
    source,
    {
      values: { name: 'Request 1', currency: 'CAD' },
      links: {
        location: here,
        ...(supplier && { supplier: { search: 'Supplier A', id: supplier } }),
      },
    },
    [
      {
        values: {
          description: 'First request line',
          requested: '5',
          unit: 'EA',
          unit_rate: '7',
          amount: '35',
        },
        links: { product },
      },
    ],
  );
  const [orderLine, ...extra] = await linesOf(f, source, order);
  assert.ok(orderLine && !extra.length, 'expected one request line');
  await pages.record('Source requests', order);
  await pages.step('Open', ns + 'operation.' + source + '_action_open');
  assert.equal(await stateOf(f, source, order), 'open');
  const delivery = await pages.enterDocument(
    'Arrivals',
    receipt,
    {
      values: {
        name: 'First delivery',
        currency: 'CAD',
        received_at: yesterdayNoon(),
      },
      links: { location: here, source: { search: 'Request 1', id: order } },
    },
    [
      {
        values: {
          description: 'First batch',
          arrived: '5',
          unit: 'EA',
          unit_cost: '4',
        },
        links: {
          product,
          stock_location: here,
          origin: { search: 'First request line', id: orderLine },
        },
      },
    ],
  );
  const [deliveryLine, ...more] = await linesOf(f, receipt, delivery);
  assert.ok(deliveryLine && !more.length, 'expected one delivery line');
  await pages.record('Arrivals', delivery);
  await pages.step(
    'Mark ready',
    ns + 'operation.' + receipt + '_action_mark_ready',
  );
  await before.ready();
  await pages.record('Arrivals', delivery);
  const receive = await pages.command('Receive stock', operationId);
  assert.ok(receive.preview, 'Receive stock showed no preview');
  assert.match(
    receive.preview.summary,
    /Debit inventory and credit the accrued liability/u,
  );
  // OWNER-JOURNEYS-4: each value under its heading; records by name or id.
  assertColumns(receive.preview.columns, RECEIVE_PREVIEW_COLUMNS);
  // Five units at the delivery's CAD 4, not the request's CAD 7.
  assertShownRows(
    receive.preview.rows,
    [
      [
        { id: item, name: 'Seal kit' },
        { id: f.locationId, name: 'North depot' },
        '5',
        'EA',
        { id: order, name: 'Request 1' },
        'CAD 4',
        'complete',
        'CAD 20.00',
        '0/1',
      ],
    ],
    'the receipt page did not show five units at the actual price',
  );
  await receive.confirm();
  await receive.retry();
  return { order, orderLine, delivery, deliveryLine };
}
