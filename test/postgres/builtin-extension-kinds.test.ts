import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import test from 'node:test';
import { promisify } from 'node:util';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { MAX_CUSTOMIZATION_CHANGE_PATCHES } from '../../packages/customization/src/patch.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  COMPANY,
  NS,
  worldOver,
  type AgentWorld,
} from '../agent/agent-world.js';
import {
  canonical,
  f,
  ids,
  purchaseOrder,
  q,
  salesOrder,
  ship,
} from '../agent/arrange.js';
import {
  builtins,
  extensionPatches,
  type Builtin,
} from '../helpers/builtin-extension-kinds.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

async function installExtensions(databaseUrl: string, tenantSlug: string) {
  const opened = await openCustomizeService({ databaseUrl, tenantSlug });
  try {
    // A change set admits at most sixteen members. Keep each currency before its amount.
    const members = builtins.flatMap(extensionPatches);
    for (
      let start = 0;
      start < members.length;
      start += MAX_CUSTOMIZATION_CHANGE_PATCHES
    ) {
      const patches = members.slice(
        start,
        start + MAX_CUSTOMIZATION_CHANGE_PATCHES,
      );
      const draft = await opened.service.draft(
        { kind: 'changeSet', patches },
        'visualBuilder',
      );
      assert.ok(draft.status === 'drafted', JSON.stringify(draft));
      await opened.service.approve(draft.patchId);
      await opened.service.activate(draft.patchId);
    }
  } finally {
    await opened.close();
  }
}

