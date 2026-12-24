// postgres-suite: postgres-195 (estimate 200 s)
/**
 * ROLE-CHOICES-1: "Opens and downloads files" and "Adds files" on a role held
 * in one company: only on records the same role may read, in that company, and
 * never a shared record's files. The owner seat reads the figures of reports.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { seededId } from '../agent/agent-world.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';

const NS = 'northstar.app:';
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test(
  'the ticks for files open and add files only where the same role reads',
  { timeout: 900_000 },
  async (t) => {
    await withCustomerLink('role-choices-files', async (f) => {
      const { pool } = f;
      const { tenantId, environmentId } = f.staff;
      const as = <T>(work: Parameters<typeof f.app.runtime.entry.run<T>>[1]) =>
        f.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          work,
        );
      const person = await as((view) => Promise.resolve(view.principalId));
      const { app: live } = (
        await pool.query<{ app: Record<string, unknown> }>(
          'SELECT platform.document_app($1,$2) AS app',
          [tenantId, environmentId],
        )
      ).rows[0]!;
      const boundary = [
        ['semantic-query-boundary', 'gateway.semantic-query'],
        ['semantic-operation-boundary', 'gateway.semantic-operation'],
        ['legal-entity-read-scope', 'scope.legal-entity'],
      ].map(([permission, resource]) => [
        `northstar.runtime:permission.${permission}`,
        `northstar.runtime:${resource}`,
      ]);
      /** The person holds one role, in `at`, with these reads and ticks. */
      const hold = async (
        reads: readonly string[],
        choices: readonly RoleChoice[],
        at = company,
        alone = true,
      ) => {
        if (alone)
          await pool.query(
            `UPDATE platform.current_policy_memberships SET revoked_at = now()
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
            [tenantId, environmentId, person],
          );
        const role = randomUUID();
        await pool.query(
          'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)',
          [tenantId, environmentId, role, `files-${role}`],
        );
        const permissions = reads.map((type) => `${NS}permission.${type}_read`);
        const pairs = [
          ...boundary,
          ...(
            live.permissions as {
              permissionId: string;
              resource: { targetId: string };
            }[]
          )
            .filter((one) => permissions.includes(one.permissionId))
            .map((one) => [one.permissionId, one.resource.targetId]),
          ...roleChoiceGrants(live, {
            applicationPermissions: permissions,
            choices,
          }),
        ];
        for (const [permission, resource] of pairs)
          await pool.query(
            'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)',
            [tenantId, environmentId, role, permission, resource],
          );
        await pool.query(
          `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
          [tenantId, environmentId, person, role, at],
        );
      };
      const documents = f.app.runtime.documents!;
      const target = {
        surfaceId: `${NS}surface.${f.local}_detail`,
        recordId: f.job.recordId,
        companyId: company,
      };
      const list = () => as((view) => documents.list(view, target));
      const open = async () => {
        const [first] = await list();
        let bytes = 0;
        await as((view) =>
          documents.read(
            view,
            target,
            first!.linkId,
            first!.versionId,
            (_, body) => {
              bytes = body.length;
            },
          ),
        );
        return bytes;
      };
      const add = (to: typeof target | null = target) => {
        const deadline = AbortSignal.timeout(20_000);
        const until = performance.now() + 20_000;
        return as((view) =>
          documents.upload(
            view,
            to as never,
            {
              retryKey: randomUUID(),
              fieldId: null,
              categoryId: null,
              fileName: 'photo.png',
              contentType: 'image/png',
            },
            () => Promise.resolve(PIXEL),
            deadline,
            {
              remainingMilliseconds: () =>
                Math.max(1, Math.floor(until - performance.now())),
            } as never,
          ),
        );
      };
      const refused = (work: Promise<unknown>, message: string) =>
        assert.rejects(work, (error: unknown) => !!error, message);

      await t.test('without a tick nothing is opened', async () => {
        await hold([f.local], []);
        await refused(list(), 'a role without a tick lists files');
      });
      await t.test('opening is not adding', async () => {
        await hold([f.local], ['openFiles']);
        assert.ok((await open()) > 0);
        await refused(add(), 'who may open files adds one');
      });
      await t.test('adding stores a photo that can be opened', async () => {
        await hold([f.local], ['addFiles', 'openFiles']);
        const before = (await list()).length;
        await add();
        assert.equal((await list()).length, before + 1);
      });
      await t.test('a type the role does not read stays closed', async () => {
        await hold(['sales_order'], ['addFiles', 'openFiles']);
        await refused(list(), 'files of a type the role may not read');
        await refused(add(), 'a file on a type the role may not read');
        // The read in one role and the tick in another company's role.
        await hold([f.local], []);
        await hold([f.local], ['addFiles', 'openFiles'], randomUUID(), false);
        await refused(list(), 'a tick in another company opens files');
      });
      await t.test('the files of a shared record stay closed', async () => {
        await hold(['party'], ['addFiles', 'customers', 'openFiles']);
        const shared = {
          surfaceId: `${NS}surface.party_detail`,
          recordId: seededId('Alpine Office Supply'),
          companyId: null,
        };
        await refused(
          as((view) => documents.list(view, shared as never)),
          'the files of a customer',
        );
      });
      await t.test('the owner seat reads every report’s figures', async () => {
        const { rows } = await pool.query<{ pair: string }>(
          `SELECT permission || ' ' || resource AS pair
             FROM north_star_internal.staff_report_grants($1::jsonb, '{}', '{}', true)`,
          [JSON.stringify(live)],
        );
        const owner = new Set(rows.map((row) => row.pair));
        const wanted = releasePolicyBindings(
          Buffer.from(JSON.stringify(live)),
          true,
        ).filter(({ permissionId }) =>
          /:permission\.custom_report_field_|:query\./u.test(permissionId),
        );
        assert.ok(wanted.length > 0);
        for (const { permissionId, resourceId } of wanted)
          assert.ok(owner.has(`${permissionId} ${resourceId}`), permissionId);
        assert.ok(![...owner].some((pair) => pair.includes('report_export')));
        // And only the seat: the sync writes to no other role.
        const seat = randomUUID();
        await pool.query(
          "INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, 'staff-owner')",
          [tenantId, environmentId, seat],
        );
        await pool.query(
          'SELECT north_star_internal.staff_owner_seat_sync($1, $2)',
          [tenantId, environmentId],
        );
        const holders = await pool.query<{ role_id: string }>(
          `SELECT DISTINCT role_id FROM platform.current_policy_permission_grants
            WHERE (tenant_id, environment_id) = ($1, $2)
              AND permission_id = ANY($3) AND role_id NOT IN (
                SELECT role_id FROM platform.current_policy_roles WHERE role_key LIKE 'local-demo%')`,
          [
            tenantId,
            environmentId,
            wanted.map(({ permissionId }) => permissionId),
          ],
        );
        assert.deepEqual(
          holders.rows.map((row) => row.role_id),
          [seat],
        );
      });
    });
  },
);
