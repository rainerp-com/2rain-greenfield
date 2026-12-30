import assert from 'node:assert/strict';
import { visibleText } from './visible-text.js';
import type { TestContext } from 'node:test';
import { documentGenerationsOf } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  staffAppliedReceipt,
  type ReleasedPayment,
} from './staff-applied-receipt.js';
import { staffIssuedInvoice } from './staff-issued-invoice.js';
import { staffBookedIssue } from './staff-booked-issue.js';
import { enrolBuilderBooks } from './builder-stock-books.js';
import {
  checkStockChoices,
  prepareStockAccounts,
} from './staff-stock-choices.js';
import { staffStockSetup } from './staff-stock-setup.js';
import {
  staffStockCommands,
  staffPricedReceipt,
} from './staff-priced-receipt.js';
import { type BrowserStaffFixture } from './staff-browser-fixture.js';
import { planningSession, planGrant } from './staff-planning-session.js';
import {
  type transport,
  field,
  createMaterial,
} from './staff-preview-client.js';
import { publishSupplyForSale } from './staff-supply-for-sale.js';

export function stockList(
  f: BrowserStaffFixture,
  visit: ReturnType<typeof transport>,
  item: string,
) {
  const ns = 'northstar.app:';
  return async (onOrder: number, committed: number, onHand = 0) => {
    const page = await visit(
      '/?' +
        new URLSearchParams({
          surface: ns + 'surface.item_stock_list',
          [ns + 'parameter.item_stock_list_legal_entity_scope']: f.company,
        }),
    );
    assert.equal(page.status, 200, 'stock list unavailable');
    const row = [
      ...page.html.matchAll(
        /<tr data-compact-card="true" data-record-id="([^"]+)">([\s\S]*?)<\/tr>/gu,
      ),
    ].find((m) => m[1] === item);
    assert.ok(row, 'the stock list omitted the chosen item');
    const cells = Object.fromEntries(
      [
        ...row[2]!.matchAll(
          /<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu,
        ),
      ].map((m) => [m[1]!, visibleText(m[2]!).trim()]),
    );
    for (const [column, value] of Object.entries({
      'On order': onOrder,
      Committed: committed,
      Projected: onHand + onOrder - committed,
    })) {
      const cell = cells[column];
      assert.ok(
        cell && /^-?[\d,]+(?:\.\d+)?$/u.test(cell),
        'missing numeric stock column ' +
          column +
          ' ' +
          JSON.stringify(cells).slice(0, 540),
      );
      assert.equal(
        Number(cell.replaceAll(',', '')),
        value,
        'wrong ' + column + ' on the signed-in stock list',
      );
    }
  };
}

export async function grantStock(
  grant: ReturnType<typeof planGrant>,
  stock: ReturnType<typeof deriveLineStockIds>,
) {
  for (const id of [
    stock.draftPermissionId,
    stock.issuePermissionId,
    stock.returnPermissionId,
    ...[stock.slipEntityId, stock.slipLineEntityId, stock.returnEntityId].map(
      (id) => id.replace(':entity.', ':permission.') + '_read',
    ),
  ])
    await grant(id);
}

