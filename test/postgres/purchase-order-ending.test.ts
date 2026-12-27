// postgres-suite: postgres-commercial-2
import '../helpers/use-orders-design.js';
import { physicalNameFor } from '../../packages/compiler/src/index.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const metric = (record: SemanticRecordDto, key: string) =>
  record.values[`${ns}:metric.${key}`];
const refusedWith = (code: string) => (error: unknown) =>
  (error as { code?: unknown }).code === code;
// A stored quantity reads with its column's scale (`5.000000000000000000`);
// the received and open figures are computed, canonical decimals.
const canonical = (value: unknown) =>
  typeof value === 'string' && value.includes('.')
    ? value.replace(/0+$/u, '').replace(/\.$/u, '')
    : value;

test(
  'PURCHASING-PARITY: a received order is never cancelled; a line’s open remainder closes with a reason, then the order closes',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const query = (
        queryId: string,
        args: Record<string, ImmutableJsonValue>,
      ) =>
        fixture.app.runtime.entry.run({ headers: {} }, (view) => {
          const definition = registeredSemanticQueryFromPinnedView(
            view,
            `${ns}:query.${queryId}`,
          )!;
          return fixture.app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: definition.queryId,
            arguments: {
              ...args,
              [definition.legalEntityScope!.operand.parameterId]: fixture.scope,
            },
          });
        });
      const order = async (orderId: string) => {
        const read = await query('purchase_order_get', {
          recordId: orderId,
          includeArchived: false,
        });
        const record = read.records[0]!;
        return {
          revision: record.revision,
          state: String(
            record.values[
              `${ns}:derived_state_field.machine.purchase_order_lifecycle`
            ],
          ).split('.purchase_order_')[1],
        };
      };
      // Ordered, received and still open, per line, as the order page reads
      // them.
      const progress = async (orderId: string) =>
        (
          await query('commercial_purchase_order_lines', {
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor: null,
              matchMode: 'substring',
              pageSize: 100,
              search: '',
              sort: [],
              relationLabels: [],
              parentScope: {
                relationId: `${ns}:relation.purchase_order_line_order`,
                recordId: orderId,
              },
            },
          })
        ).records.map((record) => [
          canonical(
            record.values[`${ns}:field.purchase_order_line_ordered_quantity`],
          ),
          metric(record, 'received'),
          metric(record, 'open_to_receive'),
        ]);
      const released = async () => {
        const created = await fixture.create('purchase_order', {
          supplier_party_id: fixture.customer,
          order_date: new Date().toISOString(),
          expected_date: null,
          currency: 'CAD',
          notes: null,
        });
        const line = await fixture.create(
          'purchase_order_line',
          {
            line_number: '1',
            item_id: fixture.item,
            ordered_quantity: '5',
            unit_price: null,
          },
          { order: created.recordId },
        );
        const release = await fixture.invoke('purchase_order_release', {
          recordId: created.recordId,
          expectedRevision: created.revision,
        });
        assert.equal(release.outcome, 'succeeded');
        return { orderId: created.recordId, line };
      };
      const lifecycle = async (
        action: 'cancel' | 'close' | 'reopen',
        orderId: string,
      ) =>
        fixture.invoke(`purchase_order_${action}`, {
          recordId: orderId,
          expectedRevision: (await order(orderId)).revision,
        });

      const partly = await released();
      assert.deepEqual(await progress(partly.orderId), [['5', '0', '5']]);
      // Two of five arrive.
      const receipt = await fixture.create(
        'goods_receipt',
        {
          state: `${ns}:option.goods_receipt_state_draft`,
          kind: `${ns}:option.goods_receipt_kind_initial`,
          effective_at: new Date().toISOString(),
          location_id: fixture.location,
          reason_code: 'RECEIVE',
          reason_narrative: 'Partial delivery',
        },
        { order: partly.orderId },
      );
      await fixture.create(
        'goods_receipt_line',
        {
          line_number: '1',
          item_id: fixture.item,
          quantity: '2',
          unit_id: 'EA',
          cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
          unit_cost: null,
          currency: null,
          reversal_of_movement_id: null,
        },
        { receipt: receipt.recordId, order_line: partly.line.recordId },
      );
      const posted = await fixture.invoke('goods_receipt_post', {
        recordId: receipt.recordId,
        expectedRevision: receipt.revision,
      });
      assert.equal(posted.outcome, 'succeeded');
      assert.deepEqual(await progress(partly.orderId), [['5', '2', '3']]);

      // Received goods are never cancelled away, and three are still open.
      await assert.rejects(
        lifecycle('cancel', partly.orderId),
        refusedWith('RECEIPT_QUANTITY_OUT_OF_BOUNDS'),
      );
      await assert.rejects(
        lifecycle('close', partly.orderId),
        refusedWith('RECEIPT_QUANTITY_OUT_OF_BOUNDS'),
      );
      assert.equal((await order(partly.orderId)).state, 'released');

      const closeInput = {
        recordId: partly.line.recordId,
        expectedRevision: partly.line.revision,
        arguments: { reason: 'Supplier discontinued the rest' },
      };
      const requestKey = randomUUID();
      const amended = await fixture.invoke(
        'purchase_order_line_amend',
        closeInput,
        requestKey,
      );
      assert.equal(amended.outcome, 'succeeded');
      assert.deepEqual(
        (
          await fixture.invoke(
            'purchase_order_line_amend',
            closeInput,
            requestKey,
          )
        ).trust,
        amended.trust,
      );
      assert.deepEqual(await progress(partly.orderId), [['2', '2', '0']]);

      assert.equal(
        (await lifecycle('close', partly.orderId)).outcome,
        'succeeded',
      );
      assert.equal((await order(partly.orderId)).state, 'closed');
      // Reopened, it is still an order with receipts: cancel stays refused.
      assert.equal(
        (await lifecycle('reopen', partly.orderId)).outcome,
        'succeeded',
      );
      await assert.rejects(
        lifecycle('cancel', partly.orderId),
        refusedWith('RECEIPT_QUANTITY_OUT_OF_BOUNDS'),
      );

      const untouched = await released();
      await assert.rejects(
        fixture.invoke('purchase_order_line_amend', {
          recordId: untouched.line.recordId,
          expectedRevision: untouched.line.revision,
          arguments: { reason: 'Close remainder', quantity: '4' },
        }),
        refusedWith('INVENTORY_POSTING_INPUT_INVALID'),
      );
      assert.deepEqual(await progress(untouched.orderId), [['5', '0', '5']]);

      // An order with nothing received cancels, through the same route.
      assert.equal(
        (await lifecycle('cancel', untouched.orderId)).outcome,
        'succeeded',
      );
      assert.equal((await order(untouched.orderId)).state, 'cancelled');
      // CANCELLED-ASKS-1: nothing of it is still to arrive.
      assert.deepEqual(
        await progress(untouched.orderId),
        [['5', '0', '0']],
        'a cancelled purchase order still waits for goods',
      );

      // The same of a sales order: 5 to ship, cancelled 0.
      const sale = await fixture.create('sales_order', {
        customer_party_id: fixture.customer,
        order_date: new Date().toISOString(),
        requested_date: null,
        currency: 'CAD',
        notes: null,
        payment_terms: `${ns}:option.sales_order_payment_terms_net_30`,
        ship_to_name: 'Receiving dock',
        ship_to_street: '100 Industrial Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
      });
      await fixture.create(
        'sales_order_line',
        {
          line_number: '1',
          item_id: fixture.item,
          unit_id: 'EA',
          ordered_quantity: '5',
          unit_price: '12.5',
        },
        { order: sale.recordId },
      );
      const toShip = async () =>
        (
          await query('fulfillment_order_lines', {
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor: null,
              matchMode: 'substring',
              pageSize: 100,
              search: '',
              sort: [],
              relationLabels: [],
              parentScope: {
                relationId: `${ns}:relation.sales_order_line_order`,
                recordId: sale.recordId,
              },
            },
          })
        ).records.map((record) => metric(record, 'open_to_ship'));
      assert.deepEqual(await toShip(), ['5']);
      const dropped = await fixture.invoke('sales_order_draft_cancel', {
        recordId: sale.recordId,
        expectedRevision: sale.revision,
      });
      assert.equal(dropped.outcome, 'succeeded');
      assert.deepEqual(
        await toShip(),
        ['0'],
        'a cancelled sales order still has goods to ship',
      );

      // What has arrived re-enters current authority over the receiving
      // projection: withheld, neither received nor open is stated.
      await fixture.measure(
        'deny',
        undefined,
        undefined,
        'purchase_order_received_read',
      );
      assert.deepEqual(await progress(partly.orderId), [['2', null, null]]);
      await fixture.measure(
        'allow',
        undefined,
        undefined,
        'purchase_order_received_read',
      );
      assert.deepEqual(await progress(partly.orderId), [['2', '2', '0']]);
    });
  },
);

