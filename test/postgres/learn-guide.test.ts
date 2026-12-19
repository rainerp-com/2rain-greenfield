// postgres-suite: postgres-85 (estimate 150 s)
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
import {
  GUIDE_TOUR_CSP_HASH,
  GUIDE_TOUR_SCRIPT,
} from '../../apps/web/src/guide-tour.js';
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

        // INTERCOMPANY-2 ruling 5: the local demo's full role is not given
        // intercompany post and reverse, which Admin's role lists, so the
        // default demo person no longer holds Admin's access and is refused
        // its guide. An owner granting those two is what lets it in; the
        // tour checks below run after that grant.
        // BANK-RECONCILIATION-1 (batch 245) withholds the bank deposit,
        // reconcile and un-reconcile permissions from the full role too, and
        // with them the ledger engine grants those operations carry
        // (intercompany_post, bank_deposit, bank_reconcile, bank_unreconcile).
        const withheld = admin.grants.filter(([permission]) =>
          /:permission\.(?:bookkeeping_(?:intercompany_(?:post|reverse)|bank_(?:deposit|reconcile|unreconcile))|intercompany_post|bank_(?:deposit|reconcile|unreconcile))$/u.test(
            permission,
          ),
        );
        assert.equal(withheld.length, 9);
        const beforeGrant = await get('/?guide=admin');
        assert.equal(beforeGrant.status, 403, beforeGrant.html);
        const defaultRoles = await pool.query<{ role_id: string }>(
          `SELECT role_id::text FROM platform.current_policy_memberships
            WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL`,
          [tenantId, environmentId, app.runtime.identity.principalId],
        );
        assert.ok(defaultRoles.rowCount);
        for (const { role_id } of defaultRoles.rows)
          for (const [permission, resource] of withheld)
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
              [tenantId, environmentId, role_id, permission, resource],
            );

        // LEARN-1 S2: a tour over the real screens. Only a cookie moves.
        const adminGuide = await get('/?guide=admin');
        const create = 'task:northstar.app:operation.legal_entity_create';
        const showMe = new RegExp(
          `data-guide-task="${create}"><h3>[^<]*</h3><p><a class="secondary-action" data-guide-show-me href="([^"]+)"`,
          'u',
        ).exec(adminGuide.html)?.[1];
        assert.ok(showMe, 'the create task has Show me');
        const start = await fetch(
          new URL(showMe.replaceAll('&amp;', '&'), app.baseUrl),
          { redirect: 'manual' },
        );
        assert.equal(start.status, 303);
        const list = '/?surface=northstar.app%3Asurface.legal_entity_list';
        assert.equal(start.headers.get('location'), list);
        const cookie = start.headers.get('set-cookie')!.split(';')[0]!;
        assert.match(cookie, /^northstar-guide-tour=/u);
        const toured = await fetch(new URL(list, app.baseUrl), {
          headers: { cookie },
        });
        const page = await toured.text();
        assert.equal(toured.status, 200, page);
        assert.match(
          page,
          /data-guide-tour-anchor="nav" data-guide-tour-target="northstar\.app:surface\.legal_entity_list"/u,
        );
        // The anchor is on the real nav link and page, not made up.
        assert.match(
          page,
          /data-nav-id="northstar\.app:surface\.legal_entity_list"/u,
        );
        assert.match(
          page,
          /data-surface-id="northstar\.app:surface\.legal_entity_list"/u,
        );
        assert.ok(page.includes(`<script>${GUIDE_TOUR_SCRIPT}</script>`));
        assert.ok(
          toured.headers
            .get('content-security-policy')!
            .includes(`'${GUIDE_TOUR_CSP_HASH}'`),
        );
        // The press step's anchor is on the real Save button of the form.
        const form = await get(
          '/?surface=northstar.app%3Asurface.legal_entity_form',
        );
        assert.match(
          form.html,
          /data-action-id="northstar\.app:operation\.legal_entity_create"/u,
        );
        // Resumable: the guide page shows where the tour stands.
        const resumed = await fetch(new URL('/?guide', app.baseUrl), {
          headers: { cookie },
        });
        assert.match(
          await resumed.text(),
          /data-guide-tour-step="step:northstar\.app:operation\.legal_entity_create\/open"/u,
        );
        // Refused: an unknown task, a step past the end, a role not readable.
        for (const [path, status] of [
          [
            `/?guideTour=task:northstar.app:operation.nonexistent&role=admin&step=0`,
            404,
          ],
          [`/?guideTour=${create}&role=admin&step=99`, 404],
          [`/?guideTour=${create}&role=nobody&step=0`, 403],
        ] as const) {
          const refused = await fetch(new URL(path, app.baseUrl), {
            redirect: 'manual',
          });
          assert.equal(refused.status, status, path);
          assert.equal(refused.headers.get('set-cookie'), null, path);
        }
        // Review item 6: a task that is not a create, followed end to end.
        // The list opens; the record step keeps the record the person
        // opened; the press step outlines the record page's own button.
        const go = (path: string, withCookie?: string) =>
          fetch(new URL(path, app.baseUrl), {
            redirect: 'manual',
            ...(withCookie ? { headers: { cookie: withCookie } } : {}),
          });
        const tourCookie = (moved: Response) =>
          /^northstar-guide-tour=[^;]+/u.exec(
            moved.headers.get('set-cookie') ?? '',
          )?.[0];
        const archiveTask = 'task:northstar.app:operation.legal_entity_archive';
        const step0 = await go(`/?guideTour=${archiveTask}&role=admin&step=0`);
        assert.equal(step0.status, 303);
        assert.equal(step0.headers.get('location'), list);
        const onList = await (await go(list, tourCookie(step0))).text();
        const recordPath = /href="(\/\?[^"]*legal_entity_detail[^"]*)"/u
          .exec(onList)?.[1]
          ?.replaceAll('&amp;', '&');
        assert.ok(recordPath, 'the list links a Legal entity record page');
        const step1 = await go(
          `/?guideTour=${archiveTask}&role=admin&step=1&return=${encodeURIComponent(list)}`,
          tourCookie(step0),
        );
        assert.equal(step1.headers.get('location'), list, 'no record invented');
        const opened = await (await go(recordPath, tourCookie(step1))).text();
        assert.match(
          opened,
          /data-guide-tour-anchor="surface" data-guide-tour-target="northstar\.app:surface\.legal_entity_detail"/u,
        );
        assert.match(
          opened,
          /data-surface-id="northstar\.app:surface\.legal_entity_detail"/u,
        );
        const step2 = await go(
          `/?guideTour=${archiveTask}&role=admin&step=2&return=${encodeURIComponent(recordPath)}`,
          tourCookie(step1),
        );
        assert.equal(step2.headers.get('location'), recordPath);
        const pressing = await (await go(recordPath, tourCookie(step2))).text();
        assert.match(
          pressing,
          /data-guide-tour-anchor="action" data-guide-tour-target="northstar\.app:operation\.legal_entity_archive"/u,
        );
        assert.match(
          pressing,
          /data-action-id="northstar\.app:operation\.legal_entity_archive"/u,
        );
        // An update's Save, on the record form, carries the update's anchor.
        const recordId = new URL(recordPath, app.baseUrl).searchParams.get(
          'record',
        );
        assert.ok(recordId);
        const updateForm = await get(
          `/?surface=northstar.app%3Asurface.legal_entity_form&record=${encodeURIComponent(recordId)}`,
        );
        assert.match(
          updateForm.html,
          /data-action-id="northstar\.app:operation\.legal_entity_update"/u,
        );

        // Skippable: End tour clears the cookie and returns to the guide.
        const end = await fetch(
          new URL('/?guideTour=end&role=admin', app.baseUrl),
          { redirect: 'manual', headers: { cookie } },
        );
        assert.equal(end.status, 303);
        assert.equal(end.headers.get('location'), '/?guide=admin');
        assert.match(end.headers.get('set-cookie')!, /Max-Age=0/u);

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
        const guideList = await get('/?guide');
        assert.match(guideList.html, /href="\/\?guide=mechanic-driver"/u);
        assert.doesNotMatch(guideList.html, /href="\/\?guide=admin"/u);

        // Review item 7: a tour grants no access. The same person, now also
        // a staff manager, may read Admin's guide (C2) and start its Place
        // order tour; the tour sends them to the list that guide names, which
        // their own grants (Mechanic/Driver) do not let them read.
        const managerRole = randomUUID();
        await pool.query(
          `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'learn-guide-manager')`,
          [tenantId, environmentId, managerRole],
        );
        await pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           VALUES ($1,$2,$3,'northstar.runtime:permission.staff_company_manage','northstar.runtime:gateway.staff-membership')`,
          [tenantId, environmentId, managerRole],
        );
        await pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,revoked_at)
           VALUES ($1,$2,$3,$4,$5,NULL,NULL)`,
          [tenantId, environmentId, randomUUID(), person, managerRole],
        );
        const placeOrder =
          'task:northstar.app:operation.purchase_order_release';
        const managed = await go(`/?guideTour=${placeOrder}&role=admin&step=0`);
        assert.equal(managed.status, 303, 'a staff manager may tour Admin');
        const elsewhere = managed.headers.get('location')!;
        assert.match(elsewhere, /^\/\?surface=/u);
        const blocked = await go(elsewhere, tourCookie(managed));
        const blockedHtml = await blocked.text();
        // The screen route decides, exactly as without a tour: refused, no
        // rows, and no tour banner (the banner rides 200 pages only).
        assert.equal(blocked.status, 422, blockedHtml);
        assert.match(blockedHtml, /No authorized active companies available/u);
        assert.doesNotMatch(blockedHtml, /data-list-total=|<tbody/u);
        assert.equal(
          /data-guide-tour[\s>]/u.test(blockedHtml),
          false,
          'no tour banner on a refused screen',
        );
      } finally {
        await Promise.all([app.close(), runtimePool.end()]);
      }
    });
  },
);
