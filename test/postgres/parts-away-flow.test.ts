// postgres-suite: postgres-992 (estimate 200 s)
/**
 * PARTS-1, TRIAL: a workflow that stood before a part was put away. It makes a
 * slip of the stock engine and a record of a type that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withShop } from '../helpers/file-import-world.js';
import {
  kiteDesign,
  kiteRelease,
  maker,
  N,
  OPENING,
  optionOf,
  SLIP,
  slip,
  STAND,
  stand,
  turnAll,
} from '../helpers/parts-away-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';

test('a workflow of before meets the wall, and is filled in for', async (t) => {
  const design = kiteDesign();
  const release = kiteRelease(design);
  await withShop(async (w) => {
    const { app, pool } = w.f;
    const { host, port, user, database } = pool.options;
    const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
    const installed = {
      compiledApplication: release as never,
      databaseUrl,
      tenantSlug: 'order-entry',
    };
    const company = w.f.scope;
    const gale = optionOf(design, stand('wind'), 'Gale');
    const rows = (entity: string) => w.live(entity);
    const value = async (entity: string, id: string, field: string) =>
      (await rows(entity)).find((row) => row.record_id === id)?.[
        physicalNameFor('column', field)
      ];
    const count = async (entity: string) => (await rows(entity)).length;
    const change = (
      local: string,
      input: unknown,
      channel: 'AGENT' | 'UI' = 'UI',
    ) =>
      app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          app.runtime.operationGateway
            .invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: `${N}operation.${local}`,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              } as never,
              app.runtime.operationMediation.issueInvocation(view, channel),
            )
            .then(
              (done) => done.outcome,
              (error: Error) => error.message,
            ),
      );
    const desk = await deskOver(
      app.runtime,
      installed,
      { host, port, user, database } as never,
      pool,
      ['nudge', 'kite_stand', 'inventory_transaction'],
      () => ({ authored: design }),
    );
    try {
      const nudged = async (what: string) => {
        const id = randomUUID();
        assert.equal(
          await change('custom_nudge_create', {
            recordId: id,
            legalEntityId: company,
            relations: {},
            values: { [`${N}field.custom_nudge_name`]: what },
          }),
          'succeeded',
        );
        await desk.work();
        const { rows: said } = await pool.query(
          `SELECT status, reason, (SELECT string_agg(convert_from(j.canonical_bytes,'UTF8'),' | ' ORDER BY j.recorded_at) FROM platform.workflow_journal j WHERE j.run_id=r.run_id) AS told
             FROM platform.workflow_runs r ORDER BY created_at DESC LIMIT 1`,
        );
        console.error(`${what}: ${JSON.stringify(said).slice(-900)}`);
        return id;
      };
      await t.test('while the parts are there', async () => {
        await desk.automate(maker(design, company));
        const id = await nudged('slip opening Counted');
        assert.equal(await value(SLIP, id, slip('reason_narrative')), 'Counted');
        assert.equal(await value(SLIP, id, slip('type')), OPENING);
        const second = await nudged('stand Gale');
        assert.equal(await value(STAND, second, stand('wind')), gale);
      });
      await desk.publish(turnAll(false));
      await t.test('what it leaves out is filled in, what it still sends is refused', async () => {
        const quiet = await nudged('slip adjustment -');
        assert.equal(
          await value(SLIP, quiet, slip('reason_narrative')),
          'No reason asked',
        );
        const calm = await nudged('stand Calm');
        assert.ok(await value(STAND, calm, stand('wind')));
        const before = [await count(SLIP), await count(STAND)];
        await nudged('slip adjustment Broken');
        await nudged('slip opening -');
        await nudged('stand Gale');
        assert.deepEqual([await count(SLIP), await count(STAND)], before);
      });
      await desk.publish(turnAll(true));
      await t.test('and it is all there again', async () => {
        const again = await nudged('slip opening Counted');
        assert.equal(await value(SLIP, again, slip('type')), OPENING);
        const second = await nudged('stand Gale');
        assert.equal(await value(STAND, second, stand('wind')), gale);
      });
    } finally {
      await desk.close();
    }
  }, release as never);
});