async function runOrders(
  world: AgentWorld,
  customized: boolean,
  instant: string,
) {
  const {
    notebook: item,
    calgary: location,
    cascade: supplier,
    lethbridge: customer,
  } = ids();
  const po = await purchaseOrder(
    world,
    supplier,
    [{ item, quantity: '7', price: '3.25' }],
    false,
  );
  const so = await salesOrder(
    world,
    customer,
    [{ item, quantity: '3', price: '12.5' }],
    false,
  );

  const records: {
    local: Builtin;
    id: string;
    values: Record<string, string>;
  }[] = (
    [
      ['item', item],
      ['location', location],
      ['party', supplier],
      ['party', customer],
      ['purchase_order', po.recordId],
      ['sales_order', so.recordId],
    ] as const
  ).map(([local, id], index) => {
    const ext = (suffix: string) => f(`custom_${local}_${suffix}`);
    return {
      local,
      id,
      values: {
        [ext('thickness')]: `${index + 1}.125`,
        [ext('tolerance')]: `${index + 1}.45`,
        [ext('quote_currency')]: 'USD',
        [ext('quoted_fee')]: `${index + 1}.73`,
        [ext('deposit')]: `${index + 1}.99`,
        [ext('handling_notes')]: `${local} ${index}\nKeep upright.`,
      },
    };
  });

  const update = async (
    local: Builtin,
    id: string,
    patch: Record<string, string>,
  ) => {
    const current = await world.read(local, id);
    const result = await world.invoke(`${local}_update`, {
      recordId: id,
      expectedRevision: current.revision,
      patch,
    });
    assert.equal(
      result.outcome,
      'succeeded',
      `update ${local}: ${JSON.stringify(result)}`,
    );
  };
  await update('sales_order', so.recordId, {
    [f('sales_order_payment_terms')]:
      `${NS}:option.sales_order_payment_terms_net_30`,
  });
  if (customized) {
    for (const { local, id, values } of records)
      await update(local, id, values);
  }
  async function checkExtensions(step: string) {
    for (const { local, id, values } of records) {
      const record = await world.read(local, id);
      for (const [field, value] of Object.entries(values)) {
        if (customized)
          assert.equal(record.values[field], value, `${step} ${field}`);
        else
          assert.equal(
            Object.hasOwn(record.values, field),
            false,
            `${step} exposed ${field}`,
          );
      }
    }
  }
  await checkExtensions('initial values');
  const invoke: AgentWorld['invoke'] = async (op, input, options) => {
    const result = await world.invoke(op, input, options);
    assert.equal(
      result.outcome,
      'succeeded',
      `${op}: ${JSON.stringify(result)}`,
    );
    await checkExtensions(op);
    return result;
  };
  const transition = async (local: string, id: string, op: string) =>
    invoke(op, {
      recordId: id,
      expectedRevision: (await world.read(local, id)).revision,
    });
  const status = async () =>
    (await world.read('commercial_purchase_order', po.recordId)).values[
      `${NS}:metric.approval_status`
    ];
  const approve = async () => {
    await invoke(
      'purchase_order_submit',
      {
        recordId: po.recordId,
        expectedRevision: (await world.read('purchase_order', po.recordId))
          .revision,
      },
      { actor: 'buyer' },
    );
    const requests = await world.list(q('purchase_order_approval_list'));
    const pending = requests.filter(
      (r) =>
        r.values[f('purchase_order_approval_state')] ===
        `${NS}:option.purchase_order_approval_state_pending`,
    );
    assert.equal(pending.length, 1);
    const request = pending[0]!;
    await invoke('purchase_order_approval_approve', {
      recordId: request.recordId,
      expectedRevision: request.revision,
      arguments: { reason: 'Approved for delivery' },
    });
    assert.equal(await status(), 'Approved');
  };
  await approve();
  if (customized) {
    const field = f('custom_purchase_order_tolerance');
    const changed = '9.87';
    await update('purchase_order', po.recordId, { [field]: changed });
    records.find((record) => record.local === 'purchase_order')!.values[field] =
      changed;
    assert.equal(await status(), 'Not requested');
    await checkExtensions('approval invalidated');
    await approve();
  }
  await transition('purchase_order', po.recordId, 'purchase_order_release');
  const receipt = await world.create(
    'goods_receipt',
    {
      state: `${NS}:option.goods_receipt_state_draft`,
      kind: `${NS}:option.goods_receipt_kind_initial`,
      effective_at: instant,
      location_id: location,
      reason_code: 'RECEIVE',
      reason_narrative: 'Received in full',
    },
    { order: po.recordId },
  );
  await world.create(
    'goods_receipt_line',
    {
      line_number: '1',
      item_id: item,
      quantity: '7',
      unit_id: 'EA',
      cost_status: `${NS}:option.goods_receipt_line_cost_status_known`,
      unit_cost: '3.25',
      currency: 'CAD',
    },
    { receipt: receipt.recordId, order_line: po.lines[0]! },
  );
  await checkExtensions('receipt drafted');
  await transition('goods_receipt', receipt.recordId, 'goods_receipt_post');

  await transition('sales_order', so.recordId, 'sales_order_release');
  // The fixture reserves and posts through invoke, checking all values after both operations.
  await ship({ ...world, invoke }, so, item, '3', location);
  const invoice = await world.create(
    'customer_invoice',
    {
      state: `${NS}:option.customer_invoice_state_draft`,
      invoice_date: instant,
    },
    { order: so.recordId },
  );
  await transition(
    'customer_invoice',
    invoice.recordId,
    'customer_invoice_post',
  );
  const posted = await world.read('customer_invoice', invoice.recordId);
  const amounts = Object.fromEntries(
    [
      'subtotal',
      'charges',
      'tax',
      'total',
      'balance',
      'paid_amount',
      'credited_amount',
    ].map((name) => [
      name,
      canonical(String(posted.values[f(`customer_invoice_${name}`)])),
    ]),
  );
  assert.equal(amounts.subtotal, '37.5');
  const due = posted.values[f('customer_invoice_due_date')];
  assert.equal(
    due,
    new Date(Date.parse(instant) + 30 * 86400000).toISOString(),
  );

  const rows = async (local: string, fields: string[]) =>
    (await world.list(q(local + '_list')))
      .map((r) =>
        fields.map((name) => {
          const value = r.values[f(local + '_' + name)];
          assert.notEqual(value, undefined, `${local}.${name}`);
          return canonical(String(value));
        }),
      )
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const movements = await rows('inventory_movement', [
    'source_type',
    'quantity_delta',
    'unit_id',
    'item_id',
    'location_id',
    'posting_role',
    'reason_code',
  ]);
  assert.deepEqual(
    movements.map((m) => m.slice(0, 5)),
    [
      ['goodsReceipt', '7', 'EA', item, location],
      ['shipment', '-3', 'EA', item, location],
    ],
  );
  const balances = await rows('posted_stock_balance', [
    'posted_quantity',
    'unit_id',
    'item_id',
    'location_id',
  ]);
  const received = await rows('purchase_order_received', [
    'received_quantity',
    'unit_id',
  ]);
  const shipped = await rows('sales_order_shipped', [
    'shipped_quantity',
    'unit_id',
  ]);
  const reserved = await rows('reservation_balance', [
    'remaining_quantity',
    'unit_id',
  ]);
  assert.deepEqual(balances, [['4', 'EA', item, location]]);
  assert.deepEqual(received, [['7', 'EA']]);
  assert.deepEqual(shipped, [['3', 'EA']]);
  assert.deepEqual(reserved, [['0', 'EA']]);

  // Reconcile a real aggregate anchor along with the documents, ledger and projections.
  const horizon = new Date().toISOString();
  const onHand = await world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      world.runtime.queryGateway.invokeAggregate(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: q('inventory_movement_on_hand'),
        arguments: {
          [`${NS}:parameter.on_hand_at_time`]: horizon,
          [`${NS}:parameter.on_hand_recorded_at_horizon`]: horizon,
          [`${NS}:parameter.on_hand_legal_entity_id`]: COMPANY,
          [`${NS}:parameter.on_hand_item_id`]: item,
          [`${NS}:parameter.on_hand_location_id`]: location,
        },
      }),
  );
  assert.equal(canonical(String(onHand.value.value)), '4');
  return {
    movements,
    balances,
    received,
    shipped,
    reserved,
    amounts,
    due,
    currency: posted.values[f('customer_invoice_currency')],
  };
}

