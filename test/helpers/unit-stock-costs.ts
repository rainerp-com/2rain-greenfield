/**
 * Costed stock work through the runtime's own gateways, shared by the unit
 * stock suites: an item received at two costs, taken out and put back on the
 * fixture's costed documents (`costedUnitStock`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, type AgentWorld } from '../agent/agent-world.js';
import { seedInventoryValuation } from './inventory-valuation-fixture.js';
import type { costedUnitStock } from './unit-stock-fixture.js';

const field = (name: string) => `${NS}:field.${name}`;

export function costedStockWork({
  world,
  admin,
  supplier,
  take,
  back,
}: {
  readonly world: AgentWorld;
  readonly admin: pg.Pool;
  readonly supplier: string;
} & Pick<ReturnType<typeof costedUnitStock>, 'take' | 'back'>) {
  const newItem = async () => {
    const recordId = randomUUID();
    await world.invoke('item_create', {
      recordId,
      values: {
        [field('item_sku')]: `U-${recordId.slice(0, 8)}`,
        [field('item_name')]: 'Costed part',
        [field('item_description')]: null,
        [field('item_base_unit')]: 'EA',
        [field('item_price_cad')]: '25',
      },
      relations: {},
    });
    return recordId;
  };
  /** Ten at 5 and ten at 15: 10.00 each (no bill, so no landed charges). */
  const receive = (item: string, at: string) =>
    seedInventoryValuation({
      item,
      location: at,
      customer: supplier,
      scope: COMPANY,
      invoke: world.invoke,
      create: (local, values, relations) =>
        world.create(local, values, relations),
    });

  /** Review one stock document, as its Task page does; the answer confirms it. */
  async function reviewed(operationId: string, record: string) {
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const { review, grant } = await world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        record,
        COMPANY,
      ),
    );
    return async () => {
      const posted = await world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            confirmationGrant: grant,
            idempotencyKey: randomUUID(),
          },
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      assert.equal(posted.outcome, 'succeeded');
    };
  }
  async function post(operationId: string, record: string) {
    await (
      await reviewed(operationId, record)
    )();
    const { rows } = await admin.query<{ cost: string }>(
      `SELECT concat_ws(' ',m.effect,trim_scale(m.quantity_delta),m.disposition,c.currency,c.minor_delta) AS cost
         FROM platform.inventory_movement_facts m
         LEFT JOIN platform.inventory_cost_components c USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.source_record_id=$1`,
      [record],
    );
    assert.equal(rows.length, 1);
    return rows[0]!.cost;
  }
  const header = (name: string, effective: string) => ({
    [field(`${name}_kind`)]: `${NS}:option.${name}_kind_manual`,
    [field(`${name}_currency`)]: 'CAD',
    // The company's day: in its evening the UTC day is already tomorrow.
    [field(`${name}_date`)]: new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Edmonton',
    }).format(new Date()),
    [effective]: new Date().toISOString(),
  });
  async function takeOut(item: string, at: string, quantity: string) {
    const [recordId, line] = [randomUUID(), randomUUID()];
    const { roles, lines } = take.block;
    await world.invoke(`${take.name}_create`, {
      recordId,
      legalEntityId: COMPANY,
      relations: {},
      values: header(take.name, roles.effectiveAt),
    });
    await world.invoke(`${take.name}_line_create`, {
      recordId: line,
      legalEntityId: COMPANY,
      values: {
        [field(`${take.name}_line_number`)]: '1',
        [field(`${take.name}_line_side`)]:
          `${NS}:option.${take.name}_line_side_debit`,
        [roles.quantity]: quantity,
        [roles.unit]: 'EA',
      },
      relations: {
        [lines.relation]: recordId,
        [roles.item]: item,
        [roles.location]: at,
        [roles.costObject]: recordId,
      },
    });
    await world.invoke(`${take.name}_ready`, { recordId, expectedRevision: 1 });
    return {
      recordId,
      cost: await post(take.operation.operationId, recordId),
    };
  }
  async function putBack(taken: { recordId: string }) {
    const recordId = randomUUID();
    await world.invoke(`${back.name}_create`, {
      recordId,
      legalEntityId: COMPANY,
      relations: { [back.block.roles.originalIssue]: taken.recordId },
      values: header(back.name, back.block.roles.effectiveAt),
    });
    await world.invoke(`${back.name}_ready`, { recordId, expectedRevision: 1 });
    return post(back.operation.operationId, recordId);
  }

  return { newItem, receive, reviewed, takeOut, putBack };
}
