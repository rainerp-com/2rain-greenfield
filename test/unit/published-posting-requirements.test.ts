/**
 * BUILDER-BOOKS-SETUP-1: the owner's account setup planner reads the roles
 * of an owner-built receipt and issue from their published bindings and
 * compares them with company mapping facts for the same release. Read-only;
 * test/evidence/BUILDER-BOOKS-SETUP-1.expected-red.json names the control
 * that turns each claim red.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  applyCustomizationPatches,
  compileInSandbox,
  draftLinkedDocument,
  parseCustomizationPatch,
  parseSerializedRelease,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  planPostingSetup,
  type CompanyBooksFacts,
  type PublishedOperationCatalog,
} from '../../packages/customization/src/published-posting-requirements.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  acknowledgement,
  hostChange,
  lineStockMember,
  parse,
  serializeRelease,
  tip,
} from '../helpers/line-stock-fixture.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';

const COMPANY = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const RELEASE = '00000000-0000-4000-8000-0000000000a1';
const OLDER = '00000000-0000-4000-8000-0000000000a0';
const ASSET = '00000000-0000-4000-8000-000000000001';
const CLEARING = '00000000-0000-4000-8000-000000000002';
const COST = '00000000-0000-4000-8000-000000000003';
const role = (name: string) => 'northstar.ledger:role.' + name;
const RECEIPT = 'northstar.app:operation.custom_arrivals_action_receive_stock';
const ISSUE = deriveLineStockIds(
  'northstar.app:entity.custom_repair_order_lines',
).issueOperationId;
const RETURN = deriveLineStockIds(
  'northstar.app:entity.custom_repair_order_lines',
).returnOperationId;

function patch(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: CustomizationPatch }).patch;
}

/** An owner's priced receipt and a moving-average issue, compiled as published. */
let built: Promise<PublishedOperationCatalog> | undefined;
function ownerCatalog() {
  built ??= (async () => {
    const authored = JSON.parse(
      readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
    ) as Record<string, unknown>;
    const location = 'northstar.app:entity.location';
    const reference = { target: 'northstar.app:entity.item', label: 'Product' };
    const source = patch(
      draftLinkedDocument(
        authored,
        location,
        'Source requests',
        'exactDecimal',
        {
          linesLabel: 'Entries',
          valueLabel: 'Requested',
          reference,
          columns: [{ label: 'Unit', format: 'shortCode' }],
          stock: 'supply',
        },
      ),
    );
    assert.ok(source.kind === 'changeSet');
    const plan = source.patches.at(-1);
    assert.ok(plan?.kind === 'declareItemFlow');
    const setup = applyCustomizationPatches(
      authored,
      [source],
      undefined,
      true,
    );
    assert.ok(setup.status === 'applied');
    const receipt = preparePatchForRecording(
      patch(
        draftLinkedDocument(
          setup.authored,
          location,
          'Arrivals',
          'exactDecimal',
          {
            linesLabel: 'Entries',
            valueLabel: 'Arrived',
            reference,
            columns: [{ label: 'Estimate', format: 'exactDecimal' }],
            headerReference: { target: plan.recordType, label: 'Source' },
            stock: 'receiveAgainstSupplyWithCost',
          },
        ),
      ),
    );
    const compiled = await compileInSandbox({
      acknowledgement: acknowledgement(),
      base: authored,
      chain: [
        source,
        receipt,
        parse(hostChange()),
        parse(lineStockMember({ noun: 'parts' }, { costing: 'withCost' })),
      ],
      tip: serializeRelease(tip()),
    });
    assert.ok(
      compiled.status === 'compiled',
      JSON.stringify(compiled).slice(0, 1600),
    );
    const { compiled: release } = parseSerializedRelease(
      compiled.steps.at(-1)!.release,
    );
    const catalog = projectionPayload<{ operations: unknown[] }>(
      release,
      PROJECTION_FAMILY_IDS.operationCatalog,
    );
    return { releaseId: RELEASE, operations: catalog.operations };
  })();
  return built;
}

const account = (
  accountId: string,
  kind: string,
  companyId = COMPANY,
  active = true,
) => ({ companyId, accountId, kindRoleId: role(kind), active });

