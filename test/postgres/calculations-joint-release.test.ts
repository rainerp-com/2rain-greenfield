// postgres-suite: postgres-103 (estimate 133 s)
/**
 * CALCULATIONS-JOINT-1 round 2 on PostgreSQL: a record type with a quantity
 * in one fixed base unit, whose lines have no quantity of their own, passes
 * release verification and is served. Verification saves such a record only
 * after it has arranged the unit (control
 * joint-verification-arranges-fixed-unit).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as customization from '../../packages/customization/src/index.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { lanesAuthored } from '../helpers/calculations-joint-lanes-fixture.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test(
  'CALCULATIONS-JOINT-1: a type with a fixed-unit quantity and ordinary lines passes release verification',
  { timeout: 900_000 },
  async () => {
    const { authored } = lanesAuthored();
    await withEphemeralPostgres(
      'calculations-joint-release',
      async ({ connection, pool }) => {
        const tenantSlug = 'calculations-joint-release';
        const compiledApplication = rentalApplication(
          authored,
          customization.customPermissionBindings(authored),
        );
        const migrating = await pool.connect();
        try {
          await runMigrations(migrating, await loadMigrations('db/migrations'));
        } finally {
          migrating.release();
        }
        const scope = await ensureScope(pool, tenantSlug, 'production');
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parseCompiledApplication(compiledApplication).application
              .normalizedDefinitionBytes,
            true,
          ),
        );
        const runtime = await startRuntime(
          `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug,
          { compiledApplication },
        );
        await runtime.close();
        const active = await pool.query(
          `SELECT 1 FROM platform.active_release_pointers p
             JOIN platform.tenants tn ON tn.id = p.tenant_id
            WHERE tn.slug = $1`,
          [tenantSlug],
        );
        assert.equal(active.rowCount, 1);
      },
    );
  },
);
