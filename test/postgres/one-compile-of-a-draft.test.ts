// postgres-suite: postgres-853 (estimate 150 s)
/**
 * BUTTON-ACTS-2: a money document brings its buttons "Mark as sent" and "Not
 * sent after all" with it, written into the change while it is drafted. They are
 * worked out before the one compile of the design: a draft that brings buttons
 * waits no longer than one that brings none.
 */
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const N = 'northstar.app:';

test('a draft that brings buttons is compiled once', async () => {
  await withEphemeralPostgres(
    'one-compile',
    async ({ connection: c, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'one-compile',
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      let compiles = 0;
      const opened = await openCustomizeService({
        ...options,
        sandboxLaunch: (path, execArgv, env) => {
          compiles += 1;
          return fork(path, [], {
            env,
            execArgv: [...execArgv],
            serialization: 'advanced',
            stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
          });
        },
      });
      try {
        compiles = 0;
        const drafted = await opened.service.draft(
          {
            kind: 'changeSet',
            patches: openDocument(
              `${N}entity.custom_kiln_bill`,
              'Kiln bill',
              `${N}entity.party`,
              'KB',
            ),
          } as unknown as CustomizationPatch,
          'visualBuilder',
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        assert.equal(compiles, 1, 'the design was compiled again');
        // And the buttons are in what was recorded.
        const { rows } = await pool.query<{ payload: string }>(
          `SELECT convert_from(payload,'UTF8') AS payload FROM platform.customization_patches WHERE patch_id=$1`,
          [drafted.patchId],
        );
        const { patches } = JSON.parse(rows[0]!.payload) as {
          patches: { buttons?: { target: { action: string } }[] }[];
        };
        assert.deepEqual(
          patches
            .flatMap(({ buttons }) => buttons ?? [])
            .map(({ target }) => target.action)
            .sort(),
          ['markSent', 'takeBackSent'],
        );
      } finally {
        await opened.close();
        await app.close();
      }
    },
  );
});