/** Facts an owner's enrolment and designation leave, verified for RELEASE. */
const mapped = (over: Partial<CompanyBooksFacts> = {}): CompanyBooksFacts => ({
  companyId: COMPANY,
  releaseId: RELEASE,
  enrolment: { assetAccountId: ASSET, clearingAccountId: CLEARING },
  costOfSalesAccountId: COST,
  enabledOperationIds: [RECEIPT, ISSUE, RETURN],
  accounts: [
    account(ASSET, 'inventory_asset'),
    account(CLEARING, 'accrued_liability'),
    account(COST, 'cost_of_sales'),
  ],
  currencies: ['CAD'],
  ...over,
});
const statuses = (plan: ReturnType<typeof planPostingSetup>) => {
  assert.equal(plan.kind, 'setup', JSON.stringify(plan));
  return plan.kind === 'setup'
    ? plan.requirements.map((r) => [r.slot, r.status, ...r.problems])
    : [];
};

test('the owner-built receipt needs the asset and the receipt clearing account', async () => {
  const catalog = await ownerCatalog();
  const plan = planPostingSetup(catalog, mapped(), {
    companyId: COMPANY,
    operationId: RECEIPT,
    currency: 'CAD',
  });
  assert.ok(plan.kind === 'setup', JSON.stringify(plan));
  assert.deepEqual(
    plan.requirements.map((r) => [r.roleId, r.normalSide, r.postingSide]),
    [
      [role('inventory_asset'), 'D', 'D'],
      [role('accrued_liability'), 'C', 'C'],
    ],
    'the receipt did not read its roles from the published binding',
  );
  assert.deepEqual(plan.currency, {
    kind: 'recordField',
    fieldId: 'northstar.app:field.custom_arrivals_currency',
  });
  assert.equal(plan.binding, 'documentStock/v5');
  assert.deepEqual(plan.findings, []);
  assert.equal(plan.ready, true, 'a complete map was not ready');
});

test('the owner-built issue and its return also need cost of sales', async () => {
  const catalog = await ownerCatalog();
  for (const [operationId, asset, cost] of [
    [ISSUE, 'C', 'D'],
    [RETURN, 'D', 'C'],
  ] as const) {
    const plan = planPostingSetup(catalog, mapped(), {
      companyId: COMPANY,
      operationId,
    });
    assert.ok(plan.kind === 'setup', JSON.stringify(plan));
    assert.deepEqual(
      plan.requirements.map((r) => [r.slot, r.roleId, r.postingSide]),
      [
        ['inventoryAsset', role('inventory_asset'), asset],
        ['receiptClearing', role('accrued_liability'), null],
        ['costOfSales', role('cost_of_sales'), cost],
      ],
      'the moving-average stock route lost a required account',
    );
    assert.ok(plan.currency.kind === 'unavailable');
    assert.match(
      plan.currency.nextConnection,
      operationId === RETURN ? /frozen .* original issue/u : /moving-average/u,
      'a return was told to read the current moving-average currency',
    );
    assert.equal(plan.ready, true);
  }
  const without = planPostingSetup(
    catalog,
    mapped({ costOfSalesAccountId: null }),
    { companyId: COMPANY, operationId: ISSUE },
  );
  assert.deepEqual(
    statuses(without),
    [
      ['inventoryAsset', 'ready'],
      ['receiptClearing', 'ready'],
      ['costOfSales', 'missing'],
    ],
    'an issue without cost of sales was not missing it',
  );
  assert.equal(without.kind === 'setup' && without.ready, false);
});