export async function staffFulfilledSale(
  f: BrowserStaffFixture,
  setup:
    | 'installed'
    | {
        opening: 'owner' | 'ownerWithStarter';
        session: Awaited<ReturnType<typeof planningSession>>;
      },
  amountLabel: 'Quote' | 'Charge',
  observation: Pick<TestContext, 'diagnostic'>,
  // SALE-RETURN-REFUND-1 (opt-in): refund the returned sale's payment
  // instead of the default void correction.
  returnRefund?: (
    f: BrowserStaffFixture,
    session: Awaited<ReturnType<typeof planningSession>>,
    released: ReleasedPayment,
  ) => Promise<void>,
) {
  const opening = setup === 'installed' ? setup : setup.opening;
  const session =
    setup === 'installed' ? await planningSession(f) : setup.session;
  const {
    pool,
    review,
    handle,
    visit,
    builder,
    tenantId,
    environmentId,
    actor,
    active,
  } = session;
  const ns = 'northstar.app:';
  const local = 'custom_dispatch_orders';
  const stock = deriveLineStockIds(ns + 'entity.' + local + '_lines');
  // Goods are taken at a cost only where something brings them in at one: the
  // application as it ships has nothing of its own that does.
  const first = await active();
  const supplyFirst =
    opening !== 'installed' &&
    !first.definition.entities.some(
      ({ entityId }) => entityId === ns + 'entity.goods_receipt',
    );
  assert.deepEqual(first.flows, []);
  const supplied = supplyFirst
    ? await publishSupplyForSale(f, session, null)
    : null;
  const before = supplied ? await active() : first;
  assert.equal(
    before.permissions.some(
      (p: { permissionId: string }) =>
        p.permissionId === stock.issuePermissionId,
    ),
    false,
    'stock issue permission existed before publication',
  );
  // Same two editable money columns. The selected one must supply CAD
  // 33.06 all the way to the journal. The other would bill CAD 1.23.
  const prices =
    amountLabel === 'Quote'
      ? { quote: '33.06', charge: '1.23' }
      : { quote: '1.23', charge: '33.06' };
  const started = performance.now();
  const form = new URLSearchParams({
    _csrf: csrf(handle),
    previewBase: field((await visit(builder)).html, 'previewBase'),
    previewLabel: 'Dispatch orders',
    previewHeaderLink: ns + 'entity.party',
    previewHeaderLinkLabel: 'Customer',
    previewLink: ns + 'entity.item',
    previewLinkLabel: 'Product',
    previewLines: 'Entries',
    previewValue: 'Requested',
    previewType: 'exactDecimal',
    previewStock: 'demandAndTakeWithCost',
    previewStockLimit: 'Batch size',
    previewColumn1: 'Quote',
    previewFormat1: 'money',
    previewColumn2: 'Charge',
    previewFormat2: 'money',
    previewInvoice: 'Customer bill',
    previewInvoiceAmount: amountLabel,
    previewInvoicePrefix: 'CB',
  });
  const proposal = await visit(builder, form);
  assert.equal(proposal.status, 200, 'expected a priced issue proposal');
  form.set('previewSave', field(proposal.html, 'previewSave'));
  const changedLimit = async () => {
    const other = new URLSearchParams(form);
    other.set(
      'previewInvoiceAmount',
      amountLabel === 'Charge' ? 'Quote' : 'Charge',
    );
    assert.equal(
      (await visit(builder, other)).status,
      409,
      'the signed proposal accepted a different invoice amount',
    );
    const changed = new URLSearchParams(form);
    changed.set('previewStockLimit', 'Other limit');
    assert.equal(
      (await visit(builder, changed)).status,
      409,
      'the signed proposal accepted a changed stock limit',
    );
  };
  await changedLimit();
  const saved = await visit(builder, form);
  assert.equal(saved.status, 200, 'expected a saved plan');
  form.delete('previewSave');
  const token = field(saved.html, 'previewReview');
  form.set('previewReview', token);
  await changedLimit();
  const sent = await visit(builder, form);
  assert.equal(sent.status, 200);
  assert.match(sent.html, /Sent for review/u);
  assert.equal(
    (await active()).release,
    before.release,
    'unapproved demand went live',
  );
  const patch = token.split('.')[0]!;
  const decisionTerms = await pool.query(
    `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
FROM platform.release_activation_preparations
WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
    [tenantId, environmentId, patch],
  );
  assert.equal(decisionTerms.rowCount, 1);
  const terms = decisionTerms.rows[0].terms;
  const submittedAt = performance.now();
  const decision = await review.approve(terms.preparation, actor.principalId);
  assert.notEqual(decision.approver, actor.principalId);
  assert.equal((await review.activate(patch)).status, 'activated');
  const model = await active();
  assert.equal(model.release, terms.candidate);
  assert.notEqual(model.release, before.release);
  const published = performance.now();
  const generations = documentGenerationsOf(model.definition).filter(
    (g) =>
      g.sourceEntityId === ns + 'entity.' + local && g.target.kind === 'bill',
  );
  assert.equal(generations.length, 1);
  const target = generations[0]!.target;
  assert.ok(target.kind === 'bill' && target.lines.kind === 'relation');
  assert.equal(
    target.lines.amountFieldId,
    ns + 'field.' + local + '_lines_' + amountLabel.toLowerCase(),
    'the published invoice used another money column',
  );
  // Diagnostics only. Runner load varies, so elapsed time is never a gate.
  observation.diagnostic(
    JSON.stringify({
      invoiceAmount: amountLabel,
      previewThroughSubmissionMs: Math.round(submittedAt - started),
      approvalThroughPublicationMs: Math.round(published - submittedAt),
    }),
  );
  const settledBy = ({ flows }: typeof model) =>
    flows.map((flow) => flow.settledStockOperationId);
  assert.deepEqual(
    settledBy(model).filter((one) => !settledBy(before).includes(one)),
    [stock.takeOperationId],
    'approved demand missing from the serving release',
  );

  const grant = planGrant(f, model.permissions);
  for (const suffix of [
    'read',
    'create',
    'lines_read',
    'lines_create',
    'action_open',
    'action_close',
  ]) {
    await grant(ns + 'permission.' + local + '_' + suffix);
  }
  await grantStock(grant, stock);
  for (const permission of [
    local + '_customer_bill_generate',
    'custom_customer_bill_read',
    'custom_customer_bill_update',
    'custom_customer_bill_lines_read',
    'custom_customer_bill_action_issue',
  ])
    await grant(ns + 'permission.' + permission);
  // The second proposal can reference only an already published invoice.
  // The same staff member must now have permission to read that type.
  const payments = new URLSearchParams({
    _csrf: csrf(handle),
    previewBase: field((await visit(builder)).html, 'previewBase'),
    previewLabel: 'Customer receipt',
    previewReceiptTarget: ns + 'entity.custom_customer_bill',
    previewReceiptPrefix: 'RC',
    previewApplication: 'Payment allocation',
    previewType: 'text',
  });
  const preview = await visit(builder, payments);
  assert.equal(preview.status, 200, 'expected a receipt preview');
  payments.set('previewSave', field(preview.html, 'previewSave'));
  const tamper = async () => {
    const changed = new URLSearchParams(payments);
    changed.set('previewApplication', 'Other allocation');
    assert.equal(
      (await visit(builder, changed)).status,
      409,
      'the signed receipt accepted a different allocation',
    );
  };
  await tamper();
  const savedReceipt = await visit(builder, payments);
  assert.equal(savedReceipt.status, 200, 'expected a saved receipt proposal');
  payments.delete('previewSave');
  const paymentToken = field(savedReceipt.html, 'previewReview');
  payments.set('previewReview', paymentToken);
  await tamper();
  const submitted = await visit(builder, payments);
  assert.equal(submitted.status, 200, 'expected a submitted receipt');
  assert.match(submitted.html, /Sent for review/u);
  assert.equal((await active()).release, model.release);
  const paymentPatch = paymentToken.split('.')[0]!;
  const pendingPayment = await pool.query(
    `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
          FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
    [tenantId, environmentId, paymentPatch],
  );
  assert.equal(pendingPayment.rowCount, 1);
  const paymentTerms = pendingPayment.rows[0].terms;
  assert.notEqual(
    (await review.approve(paymentTerms.preparation, actor.principalId))
      .approver,
    actor.principalId,
  );
  assert.equal((await review.activate(paymentPatch)).status, 'activated');
  const paidModel = await active();
  assert.equal(paidModel.release, paymentTerms.candidate);
  assert.notEqual(paidModel.release, model.release);
  const grantPayment = planGrant(f, paidModel.permissions);
  for (const permission of [
    'custom_customer_receipt_read',
    'custom_customer_receipt_create',
    'custom_customer_receipt_action_issue',
    'custom_payment_allocation_create',
    'custom_payment_allocation_read',
    'custom_payment_allocation_archive',
    'custom_customer_bill_action_void',
    'custom_customer_receipt_action_void',
  ]) {
    await grantPayment(ns + 'permission.' + permission);
  }
  const incoming =
    supplied ??
    (opening !== 'installed'
      ? await publishSupplyForSale(f, session, stock.takeOperationId)
      : null);
  const scope = [tenantId, environmentId, f.company];
  // The fixture supplies one temporary, company-scoped bookkeeping role.
  // The owner starts the books and creates the accounts on the released
  // company record page using the starter chart or individual account
  // tasks. Revoke the setup role before any stock or payment activity.
  const saleStock = [stock.issueOperationId, stock.returnOperationId];
  const starter = opening === 'ownerWithStarter';
  if (starter)
    assert.ok(!returnRefund, 'the refund case needs an explicit cash account');
  const setupStart = performance.now();
  const accounts = await prepareStockAccounts(f, handle, actor.principalId, {
    startDate: '2000-01-01',
    operations: saleStock,
    secondAsset: opening !== 'installed',
    additional: starter
      ? 'canada-v2'
      : [
          {
            code: '1050',
            kind: 'undeposited_funds',
            label: 'Funds to deposit',
          },
          { code: '1100', kind: 'receivable', label: 'Customer receivables' },
          { code: '4000', kind: 'revenue', label: 'Sales revenue' },
          { code: '5000', kind: 'cost_of_sales', label: 'Cost of goods sold' },
          ...(returnRefund
            ? [{ code: '1000', kind: 'cash', label: 'Cash' }]
            : []),
        ],
  });
  observation.diagnostic(
    JSON.stringify({
      setup: starter ? 'canada-v2' : 'individual',
      accountSetupMs: Math.round(performance.now() - setupStart),
    }),
  );
  assert.ok(
    accounts.inventory_asset &&
      accounts.accrued_liability &&
      accounts.cost_of_sales,
  );
  const books = await enrolBuilderBooks(
    pool,
    scope,
    false,
    incoming ? 'receive' : 'receipt',
    {
      asset: accounts.inventory_asset,
      clearing: accounts.accrued_liability,
      expense: accounts.cost_of_sales,
    },
    // The owner's own receipt is a released document action: the owner
    // chooses the accounts and enables it, and each sale action, on the
    // company task. The installed receipt keeps the operator fixture.
    incoming ? await staffStockSetup(f, handle, actor.principalId) : undefined,
  );
  const assigned = () =>
    checkStockChoices(
      pool,
      f.realm,
      f.company,
      saleStock,
      accounts,
      'assigned',
    );
  if (!incoming) await assigned();
  const item = await createMaterial(f, handle);
  const check = stockList(f, visit, item);
  const movement = incoming
    ? await incoming(books, item, check)
    : await staffPricedReceipt(f, handle, item);
  await books.check('receipt', movement);
  let { create, invoke } = await staffStockCommands(f, handle);
  const customer = await create('party', {
    number: 'C-01',
    name: 'Customer A',
  });

  const open = async (name: string, batch: string) => {
    const recordId = await create(
      local,
      { name, currency: 'CAD' },
      { location: f.locationId, customer },
    );
    const lineId = await create(
      local + '_lines',
      {
        description: 'Six pieces',
        line_number: '1',
        requested: '6',
        ...prices,
        batch_size: batch,
      },
      { parent: recordId, product: item },
    );
    await invoke(local + '_action_open', { recordId, expectedRevision: 1 });
    await check(0, 6, 10);
    return { recordId, lineId };
  };
  const complete = await open('Order 1', '8');
  await staffBookedIssue(f, handle, item, complete.recordId, stock, books);
  // The owner named cost of sales when enabling the first sale action; every
  // sale slot is now fixed.
  if (incoming) await assigned();
  await check(0, 6, 10);
  await invoke(local + '_action_close', {
    recordId: complete.recordId,
    expectedRevision: 2,
  });
  await check(0, 0, 10);

  // Same product and plan. The second line has its own smaller maximum.
  const split = await open('Order 2', '4');
  const links = model.relations.filter(
    (r) =>
      r.sourceEntity.targetId === stock.slipLineEntityId &&
      r.targetEntity.targetId === ns + 'entity.' + local + '_lines',
  );
  assert.equal(links.length, 1);
  let correctSale: (() => Promise<void>) | undefined;
  await staffBookedIssue(
    f,
    handle,
    item,
    split.recordId,
    stock,
    books,
    {
      lineId: split.lineId,
      // Billing uses the full line charge while two units are still due.
      afterFirst: async () => {
        const invoice = await staffIssuedInvoice(
          f,
          handle,
          split.recordId,
          customer,
        );
        correctSale = await staffAppliedReceipt(
          f,
          session,
          invoice,
          customer,
          accounts,
          opening === 'installed' ? 'service' : 'form',
          returnRefund && ((released) => returnRefund(f, session, released)),
        );
      },
      sourceLink: links[0]!.relationId,
      check,
    },
    {
      item: 'Seal kit (PART-AX19)',
      location: 'North depot (NORTH)',
      record: 'Order 2',
    },
  );
  await invoke(local + '_action_close', {
    recordId: split.recordId,
    expectedRevision: 2,
  });
  await check(0, 0, 10);

  assert.ok(correctSale);
  await correctSale();
  await check(0, 0, 10);
  // The refund path published another release. Open the stock gateway on
  // that release before starting a different order.
  if (returnRefund) ({ create, invoke } = await staffStockCommands(f, handle));

  // Identical product, location and requested quantity. Only the source
  // line distinguishes these two limits. Inspect the draft before posting.
  const pair = await create(
    local,
    { name: 'Order 3', currency: 'CAD' },
    { location: f.locationId, customer },
  );
  const prepareLine = (number: string, limit: string) =>
    create(
      local + '_lines',
      {
        description: 'Large batch',
        line_number: number,
        requested: '10000000000.000000002',
        ...prices,
        batch_size: limit,
      },
      { parent: pair, product: item },
    );
  const firstLine = await prepareLine('1', '1.25');
  const secondLine = await prepareLine('2', '10000000000.000000001');
  await invoke(local + '_action_open', {
    recordId: pair,
    expectedRevision: 1,
  });
  await invoke(stock.takeOperationId.slice((ns + 'operation.').length), {
    recordId: pair,
  });
  const table = physicalNameFor('table', stock.slipLineEntityId);
  const link = physicalNameFor(
    'column',
    links[0]!.relationId + '/target-record-id',
  );
  const amount = physicalNameFor(
    'column',
    stock.slipLineEntityId.replace(':entity.', ':field.') + '_quantity',
  );
  const batches = await pool.query(
    `SELECT ${link} AS source, trim_scale(${amount})::text AS quantity
         FROM north_star_module.${table}
         WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
           AND ${link} IN ($4,$5)
         ORDER BY ${amount}`,
    [...scope, firstLine, secondLine],
  );
  assert.deepEqual(
    batches.rows,
    [
      { source: firstLine, quantity: '1.25' },
      { source: secondLine, quantity: '10000000000.000000001' },
    ],
    'the draft reused a limit from another line of the same product',
  );
}
