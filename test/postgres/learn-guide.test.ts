// postgres-suite: postgres-72 (estimate 150 s)
/**
 * LEARN-1 S1 against PostgreSQL: the guide's role filter equals
 * `staff_role_catalog` (C1a), the audience is read from the requester's own
 * live memberships (C2's input, C1c's held version), and `/?guide` serves the
 * guide on the composed app. Record: docs/execution/packets/LEARN-1-S1.md.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  readCompiledApplication,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  guideRoleKeys,
  staffRoleGrants,
} from '../../packages/customization/src/learn-guide.js';
import {
  parseCompiledApplication,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readGuideAudience } from '../../packages/postgres-provider/src/learn-guide-audience.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test(
  'LEARN-1 S1: the guide role filter equals staff_role_catalog, and /?guide serves it',
  { timeout: 420_000 },
  async () => {
    await withEphemeralPostgres('learn-guide', async ({ connection, pool }) => {
      const url = `postgresql://postgres@${connection.host}:${connection.port}/postgres`;
      const compiledApplication = await readCompiledApplication();
      const app = await startComposedApplication({
        compiledApplication,
        databaseUrl: url,
        tenantSlug: 'learn-guide',
        port: 0,
      });
      const runtimePool = new pg.Pool({
        ...connection,
        user: 'north_star_runtime',
      });
      try {
        const { tenantId, environmentId } = app.runtime.identity;
        const release = parseCompiledApplication(
          compiledApplication,
        ).applications.find(
          (entry) => entry.compiled.releaseRoot === app.runtime.releaseRoot,
        )!;
        assert.ok(release, 'the served release is in the checked-in lineage');

        // C1a: same release, same roles, same grants, same version.
        const catalog = await pool.query<{
          version: string;
          role_key: string;
          label: string;
          grants: [string, string][];
        }>(
          'SELECT version::text, role_key, label, grants FROM north_star_internal.staff_role_catalog($1,$2) ORDER BY role_key COLLATE "C"',
          [tenantId, environmentId],
        );
        assert.deepEqual(
          catalog.rows.map((row) => row.role_key),
          guideRoleKeys(release),
        );
        for (const row of catalog.rows) {
          const mirror = staffRoleGrants(release, row.role_key)!;
          assert.deepEqual(mirror.grants, row.grants, row.role_key);
          assert.equal(mirror.label, row.label);
          assert.equal(mirror.version, row.version, row.role_key);
        }

        // The audience: a held staff role version, its grants, and nothing
        // from a revoked membership.
        const mechanic = catalog.rows.find(
          (row) => row.role_key === 'mechanic-driver',
        )!;
        const admin = catalog.rows.find((row) => row.role_key === 'admin')!;
        const principal = randomUUID();
        const hold = async (role: typeof mechanic, revoked: boolean) => {
          await pool.query(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version)
             VALUES ($1,$2,$3,$4,true) ON CONFLICT DO NOTHING`,
            [
              tenantId,
              environmentId,
              role.version,
              `staff-business:${role.role_key}:${role.version}`,
            ],
          );
          for (const [permission, resource] of role.grants)
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
              [tenantId, environmentId, role.version, permission, resource],
            );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,revoked_at)
             VALUES ($1,$2,$3,$4,$5,NULL,${revoked ? 'now()' : 'NULL'})`,
            [tenantId, environmentId, randomUUID(), principal, role.version],
          );
        };
        await hold(mechanic, false);
        await hold(admin, true);
        const actor = await trustedContext({
          tenantId,
          environmentId,
          principalId: principal,
        });
        const audience = await withTrustedRequestTransaction(
          runtimePool,
          actor,
          (client) => readGuideAudience(client, actor),
        );
        assert.deepEqual(audience.heldRoles, [
          { roleKey: 'mechanic-driver', version: mechanic.version },
        ]);
        assert.equal(audience.managesStaff, false);
        assert.ok(
          audience.grantedPermissionIds.has(
            'northstar.app:permission.legal_entity_read',
          ),
        );
        assert.ok(
          !audience.grantedPermissionIds.has(
            'northstar.runtime:permission.staff_company_manage',
          ),
          'a revoked membership grants nothing',
        );

        // The route, as the local demo person: read-only, digest stable.
        const get = async (path: string) => {
          const response = await fetch(new URL(path, app.baseUrl));
          return { status: response.status, html: await response.text() };
        };
        const index = await get('/?guide');
        assert.equal(index.status, 200, index.html);
        assert.match(index.html, /href="\/\?guide=mechanic-driver"/u);
        const first = await get('/?guide=mechanic-driver');
        const second = await get('/?guide=mechanic-driver');
        assert.equal(first.status, 200, first.html);
        assert.match(first.html, /data-guide-changes/u);
        assert.doesNotMatch(first.html, /data-guide-task=/u);
        // Read-only: the guide itself holds no form (the demo switch is outside it).
        assert.doesNotMatch(
          first.html.slice(first.html.indexOf('<main data-role-guide')),
          /<form|<button/u,
        );
        const digest = (html: string) =>
          /data-guide-digest>([0-9a-f]{64})</u.exec(html)?.[1];
        assert.ok(digest(first.html));
        assert.equal(digest(first.html), digest(second.html));
        const unknown = await get('/?guide=nobody');
        assert.equal(unknown.status, 403);

        // Review item 2: who the default local demo person is. Provisioning
        // withholds template publish/assign/disclose and the purchase-order
        // approve family from it (composed-application-runtime.ts); none of
        // those is an active permission of the served release, so the person
        // holds every application grant Admin's role lists and may open it.
        const definition = JSON.parse(
          new TextDecoder().decode(release.normalizedDefinitionBytes),
        ) as { permissions: { permissionId: string; lifecycle: string }[] };
        assert.deepEqual(
          definition.permissions
            .filter(
              (permission) =>
                permission.lifecycle === 'active' &&
                /:permission\.(?:template_(?:publish|assign|disclose)_|purchase_order_approve)/u.test(
                  permission.permissionId,
                ),
            )
            .map((permission) => permission.permissionId),
          [],
        );
        const adminAsDefault = await get('/?guide=admin');
        assert.equal(adminAsDefault.status, 200, adminAsDefault.html);
        assert.match(adminAsDefault.html, /data-guide-task=/u);

        // C2 at the route (review item 2): the same request path, the person
        // now holding only Mechanic/Driver, asks for Admin's guide.
        const person = app.runtime.identity.principalId;
        await pool.query(
          `UPDATE platform.current_policy_memberships SET revoked_at = now()
            WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL`,
          [tenantId, environmentId, person],
        );
        await pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,revoked_at)
           VALUES ($1,$2,$3,$4,$5,NULL,NULL)`,
          [tenantId, environmentId, randomUUID(), person, mechanic.version],
        );
        const refused = await get('/?guide=admin');
        assert.equal(refused.status, 403, refused.html);
        assert.doesNotMatch(
          refused.html,
          /data-guide-task|data-guide-record|data-guide-step/u,
        );
        const own = await get('/?guide=mechanic-driver');
        assert.equal(own.status, 200, own.html);
        assert.match(own.html, /data-guide-record=/u);
        const list = await get('/?guide');
        assert.match(list.html, /href="\/\?guide=mechanic-driver"/u);
        assert.doesNotMatch(list.html, /href="\/\?guide=admin"/u);
      } finally {
        await Promise.all([app.close(), runtimePool.end()]);
      }
    });
  },
);