test('no map, a stale map and an undesignated route are missing setup, never ready', async () => {
  const catalog = await ownerCatalog();
  const ask = { companyId: COMPANY, operationId: RECEIPT };
  const none = planPostingSetup(catalog, null, ask);
  assert.deepEqual(statuses(none), [
    ['inventoryAsset', 'missing'],
    ['receiptClearing', 'missing'],
  ]);
  assert.equal(none.kind === 'setup' && none.ready, false);
  const unenrolled = planPostingSetup(
    catalog,
    mapped({ enrolment: null }),
    ask,
  );
  assert.equal(unenrolled.kind === 'setup' && unenrolled.ready, false);
  const stale = planPostingSetup(catalog, mapped({ releaseId: OLDER }), ask);
  assert.ok(stale.kind === 'setup');
  assert.deepEqual(
    [stale.ready, stale.findings, statuses(stale)],
    [
      false,
      [
        {
          kind: 'staleMap',
          mappedReleaseId: OLDER,
          publishedReleaseId: RELEASE,
        },
      ],
      [
        ['inventoryAsset', 'stale'],
        ['receiptClearing', 'stale'],
      ],
    ],
    'a map verified for another release satisfied the published one',
  );
  const unrouted = planPostingSetup(
    catalog,
    mapped({ enabledOperationIds: [ISSUE] }),
    ask,
  );
  assert.ok(unrouted.kind === 'setup');
  assert.deepEqual(
    [unrouted.ready, unrouted.findings],
    [
      false,
      [
        {
          kind: 'routeNotEnabled',
          establishedBy: 'stock_enable_document_books',
        },
      ],
    ],
    'a receipt the company never enabled was ready',
  );
  const currency = planPostingSetup(catalog, mapped(), {
    ...ask,
    currency: 'EUR',
  });
  assert.equal(
    currency.kind === 'setup' && currency.ready,
    false,
    'a currency the books do not know was ready',
  );
  const unchecked = planPostingSetup(
    catalog,
    Object.fromEntries(
      Object.entries(mapped()).filter(([key]) => key !== 'currencies'),
    ) as unknown as CompanyBooksFacts,
    { ...ask, currency: 'CAD' },
  );
  assert.ok(unchecked.kind === 'setup');
  assert.deepEqual(
    [unchecked.ready, unchecked.findings],
    [false, [{ kind: 'currencyUnverified', currency: 'CAD' }]],
    'a currency asked for and never checked was ready',
  );
  const omitted = planPostingSetup(
    catalog,
    Object.fromEntries(
      Object.entries(mapped()).filter(([key]) => key !== 'currencies'),
    ) as unknown as CompanyBooksFacts,
    { ...ask, currency: 'ZZZ' },
  );
  assert.ok(omitted.kind === 'setup');
  assert.deepEqual(
    [omitted.ready, omitted.findings],
    [false, [{ kind: 'currencyUnverified', currency: 'ZZZ' }]],
    'an asked currency with no currency fact was ready',
  );
  const unmapped = planPostingSetup(catalog, null, {
    ...ask,
    currency: 'ZZZ',
  });
  assert.ok(
    unmapped.kind === 'setup' &&
      unmapped.findings.some((f) => f.kind === 'currencyUnverified'),
    'an asked currency without facts was not reported unverified',
  );
});

test('another company never satisfies a role', async () => {
  const catalog = await ownerCatalog();
  const ask = { companyId: COMPANY, operationId: RECEIPT };
  const foreign = planPostingSetup(catalog, mapped({ companyId: OTHER }), ask);
  assert.ok(foreign.kind === 'setup');
  assert.deepEqual(
    [foreign.ready, foreign.findings, statuses(foreign)],
    [
      false,
      [{ kind: 'wrongCompany', mappedCompanyId: OTHER }],
      [
        ['inventoryAsset', 'missing'],
        ['receiptClearing', 'missing'],
      ],
    ],
    "another company's map satisfied this company",
  );
  const crossed = planPostingSetup(
    catalog,
    mapped({
      accounts: [
        account(ASSET, 'inventory_asset', OTHER),
        account(CLEARING, 'accrued_liability'),
        account(COST, 'cost_of_sales'),
      ],
    }),
    ask,
  );
  assert.deepEqual(
    statuses(crossed),
    [
      ['inventoryAsset', 'incompatible', 'otherCompany'],
      ['receiptClearing', 'ready'],
    ],
    "another company's account satisfied this company",
  );
});

