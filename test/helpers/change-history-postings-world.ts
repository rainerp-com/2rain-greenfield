/**
 * HISTORY-1: the built-in documents that post stock, and a booked unit that is
 * stock and has stages of its own, each with its changes on its page. Every
 * step goes through the served operations; only the people's names are put in.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

import { displayFieldValue } from '../../apps/web/src/field-value-format.js';
import { changeWords } from '../../apps/web/src/record-changes.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
  type DemoActor,
} from '../agent/agent-world.js';
import { equipmentId } from './booking-rule-fixture.js';
import { PEOPLE } from './change-history-world.js';
import { parse } from './line-stock-fixture.js';
import { unitStockDefinition, unitStockRelease } from './unit-stock-fixture.js';
import { unitStockWorld, type UnitStockWorld } from './unit-stock-world.js';

export const UNIT = equipmentId;
const entity = (local: string) => `${NS}:entity.${local}`;

export interface PostingsWorld {
  readonly world: AgentWorld;
  readonly admin: pg.Pool;
  readonly units: UnitStockWorld;
  /** The cells of every row without the time, and the notes. */
  told(
    entityId: string,
    recordId: string,
  ): Promise<{
    readonly cells: readonly (readonly string[])[];
    readonly notes: readonly string[];
  }>;
  /** One step on a record, as it stands now. */
  step(
    local: string,
    action: string,
    recordId: string,
    actor?: DemoActor,
  ): Promise<void>;
}

export async function withPostingsWorld(
  run: (w: PostingsWorld) => Promise<void>,
) {
  const release = unitStockRelease(
    unitStockDefinition(
      true,
      false,
      false,
      [
        {
          kind: 'declareLifecycle',
          entity: UNIT,
          initial: 'Available',
          states: [
            { label: 'Available', role: 'success' },
            { label: 'In repair', role: 'blocked' },
          ],
          transitions: [
            { label: 'Send to repair', from: 'Available', to: 'In repair' },
            { label: 'Back in service', from: 'In repair', to: 'Available' },
          ],
        },
        ...[
          UNIT,
          ...[
            'goods_receipt',
            'shipment',
            'stock_count',
            'inventory_transaction',
          ].map(entity),
        ].map((shown) => ({
          kind: 'declareChangeHistory',
          entity: shown,
          show: true,
        })),
      ].map(parse),
    ),
  );
  await withAgentWorlds('history-postings', async (worlds) => {
    const world = await worlds.fresh('history', release);
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const as = <T>(
      actor: DemoActor,
      read: Parameters<typeof world.runtime.entry.run<T>>[1],
    ) =>
      world.runtime.entry.run(
        { headers: { cookie: `northstar-demo-actor=${actor}` } },
        read,
      );
    try {
      for (const actor of ['buyer', 'manager'] as const) {
        const [tenant, environment, principal] = await as(actor, (view) =>
          Promise.resolve([
            view.tenantId,
            view.environmentId,
            view.principalId,
          ]),
        );
        await admin.query(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,$5,'attended','active')`,
          [tenant, environment, principal, randomBytes(32), PEOPLE[actor]],
        );
      }
      await run({
        world,
        admin,
        units: await unitStockWorld(world, admin),
        told: (entityId, recordId) =>
          as('manager', async (view) => {
            const found = await world.runtime.recordChanges(
              view,
              COMPANY,
              { entityId, recordId },
              true,
            );
            assert.ok(found && found !== 'withheld', String(found));
            const { rows, notes } = changeWords(
              view as never,
              found,
              displayFieldValue,
            );
            return { cells: rows.map(({ cells }) => cells.slice(1)), notes };
          }),
        step: async (local, action, recordId, actor = 'manager') => {
          const { revision } = await world.read(local, recordId);
          const result = await world.invoke(
            `${local}_${action}`,
            { recordId, expectedRevision: revision },
            { actor },
          );
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        },
      });
    } finally {
      await admin.end();
      await world.close();
    }
  });
}