async function reconcile(world: AgentWorld) {
  const { tenantId, environmentId, principalId } = world.runtime.identity;
  const url = new URL(world.databaseUrl);
  url.username = 'north_star_runtime';
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      '--import',
      'tsx',
      'scripts/reconcile-inventory.ts',
      tenantId,
      environmentId,
      principalId,
      COMPANY,
    ],
    { env: { ...process.env, DATABASE_URL: url.href } },
  ).catch((error: unknown) => {
    // The CLI also prints its report on exit 2 (discrepant) or 3 (indeterminate).
    if (
      error instanceof Error &&
      'stdout' in error &&
      typeof error.stdout === 'string' &&
      error.stdout.trim()
    )
      return { stdout: error.stdout };
    throw error;
  });
  const report = JSON.parse(stdout.trim().split('\n').at(-1)!) as {
    outcome: string;
    findings: unknown[];
  };
  // Main's source-document reconciler has no expected effects for the
  // shipment posting family yet, so every tenant that ships (customized or
  // not) reads indeterminate with exactly that one finding. Pin it: any other
  // finding, or a different outcome between the tenants, is extension harm.
  const codes = report.findings
    .map((finding) => (finding as { code?: unknown }).code)
    .sort();
  assert.ok(
    codes.every((code) => code === 'SOURCE_DOCUMENT_TYPE_UNRECOGNIZED'),
    stdout,
  );
  return { outcome: report.outcome, codes };
}

test(
  'receiving, fulfillment and invoicing preserve all optional scalar extensions and agree with a second tenant on shared tables',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'builtin-kinds',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = {
          databaseUrl,
          port: 0,
          seedProfile: 'distributor',
          purchaseOrdersRequireApproval: true,
        } as const;
        const custom = await startComposedApplication({
          ...options,
          tenantSlug: 'extended',
        });
        try {
          const plain = await startComposedApplication({
            ...options,
            tenantSlug: 'plain',
          });
          try {
            assert.notEqual(
              custom.runtime.identity.tenantId,
              plain.runtime.identity.tenantId,
            );
            await installExtensions(databaseUrl, 'extended');
            const instant = new Date().toISOString();
            const extended = worldOver(
              custom.runtime,
              String(connection.database),
              databaseUrl,
              'extended',
            );
            const uncustomized = worldOver(
              plain.runtime,
              String(connection.database),
              databaseUrl,
              'plain',
            );
            const observed = await runOrders(extended, true, instant);
            const control = await runOrders(uncustomized, false, instant);
            assert.deepEqual(observed, control);
            const reconciled = [];
            for (const world of [extended, uncustomized])
              reconciled.push(await reconcile(world));
            await t.test(
              'both tenants reconcile identically, with only the known shipment gap',
              () => {
                assert.deepEqual(reconciled[0], reconciled[1]);
                assert.equal(reconciled[0]?.outcome, 'indeterminate');
                assert.deepEqual(reconciled[0]?.codes, [
                  'SOURCE_DOCUMENT_TYPE_UNRECOGNIZED',
                ]);
              },
            );
          } finally {
            await plain.close();
          }
        } finally {
          await custom.close();
        }
      },
      { dataSizeMegabytes: 2048 },
    );
  },
);
