// postgres-suite: postgres-588 (estimate 103 s)
/**
 * BATCH-251 (LABOUR-COST-2 review r2, J1): a Task's journal keeps the reviewed
 * record for a restart, and the database's backups keep it longer. The record
 * page's own read carries a labour figure for a person who may see pay, so no
 * labour may reach the journal: not in its opening write (the reviewed
 * record, selections and rows) and not in what a step produced.
 *
 * No Customize kind writes a Task of several steps on a type with pay rates
 * yet, so the figure is put on every record the order entry application
 * reads, and the journal's stored rows are read after a counter sale that its
 * reservation refused (the journal of a finished Task is erased).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const action = `${ns}:action.counter_sale_paid`;
const input = (local: string) => `${ns}:input.${local}`;
/** A figure no other value of the sale can be. */
const FIGURE = '98431.07';

async function post(url: string, form: Record<string, string>) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    redirect: 'manual',
  });
  return response.text();
}
function hidden(html: string, name: string): string {
  const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(
    html,
  )?.[1];
  assert.ok(value, `no ${name}: ${html.slice(-1500)}`);
  return value;
}

test(
  'a Task journal stores no labour figure: not in the reviewed record its opening keeps, not in what a step produced',
  { timeout: 600_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const order = await fixture.create('sales_order', {
        customer_party_id: fixture.customer,
        order_date: new Date().toISOString(),
        requested_date: null,
        currency: 'CAD',
        notes: null,
        ship_to_name: 'Picked up at the counter',
        ship_to_street: '100 Industrial Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
      });
      const line = await fixture.create(
        'sales_order_line',
        {
          item_id: fixture.item,
          unit_id: 'EA',
          line_number: '1',
          // More than is on hand: the reservation refuses, so the journal
          // of the steps before it stays.
          ordered_quantity: '1000000',
          unit_price: '12.5',
        },
        { order: order.recordId },
      );
      const gateway = fixture.app.runtime.queryGateway;
      const invoke = gateway.invoke.bind(gateway);
      let shown = 0;
      gateway.invoke = async (...request) => {
        const result = await invoke(...request);
        return {
          ...result,
          records: result.records.map((record) => {
            if (record.recordId === order.recordId) shown += 1;
            const labourCost: SemanticRecordDto['labourCost'] = {
              status: 'shown',
              entries: 1,
              missing: 0,
              running: 0,
              totals: [{ currency: 'CAD', amount: FIGURE, entries: 1 }],
            };
            return { ...record, labourCost };
          }),
        };
      };
      const page = new URL(fixture.app.baseUrl);
      page.searchParams.set('surface', `${ns}:surface.sales_order_detail`);
      page.searchParams.set(
        `${ns}:parameter.commercial_order_get_legal_entity_scope`,
        fixture.scope,
      );
      page.searchParams.set('record', order.recordId);
      // A selected line, so the opening keeps a selected record too.
      const lines = `${ns}:dataset.fulfillment_lines`;
      page.searchParams.set('dataset', lines);
      page.searchParams.set(`select:${lines}`, line.recordId);
      const task = {
        compositionAction: action,
        taskToken: hidden(
          await post(page.href, { compositionAction: action }),
          'taskToken',
        ),
      };
      const review = await post(page.href, {
        ...task,
        taskStage: 'prepare',
        [input('counter_location')]: fixture.location,
        [input('counter_method')]:
          `${ns}:option.customer_payment_method_cheque`,
        [input('counter_reference')]: 'CHQ-251',
      });
      await post(page.href, {
        ...task,
        taskStage: 'confirm',
        preparedId: hidden(review, 'preparedId'),
      });
      assert.ok(shown > 0, 'the record page read no labour figure');

      const { rows } = await fixture.pool.query<{
        frame: {
          reviewed: {
            record: { recordId: string };
            selected: { recordId: string } | null;
            selections: Record<string, { recordId: string }>;
            rows: Record<string, { recordId: string }>;
          };
        };
        opening: string;
        produced: string[];
      }>(
        `SELECT j.frame, j.frame::text AS opening,
                ARRAY(SELECT s.produced::text FROM platform.task_journal_steps s
                       WHERE s.token_digest = j.token_digest AND s.produced IS NOT NULL
                       ORDER BY s.run) AS produced
           FROM platform.task_journals j WHERE j.record_id = $1`,
        [order.recordId],
      );
      assert.equal(rows.length, 1, 'the refused sale left no journal');
      const [journal] = rows;
      // The opening does hold the record the figure was read on.
      const { reviewed } = journal!.frame;
      assert.equal(reviewed.record.recordId, order.recordId);
      assert.equal(reviewed.selected?.recordId, line.recordId);
      assert.equal(reviewed.selections[lines]?.recordId, line.recordId);
      assert.ok(Object.keys(reviewed.rows).length > 0, 'no row was kept');
      assert.ok(journal!.produced.length > 0, 'no step committed');
      for (const [where, stored] of [
        ['opening write', [journal!.opening]],
        ["steps' results", journal!.produced],
      ] as const)
        for (const text of stored)
          assert.doesNotMatch(
            text,
            /labourCost|98431/u,
            `a labour figure is written down in the Task journal's ${where}`,
          );
    });
  },
);
