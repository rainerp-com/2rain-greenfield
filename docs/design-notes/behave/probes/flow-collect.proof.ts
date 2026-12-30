/**
 * LIST-FLOW-1: what "collect" leaves out without a word, on PostgreSQL.
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH \
 *     node --import tsx --test docs/design-notes/behave/probes/flow-collect.proof.ts
 * It asserts what the code DOES, not what it should do. The types are those of
 * `test/helpers/billable-fixture.ts`, where the day somebody worked may stay empty.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../../../../test/agent/agent-world.js';
import {
  BILLABLE as b,
  billableTypes,
  collectBillable,
} from '../../../../test/helpers/billable-fixture.js';
import { utcDay as day } from '../../../../test/helpers/one-day.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../../../test/helpers/postgres.js';

const f = b.field;

test('approved work without its day is on no bill, and nobody is told', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'flow-collect-proof',
    async ({ connection }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'flow-collect',
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      const opened = await openCustomizeService(options);
      try {
        for (const change of [...billableTypes(), collectBillable()]) {
          const drafted = await opened.service.draft(change, 'visualBuilder');
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          assert.equal((await opened.service.activate(drafted.patchId)).status, 'activated');
        }
        const world = worldOver(app.runtime, String(connection.database));
        const make = async (local: string, values: Record<string, string>, relations = {}, own = true) => {
          const done = await world.invoke(`custom_${local}_create`, {
            recordId: randomUUID(),
            ...(own && { legalEntityId: COMPANY }),
            values,
            relations,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return done.readBack!.recordId;
        };
        const work = async (name: string, who: string, on?: string) => {
          const recordId = await make(
            'time_entry',
            {
              [f('time_entry_name')]: name,
              [f('time_entry_currency')]: 'CAD',
              [f('time_entry_hours')]: '2',
              [f('time_entry_rate')]: '40',
              ...(on && { [f('time_entry_worked_on')]: on }),
            },
            { [b.timeClient]: who },
          );
          const done = await world.invoke('custom_time_entry_action_approve', { recordId, expectedRevision: 1 });
          assert.equal(done.outcome, 'succeeded', 'approved without its day');
        };
        const collect = async (who: string) => {
          const recordId = await make(
            'invoice',
            {
              [f('invoice_name')]: 'Statement',
              [f('invoice_currency')]: 'CAD',
              [f('invoice_period_from')]: day(-40),
              [f('invoice_period_to')]: day(-2),
            },
            { [b.invoiceClient]: who },
          );
          return world.invoke('custom_invoice_collect_generate', { recordId, expectedRevision: 1 }).then(
            (done) => done.capabilityResult as { drafted: number; notes: string[] },
            (error: Error) => error.message,
          );
        };
        const one = await make('client', { [f('client_name')]: 'One' }, {}, false);
        await work('With its day', one, day(-9));
        await work('Without its day', one);
        const both = await collect(one);
        t.diagnostic(`one with, one without: ${JSON.stringify(both)}`);
        assert.ok(typeof both === 'object');
        assert.equal(both.drafted, 1);
        assert.ok(!JSON.stringify(both.notes ?? []).includes('Without its day'));
        const two = await make('client', { [f('client_name')]: 'Two' }, {}, false);
        await work('Alone without its day', two);
        const alone = await collect(two);
        t.diagnostic(`only one without: ${JSON.stringify(alone)}`);
        assert.equal(typeof alone, 'string');
      } finally {
        await opened.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