test('a wrong, inactive, reversed or shared account is incompatible', async () => {
  const catalog = await ownerCatalog();
  const ask = { companyId: COMPANY, operationId: ISSUE };
  const wrongRole = planPostingSetup(
    catalog,
    mapped({
      accounts: [
        account(ASSET, 'inventory_asset'),
        account(CLEARING, 'accrued_liability'),
        account(COST, 'expense'),
      ],
    }),
    ask,
  );
  assert.deepEqual(
    statuses(wrongRole).at(-1),
    ['costOfSales', 'incompatible', 'role'],
    'an expense account served as cost of sales',
  );
  const reversed = planPostingSetup(
    catalog,
    mapped({
      enrolment: { assetAccountId: CLEARING, clearingAccountId: ASSET },
    }),
    ask,
  );
  assert.deepEqual(
    statuses(reversed).slice(0, 2),
    [
      ['inventoryAsset', 'incompatible', 'role', 'direction'],
      ['receiptClearing', 'incompatible', 'role', 'direction'],
    ],
    'swapped accounts were accepted against their direction',
  );
  const retired = planPostingSetup(
    catalog,
    mapped({
      accounts: [
        account(ASSET, 'inventory_asset'),
        account(CLEARING, 'accrued_liability'),
        account(COST, 'cost_of_sales', COMPANY, false),
      ],
    }),
    ask,
  );
  assert.deepEqual(
    statuses(retired).at(-1),
    ['costOfSales', 'incompatible', 'inactive'],
    'an inactive account was ready',
  );
  const shared = planPostingSetup(
    catalog,
    mapped({ costOfSalesAccountId: ASSET }),
    ask,
  );
  assert.deepEqual(
    statuses(shared),
    [
      ['inventoryAsset', 'incompatible', 'shared'],
      ['receiptClearing', 'ready'],
      ['costOfSales', 'incompatible', 'role', 'shared'],
    ],
    'one account served two required roles',
  );
  const unknown = planPostingSetup(
    catalog,
    mapped({ accounts: [account(ASSET, 'inventory_asset')] }),
    ask,
  );
  assert.equal(
    statuses(unknown)[1]?.[1],
    'incompatible',
    'an account with no verified row was ready',
  );
});

test('unsupported operations and unavailable roles are not missing setup', async () => {
  const catalog = await ownerCatalog();
  const ask = (operationId: string) => ({ companyId: COMPANY, operationId });
  assert.deepEqual(
    planPostingSetup(catalog, mapped(), ask('northstar.app:operation.none')),
    {
      kind: 'unsupported',
      operationId: 'northstar.app:operation.none',
      reason: 'notPublished',
    },
  );
  const ops = catalog.operations as Record<string, unknown>[];
  const plain = ops.find(
    (op) =>
      op.lifecycle === 'active' &&
      !('documentPosting' in op) &&
      !('stockBinding' in op),
  )!;
  assert.equal(
    planPostingSetup(catalog, mapped(), ask(plain.operationId as string)).kind,
    'unsupported',
  );
  const receipt = ops.find((op) => op.operationId === RECEIPT)!;
  const block = receipt.documentPosting as Record<string, unknown>;
  const roles = { ...(block.roles as Record<string, string>) };
  delete roles.unitCost;
  delete roles.currency;
  const quantityOnly: PublishedOperationCatalog = {
    releaseId: RELEASE,
    operations: [
      {
        ...receipt,
        documentPosting: {
          ...block,
          bindingVersion: 'documentStock/v4',
          costing: 'quantityOnly',
          roles,
        },
      },
    ],
  };
  assert.deepEqual(
    planPostingSetup(quantityOnly, mapped(), ask(RECEIPT)),
    { kind: 'unsupported', operationId: RECEIPT, reason: 'quantityOnly' },
    'a quantity-only receipt asked for accounts',
  );
  const retired: PublishedOperationCatalog = {
    releaseId: RELEASE,
    operations: [{ ...receipt, lifecycle: 'retired' }],
  };
  assert.equal(
    planPostingSetup(retired, mapped(), ask(RECEIPT)).kind,
    'unsupported',
    'a retired operation was planned',
  );
  // A journal-shaped document names its accounts per line, not in its binding.
  const journal = planPostingSetup(
    catalog,
    mapped(),
    ask('northstar.app:operation.bookkeeping_draft_post'),
  );
  assert.equal(
    journal.kind,
    'unavailable',
    'a journal binding that names no account was planned',
  );
  assert.ok(journal.kind === 'unavailable' && journal.nextConnection);
});

