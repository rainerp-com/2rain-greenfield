// postgres-suite: postgres-475 (estimate 106 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  receiptBinding,
  receiptColumn,
  receiptRelation,
  receiptTable,
  quoteReceiptIdentifier as q,
} from '../../packages/postgres-provider/src/goods-receipt.js';
import { goodsSentBack } from '../../packages/postgres-provider/src/staff-charge-sources.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { PostgresInventoryReconciliationService } from '../../packages/postgres-provider/src/inventory-reconciliation-service.js';
import { PostgresModuleStorageMaterializer } from '../../packages/postgres-provider/src/module-storage-materializer.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';

const ns = 'northstar.app';
type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];
type Actor = 'buyer' | 'manager';

const refused = (code: string, words?: RegExp) => (error: unknown) => {
  assert.ok(
    error instanceof InventoryPostingError && error.code === code,
    `expected ${code}, got ${String(error)}`,
  );
  if (words) assert.match(error.message, words);
  return true;
};

/** One product, bought, received, billed and sent back over one fixture. */
async function world(f: Fixture) {
  const target = await governedStorageTarget();
  const binding = receiptBinding(target)!;
  const scope = [
    f.app.runtime.identity.tenantId,
    f.app.runtime.identity.environmentId,
    f.scope,
  ];
  const item = async () =>
    (
      await f.create(
        'item',
        {
          sku: `RET-${randomUUID().slice(0, 8)}`,
          name: 'Returned notebook',
          description: null,
          base_unit: 'EA',
          price_cad: '25',
        },
        {},
        false,
      )
    ).recordId;
  const operate = async (
    operation: string,
    record: { recordId: string; revision: number },
    actor?: Actor,
  ) => {
    const result = await f.invoke(
      operation,
      { recordId: record.recordId, expectedRevision: record.revision },
      randomUUID(),
      actor,
    );
    assert.equal(result.outcome, 'succeeded', operation);
    return result;
  };
  const purchase = async (product: string, quantity: string) => {
    const header = await f.create('purchase_order', {
      supplier_party_id: f.customer,
      order_date: new Date().toISOString(),
      expected_date: null,
      currency: 'CAD',
      notes: null,
      payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
    });
    const line = await f.create(
      'purchase_order_line',
      {
        line_number: '1',
        item_id: product,
        ordered_quantity: quantity,
        unit_price: '4',
      },
      { order: header.recordId },
    );
    await operate('purchase_order_release', header);
    return { product, order: header.recordId, line: line.recordId };
  };
  type Order = Awaited<ReturnType<typeof purchase>>;
  const document = async (
    order: Order,
    kind: 'initial' | 'correction' | 'supplier_return',
    quantity: string,
    unitCost: string,
    from?: { receipt: string; movement: string },
  ) => {
    const header = await f.create(
      'goods_receipt',
      {
        state: `${ns}:option.goods_receipt_state_draft`,
        kind: `${ns}:option.goods_receipt_kind_${kind}`,
        effective_at: new Date().toISOString(),
        location_id: f.location,
        reason_code: kind.toUpperCase(),
        reason_narrative: 'Supplier return proof',
      },
      {
        order: order.order,
        ...(from ? { supersedes: from.receipt } : {}),
      },
    );
    await f.create(
      'goods_receipt_line',
      {
        line_number: '1',
        item_id: order.product,
        quantity,
        unit_id: 'EA',
        cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
        unit_cost: unitCost,
        currency: 'CAD',
        reversal_of_movement_id: from?.movement ?? null,
      },
      { receipt: header.recordId, order_line: order.line },
    );
    return header;
  };
  const m = (name: string) =>
    q(receiptColumn(binding.movement, `inventory_movement_${name}`));
  const movements = async (source: string) =>
    (
      await f.pool.query<{ id: string; quantity: string; role: string }>(
        `SELECT record_id::text AS id, trim_scale(${m('quantity_delta')})::text AS quantity, ${m('posting_role')} AS role
           FROM ${receiptTable(binding.movement)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${q(binding.movement.legalEntity!.column)}=$3 AND ${m('source_id')}=$4`,
        [...scope, source],
      )
    ).rows;
  const receive = async (order: Order, quantity: string, unitCost: string) => {
    const header = await document(order, 'initial', quantity, unitCost);
    await operate('goods_receipt_post', header);
    const [movement] = await movements(header.recordId);
    return { receipt: header.recordId, movement: movement!.id, unitCost };
  };
  type Received = Awaited<ReturnType<typeof receive>>;
  /** A return's line states what leaves as a minus, as a correction does. */
  const draftReturn = (order: Order, from: Received, quantity: string) =>
    document(order, 'supplier_return', `-${quantity}`, from.unitCost, from);
  const sendBack = async (order: Order, from: Received, quantity: string) => {
    const header = await draftReturn(order, from, quantity);
    await onPoolOfOne('sending goods back', () =>
      operate('goods_receipt_return', header, 'manager'),
    );
    return header.recordId;
  };
  const bill = async (order: Order, total: string) => {
    const draft = await f.create(
      'vendor_bill',
      {
        state: `${ns}:option.vendor_bill_state_draft`,
        bill_date: new Date().toISOString(),
        supplier_total: total,
        supplier_invoice_number: null,
      },
      { order: order.order },
    );
    return (await operate('vendor_bill_post', draft)).readBack!;
  };
  /** What a list, report or assistant total over receipt lines adds up. */
  const linesTotal = async (order: Order) =>
    (
      await f.pool.query<{ quantity: string }>(
        `SELECT trim_scale(sum(${q(receiptColumn(binding.line, 'goods_receipt_line_quantity'))}))::text AS quantity
           FROM ${receiptTable(binding.line)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${q(binding.line.legalEntity!.column)}=$3 AND archived_at IS NULL
            AND ${q(receiptRelation(binding, binding.line, 'goods_receipt_line_order_line'))}=$4`,
        [...scope, order.line],
      )
    ).rows[0]!.quantity;
  const received = async (order: Order) =>
    (
      await f.pool.query<{ quantity: string }>(
        `SELECT trim_scale(${q(receiptColumn(binding.received, 'purchase_order_received_received_quantity'))})::text AS quantity
           FROM ${receiptTable(binding.received)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${q(binding.received.legalEntity!.column)}=$3 AND archived_at IS NULL
            AND ${q(receiptRelation(binding, binding.received, 'purchase_order_received_order_line'))}=$4`,
        [...scope, order.line],
      )
    ).rows.map((row) => row.quantity);
  const value = async (product: string) => {
    const read = await f.app.runtime.entry.run({ headers: {} }, (view) => {
      const query = registeredSemanticQueryFromPinnedView(
        view,
        `${ns}:query.inventory_value_get`,
      )!;
      return f.app.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: product,
          includeArchived: false,
          [query.legalEntityScope!.operand.parameterId]: f.scope,
        },
      });
    });
    const values = read.records[0]!.values;
    return ['on_hand', 'inventory_value'].map(
      (name) => values[`${ns}:metric.${name}`],
    );
  };
  /** BATCH-254: what a bill's page takes off "left to bill" for a receipt. */
  const wentBack = async (receipt: string, unit = 'EA') => {
    const [line] = (
      await f.pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${receiptTable(binding.line)}
          WHERE ${q(receiptRelation(binding, binding.line, 'goods_receipt_line_receipt'))}=$1`,
        [receipt],
      )
    ).rows;
    return f.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        goodsSentBack(
          f.app.runtime.queryGateway,
          view,
          f.scope,
          { entityId: `${ns}:entity.goods_receipt_line`, recordId: line!.id },
          unit,
        ),
    );
  };
  const take = async (product: string, quantity: string) => {
    const taken = randomUUID();
    const out = await f.create(
      'inventory_transaction',
      {
        actor_id: 'supplier-return-test',
        effective_at: new Date().toISOString(),
        reason_code: 'USED',
        reason_narrative: 'Taken from stock',
        recorded_at: new Date().toISOString(),
        source_id: taken,
        source_type: 'inventoryTransaction',
        state: `${ns}:option.inventory_transaction_state_draft`,
        type: `${ns}:option.inventory_transaction_type_adjustment`,
      },
      {},
      true,
      taken,
    );
    await f.create(
      'inventory_transaction_line',
      {
        from_location_id: f.location,
        to_location_id: null,
        item_id: product,
        line_number: '1',
        quantity: `-${quantity}`,
        unit_id: 'EA',
      },
      { transaction: out.recordId },
    );
    await operate('inventory_transaction_post', out);
  };
  /** A page of the application as the manager, read or submitted. */
  const page = async (target: string, form?: Record<string, string>) => {
    const response = await fetch(target, {
      headers: {
        cookie: 'northstar-demo-actor=manager',
        'content-type': 'application/x-www-form-urlencoded',
      },
      redirect: 'manual',
      ...(form
        ? { method: 'POST', body: new URLSearchParams(form).toString() }
        : {}),
    });
    return { status: response.status, html: await response.text() };
  };
  const pageOf = (
    surface: string,
    query: string,
    parameters: Record<string, string>,
  ) => {
    const target = new URL(f.app.baseUrl);
    target.searchParams.set('surface', `${ns}:surface.${surface}`);
    target.searchParams.set(
      `${ns}:parameter.${query}_legal_entity_scope`,
      f.scope,
    );
    for (const [name, value] of Object.entries(parameters))
      target.searchParams.set(name, value);
    return target.href;
  };
  const hidden = (html: string, name: string) => {
    const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(
      html,
    )?.[1];
    assert.ok(value, `no ${name} in ${html.slice(-3000)}`);
    return value;
  };
  /** The person's own way: select the receipt, type a quantity, review. */
  const returnForm = async (order: Order, from: Received, typed: string) => {
    const receipts = `${ns}:dataset.purchasing_receipts`;
    const target = pageOf(
      'purchase_order_detail',
      'commercial_purchase_order_get',
      {
        record: order.order,
        dataset: receipts,
        selected: from.receipt,
        [`select:${receipts}`]: from.receipt,
      },
    );
    const action = `${ns}:action.return_to_supplier`;
    const started = await page(target, { compositionAction: action });
    const token = hidden(started.html, 'taskToken');
    const quantity = /name="([^"]*return_to_supplier_quantity[^"]*)"/u.exec(
      started.html,
    )?.[1];
    assert.ok(quantity, 'the form asks for no quantity');
    const common = { taskToken: token, compositionAction: action };
    const review = await page(target, {
      ...common,
      taskStage: 'prepare',
      [quantity]: typed,
      [`${ns}:input.return_to_supplier_reason`]: 'Wrong colour',
    });
    return {
      review: review.html,
      confirm: async () =>
        (
          await page(target, {
            ...common,
            taskStage: 'confirm',
            preparedId: hidden(review.html, 'preparedId'),
          })
        ).html,
    };
  };
  const context = await new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId: f.app.runtime.identity.tenantId,
    environmentId: f.app.runtime.identity.environmentId,
    principalId: f.app.runtime.identity.principalId,
  })).enter({ headers: {} });
  const asRole = (user: string) =>
    new pg.Pool({ ...f.pool.options, user, max: 2 });
  return {
    target,
    context,
    asRole,
    item,
    operate,
    purchase,
    document,
    movements,
    receive,
    draftReturn,
    sendBack,
    bill,
    received,
    linesTotal,
    value,
    take,
    wentBack,
    page,
    pageOf,
    returnForm,
  };
}

test(
  'SUPPLIER-RETURN-1: received goods go back to the supplier before they are billed',
  { timeout: 600_000 },
  async (t) => {
    await withOrderEntryFixture(async (f) => {
      const w = await world(f);
      const invoke = (
        operation: string,
        header: { recordId: string; revision: number },
        actor: Actor,
      ) =>
        f.invoke(
          operation,
          { recordId: header.recordId, expectedRevision: header.revision },
          randomUUID(),
          actor,
        );

      await t.test('receive 10, return 3, bill 7', async () => {
        const order = await w.purchase(await w.item(), '10');
        const from = await w.receive(order, '10', '4');
        assert.equal(await w.wentBack(from.receipt), '0');
        const returned = await w.sendBack(order, from, '3');
        assert.equal(
          await w.wentBack(from.receipt),
          '3',
          'the goods that went back were not found from their receipt line',
        );
        assert.equal(await w.wentBack(from.receipt, 'BOX'), null);
        assert.deepEqual(
          (await w.movements(returned)).map((row) => [row.quantity, row.role]),
          [['-3', `${ns}:option.inventory_posting_role_supplier_return`]],
        );
        assert.deepEqual(await w.received(order), ['7']);
        assert.deepEqual(await w.value(order.product), ['7', 'CAD 28.00']);
        const billed = await w.bill(order, '28');
        assert.equal(
          Number(billed.values[`${ns}:field.vendor_bill_subtotal`]),
          28,
          'the bill charged for goods that went back',
        );
        await assert.rejects(
          w.bill(order, '28'),
          refused('PAYABLES_NOTHING_TO_BILL'),
        );
        // Seven are left and all seven are billed: an eighth has nowhere to come from.
        await assert.rejects(
          w.sendBack(order, from, '1'),
          refused(
            'SUPPLIER_RETURN_ALREADY_BILLED',
            /already billed these goods/u,
          ),
          'billed goods were sent back',
        );
        await assert.rejects(
          w.sendBack(order, from, '8'),
          refused('RECEIPT_QUANTITY_OUT_OF_BOUNDS'),
        );
        assert.deepEqual(await w.received(order), ['7']);
      });

      await t.test(
        'a return leaves at the cost of its own receipt line',
        async () => {
          const product = await w.item();
          const cheap = await w.purchase(product, '10');
          const dear = await w.purchase(product, '10');
          await w.receive(cheap, '10', '4');
          const from = await w.receive(dear, '10', '8');
          assert.deepEqual(await w.value(product), ['20', 'CAD 120.00']);
          await w.sendBack(dear, from, '3');
          // 3 at 8.00 left, not 3 at the 6.00 average.
          assert.deepEqual(
            await w.value(product),
            ['17', 'CAD 96.00'],
            'the return did not leave at its receipt line cost',
          );
          await assert.rejects(
            w.sendBack(dear, { ...from, unitCost: '5' }, '1'),
            refused('SUPPLIER_RETURN_INVALID', /cost their receipt line/u),
            'a return stated a cost of its own',
          );
        },
      );

      await t.test(
        'never more than the receipt line holds or is on hand',
        async () => {
          const product = await w.item();
          const order = await w.purchase(product, '10');
          const first = await w.receive(order, '4', '4');
          await w.receive(order, '6', '4');
          await assert.rejects(
            w.sendBack(order, first, '5'),
            refused(
              'SUPPLIER_RETURN_INVALID',
              /More is being sent back than this receipt line still holds/u,
            ),
            'one receipt line gave back more than it brought in',
          );
          await w.take(product, '8');
          await assert.rejects(
            w.sendBack(order, first, '3'),
            (error: unknown) =>
              error instanceof InventoryPostingError &&
              /NEGATIVE/u.test(error.code),
            'goods that are no longer in stock were sent back',
          );
          await w.sendBack(order, first, '2');
          assert.deepEqual(await w.received(order), ['8']);
        },
      );

      await t.test(
        'a return is a minus wherever receipt lines are listed or added up',
        async () => {
          const order = await w.purchase(await w.item(), '10');
          const from = await w.receive(order, '10', '4');
          const form = await w.returnForm(order, from, '3');
          assert.doesNotMatch(form.review, /data-task-review-notice/u);
          // The person reads the quantity they typed, not a minus.
          assert.match(
            form.review,
            /data-column-label="Quantity to send back"[^>]*>3</u,
          );
          const done = await form.confirm();
          assert.equal(
            await w.linesTotal(order),
            '7',
            'a return was added up as goods in',
          );
          assert.match(
            done,
            /Return to supplier: done/u,
            'the reviewed return was not posted',
          );
          assert.deepEqual(await w.received(order), ['7']);
          // Written as goods in by any other way, it does not post.
          const wrong = await w.document(
            order,
            'supplier_return',
            '1',
            '4',
            from,
          );
          await assert.rejects(
            invoke('goods_receipt_return', wrong, 'manager'),
            refused('SUPPLIER_RETURN_INVALID', /quantity as a minus/u),
          );
        },
      );

      await t.test(
        'a return that leaves the value unstated says so first, with both figures',
        async () => {
          const product = await w.item();
          const cheap = await w.purchase(product, '10');
          const dear = await w.purchase(product, '10');
          await w.receive(cheap, '10', '4');
          const from = await w.receive(dear, '10', '8');
          await w.take(product, '12');
          assert.deepEqual(await w.value(product), ['8', 'CAD 48.00']);
          // Five leave 8.00 on three units: nothing to say.
          const fine = await w.returnForm(dear, from, '5');
          assert.doesNotMatch(fine.review, /data-task-review-notice/u);
          const form = await w.returnForm(dear, from, '8');
          const said =
            /data-task-review-notice><p>([^<]*)</u.exec(form.review)?.[1] ?? '';
          assert.match(
            said,
            /Returned notebook: these goods leave at CAD 64\.00, .* valued at CAD 48\.00\. .*Unstated/u,
            'the return hid that the value will be unstated',
          );
          // The same words on the page of a return drafted by hand.
          const draft = await w.draftReturn(dear, from, '8');
          const target = w.pageOf('goods_receipt_detail', 'goods_receipt_get', {
            record: draft.recordId,
          });
          const command = await w.page(target, {
            operationId: `${ns}:operation.goods_receipt_return`,
            recordId: draft.recordId,
            expectedRevision: String(draft.revision),
          });
          assert.match(
            command.html,
            /leave at CAD 64\.00, .* valued at CAD 48\.00/u,
            'the drafted return hid that the value will be unstated',
          );
          // Told, not refused: the frozen cost stands.
          const done = await form.confirm();
          assert.match(
            done,
            /Return to supplier: done/u,
            'the reviewed return was not posted',
          );
          assert.deepEqual(await w.value(product), ['0', null]);
        },
      );

      await t.test('only a named grant sends goods back', async () => {
        const order = await w.purchase(await w.item(), '10');
        const from = await w.receive(order, '10', '4');
        const draft = await w.draftReturn(order, from, '2');
        await assert.rejects(
          invoke('goods_receipt_return', draft, 'buyer'),
          (error: unknown) =>
            error instanceof Error &&
            error.name === 'SemanticOperationPolicyDeniedError',
          'a role with every ordinary permission sent goods back',
        );
        await assert.rejects(
          invoke('goods_receipt_post', draft, 'buyer'),
          refused('SUPPLIER_RETURN_INVALID', /only by Return to supplier/u),
          'the right to receive sent goods back',
        );
        const correction = await w.document(
          order,
          'correction',
          '-2',
          '4',
          from,
        );
        await assert.rejects(
          invoke('goods_receipt_return', correction, 'manager'),
          refused('SUPPLIER_RETURN_INVALID', /only a supplier return/u),
        );
        assert.deepEqual(await w.received(order), ['10']);
      });

      await t.test(
        'a retry posts once and two returns cannot share the same units',
        async () => {
          const order = await w.purchase(await w.item(), '10');
          const from = await w.receive(order, '10', '4');
          const draft = await w.draftReturn(order, from, '4');
          const key = randomUUID();
          const input: ImmutableJsonValue = {
            recordId: draft.recordId,
            expectedRevision: draft.revision,
          };
          const posted = await f.invoke(
            'goods_receipt_return',
            input,
            key,
            'manager',
          );
          const again = await f.invoke(
            'goods_receipt_return',
            input,
            key,
            'manager',
          );
          assert.deepEqual(again.trust, posted.trust);
          await f.invoke(
            'goods_receipt_return',
            input,
            randomUUID(),
            'manager',
          );
          assert.equal((await w.movements(draft.recordId)).length, 1);
          assert.deepEqual(await w.received(order), ['6']);
          const [one, two] = [
            await w.draftReturn(order, from, '5'),
            await w.draftReturn(order, from, '5'),
          ];
          const raced = await Promise.allSettled(
            [one, two].map((header) =>
              invoke('goods_receipt_return', header, 'manager'),
            ),
          );
          assert.deepEqual(raced.map((r) => r.status).sort(), [
            'fulfilled',
            'rejected',
          ]);
          assert.deepEqual(await w.received(order), ['1']);
        },
      );

      await t.test(
        'a bill and a return cannot take the same goods',
        async () => {
          const order = await w.purchase(await w.item(), '10');
          const from = await w.receive(order, '10', '4');
          const draft = await w.draftReturn(order, from, '3');
          const [billed, returned] = await Promise.allSettled([
            w.bill(order, '40'),
            invoke('goods_receipt_return', draft, 'manager'),
          ]);
          assert.notEqual(
            billed.status,
            returned.status,
            'a bill and a return both took the same goods',
          );
          assert.deepEqual(await w.received(order), [
            billed.status === 'fulfilled' ? '10' : '7',
          ]);
          // Whoever won, once the rest is billed nothing more goes back.
          if (billed.status === 'rejected') await w.bill(order, '28');
          await assert.rejects(
            w.sendBack(order, from, '1'),
            refused('SUPPLIER_RETURN_ALREADY_BILLED'),
            'a bill and a return both took the same goods',
          );
        },
      );

      await t.test(
        'the received figure rebuilds and reconciles with returns in it',
        async () => {
          const pools = [
            w.asRole('north_star_module_materializer'),
            w.asRole('north_star_module_runtime'),
            w.asRole('north_star_runtime'),
          ] as const;
          try {
            const order = await w.purchase(await w.item(), '10');
            const from = await w.receive(order, '10', '4');
            await w.sendBack(order, from, '3');
            await new PostgresModuleStorageMaterializer(
              pools[0],
              pools[1],
            ).rebuildReceivedQuantities(w.context);
            assert.deepEqual(
              await w.received(order),
              ['7'],
              'the rebuild differs from the live received quantity',
            );
            const report = await new PostgresInventoryReconciliationService(
              pools[2],
              {
                storageTarget: w.target,
                aggregateQueryId: `${ns}:query.inventory_movement_on_hand`,
                aggregateParameterIds: {
                  atTime: `${ns}:parameter.on_hand_at_time`,
                  recordedAtHorizon: `${ns}:parameter.on_hand_recorded_at_horizon`,
                  itemId: `${ns}:parameter.on_hand_item_id`,
                  locationId: `${ns}:parameter.on_hand_location_id`,
                  legalEntityId: `${ns}:parameter.on_hand_legal_entity_id`,
                },
              },
            ).reconcile(w.context, {
              legalEntityIds: [f.scope],
              scopeId: 'supplier-return',
            });
            // Arms with nothing to look at say so; nothing else may be reported.
            assert.deepEqual(
              report.findings.filter(
                (finding) => finding.code !== 'SCOPE_OBSERVED_NO_SUBJECTS',
              ),
              [],
            );
          } finally {
            for (const pool of pools) await pool.end();
          }
        },
      );
    });
  },
);

test(
  'SUPPLIER-RETURN-1: a company that keeps stock in the books refuses a return in plain words',
  { timeout: 600_000 },
  async () => {
    await withStockDocuments(
      false,
      async (w) => {
        await actualReceiptBooks(w.pool, w.scope);
        const books = stockReceipts(w, await w.master('party'));
        const received = await books.receive(
          [{ quantity: '5', unitCost: '4' }],
          COMPANY,
        );
        const facts = async () =>
          (
            await w.pool.query<{ movement_id: string }>(
              'SELECT movement_id FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
              [w.scope.t, w.scope.e, COMPANY],
            )
          ).rows;
        const before = await facts();
        const [source] = (
          await w.pool.query<{ movement_id: string }>(
            'SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
            [received.receipt],
          )
        ).rows;
        const draft = await books.supplierReturn(
          received,
          [
            {
              orderLine: 0,
              movement: source!.movement_id,
              quantity: '2',
              unitCost: '4',
            },
          ],
          COMPANY,
        );
        await assert.rejects(
          w.world.invoke('goods_receipt_return', draft),
          refused(
            'INVENTORY_STOCK_ACCOUNTING_REFUSED',
            /keeps its stock in the books/u,
          ),
        );
        assert.deepEqual(await facts(), before);
      },
      false,
      'enrol',
    );
  },
);
