import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';

const ns = 'northstar.app:';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

// Prepare stock and issue from the same request that supplies the invoice.
// Keep an independent, stored snapshot across billing, payment and retries.
export async function fulfillRequest(
  world: AgentWorld,
  pool: Pool,
  scope: string[],
  source: string,
  recordId: string,
  requestLine: string,
  product: string,
  location: string,
) {
  const { runtime } = world;
  const stock = deriveLineStockIds(ns + 'entity.' + source + '_lines');
  const post = async (operationId: string, id: string, check = false) => {
    const reviewed = await runtime.entry.run(manager, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        id,
        COMPANY,
      ),
    );
    if (check)
      assert.deepEqual(
        reviewed.review.rows.map((row) => row.slice(0, 5)),
        [[product, location, '6', 'EA', recordId]],
        'review must identify the original request, product, location, quantity and unit',
      );
    const result = await runtime.entry.run(manager, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  const opening = randomUUID();
  const effective = new Date().toISOString();
  await world.create(
    'inventory_transaction',
    {
      actor_id: 'fixture',
      effective_at: effective,
      recorded_at: effective,
      reason_code: 'SETUP',
      reason_narrative: 'Opening balance',
      source_id: opening,
      source_type: 'inventoryTransaction',
      state: ns + 'option.inventory_transaction_state_draft',
      type: ns + 'option.inventory_transaction_type_adjustment',
    },
    {},
    opening,
  );
  await world.create(
    'inventory_transaction_line',
    {
      item_id: product,
      to_location_id: location,
      line_number: '1',
      quantity: '10',
      unit_id: 'EA',
    },
    { transaction: opening },
  );
  const op = ns + 'operation.inventory_transaction_post';
  if (
    await runtime.entry.run(manager, async (view) =>
      requiresIssueReview(view, op),
    )
  )
    await post(op, opening);
  else {
    const result = await world.invoke('inventory_transaction_post', {
      recordId: opening,
      expectedRevision: 1,
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  }
  const table = (entity: string) =>
    'north_star_module.' + physicalNameFor('table', entity);
  const state = async (name: string, quantity: string) => {
    const field = (column: string) =>
      physicalNameFor('column', ns + 'field.' + name + '_' + column);
    return (
      await pool.query(
        `SELECT record_id AS id, ${field('item_id')} AS product, ${field('location_id')} AS location, trim_scale(${field(quantity)})::text AS quantity
  FROM ${table(ns + 'entity.' + name)}
  WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
  ORDER BY ${field(quantity)},record_id`,
        scope,
      )
    ).rows;
  };
  const relation = (suffix: string) =>
    physicalNameFor(
      'column',
      stock.slipLineEntityId.replace(':entity.', ':relation.') +
        '_' +
        suffix +
        '/target-record-id',
    );
  const readStock = async () => ({
    lines: (
      await pool.query(
        `SELECT record_id AS id, ${relation('parent')} AS slip, ${relation('outgoing_requests_line')} AS origin FROM ${table(stock.slipLineEntityId)}
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 ORDER BY record_id`,
        scope,
      )
    ).rows,
    balances: await state('posted_stock_balance', 'posted_quantity'),
    movements: await state('inventory_movement', 'quantity_delta'),
    slips: (
      await pool.query(
        `SELECT record_id AS id,revision::int FROM ${table(stock.slipEntityId)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 ORDER BY record_id`,
        scope,
      )
    ).rows,
  });
  const expected = (quantity: string) => ({ product, location, quantity });
  const values = (rows: Record<string, unknown>[]) =>
    rows.map(({ product, location, quantity }) => ({
      product,
      location,
      quantity,
    }));
  const before = await readStock();
  assert.deepEqual(values(before.balances), [expected('10')]);
  assert.deepEqual(values(before.movements), [expected('10')]);
  assert.deepEqual(before.slips, []);
  const take = stock.takeOperationId.slice((ns + 'operation.').length);
  const draft = await world.invoke(take, { recordId });
  assert.equal(draft.outcome, 'succeeded', JSON.stringify(draft));
  const pending = await readStock();
  assert.deepEqual(pending.balances, before.balances);
  assert.deepEqual(pending.movements, before.movements);
  assert.equal(pending.slips.length, 1);
  const slip = pending.slips[0].id;
  assert.equal(pending.lines.length, 1);
  assert.equal(pending.lines[0].slip, slip);
  assert.equal(pending.lines[0].origin, requestLine);
  await post(stock.issueOperationId, slip, true);
  const issued = await readStock();
  assert.deepEqual(issued.lines, pending.lines);
  assert.deepEqual(values(issued.balances), [expected('4')]);
  assert.deepEqual(values(issued.movements), [expected('-6'), expected('10')]);
  assert.equal(issued.movements[1].id, before.movements[0].id);
  assert.deepEqual(
    issued.slips.map((s) => s.id),
    [slip],
  );
  const unchanged = async () =>
    assert.deepEqual(
      await readStock(),
      issued,
      'the posted quantities or their original records changed',
    );
  await assert.rejects(world.invoke(take, { recordId }), {
    code: 'LINE_STOCK_DRAFT_REFUSED',
    message: 'Nothing on this record is left to take from stock.',
  });
  await unchanged();
  return unchanged;
}
