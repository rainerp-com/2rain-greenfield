// postgres-suite: postgres-189 (estimate 300 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  cleanupReports,
  verificationCleanupFault,
  type CleanupReport,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { lanesJourney } from '../helpers/verification-lanes.js';

// PREPARE-LANES-1 on PostgreSQL: a design checked in three environments at
// once is checked by the same scenarios as in one, leaves nothing live in any
// of them, and is offered for review only once every part is clean. The
// checking areas are closed: nothing goes live there, nobody is let in, and
// the workflow worker does not visit them.
test('a design is checked in three environments at once, by the same scenarios, and the checking areas stay closed and clean', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const journey = await lanesJourney(f);

      // 1. One lane, then three.
      const alone = await journey.send('lanes-alone');
      assert.equal((await journey.prepare(1)).status, 'PREPARED');
      assert.deepEqual(
        await journey.areas(),
        [],
        'one lane opened a checking area',
      );
      const one = await journey.evidence(alone.releaseId);
      const together = await journey.send('lanes-together');
      const from = await journey.now();
      const prepared = await journey.prepare(3);
      assert.equal(prepared.status, 'PREPARED');
      const three = await journey.evidence(together.releaseId);
      assert.ok(one && three);
      assert.deepEqual(
        three.scenarios,
        one.scenarios,
        'three lanes checked other scenarios than one lane',
      );
      const areas = await journey.areas();
      assert.equal(areas.length, 2);
      const { lanes } = prepared.times;
      assert.equal(lanes.length, 3);
      assert.ok(
        lanes.every((lane) => lane.scenarios > 100),
        JSON.stringify(lanes),
      );
      assert.equal(
        lanes.reduce((sum, lane) => sum + lane.scenarios, 0),
        three.result_count,
      );
      const written = await journey.written(from);
      for (const [lane, id] of [environmentId, ...areas].entries())
        assert.deepEqual(
          written.get(id),
          { created: lanes[lane]!.created, live: 0 },
          `lane ${String(lane)} wrote its test records in another environment, or left one live`,
        );
      // The record says where each part ran.
      assert.ok(
        three.provider_run_id.endsWith(
          ';lanes:' +
            [environmentId, ...areas]
              .map((id, lane) => `${id}=${String(lanes[lane]!.scenarios)}`)
              .join(','),
        ),
        three.provider_run_id,
      );

      // 2. The areas are closed to people and to go-live.
      const [area] = areas;
      const closed = (sql: string, values: unknown[], what: string) =>
        assert.rejects(
          pool.query(sql, values),
          /CHECKING_AREA_CLOSED/u,
          `a checking area accepted ${what}`,
        );
      await closed(
        `UPDATE platform.active_release_pointers SET release_id = (
             SELECT release_id FROM platform.tenant_releases
              WHERE tenant_id = $1 AND environment_id = $2 LIMIT 1),
             fence = fence + 1
          WHERE tenant_id = $1 AND environment_id = $2`,
        [tenantId, area],
        'a live release',
      );
      await closed(
        `INSERT INTO platform.tenant_release_admissions
           (tenant_id, environment_id, release_id, verification_evidence_id, admitted_by)
         SELECT tenant_id, environment_id, release_id, verification_evidence_id, created_by
           FROM platform.tenant_releases
          WHERE tenant_id = $1 AND environment_id = $2 LIMIT 1`,
        [tenantId, area],
        'a release admission',
      );
      await closed(
        `INSERT INTO platform.current_policy_memberships
           (tenant_id, environment_id, membership_id, principal_id, role_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [tenantId, area, randomUUID(), randomUUID(), randomUUID()],
        'a member',
      );
      await closed(
        `INSERT INTO platform.current_policy_roles
           (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, 'x')`,
        [tenantId, area, randomUUID()],
        'a role',
      );
      await closed(
        `INSERT INTO platform.current_policy_permission_grants
           (tenant_id, environment_id, role_id, permission_id, resource_id)
         VALUES ($1, $2, $3, 'x', 'x')`,
        [tenantId, area, randomUUID()],
        'a grant',
      );
      await assert.rejects(
        pool.query(
          'UPDATE platform.environments SET checks_environment_id = NULL WHERE id = $1',
          [area],
        ),
        /CHECKING_AREA_MARKER_IMMUTABLE/u,
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO platform.environments (tenant_id, id, slug, checks_environment_id)
           VALUES ($1, $2, 'nested', $3)`,
          [tenantId, randomUUID(), area],
        ),
        /CHECKING_AREA_NESTED/u,
      );
      assert.deepEqual(
        (
          await pool.query<{ environment_id: string }>(
            'SELECT environment_id FROM platform.workflow_environment_ids()',
          )
        ).rows.map((row) => row.environment_id),
        [environmentId],
        'the workflow worker would visit a checking area',
      );

      // 3. An area that cannot be cleaned up refuses the design: no evidence,
      // nothing to review. The next pass clears what was left there first.
      const unclean = await journey.send('lanes-unclean');
      const before = await journey.now();
      const failed = await verificationCleanupFault.run(
        (archived, lane) => {
          if (lane === 1 && archived === 5)
            throw new Error('injected area clean-up failure');
        },
        () => journey.prepare(3),
      );
      assert.equal(
        failed.status,
        'RETRY',
        'a design was offered for review although an area was left unclean',
      );
      assert.equal(
        await journey.evidence(unclean.releaseId),
        null,
        'evidence was stored although an area was left unclean',
      );
      assert.equal(await journey.preparations(unclean.patchId), 0);
      const left = (await journey.written(before)).get(area!)!.live;
      assert.ok(left > 0, 'the failed clean-up left nothing in the area');
      const reports: CleanupReport[] = [];
      const again = await cleanupReports.run(reports, () => journey.prepare(3));
      assert.deepEqual(
        reports
          .filter((report) => report.leftovers !== undefined)
          .map((report) => report.leftovers),
        [left],
        "the area's leftovers were not cleared before its next check",
      );
      assert.equal(again.status, 'PREPARED');
      for (const [id, { live }] of await journey.written(before))
        assert.equal(live, 0, `a test record is still live in ${id}`);
      assert.equal(await journey.preparations(unclean.patchId), 1);
      // The areas are used again, not added to.
      assert.deepEqual(await journey.areas(), areas);
    },
    { drafts: true },
  );
});
