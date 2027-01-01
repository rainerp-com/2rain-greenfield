// postgres-suite: postgres-916 (estimate 210 s)
/** The original author must still hold the resulting role. Review on by
 * explicit construction in this test only. The ordinary service stays closed. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { restoredRightsProblem } from '../../packages/postgres-provider/src/live-change-rights.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { oneCompany, ZORBLE } from '../helpers/taken-back-world.js';

const read = 'northstar.app:permission.custom_zorble_read';
const create = 'northstar.app:permission.custom_zorble_create';
const update = 'northstar.app:permission.custom_zorble_update';
const role = (permissions: string[]) => ({
  kind: 'saveStaffRole',
  role: { roleKey: 'desk', label: 'Desk', applicationPermissions: permissions },
});

test(
  'a returning role is checked for the author at draft, approval and activation',
  { timeout: 1_200_000 },
  () =>
    oneCompany('ending-delegation', async (a, admin) => {
      await a.makeZorbles();
      await a.ship(role([read, create]), 'the broader role');
      await a.ship(role([read]), 'the smaller role');
      const narrow = (await a.service.status()).activeChain.at(-1)!;
      const request = { kind: 'declareLiveChange', of: narrow.patchId };
      assert.match(
        await a.draft(request),
        /the role “Desk” may do more/u,
        'the normal service opened restoration of rights',
      );
      const [databaseUrl, , tenantSlug] = a.at;
      const { service, close } = await openCustomizeService({
        databaseUrl,
        tenantSlug,
        reviewLiveRights: true,
      });
      const runtime = new URL(databaseUrl);
      runtime.username = 'north_star_runtime';
      const pool = new pg.Pool({ connectionString: runtime.href });
      try {
        const existing = await admin.query<{
          tenant_id: string;
          environment_id: string;
          authored_by: string;
        }>(
          `SELECT tenant_id,environment_id,authored_by FROM platform.customization_patches WHERE patch_id=$1`,
          [narrow.patchId],
        );
        const { tenant_id, environment_id, authored_by } = existing.rows[0]!;
        // A person may read in one company and create in another. The union
        // must never be taken for a role they can give to somebody.
        const principalId = randomUUID();
        const first = randomUUID();
        const second = randomUUID();
        const grant = async (permission: string, company: string | null) => {
          const roleId = randomUUID();
          const scope = [tenant_id, environment_id, roleId];
          await admin.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [...scope, 'ending-' + roleId],
          );
          await admin.query(
            'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
            [...scope, permission, ZORBLE],
          );
          await admin.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5)',
            [...scope, principalId, company],
          );
        };
        await grant(read, first);
        await grant(create, second);
        const person = await trustedContext({
          tenantId: tenant_id,
          environmentId: environment_id,
          principalId,
        });
        const canGive = (manual = false) =>
          withTrustedRequestTransaction(pool, person, (client) =>
            restoredRightsProblem(client, person, {
              sentence: 'The desk would gain a right.',
              grants: (manual ? [create, update] : [read, create]).map(
                (permission) => ({
                  permission,
                  resource: ZORBLE,
                  ...(manual && { global: true as const }),
                }),
              ),
              owner: false,
              problem: null,
            }),
          );
        assert.ok(
          await canGive(),
          'different companies lent each other a grant',
        );
        await grant(create, first);
        assert.equal(await canGive(), null, 'two roles in the same company');

        // Giving this role in one company is different from letting
        // people type a previously calculated value across the workspace.
        // Check the writer permission independently of the owner check.
        await grant(update, first);
        assert.match(
          (await canGive(true)) ?? '',
          /create and edit these records across the whole workspace/u,
          'one company restored manual entry everywhere',
        );
        await grant(create, null);
        assert.ok(await canGive(true), 'a local update grant was enough');
        await grant(update, null);
        assert.equal(
          await canGive(true),
          null,
          'both global writers were held',
        );

        const setResource = async (resource: string) => {
          const changed = await admin.query(
            `UPDATE platform.current_policy_permission_grants g SET resource_id=$5
             FROM platform.current_policy_memberships m
            WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
              AND g.permission_id=$4 AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
            [tenant_id, environment_id, authored_by, create, resource],
          );
          assert.ok(changed.rowCount, 'the author had a matching grant');
        };
        const other = 'northstar.app:entity.custom_another';
        await setResource(other);
        const refused = await service.draft(request, 'visualBuilder');
        assert.equal(
          refused.status === 'refused' && refused.code,
          'CUSTOMIZE_ROLE_NOT_DELEGABLE',
          'a grant for a different record type restored the role',
        );
        await setResource(ZORBLE);
        const draft = await service.draft(request, 'visualBuilder');
        assert.ok(draft.status === 'drafted', JSON.stringify(draft));
        // A reviewer cannot lend the author their rights.
        const lost = { code: 'CUSTOMIZE_ROLE_NOT_DELEGABLE' };
        await setResource(other);
        await assert.rejects(
          service.approve(draft.patchId),
          lost,
          'approval kept a stale author grant',
        );
        await setResource(ZORBLE);
        await service.approve(draft.patchId);
        await setResource(other);
        await assert.rejects(
          service.activate(draft.patchId),
          lost,
          'activation kept a stale author grant',
        );
        assert.equal(
          (await service.status()).activeChain.at(-1)?.patchId,
          narrow.patchId,
        );
        await setResource(ZORBLE);
        const live = await service.activate(draft.patchId);
        assert.equal(live.status, 'activated');
        const design = await a.design();
        const roles = design.staffRoles as {
          roleKey: string;
          applicationPermissions: string[];
        }[];
        assert.deepEqual(
          roles
            .find((r) => r.roleKey === 'desk')
            ?.applicationPermissions.toSorted(),
          [read, create].toSorted(),
        );
      } finally {
        await pool.end();
        await close();
      }
    }),
);
