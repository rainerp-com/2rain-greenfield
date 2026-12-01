// postgres-suite: postgres-49 (estimate 182 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { STAGED_CHANGE_WRITER_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { AuthenticatedIdentity } from '../../packages/runtime/src/request-context.js';
import { withArchivedCustomizationRuntime } from '../helpers/archived-runtime-process.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  reportsPredecessor,
  readReportsPredecessor,
} from '../helpers/reports-preceding-release.js';
import {
  archivedQuery,
  assertStoredBytes,
} from '../helpers/report-company-reader-suite.js';

test(
  'the preceding reader serves its archived release and refuses the fresh re-baselined approval release',
  { timeout: 900_000 },
  async () => {
    const compiledApplication = readReportsPredecessor(
      'apps/web/release/app.compiled.json',
    );
    const tip = serializeRelease(
      parseCompiledApplication(compiledApplication).application,
    );
    const databaseUrl = ({
      user,
      host,
      port,
      database,
    }: import('pg').PoolConfig) =>
      `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
    await withArchivedCustomizationRuntime(reportsPredecessor, async (run) => {
      await withEphemeralPostgres(
        'archived-report-reader',
        async ({ pool, connection }) => {
          const identity = (await run(
            `
        import {readFile} from 'node:fs/promises';
        import {startComposedApplication} from './apps/api/src/composition-root.ts';
        const settings=JSON.parse(await readFile(process.argv[2],'utf8'));
        const app=await startComposedApplication({...settings,port:0});
        try { console.log(JSON.stringify({identity:app.runtime.identity,releaseId:app.runtime.activeReleaseId})); }
        finally { await app.close(); }
      `,
            {
              databaseUrl: databaseUrl(connection),
              tenantSlug: 'archived-report-reader',
              compiledApplication,
            },
          )) as { identity: AuthenticatedIdentity; releaseId: string };
          const read = (await run(archivedQuery, {
            databaseUrl: databaseUrl(connection),
            identity: identity.identity,
          })) as { outcome: string; ids: string[] };
          assert.equal(read.outcome, 'answered');
          assert.ok(read.ids.length > 0);
          await assertStoredBytes(pool, identity.releaseId, tip);
        },
        LINEAGE_INSTALL_VOLUME,
      );

      await withEphemeralPostgres(
        'fresh-report-reader',
        async ({ connection }) => {
          const options = {
            databaseUrl: databaseUrl(connection),
            tenantSlug: 'fresh-report-reader',
          };
          const app = await openComposedApplicationRuntime(options);
          try {
            assert.deepEqual(
              await run(archivedQuery, { ...options, identity: app.identity }),
              {
                outcome: 'refused',
                phase: 'load',
                code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${STAGED_CHANGE_WRITER_OPERATION_READER} and this runtime supports 6`,
              },
            );
          } finally {
            await app.close();
          }
        },
      );
    });
  },
);