test('a legacy stock binding names its own roles; a counter no setup maps is unavailable', async () => {
  const catalog = await ownerCatalog();
  const ops = catalog.operations as Record<string, unknown>[];
  const goodsReceipt = 'northstar.app:operation.goods_receipt_post';
  const legacy = ops.find((op) => op.operationId === goodsReceipt)!;
  const bound = (effect: string, counterRole: string) => ({
    releaseId: RELEASE,
    operations: [
      {
        ...legacy,
        stockBinding: {
          bindingVersion: 'stockAccounting/v1',
          familyId: 'northstar.app:entity.goods_receipt',
          effect,
          assetRole: role('inventory_asset'),
          counterRole,
        },
      },
    ],
  });
  const ask = { companyId: COMPANY, operationId: goodsReceipt };
  const receipt = planPostingSetup(
    bound('receipt', role('accrued_liability')),
    mapped(),
    ask,
  );
  assert.ok(receipt.kind === 'setup', JSON.stringify(receipt));
  assert.deepEqual(
    [receipt.binding, receipt.ready, statuses(receipt)],
    [
      'stockAccounting/v1',
      true,
      [
        ['inventoryAsset', 'ready'],
        ['receiptClearing', 'ready'],
      ],
    ],
    'the legacy receipt did not read its own roles',
  );
  assert.equal(
    planPostingSetup(bound('receipt', role('cost_of_sales')), mapped(), ask)
      .kind,
    'unsupported',
    'a counter role outside the route was planned',
  );
  const adjustment = planPostingSetup(
    bound('adjustment', role('expense')),
    mapped(),
    ask,
  );
  assert.equal(
    adjustment.kind,
    'unsupported',
    'a binding whose route does not match its operation was planned',
  );
  const shipmentPost = 'northstar.app:operation.shipment_post';
  const shipmentOp = ops.find((op) => op.operationId === shipmentPost)!;
  const shipment = planPostingSetup(
    {
      releaseId: RELEASE,
      operations: [
        {
          ...shipmentOp,
          stockBinding: {
            bindingVersion: 'stockAccounting/v1',
            familyId: 'northstar.app:entity.shipment',
            effect: 'shipment',
            assetRole: role('inventory_asset'),
            counterRole: role('cost_of_sales'),
          },
        },
      ],
    },
    mapped({ costOfSalesAccountId: null }),
    { companyId: COMPANY, operationId: shipmentPost },
  );
  assert.deepEqual(
    statuses(shipment).map((s) => s.slice(0, 2)),
    [
      ['inventoryAsset', 'ready'],
      ['receiptClearing', 'ready'],
      ['costOfSales', 'missing'],
    ],
    'the legacy shipment did not ask for cost of sales',
  );
  const posting = 'northstar.app:operation.inventory_transaction_post';
  const transaction = ops.find((op) => op.operationId === posting)!;
  const transfer = planPostingSetup(
    {
      releaseId: RELEASE,
      operations: [
        {
          ...transaction,
          stockBinding: {
            bindingVersion: 'stockAccounting/v1',
            familyId: 'northstar.app:entity.inventory_transaction',
            effect: 'transfer',
            assetRole: role('inventory_asset'),
            counterRole: role('inventory_asset'),
          },
        },
      ],
    },
    mapped(),
    { companyId: COMPANY, operationId: posting },
  );
  assert.deepEqual(
    transfer,
    { kind: 'unsupported', operationId: posting, reason: 'quantityOnly' },
    'a neutral transfer, which posts no journal, asked for accounts',
  );
  const counter = planPostingSetup(
    {
      releaseId: RELEASE,
      operations: [
        {
          ...transaction,
          stockBinding: {
            bindingVersion: 'stockAccounting/v1',
            familyId: 'northstar.app:entity.inventory_transaction',
            effect: 'adjustment',
            assetRole: role('inventory_asset'),
            counterRole: role('expense'),
          },
        },
      ],
    },
    mapped(),
    { companyId: COMPANY, operationId: posting },
  );
  assert.equal(
    counter.kind,
    'unavailable',
    'an expense counter with no company designation was planned',
  );
});
