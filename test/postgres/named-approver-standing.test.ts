// postgres-suite: postgres-158 (estimate 300 s)
/**
 * APPROVAL-FORM-2, review finding S1: the owner approves alone only while
 * nobody else stands in the role that approves, whatever version of the role
 * they hold. Two ordinary routes leave a person in the role without the
 * Approve right: the approval is taken off and put back, and the person was
 * given the role before it could approve. On both, the owner's own request
 * waits, the page names the person, and each way out it names works.
 *
 * The owner reads over HTTP on a server that shares the application's own
 * gateways. Disclosed fixtures: as named-approver-lapse.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';

const quote = `${NS}:entity.custom_quote`;
const nameField = `${NS}:field.custom_quote_name`;
const approve = `${NS}:operation.custom_quote_action_approve`;
const readRight = `${NS}:permission.custom_quote_read`;
const both = [`${NS}:permission.custom_quote_approve_approve`, readRight];
const FORM = /data-record-approval-decide/u;

test(
  'the owner never approves alone while another person stands in the role that approves',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'named-approver-standing',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'named-approver-standing',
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
          const { runtime } = app;
          const world = worldOver(runtime, String(connection.database));
          const publish = async (...patches: unknown[]) => {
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
          const role = (
            roleKey: string,
            label: string,
            applicationPermissions: readonly string[],
          ) => ({
            kind: 'saveStaffRole',
            role: { roleKey, label, applicationPermissions },
          });
          const on = {
            kind: 'requireApproval',
            entity: quote,
            action: 'Approve',
          };
          const named = (roleKey: string) => ({
            ...on,
            approver: { kind: 'role', roleKey },
          });
          await publish(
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
            on,
          );
          await publish(role('quote-desk', 'Quote desk', both));
          await publish(named('quote-desk'));

          const demo = <T>(run: (view: RequestRuntimeView) => Promise<T>) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              run,
            );
          const [tenantId, environmentId] = await demo(async (view) => [
            view.tenantId,
            view.environmentId,
          ]);
          await withStaffOwner(
            pool,
            connection,
            { tenantId, environmentId },
            async ({ erpHandle, account, give, take }) => {
              const ownerEntry = new AuthenticatedRequestRuntimeEntryAdapter(
                staffRequestEntry(runtimePool, () => ({
                  tenantId,
                  environmentId,
                  digest: digest(erpHandle),
                  foreground: true,
                })),
                new PostgresRequestRuntimeViewService(runtimePool),
                new PostgresCurrentPolicyGateway(runtimePool, []),
              );
              const server = createSurfaceRuntimeServer(ownerEntry, {
                operationGateway: runtime.operationGateway,
                operationMediation: runtime.operationMediation,
                queryGateway: runtime.queryGateway,
                recordApprovals: runtime.recordApprovals,
              });
              await new Promise<void>((resolve) =>
                server.listen(0, '127.0.0.1', resolve),
              );
              const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
              try {
                /** What the owner's record page says about its requests. */
                const page = async (recordId: string) => {
                  const url = new URL('/', base);
                  url.searchParams.set(
                    'surface',
                    `${NS}:surface.custom_quote_detail`,
                  );
                  url.searchParams.set('record', recordId);
                  url.searchParams.set(
                    `${NS}:parameter.custom_quote_get_legal_entity_scope`,
                    COMPANY,
                  );
                  const html = await (await fetch(url)).text();
                  const requests =
                    /<h3>Approval requests<\/h3><ul>([\s\S]*?)<\/ul>/u.exec(
                      html,
                    )?.[1];
                  assert.ok(requests, html.slice(0, 2_000));
                  return requests;
                };
                const at = async (recordId: string) =>
                  (await world.read('custom_quote', recordId)).revision;
                /** A new quote whose move the owner, or a colleague, asks for. */
                const asked = async (by: 'owner' | 'buyer' = 'owner') => {
                  const recordId = randomUUID();
                  await world.invoke(
                    'custom_quote_create',
                    {
                      recordId,
                      legalEntityId: COMPANY,
                      values: { [nameField]: 'Q' },
                    },
                    { actor: 'buyer' },
                  );
                  const expectedRevision = await at(recordId);
                  const ask = (view: RequestRuntimeView) =>
                    runtime.recordApprovals.submit(
                      view,
                      approve,
                      { recordId, expectedRevision },
                      COMPANY,
                    );
                  const approvalId =
                    by === 'owner'
                      ? await ownerEntry.run({}, ask)
                      : await demo(ask);
                  return { recordId, approvalId };
                };
                type Asked = Awaited<ReturnType<typeof asked>>;
                const ownerDecides = ({ approvalId }: Asked) =>
                  ownerEntry.run({}, (view) =>
                    runtime.recordApprovals.decide(
                      view,
                      approvalId,
                      'APPROVED',
                      'reviewed',
                    ),
                  );
                const approvals = new PostgresMoveApprovalService(runtimePool);
                const decides = (
                  principalId: string,
                  { recordId, approvalId }: Asked,
                ) =>
                  demo(async (view) =>
                    approvals.decide(
                      view,
                      await new AuthenticatedRequestEntryAdapter(async () => ({
                        tenantId,
                        environmentId,
                        principalId,
                      })).enter({}),
                      {
                        operationId: approve,
                        recordId,
                        approvalId,
                        decision: 'APPROVED',
                        companyId: COMPANY,
                        reason: 'reviewed',
                      },
                    ),
                  );
                const runs = async ({ recordId }: Asked) =>
                  world
                    .invoke(
                      'custom_quote_action_approve',
                      { recordId, expectedRevision: await at(recordId) },
                      { actor: 'buyer' },
                    )
                    .then(
                      (result) => String(result.outcome),
                      (error: unknown) =>
                        String((error as { code?: unknown }).code ?? error),
                    );
                const basis = async ({ approvalId }: Asked) =>
                  (
                    await pool.query<{ decided_as: string | null }>(
                      'SELECT decided_as FROM platform.record_move_approvals WHERE approval_id=$1',
                      [approvalId],
                    )
                  ).rows[0]!.decided_as;
                /** Nobody but the owner has the right, yet the owner waits. */
                const waitsFor = async (
                  request: Asked,
                  person: string,
                  label: string,
                  route: string,
                ) => {
                  const shown = await page(request.recordId);
                  assert.doesNotMatch(
                    shown,
                    FORM,
                    `${route}: the owner is offered the decision while ${person} stands in the role`,
                  );
                  assert.notEqual(
                    await ownerDecides(request),
                    'decided',
                    `${route}: the owner approved alone while ${person} stands in the role`,
                  );
                  assert.match(
                    shown,
                    new RegExp(
                      `Nobody can approve this now: ${person} holds “${label}” from before it could approve this\\. Give it to them again\\. Or name another role as the approver in Customize\\.`,
                      'u',
                    ),
                    `${route}: the page does not say who must be given the role again`,
                  );
                };

                const lea = await account('Lea Lead');
                const ana = await account('Ana Admin');

                // Route 1: off, then on again with the same name. Lea never
                // left the role; going live without the approval took the
                // right out of the version she holds.
                await give(lea, 'Quote desk');
                const before = await asked();
                assert.match(
                  await page(before.recordId),
                  /Waiting for Lea Lead to decide\./u,
                );
                await publish({ ...on, required: false });
                await publish(named('quote-desk'));
                const own = await asked();
                await waitsFor(own, 'Lea Lead', 'Quote desk', 'off and on');
                // A colleague's request is not the owner's to decide either.
                await waitsFor(
                  await asked('buyer'),
                  'Lea Lead',
                  'Quote desk',
                  'off and on, asked by a colleague',
                );
                // Way out: the role is given again.
                await give(lea, 'Quote desk');
                assert.match(
                  await page(own.recordId),
                  /Waiting for Lea Lead to decide\./u,
                );
                assert.equal(await decides(lea, own), 'decided');
                assert.equal(await runs(own), 'succeeded');
                await take(lea);

                // Route 2: Ana was given the role before it could approve.
                await publish(role('quote-lead', 'Quote lead', [readRight]));
                await give(ana, 'Quote lead');
                await publish(role('quote-lead', 'Quote lead', both));
                await publish(named('quote-lead'));
                const second = await asked();
                await waitsFor(
                  second,
                  'Ana Admin',
                  'Quote lead',
                  'given early',
                );

                // Somebody invited who never signed in is no second person
                // yet. The owner's unused approval ends when they are one.
                const status = (to: string) =>
                  pool.query(
                    'UPDATE platform.staff_accounts SET status=$2 WHERE principal_id=$1',
                    [ana, to],
                  );
                await status('pending');
                assert.equal(await ownerDecides(second), 'decided');
                assert.equal(await basis(second), 'sole-owner');
                await status('active');
                assert.match(
                  await page(second.recordId),
                  /This approval no longer counts: someone else is in the role that approves now, so the owner alone is not enough\. Nobody can approve this now: Ana Admin holds/u,
                  'the page does not say that somebody in the role ended the approval',
                );
                assert.equal(
                  await runs(second),
                  'MODULE_MOVE_APPROVAL_REQUIRED',
                  'the owner’s own approval was used while Ana Admin stands in the role',
                );

                // Way out: another role is named. Nobody else is in it, so
                // the owner is the only person again and may approve alone.
                await publish(named('quote-desk'));
                const alone = await asked();
                assert.match(await page(alone.recordId), FORM);
                assert.equal(await ownerDecides(alone), 'decided');
                assert.equal(await basis(alone), 'sole-owner');
                assert.equal(await runs(alone), 'succeeded');
                const { rows } = await pool.query<{ mb: number }>(
                  `SELECT ((SELECT sum(pg_database_size(oid)) FROM pg_database)
                     + (SELECT sum(size) FROM pg_ls_waldir()))::bigint / 1048576 AS mb`,
                );
                t.diagnostic(
                  'databases and write-ahead log, MB: ' + rows[0]!.mb,
                );
              } finally {
                await new Promise((resolve) => server.close(resolve));
              }
            },
          );
        } finally {
          await runtimePool.end();
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