test(
  'X30 retirement refuses while either legacy request family has pending rows',
  { timeout: 120_000 },
  async () => {
    const migrations = await loadMigrations('db/migrations');
    const retirementIndex = migrations.findIndex((entry) =>
      entry.name.endsWith('_refuse_pending_legacy_approvals.sql'),
    );
    assert.ok(retirementIndex >= 0);
    const ns = 'northstar.app';
    const approval =
      'north_star_module.' +
      physicalNameFor('table', ns + ':entity.purchase_order_approval');
    const amendment =
      'north_star_module.' +
      physicalNameFor('table', ns + ':entity.purchase_order_amendment');
    const state = physicalNameFor(
      'column',
      ns + ':field.purchase_order_approval_state',
    );
    await withEphemeralPostgres('approval-retirement', async ({ pool }) => {
      const client = await pool.connect();
      try {
        await runMigrations(client, migrations.slice(0, retirementIndex));
        await client.query('CREATE SCHEMA IF NOT EXISTS north_star_module');
        await client.query(
          `CREATE TABLE ${approval} (${state} text, archived_at timestamptz)`,
        );
        await client.query(
          `CREATE TABLE ${amendment} (archived_at timestamptz)`,
        );
        await client.query(`INSERT INTO ${approval} VALUES ($1, NULL)`, [
          ns + ':option.purchase_order_approval_state_pending',
        ]);
        const retire = () =>
          runMigrations(client, migrations.slice(0, retirementIndex + 1));
        await assert.rejects(
          retire,
          { code: '55000', message: /Legacy purchase approvals are pending/u },
          'X30 reset accepted a pending legacy approval',
        );
        await client.query(`UPDATE ${approval} SET ${state} = $1`, [
          ns + ':option.purchase_order_approval_state_rejected',
        ]);
        await client.query(`INSERT INTO ${amendment} VALUES (NULL)`);
        await assert.rejects(
          retire,
          { code: '55000', message: /Legacy purchase amendments are pending/u },
          'X30 reset accepted a pending legacy amendment',
        );
        await client.query(
          `UPDATE ${amendment} SET archived_at = transaction_timestamp()`,
        );
        await retire();
        assert.equal(
          (await client.query(`SELECT count(*)::int AS count FROM ${approval}`))
            .rows[0]?.count,
          1,
        );
        assert.equal(
          (
            await client.query(
              `SELECT count(*)::int AS count FROM ${amendment}`,
            )
          ).rows[0]?.count,
          1,
        );
      } finally {
        client.release();
      }
    });
  },
);
