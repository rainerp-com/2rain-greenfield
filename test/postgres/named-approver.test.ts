// postgres-suite: postgres-171 (estimate 290 s)
/**
 * OWNER-APPROVER-1 (gap G11): the owner names who approves a record's
 * approval step, in Customize, and only that approver decides.
 *
 * The owner publishes through the Customize draft-review-publish path (the
 * path the AI drafter and the visual builder share): a Quote whose Approve
 * move needs an approval, then a staff role "Quote desk" named as its
 * approver. A member of that role opens the record page, sees the request and
 * decides it there (the page's own form, posted over HTTP). A holder of the
 * decider permission outside the role is refused on the same form. The owner
 * then names another role; a request opened before the change is decided
 * only by the approver named now. The asker never decides their own request
 * while someone else could; the sole owner may. Every decision leaves one
 * audit row. (A release carries no principal identity, so one person is
 * named by a role assigned to that person alone.)
 * Each silent-harm claim has a case in
 * test/evidence/OWNER-APPROVER-1.expected-red.json.
 *
 * Disclosed fixture setup: a staff role's members are policy rows inserted
 * here (the product path is the owner's passkey assignment of the published
 * role, ROLE-PUBLISH-SIGNED-1, which this deployment's demo sign-in has no
 * page for), and the owner seat of the sole-owner case is a staff account row.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const quote = `${NS}:entity.custom_quote`;
const approve = `${NS}:operation.custom_quote_action_approve`;
const approvePermission = `${NS}:permission.custom_quote_approve_approve`;

test(
  'the approver the owner names decides on the record page, and no one else',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'named-approver',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'named-approver',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const runtimePool = new pg.Pool({
          ...connection,
          max: 4,
          user: 'north_star_runtime',
        });
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          /** The owner's Customize path: draft, independent approval, go live. */
          const publish = async (patches: unknown[]) => {
            const drafted = await service.draft(
              (patches.length === 1
                ? patches[0]
                : { kind: 'changeSet', patches }) as Parameters<
                typeof service.draft
              >[0],
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            const live = await service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
          };
          const viewAs = <T>(
            actor: 'manager' | 'buyer',
            run: (view: RequestRuntimeView) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              run,
            );
          const [tenantId, environmentId, managerId] = await viewAs(
            'manager',
            async (view) => [
              view.tenantId,
              view.environmentId,
              view.principalId,
            ],
          );
          const buyerId = await viewAs('buyer', async (v) => v.principalId);

          await publish([
            {
              kind: 'addRecordType',
              label: 'Quote',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text' }],
            },
            {
              kind: 'declareLifecycle',
              entity: quote,
              initial: 'Draft',
              states: [{ label: 'Draft' }, { label: 'Sent' }],
              transitions: [{ label: 'Approve', from: 'Draft', to: 'Sent' }],
            },
            { kind: 'requireApproval', entity: quote, action: 'Approve' },
          ]);
          /** The owner makes a staff role holding the Approve right and names it. */
          const nameRole = async (roleKey: string, label: string) => {
            // A staff role is its own reviewed change (not a change-set member).
            await publish([
              {
                kind: 'saveStaffRole',
                role: {
                  roleKey,
                  label,
                  applicationPermissions: [approvePermission],
                },
              },
            ]);
            await publish([
              {
                kind: 'requireApproval',
                entity: quote,
                action: 'Approve',
                approver: { kind: 'role', roleKey },
              },
            ]);
          };
          await nameRole('quote-desk', 'Quote desk');
          const transitionPermission = await viewAs('manager', async (view) => {
            const { parsePinnedOperationCatalog } =
              await import('../../packages/runtime/src/semantic-operation-gateway.js');
            const operation = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((entry) => entry.operationId === approve);
            assert.ok(
              operation?.effect.kind === 'transitionStateEffect' &&
                operation.effect.approval?.approver?.roleKey === 'quote-desk',
              'the live release names the Quote desk as the approver',
            );
            return operation.permissionId;
          });

          const create = async () => {
            const recordId = randomUUID();
            const created = await world.invoke(
              'custom_quote_create',
              {
                recordId,
                legalEntityId: COMPANY,
                values: { [`${NS}:field.custom_quote_name`]: 'Q' },
              },
              { actor: 'buyer' },
            );
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return recordId;
          };
          const revision = async (recordId: string) =>
            (await world.read('custom_quote', recordId)).revision;
          /** The asker's request, through the record approvals gateway the page uses. */
          const ask = async (actor: 'manager' | 'buyer', recordId: string) =>
            viewAs(actor, async (view) =>
              app.runtime.recordApprovals.submit(view, approve, {
                recordId,
                expectedRevision: await revision(recordId),
              }),
            );
          const row = async (approvalId: string) =>
            (
              await pool.query<{
                status: string;
                decided_by: string | null;
                decided_as: string | null;
                approver_role_key: string | null;
              }>(
                `SELECT status, decided_by::text, decided_as, approver_role_key
                   FROM platform.record_move_approvals WHERE approval_id = $1`,
                [approvalId],
              )
            ).rows[0]!;
          const audit = async (approvalId: string) =>
            (
              await pool.query<{
                decision: string;
                decided_by: string;
                decided_as: string | null;
                approver_role_key: string | null;
              }>(
                `SELECT decision, decided_by::text, decided_as, approver_role_key
                   FROM platform.record_move_approval_decisions
                  WHERE approval_id = $1 ORDER BY recorded_at`,
                [approvalId],
              )
            ).rows;
          const recordPage = (recordId: string) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set(
              'surface',
              `${NS}:surface.custom_quote_detail`,
            );
            url.searchParams.set('record', recordId);
            url.searchParams.set(
              `${NS}:parameter.custom_quote_get_legal_entity_scope`,
              COMPANY,
            );
            return url;
          };
          const page = async (actor: 'manager' | 'buyer', recordId: string) =>
            (
              await fetch(recordPage(recordId), {
                headers: { cookie: `northstar-demo-actor=${actor}` },
              })
            ).text();
          /** Post the record page's decision form, as the browser would. */
          const press = async (
            actor: 'manager' | 'buyer',
            approvalId: string,
            decision: 'APPROVED' | 'DECLINED',
          ) => {
            const url = new URL('/?recordApprovals', app.baseUrl);
            const response = await fetch(url, {
              method: 'POST',
              headers: {
                origin: url.origin,
                cookie: `northstar-demo-actor=${actor}`,
              },
              body: new URLSearchParams({
                approvalId,
                decision,
                reason: `${actor} reviewed the quote`,
              }),
            });
            return response.text();
          };
          const formOf = (html: string, approvalId: string) =>
            html.includes('data-record-approval-decide') &&
            html.includes(`name="approvalId" value="${approvalId}"`);

          /** A fixture member of staff role `roleKey`, holding `grants` through it. */
          const fixturePerson = async (
            grants: readonly string[],
            roleKey?: string,
            principalId: string = randomUUID(),
          ) => {
            const roleId = randomUUID();
            await pool.query(
              `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, $4)`,
              [
                tenantId,
                environmentId,
                roleId,
                roleKey
                  ? `staff-business:${roleKey}:${roleId}`
                  : `fixture-${roleId.slice(0, 8)}`,
              ],
            );
            for (const permissionId of grants)
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                 VALUES ($1, $2, $3, $4, $5)`,
                [tenantId, environmentId, roleId, permissionId, quote],
              );
            const membershipId = randomUUID();
            await pool.query(
              `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
               VALUES ($1, $2, $3, $4, $5, NULL)`,
              [tenantId, environmentId, membershipId, principalId, roleId],
            );
            return { principalId, membershipId };
          };
          const approvals = new PostgresMoveApprovalService(runtimePool);
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })).enter({});
          /** A fixture person's decision, through the same approval service. */
          const decideAs = (
            principalId: string,
            recordId: string,
            approvalId: string,
            decision: 'APPROVED' | 'DECLINED',
          ) =>
            viewAs('manager', async (view) =>
              approvals.decide(view, await contextFor(principalId), {
                operationId: approve,
                recordId,
                approvalId,
                decision,
                reason: 'fixture decision',
              }),
            );
          const askAs = (principalId: string, recordId: string) =>
            viewAs('manager', async (view) =>
              approvals.request(view, await contextFor(principalId), {
                operationId: approve,
                recordId,
                expectedRevision: await revision(recordId),
              }),
            );

          await t.test(
            'the named person decides on the record page; a holder who is not named cannot',
            async () => {
              // The owner gives the Quote desk role to the manager.
              await fixturePerson([approvePermission], 'quote-desk', managerId);
              const recordId = await create();
              const approvalId = await ask('buyer', recordId);
              assert.equal(
                (await row(approvalId)).approver_role_key,
                'quote-desk',
                'the request records the approver named when it was asked',
              );
              // A holder of the Approve right outside the named role (a
              // fixture policy role) is refused by the engine, and the buyer's
              // press on the decision form changes nothing.
              const outsider = await fixturePerson([approvePermission]);
              assert.equal(
                await decideAs(
                  outsider.principalId,
                  recordId,
                  approvalId,
                  'APPROVED',
                ),
                'notDecidable',
                'OWNER-APPROVER-1 not-named: a holder of the decider permission who is not the named approver decided',
              );
              await press('buyer', approvalId, 'APPROVED');
              assert.equal(
                (await row(approvalId)).status,
                'PENDING',
                'a press by a person who is not named decided',
              );
              assert.equal(
                formOf(await page('buyer', recordId), approvalId),
                false,
                'the record page offers the decision to a person who is not named',
              );
              const html = await page('manager', recordId);
              assert.ok(
                formOf(html, approvalId),
                'the named approver sees the request and its form on the record page',
              );
              await press('manager', approvalId, 'APPROVED');
              const decided = await row(approvalId);
              assert.equal(decided.status, 'APPROVED');
              assert.equal(decided.decided_by, managerId);
              assert.equal(decided.decided_as, 'named-approver');
              assert.deepEqual(
                (await audit(approvalId)).map((entry) => [
                  entry.decision,
                  entry.decided_by,
                  entry.decided_as,
                  entry.approver_role_key,
                ]),
                [['APPROVED', managerId, 'named-approver', 'quote-desk']],
                'OWNER-APPROVER-1 audit: an approval left no audit row',
              );
              const moved = await world.invoke(
                'custom_quote_action_approve',
                { recordId, expectedRevision: await revision(recordId) },
                { actor: 'buyer' },
              );
              assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
              assert.equal(buyerId === managerId, false);
            },
          );

          await t.test(
            'after the owner names a staff role instead, an older request is decided only by the approver named now',
            async () => {
              const recordId = await create();
              const older = await ask('buyer', recordId);
              await nameRole('quote-lead', 'Quote lead');
              const desk = await fixturePerson(
                [approvePermission],
                'quote-lead',
              );
              assert.equal(
                await decideAs(managerId, recordId, older, 'DECLINED'),
                'notDecidable',
                'OWNER-APPROVER-1 changed-approver: the approver named before the change decided an older request',
              );
              assert.equal((await row(older)).status, 'PENDING');
              assert.equal(
                await decideAs(desk.principalId, recordId, older, 'DECLINED'),
                'decided',
              );
              assert.deepEqual(
                (await audit(older)).map((entry) => [
                  entry.decision,
                  entry.decided_as,
                  entry.approver_role_key,
                ]),
                [['DECLINED', 'named-approver', 'quote-lead']],
                'OWNER-APPROVER-1 audit: a decline left no audit row',
              );
              // A fresh request: the new role's member approves it; the
              // earlier role's member cannot.
              const fresh = await ask('buyer', recordId);
              assert.equal(
                await decideAs(managerId, recordId, fresh, 'APPROVED'),
                'notDecidable',
              );
              assert.equal(
                await decideAs(desk.principalId, recordId, fresh, 'APPROVED'),
                'decided',
              );
            },
          );

          await t.test(
            'the asker never decides their own request while someone else could; the sole owner may',
            async () => {
              const owner = await fixturePerson(
                [approvePermission, transitionPermission],
                'quote-lead',
              );
              const other = await fixturePerson(
                [approvePermission],
                'quote-lead',
              );
              // The owner seat (0192): an active staff account holding the
              // tenant-wide staff-owner role.
              await pool.query(
                `INSERT INTO platform.staff_accounts (tenant_id, environment_id, principal_id, user_handle, display_name, recovery_contact, status)
                 VALUES ($1, $2, $3, decode(md5(random()::text) || md5(random()::text), 'hex'), 'Owner', 'attended handoff', 'active')`,
                [tenantId, environmentId, owner.principalId],
              );
              const seat =
                (
                  await pool.query<{ role_id: string }>(
                    `SELECT role_id::text FROM platform.current_policy_roles
                      WHERE tenant_id = $1 AND environment_id = $2 AND role_key = 'staff-owner' AND revoked_at IS NULL`,
                    [tenantId, environmentId],
                  )
                ).rows[0]?.role_id ?? randomUUID();
              await pool.query(
                `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
                 VALUES ($1, $2, $3, 'staff-owner') ON CONFLICT DO NOTHING`,
                [tenantId, environmentId, seat],
              );
              await pool.query(
                `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                 VALUES ($1, $2, gen_random_uuid(), $3, $4, NULL)`,
                [tenantId, environmentId, owner.principalId, seat],
              );
              const recordId = await create();
              const own = await askAs(owner.principalId, recordId);
              assert.equal(
                await decideAs(owner.principalId, recordId, own, 'APPROVED'),
                'selfRefused',
                'OWNER-APPROVER-1 own-request: the asker decided their own request while another approver could',
              );
              // Nobody else can any more: the other desk member and every
              // earlier fixture member leave the role.
              await pool.query(
                `UPDATE platform.current_policy_memberships m SET revoked_at = clock_timestamp()
                   FROM platform.current_policy_roles r
                  WHERE (r.tenant_id, r.environment_id, r.role_id) = (m.tenant_id, m.environment_id, m.role_id)
                    AND m.tenant_id = $1 AND r.role_key LIKE 'staff-business:quote-lead:%'
                    AND m.principal_id <> $2 AND m.revoked_at IS NULL`,
                [tenantId, owner.principalId],
              );
              assert.equal(other.principalId === owner.principalId, false);
              assert.equal(
                await decideAs(owner.principalId, recordId, own, 'APPROVED'),
                'decided',
                'the sole owner, whom nobody else can relieve, approves their own request',
              );
              const recorded = await row(own);
              assert.equal(recorded.decided_by, owner.principalId);
              assert.equal(recorded.decided_as, 'sole-owner');
              assert.deepEqual(
                (await audit(own)).map((entry) => entry.decided_as),
                ['sole-owner'],
                'OWNER-APPROVER-1 audit: a sole-owner approval left no audit row',
              );
            },
          );
        } finally {
          await runtimePool.end();
          await opened.close();
          await app.close();
        }
      },
    );
  },
);
