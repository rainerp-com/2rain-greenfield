// postgres-suite: postgres-526 (estimate 195 s)
/**
 * CANCELLED-ASKS-1: what is still to bill. A phase is agreed at 10,000.00.
 * Dropped, the project keeps what was agreed and asks for nothing; taken up
 * again, 10,000.00 is still to bill. (While an issued bill stands, dropping
 * is refused: the bill is voided first.)
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { PROJECT, shares, types } from '../helpers/billed-shares-fixture.js';
import { sharesWorld } from '../helpers/billed-shares-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'CANCELLED-ASKS-1: a dropped record has nothing still to bill, and what was billed stays',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'cancelled-asks-billed',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'cancelled-asks-billed',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          for (const change of [
            types(),
            shares(),
            {
              kind: 'extendLifecycle',
              entity: PROJECT,
              states: [{ label: 'Dropped' }],
              transitions: [
                { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
                { label: 'Take up again', from: 'Dropped', to: 'Open' },
              ],
            },
          ]) {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const live = await opened.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
          }
          const w = await sharesWorld(
            app.runtime,
            pool,
            String(connection.database),
          );
          const p = await w.project('Hall', [['Frame', '10000', '0']]);
          const move = async (action: string) => {
            const done = await w.world.invoke(
              `custom_project_action_${action}`,
              {
                recordId: p.id,
                expectedRevision: (await w.world.read('custom_project', p.id))
                  .revision,
              },
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          const billed = /Billed so far 0 %, CAD 0\.00 of CAD 10,000\.00\./u;
          const asks =
            /At most 100 % more, CAD 10,000\.00, is still to bill\./u;
          const open = await w.page(p.id);
          assert.match(open, billed);
          assert.match(open, asks);
          await move('drop');
          const over = await w.page(p.id);
          assert.match(over, billed, 'what was billed went out of sight');
          assert.doesNotMatch(
            over,
            /still to bill/u,
            'a dropped record still asks to be billed',
          );
          assert.match(
            over,
            /This record is cancelled: no button bills the other CAD 10,000\.00\. Bill by hand what is still owed\./u,
          );
          await move('take_up_again');
          assert.match(await w.page(p.id), asks);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
