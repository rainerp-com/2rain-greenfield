// postgres-suite: postgres-164 (estimate 245 s)
/**
 * OWNER-APPROVER-1, fix round 2: what the pages say and offer when an approval
 * no longer counts (B1), and when nobody can decide a waiting request (B2).
 *
 * - An owner left alone replaces a lapsed approval on the record page, and the
 *   audit holds both decisions. An approval that stands never shows a form.
 * - A request nobody can decide says the true reason, and the owner sees it,
 *   without a form, only while the owner may read the record.
 * - With no approver named, all of it stays as it was (0120).
 *
 * People get their roles by the owner's signed staff decision (0118). The
 * owner reads and presses over HTTP on a second server that shares the
 * application's own gateways. Disclosed fixtures: as named-approver.test.ts.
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
import { answerCards } from '../helpers/approval-cards.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';

const quote = `${NS}:entity.custom_quote`;
const nameField = `${NS}:field.custom_quote_name`;
const approve = `${NS}:operation.custom_quote_action_approve`;
const update = `${NS}:operation.custom_quote_update`;
const readRight = `${NS}:permission.custom_quote_read`;
const all = [
  `${NS}:permission.custom_quote_approve_approve`,
  `${NS}:permission.custom_quote_approve_changes`,
  readRight,
  `${NS}:permission.custom_quote_update`,
];
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
type Actor = 'manager' | 'buyer' | 'owner';

test(
  'a lapsed approval is replaced on the record page, and a request nobody can decide says why',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'named-approver-lapse',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'named-approver-lapse',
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
          const move = { kind: 'requireApproval', entity: quote };
          const edits = { ...move, changes: true, whileIn: ['Sent'] };
          const naming = (roleKey: string) => {
            const approver = { kind: 'role', roleKey };
            return [
              { ...move, action: 'Approve', approver },
              { ...edits, approver },
            ];
          };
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
            { ...move, action: 'Approve' },
            edits,
          );
          await publish(role('quote-desk', 'Quote desk', all));

          const demo = <T>(
            actor: 'manager' | 'buyer',
            run: (view: RequestRuntimeView) => Promise<T>,
          ) =>
            runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              run,
            );
          const [tenantId, environmentId, managerId] = await demo(
            'manager',
            async (view) => [
              view.tenantId,
              view.environmentId,
              view.principalId,
            ],
          );

          await withStaffOwner(
            pool,
            connection,
            { tenantId, environmentId },
            async ({ owner, erpHandle, account, give, take }) => {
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
              const ownerServer = createSurfaceRuntimeServer(ownerEntry, {
                operationGateway: runtime.operationGateway,
                operationMediation: runtime.operationMediation,
                queryGateway: runtime.queryGateway,
                recordApprovals: runtime.recordApprovals,
              });
              await new Promise<void>((resolve) =>
                ownerServer.listen(0, '127.0.0.1', resolve),
              );
              const ownerBase = `http://127.0.0.1:${String((ownerServer.address() as AddressInfo).port)}`;
              try {
                const as = <T>(
                  actor: Actor,
                  run: (view: RequestRuntimeView) => Promise<T>,
                ) =>
                  actor === 'owner'
                    ? ownerEntry.run({}, run)
                    : demo(actor, run);
                const http = async (
                  actor: Actor,
                  query: Record<string, string>,
                  form?: Record<string, string>,
                ) => {
                  const url = new URL(
                    '/',
                    actor === 'owner' ? ownerBase : app.baseUrl,
                  );
                  for (const [key, value] of Object.entries(query))
                    url.searchParams.set(key, value);
                  const response = await fetch(url, {
                    headers: {
                      origin: url.origin,
                      cookie: `northstar-demo-actor=${actor}`,
                    },
                    ...(form
                      ? { method: 'POST', body: new URLSearchParams(form) }
                      : {}),
                  });
                  const html = await response.text();
                  assert.equal(response.status, 200, html.slice(0, 2_000));
                  return html;
                };
                const listPage = (actor: Actor) =>
                  as(actor, (view) => answerCards(runtime, view));
                /** The requests a person's record page lists, each its own text. */
                const entries = async (actor: Actor, recordId: string) => {
                  const html = await http(actor, {
                    surface: `${NS}:surface.custom_quote_detail`,
                    record: recordId,
                    [`${NS}:parameter.custom_quote_get_legal_entity_scope`]:
                      COMPANY,
                  });
                  assert.ok(
                    html.includes(recordId),
                    'the record page did not open',
                  );
                  return (
                    /<h3>Approval requests<\/h3><ul>([\s\S]*?)<\/ul>/u.exec(
                      html,
                    )?.[1] ?? ''
                  );
                };
                const press = (actor: Actor, approvalId: string) =>
                  http(
                    actor,
                    { recordApprovals: '' },
                    {
                      approvalId,
                      decision: 'APPROVED',
                      reason: `${actor} reviewed the quote`,
                    },
                  );
                const decide = (actor: Actor, approvalId: string) =>
                  as(actor, (view) =>
                    runtime.recordApprovals.decide(
                      view,
                      approvalId,
                      'APPROVED',
                      'reviewed',
                    ),
                  );
                const listed = async (actor: Actor, approvalId: string) =>
                  (
                    await as(actor, (view) =>
                      runtime.recordApprovals.worklist(view),
                    )
                  ).some((request) => request.approvalId === approvalId);
                const revision = async (recordId: string) =>
                  (await world.read('custom_quote', recordId)).revision;
                const create = async () => {
                  const recordId = randomUUID();
                  const created = await world.invoke(
                    'custom_quote_create',
                    {
                      recordId,
                      legalEntityId: COMPANY,
                      values: { [nameField]: 'Q' },
                    },
                    { actor: 'buyer' },
                  );
                  assert.equal(created.outcome, 'succeeded');
                  return recordId;
                };
                const ask = async (actor: Actor, recordId: string) => {
                  const expectedRevision = await revision(recordId);
                  return as(actor, (view) =>
                    runtime.recordApprovals.submit(
                      view,
                      approve,
                      { recordId, expectedRevision },
                      COMPANY,
                    ),
                  );
                };
                const run = async (recordId: string, at: number) =>
                  world
                    .invoke(
                      'custom_quote_action_approve',
                      { recordId, expectedRevision: at },
                      { actor: 'buyer' },
                    )
                    .then(
                      (result) => String(result.outcome),
                      (error: unknown) =>
                        String((error as { code?: unknown }).code ?? error),
                    );
                const approvals = new PostgresMoveApprovalService(runtimePool);
                /** Someone without a demo sign-in decides, by the same service. */
                const decideAs = (
                  principalId: string,
                  recordId: string,
                  approvalId: string,
                ) =>
                  demo('buyer', async (view) =>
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
                const audit = async (approvalId: string) =>
                  (
                    await pool.query<{
                      decision: string;
                      decided_by: string;
                      decided_as: string | null;
                      departures: { name: string }[] | null;
                    }>(
                      `SELECT decision, decided_by::text, decided_as, departures
                         FROM platform.record_move_approval_decisions
                        WHERE approval_id=$1 ORDER BY recorded_at`,
                      [approvalId],
                    )
                  ).rows;
                const FORM = /data-record-approval-decide/u;

                const mo = await account('Mo Manager', managerId);
                const lea = await account('Lea Lead');
                const ana = await account('Ana Admin');

                await t.test(
                  'with no approver named, a lapsed approval is listed, offered and said as before',
                  async () => {
                    const recordId = await create();
                    const approvalId = await ask('owner', recordId);
                    // Waiting: the asker's own page adds nothing.
                    const waiting = await entries('owner', recordId);
                    assert.match(waiting, />Pending</u);
                    assert.doesNotMatch(waiting, /data-approval-decider/u);
                    assert.doesNotMatch(waiting, FORM);
                    await give(lea, 'Quote desk');
                    assert.equal(
                      await decideAs(lea, recordId, approvalId),
                      'decided',
                    );
                    assert.equal(await listed('manager', approvalId), false);
                    await take(lea);
                    for (const actor of ['owner', 'manager'] as const) {
                      const lapsed = await entries(actor, recordId);
                      assert.match(lapsed, />Approved</u);
                      assert.doesNotMatch(lapsed, /data-approval-decider/u);
                      assert.doesNotMatch(lapsed, FORM);
                    }
                    // 0120: another holder replaces it from the list; the
                    // asker is neither offered it nor able to.
                    assert.equal(await listed('owner', approvalId), false);
                    assert.equal(
                      await decide('owner', approvalId),
                      'notDecidable',
                    );
                    assert.match(
                      await listPage('manager'),
                      /that approval no longer counts\. Your yes replaces it\.[\s\S]*data-step-ask/u,
                    );
                    await press('manager', approvalId);
                    assert.deepEqual(
                      (await audit(approvalId)).map((one) => one.decided_as),
                      ['holder', 'holder'],
                    );
                  },
                );

                await publish(...naming('quote-desk'));
                const older = await create();

                await t.test(
                  'the only holder of the role asked: the page says so, and the owner sees it without a form',
                  async () => {
                    await give(mo, 'Quote desk');
                    const recordId = await create();
                    const approvalId = await ask('manager', recordId);
                    const said =
                      /Nobody can approve this now: the only person in [^<]+ who holds “Quote desk” is the one who asked\. Give “Quote desk” to someone else\./u;
                    for (const actor of ['manager', 'owner'] as const) {
                      const shown = await entries(actor, recordId);
                      assert.match(
                        shown,
                        said,
                        `OWNER-APPROVER-1 nobody: the page does not tell the ${actor} why nobody can approve`,
                      );
                      assert.doesNotMatch(shown, FORM);
                      const list = await listPage(actor);
                      assert.match(list, said);
                      assert.doesNotMatch(list, /data-step-ask/u);
                    }
                    // Shown is not decided: the owner may not decide it.
                    assert.equal(
                      await decide('owner', approvalId),
                      'notDecidable',
                    );
                    // A holder outside the role is not shown a waiting request.
                    assert.equal(await entries('buyer', recordId), '');
                    assert.equal(await listed('buyer', approvalId), false);
                    // The owner sees it only while the owner may read it.
                    const reading = (revoked: string) =>
                      pool.query(
                        `UPDATE platform.current_policy_permission_grants g SET revoked_at=${revoked}
                           FROM platform.current_policy_memberships m
                          WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                            AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND g.permission_id=$4`,
                        [tenantId, environmentId, owner, readRight],
                      );
                    assert.ok((await reading('clock_timestamp()')).rowCount);
                    assert.equal(
                      await listed('owner', approvalId),
                      false,
                      'the owner was shown a request on a record the owner may not read',
                    );
                    await reading('NULL');
                    assert.equal(await listed('owner', approvalId), true);

                    // What the sentence says to do works.
                    await give(lea, 'Quote desk');
                    assert.equal(await listed('owner', approvalId), false);
                    assert.match(
                      await entries('manager', recordId),
                      /Waiting for Lea Lead to decide\./u,
                    );
                    const at = await revision(recordId);
                    await decideAs(lea, recordId, approvalId);
                    assert.equal(await run(recordId, at), 'succeeded');
                    await decideAs(lea, older, await ask('buyer', older));
                    await take(lea);

                    // The same for a proposed change, which the owner sees.
                    const proposal = {
                      recordId,
                      expectedRevision: await revision(recordId),
                      patch: { [nameField]: 'Proposed 777' },
                    };
                    const changeId = await as('manager', (view) =>
                      runtime.recordApprovals.submit(
                        view,
                        update,
                        proposal,
                        COMPANY,
                      ),
                    );
                    const change = await entries('owner', recordId);
                    assert.match(change, /Proposed 777/u);
                    assert.match(change, said);
                    assert.doesNotMatch(change, FORM);
                    assert.equal(
                      await decide('owner', changeId),
                      'notDecidable',
                    );
                    assert.equal(
                      (await world.read('custom_quote', recordId)).values[
                        nameField
                      ],
                      'Q',
                    );
                  },
                );

                await publish(role('quote-lead', 'Quote lead', [readRight]));
                await give(ana, 'Quote lead');
                await publish(role('quote-lead', 'Quote lead', all));
                await publish(...naming('quote-lead'));

                await t.test(
                  'a holder given the role before it could approve is named; no holder is said only when true',
                  async () => {
                    assert.match(
                      await entries('buyer', older),
                      /No longer counts<[\s\S]*This approval no longer counts: the application changed after it was given, so it must be asked for again\./u,
                    );
                    const recordId = await create();
                    const approvalId = await ask('buyer', recordId);
                    const said =
                      /Nobody can approve this now: Ana Admin holds “Quote lead” from before it could approve this\. Give it to them again\./u;
                    assert.match(await entries('buyer', recordId), said);
                    const shown = await entries('owner', recordId);
                    assert.match(shown, said);
                    assert.doesNotMatch(shown, FORM);
                    assert.match(await listPage('owner'), said);
                    await give(ana, 'Quote lead');
                    assert.match(
                      await entries('buyer', recordId),
                      /Waiting for Ana Admin to decide\./u,
                    );
                    assert.equal(await listed('owner', approvalId), false);
                    await take(ana);
                    for (const actor of ['buyer', 'owner'] as const)
                      assert.match(
                        await entries(actor, recordId),
                        /Nobody can approve this now: no one in [^<]+ holds “Quote lead”\./u,
                      );
                  },
                );

                await t.test(
                  'an owner left alone replaces a lapsed approval on the record page, and the move runs',
                  async () => {
                    await give(mo, 'Quote lead');
                    const recordId = await create();
                    const at = await revision(recordId);
                    const approvalId = await ask('owner', recordId);
                    await press('manager', approvalId);
                    // It stands: said as approved, and no one is given a form.
                    for (const actor of [
                      'owner',
                      'manager',
                      'buyer',
                    ] as const) {
                      const stands = await entries(actor, recordId);
                      assert.match(
                        stands,
                        />Approved</u,
                        'a holder outside the role cannot read the decided history',
                      );
                      assert.doesNotMatch(stands, /no longer counts/u);
                      assert.doesNotMatch(
                        stands,
                        FORM,
                        'an approval that stands offers a form',
                      );
                    }
                    // Mo leaves the role, but still holds the right elsewhere.
                    await take(mo);
                    const stuck = await entries('owner', recordId);
                    assert.match(
                      stuck,
                      /No longer counts<[\s\S]*This approval no longer counts: Mo Manager may no longer approve it\. Nobody can approve this now: no one in/u,
                    );
                    assert.doesNotMatch(stuck, FORM);
                    // Mo leaves altogether (the demo roles are not staff roles).
                    await pool.query(
                      `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
                      [tenantId, environmentId, mo],
                    );
                    assert.equal(await run(recordId, at), REQUIRED);
                    const reader = await entries('buyer', recordId);
                    assert.match(
                      reader,
                      /Mo Manager may no longer approve it\. Waiting for Olive Owner to replace it\./u,
                    );
                    assert.doesNotMatch(reader, FORM);
                    const offered = await entries('owner', recordId);
                    assert.match(
                      offered,
                      /This approval no longer counts: Mo Manager may no longer approve it\./u,
                    );
                    assert.match(offered, FORM);
                    assert.match(offered, />Replace approval</u);
                    assert.ok(offered.includes(`value="${approvalId}"`));
                    await press('owner', approvalId);
                    const decisions = await audit(approvalId);
                    assert.deepEqual(
                      decisions.map((one) => [
                        one.decision,
                        one.decided_by,
                        one.decided_as,
                      ]),
                      [
                        ['APPROVED', mo, 'named-approver'],
                        ['APPROVED', owner, 'sole-owner'],
                      ],
                      'OWNER-APPROVER-1 replace: the owner, the only person who may approve, could not replace a lapsed approval',
                    );
                    assert.ok(
                      decisions[1]!.departures?.some(
                        ({ name }) => name === 'Mo Manager',
                      ),
                      'the replacement does not name Mo as gone',
                    );
                    // Another person can approve again: the owner's lapses.
                    await give(ana, 'Quote lead');
                    const again = await entries('owner', recordId);
                    assert.match(
                      again,
                      /Approved by the person who asked; nobody else checked it\.[\s\S]*This approval no longer counts: someone else holds the right to approve now, so the owner alone is not enough\. Waiting for Ana Admin to replace it\./u,
                    );
                    assert.doesNotMatch(again, FORM);
                    await take(ana);
                    assert.equal(await run(recordId, at), 'succeeded');
                    assert.match(
                      await entries('buyer', recordId),
                      />Applied</u,
                    );
                  },
                );
              } finally {
                await new Promise((resolve) => ownerServer.close(resolve));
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
