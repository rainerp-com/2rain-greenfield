import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NS, type AgentWorld } from '../agent/agent-world.js';
import { f, purchaseOrder, rel } from '../agent/arrange.js';

/** Supply the configured demand line from a priced first-party receipt. */
export async function receivePricedStock(
  world: AgentWorld,
  product: string,
  location: string,
) {
  const supplier = randomUUID();
  const party = await world.invoke('party_create', {
    recordId: supplier,
    values: {
      [f('party_number')]: 'S-01',
      [f('party_name')]: 'Supplier A',
    },
    relations: {},
  });
  assert.equal(party.outcome, 'succeeded', JSON.stringify(party));
  const role = await world.invoke('party_role_create', {
    recordId: randomUUID(),
    values: {
      [f('party_role_kind')]: `${NS}:option.supplier`,
      [f('party_role_status')]: `${NS}:option.active`,
    },
    relations: { [rel('party_role_party')]: supplier },
  });
  assert.equal(role.outcome, 'succeeded', JSON.stringify(role));

  const quantity = '10';
  const unitCost = '2.5';
  const order = await purchaseOrder(
    world,
    supplier,
    [{ item: product, quantity, price: unitCost }],
    true,
    location,
  );
  const receipt = await world.create(
    'goods_receipt',
    {
      state: `${NS}:option.goods_receipt_state_draft`,
      kind: `${NS}:option.goods_receipt_kind_initial`,
      effective_at: new Date().toISOString(),
      location_id: location,
      reason_code: 'RECEIVE',
      reason_narrative: 'Received in full at the agreed price',
    },
    { order: order.recordId },
  );
  const line = await world.create(
    'goods_receipt_line',
    {
      line_number: '1',
      item_id: product,
      quantity,
      unit_id: 'EA',
      cost_status: `${NS}:option.goods_receipt_line_cost_status_known`,
      unit_cost: unitCost,
      currency: 'CAD',
    },
    { receipt: receipt.recordId, order_line: order.lines[0]! },
  );
  const posted = await world.invoke('goods_receipt_post', {
    recordId: receipt.recordId,
    expectedRevision: receipt.revision,
  });
  assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
  const stored = await world.read('goods_receipt', receipt.recordId);
  assert.equal(
    stored.values[f('goods_receipt_state')],
    `${NS}:option.goods_receipt_state_posted`,
    'the priced goods receipt was not posted',
  );
  return { recordId: receipt.recordId, lineId: line.recordId };
}
