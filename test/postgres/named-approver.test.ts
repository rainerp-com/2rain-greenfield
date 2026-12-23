// postgres-suite: postgres-303 (estimate 290 s)
/**
 * OWNER-APPROVER-1 (gap G11): the owner names who approves a record's
 * approval step, in Customize, and only that approver decides.
 *
 * Changes are published through the Customize draft-review-publish path (the
 * path the AI drafter and the visual builder share). People join and leave
 * staff roles through the product's own path: the owner's signed staff
 * decision, applied by the verifier (0118), so every role is held in one
 * company. The named approver reads and decides on the record page (its own
 * form, posted over HTTP); a holder of the Approve right outside the role, a
 * holder in another company and an AI employee cannot. With no approver named
 * the asker is refused, owner or not. Where one is named the owner may decide
 * only while no other person holds the Approve right by any route (ADR-0006,
 * 2026-12-21), and the decision records who lost that right. Each silent-harm
 * claim has a case in test/evidence/OWNER-APPROVER-1.expected-red.json.
 *
 * Disclosed fixture setup: the staff accounts and the owner's session are
 * rows (no passkey ceremony), the demo manager and buyer act by cookie and
 * also hold the demo roles, and the AI employee's role is a policy row.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { stagedChangeApplication } from '../../packages/postgres-provider/src/move-approval.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { approvalDeciderSentence } from '../../packages/runtime/src/record-approvals.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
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
const approveRight = `${NS}:permission.custom_quote_approve_approve`;
const changesRight = `${NS}:permission.custom_quote_approve_changes`;
const readRight = `${NS}:permission.custom_quote_read`;
const updateRight = `${NS}:permission.custom_quote_update`;
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';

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
            {
              kind: 'requireApproval',
              entity: quote,
              changes: true,
              whileIn: ['Sent'],
            },
          ]);
          const naming = (roleKey: string) => {
            const approver = { kind: 'role', roleKey };
            return [
              {
                kind: 'requireApproval',
                entity: quote,
                action: 'Approve',
                approver,
              },
              {
                kind: 'requireApproval',
                entity: quote,
                changes: true,
                whileIn: ['Sent'],
                approver,
              },
            ];
          };
          const saveRole = (
            roleKey: string,
            label: string,
            applicationPermissions: readonly string[],
          ) =>
            publish([
              {
                kind: 'saveStaffRole',
                role: { roleKey, label, applicationPermissions },
              },
            ]);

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
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return recordId;
          };
          const revision = async (recordId: string) =>
            (await world.read('custom_quote', recordId)).revision;
          const move = async (recordId: string, at?: number) =>
            world
              .invoke(
                'custom_quote_action_approve',
                {
                  recordId,
                  expectedRevision: at ?? (await revision(recordId)),
                },
                { actor: 'buyer' },
              )
              .then(
                (result) => String(result.outcome),
                (error: unknown) =>
                  String((error as { code?: unknown }).code ?? error),
              );
          /** The buyer asks, through the gateway the record page's task uses. */
          const ask = async (recordId: string) => {
            const expectedRevision = await revision(recordId);
            return viewAs('buyer', (view) =>
              app.runtime.recordApprovals.submit(view, approve, {
                recordId,
                expectedRevision,
              }),
            );
          };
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
                departures: { name: string; how: string }[] | null;
              }>(
                `SELECT decision, decided_by::text, decided_as, approver_role_key, departures
                   FROM platform.record_move_approval_decisions
                  WHERE approval_id = $1 ORDER BY recorded_at`,
                [approvalId],
              )
            ).rows;
          const page = async (actor: 'manager' | 'buyer', recordId: string) => {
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
            const response = await fetch(url, {
              headers: { cookie: `northstar-demo-actor=${actor}` },
            });
            return response.text();
          };
          /** Post the record page's decision form, as the browser would. */
          const press = async (
            actor: 'manager' | 'buyer',
            approvalId: string,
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
                decision: 'APPROVED',
                reason: `${actor} reviewed the quote`,
              }),
            });
            assert.equal(response.status, 200);
          };
          const formOf = (html: string, approvalId: string) =>
            html.includes('data-record-approval-decide') &&
            html.includes(`name="approvalId" value="${approvalId}"`);
          /** The request's own entry in the record page's list. */
          const entryOf = (html: string, approvalId: string) =>
            html
              .split('<li>')
              .find((part) => part.includes(`value="${approvalId}"`)) ?? '';

          const approvals = new PostgresMoveApprovalService(runtimePool);
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })).enter({});
          /** A person's decision, through the same approval service. */
          const decideAs = (
            principalId: string,
            recordId: string,
            approvalId: string,
            decision: 'APPROVED' | 'DECLINED' = 'APPROVED',
          ) =>
            viewAs('buyer', async (view) =>
              approvals.decide(view, await contextFor(principalId), {
                operationId: approve,
                recordId,
                approvalId,
                decision,
                companyId: COMPANY,
                reason: 'reviewed',
              }),
            );

          await withStaffOwner(
            pool,
            connection,
            { tenantId, environmentId },
            async ({ owner, erpHandle, account, give, take }) => {
              /** The owner, signed in on the ERP. */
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
              const ownerAsks = async (recordId: string) => {
                const expectedRevision = await revision(recordId);
                return ownerEntry.run({}, (view) =>
                  app.runtime.recordApprovals.submit(
                    view,
                    approve,
                    { recordId, expectedRevision },
                    COMPANY,
                  ),
                );
              };
              const ownerDecides = (approvalId: string) =>
                ownerEntry.run({}, (view) =>
                  app.runtime.recordApprovals.decide(
                    view,
                    approvalId,
                    'APPROVED',
                    'I checked it',
                  ),
                );
              /** What the record's history tells the owner about a request. */
              const ownerReads = (recordId: string, approvalId: string) =>
                ownerEntry.run({}, async (view) => {
                  const found = (
                    await app.runtime.recordApprovals.history(view, {
                      entityId: quote,
                      recordId,
                      companyId: COMPANY,
                    })
                  ).find((request) => request.approvalId === approvalId);
                  assert.ok(found, 'the owner’s request left the history');
                  return approvalDeciderSentence(found);
                });

              await t.test(
                'with no approver named the asker is refused, a sole owner too',
                async () => {
                  const recordId = await create();
                  const own = await ownerAsks(recordId);
                  assert.equal(
                    await ownerDecides(own),
                    'selfRefused',
                    'OWNER-APPROVER-1 unnamed: a sole owner decided their own request where no approver is named',
                  );
                  assert.equal((await row(own)).status, 'PENDING');
                  assert.equal(await move(recordId), REQUIRED);
                },
              );

              // A role that could never approve is refused when it is named.
              await saveRole('quote-desk', 'Quote desk', [approveRight]);
              const unable = await service.draft(
                {
                  kind: 'changeSet',
                  patches: naming('quote-desk'),
                } as Parameters<typeof service.draft>[0],
                'visualBuilder',
              );
              assert.notEqual(unable.status, 'drafted');
              assert.match(
                JSON.stringify(unable),
                /Quote desk.*may not.*custom_quote_read/u,
              );
              const all = [approveRight, changesRight, readRight, updateRight];
              await saveRole('quote-desk', 'Quote desk', all);
              await publish(naming('quote-desk'));

              const manager = await account('Mo Manager', managerId);
              await give(manager, 'Quote desk');
              const ana = await account('Ana Admin');
              await give(ana, 'Admin');
              const lea = await account('Lea Lead');
              const otherCompany = randomUUID();
              await world.invoke('legal_entity_create', {
                recordId: otherCompany,
                values: {
                  [`${NS}:field.legal_entity_code`]: 'BRANCH-B',
                  [`${NS}:field.legal_entity_name`]: 'Second branch',
                  [`${NS}:field.legal_entity_is_default`]: false,
                  [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                },
              });
              const bo = await account('Bo Branch');
              await give(bo, 'Quote desk', otherCompany);
              // An AI employee holding the named role in this company.
              const ai = randomUUID();
              await pool.query(
                `INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by)
               VALUES($1,$2,$3,'Rae',$4)`,
                [tenantId, environmentId, ai, owner],
              );
              await pool.query(
                `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,legal_entity_id
                 FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND staff_company_assignment AND revoked_at IS NULL`,
                [tenantId, environmentId, ai, manager],
              );

              await t.test(
                'the named person decides on the record page; a holder who is not named cannot',
                async () => {
                  const recordId = await create();
                  const approvalId = await ask(recordId);
                  assert.equal(
                    (await row(approvalId)).approver_role_key,
                    'quote-desk',
                    'the request records the approver named when it was asked',
                  );
                  for (const [who, person] of [
                    ['a holder of the Approve right outside the role', ana],
                    ['a holder of the role in another company', bo],
                    ['an AI employee holding the role', ai],
                  ] as const)
                    assert.equal(
                      await decideAs(person, recordId, approvalId),
                      'notDecidable',
                      `OWNER-APPROVER-1 not-named: ${who} decided`,
                    );
                  await press('buyer', approvalId);
                  assert.equal(
                    (await row(approvalId)).status,
                    'PENDING',
                    'a press by a person who is not named decided',
                  );
                  const asker = await page('buyer', recordId);
                  assert.equal(formOf(asker, approvalId), false);
                  assert.match(
                    asker,
                    /Waiting for Mo Manager to decide\./u,
                    'OWNER-APPROVER-1 names: the page does not name who can decide',
                  );
                  const html = await page('manager', recordId);
                  assert.ok(
                    formOf(html, approvalId),
                    'the named approver sees the request and its form on the record page',
                  );
                  assert.match(
                    entryOf(html, approvalId),
                    /<strong>Approve<\/strong>[\s\S]*Requested by/u,
                  );
                  await press('manager', approvalId);
                  assert.deepEqual(
                    (await audit(approvalId)).map((entry) => [
                      entry.decision,
                      entry.decided_by,
                      entry.decided_as,
                      entry.approver_role_key,
                      entry.departures,
                    ]),
                    [
                      [
                        'APPROVED',
                        managerId,
                        'named-approver',
                        'quote-desk',
                        null,
                      ],
                    ],
                    'OWNER-APPROVER-1 audit: an approval left no audit row',
                  );
                  // The approval counts only while its decider is still named.
                  await take(manager);
                  const used = await move(recordId);
                  await give(manager, 'Quote desk');
                  assert.equal(
                    used,
                    REQUIRED,
                    'OWNER-APPROVER-1 consume: an approval by a person who left the named role was used',
                  );
                  assert.equal(await move(recordId), 'succeeded');
                },
              );

              await t.test(
                'a proposed change is applied only by the named approver, who sees what is proposed',
                async () => {
                  const sent = await create();
                  await press('manager', await ask(sent));
                  assert.equal(await move(sent), 'succeeded');
                  const expectedRevision = await revision(sent);
                  const input = {
                    recordId: sent,
                    expectedRevision,
                    patch: { [nameField]: 'Proposed 777' },
                  };
                  const approvalId = await ownerEntry.run({}, (view) =>
                    app.runtime.recordApprovals.submit(
                      view,
                      update,
                      input,
                      COMPANY,
                    ),
                  );
                  // The buyer holds the right to approve changes, outside the
                  // role: the write itself refuses them, whatever a page offers.
                  const applied = await viewAs('buyer', (view) =>
                    stagedChangeApplication.run(
                      {
                        approvalId,
                        operationId: update,
                        recordId: sent,
                        company: COMPANY,
                        reason: null,
                      },
                      () =>
                        app.runtime.operationGateway.invoke(
                          view,
                          {
                            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId: update,
                            input,
                            idempotencyKey: randomUUID(),
                            confirmationGrant: null,
                          },
                          app.runtime.operationMediation.issueInvocation(
                            view,
                            'UI',
                          ),
                        ),
                    ),
                  ).then(
                    (result) => String(result.outcome),
                    (error: unknown) =>
                      String((error as { code?: unknown }).code ?? error),
                  );
                  assert.equal(
                    applied,
                    'MODULE_CHANGE_APPROVAL_NOT_DECIDABLE',
                    'OWNER-APPROVER-1 change: a person who is not named applied a proposed change',
                  );
                  assert.equal((await row(approvalId)).status, 'PENDING');
                  const shown = entryOf(
                    await page('manager', sent),
                    approvalId,
                  );
                  assert.match(shown, /Proposed 777/u);
                  assert.match(shown, /<dt>Name<\/dt>/u);
                  assert.match(
                    shown,
                    /<dt>Requested by<\/dt><dd>Olive Owner<\/dd>/u,
                  );
                  await press('manager', approvalId);
                  assert.equal(
                    (await world.read('custom_quote', sent)).values[nameField],
                    'Proposed 777',
                  );
                  assert.deepEqual(
                    (await audit(approvalId)).map((entry) => [
                      entry.decision,
                      entry.decided_as,
                    ]),
                    [['CONSUMED', 'named-approver']],
                    'OWNER-APPROVER-1 audit: an applied change left no audit row',
                  );
                },
              );

              await t.test(
                'after the owner names a staff role instead, an older request is decided only by the approver named now',
                async () => {
                  const recordId = await create();
                  const older = await ask(recordId);
                  await saveRole('quote-lead', 'Quote lead', all);
                  await publish(naming('quote-lead'));
                  await give(lea, 'Quote lead');
                  assert.equal(
                    await decideAs(manager, recordId, older, 'DECLINED'),
                    'notDecidable',
                    'OWNER-APPROVER-1 changed-approver: the approver named before the change decided an older request',
                  );
                  assert.equal((await row(older)).status, 'PENDING');
                  assert.equal(
                    await decideAs(lea, recordId, older, 'DECLINED'),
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
                },
              );

              await t.test(
                'the asker never decides their own request while someone else could; the sole owner may',
                async () => {
                  const recordId = await create();
                  const own = await ownerAsks(recordId);
                  assert.equal(
                    await ownerDecides(own),
                    'selfRefused',
                    'OWNER-APPROVER-1 own-request: the asker decided their own request while the named approver could',
                  );
                  assert.equal(
                    await ownerReads(recordId, own),
                    'Waiting for Lea Lead to decide.',
                    'OWNER-APPROVER-1 names: the asker is not told who can decide',
                  );
                  // The role is emptied; Ana and the manager still hold the
                  // Approve right by other roles, so the owner still may not.
                  await take(lea);
                  assert.equal(
                    await ownerDecides(own),
                    'selfRefused',
                    'OWNER-APPROVER-1 any-route: the owner decided their own request while another person held the Approve right',
                  );
                  const waiting = await create();
                  const buyers = await ask(waiting);
                  assert.match(
                    await page('buyer', waiting),
                    /Nobody can approve this now: no one in [^<]+ holds “Quote lead”\./u,
                  );
                  // Storage refuses a self-decision that states no basis.
                  await assert.rejects(
                    pool.query(
                      `UPDATE platform.record_move_approvals SET status='APPROVED', decided_by=requested_by, decided_at=clock_timestamp()
                      WHERE approval_id=$1`,
                      [own],
                    ),
                    (error: { code?: string; constraint?: string }) =>
                      error.code === '23514' &&
                      error.constraint === 'record_move_approvals_not_own',
                    'OWNER-APPROVER-1 storage: a self-approval with no basis was stored',
                  );
                  // Read as the manager, before the manager leaves every role.
                  const at = await revision(recordId);
                  await take(ana);
                  await take(manager);
                  // The demo roles are not staff roles; the manager leaves them.
                  await pool.query(
                    `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                    WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
                    [tenantId, environmentId, manager],
                  );
                  // The AI employee still holds the right and does not count.
                  assert.equal(
                    await ownerDecides(own),
                    'decided',
                    'the owner, the only person who may approve, could not',
                  );
                  const [recorded] = await audit(own);
                  assert.equal(
                    recorded?.decided_as,
                    'sole-owner',
                    'OWNER-APPROVER-1 audit: a sole-owner approval left no audit row',
                  );
                  assert.deepEqual(
                    recorded.departures?.map(({ name }) => name).sort(),
                    ['Ana Admin', 'Lea Lead', 'Mo Manager'],
                    'OWNER-APPROVER-1 departures: the sole-owner decision does not say who lost the right',
                  );
                  assert.match(
                    (await ownerReads(recordId, own))!,
                    /^Approved by the person who asked; nobody else checked it\. Lost the right to approve in the last 30 days: .*Lea Lead \(removed from the role by Olive Owner, \d{4}-\d\d-\d\d\)/u,
                  );
                  // Not yet used, it stops counting once another person can.
                  await give(ana, 'Admin');
                  assert.equal(
                    await move(recordId, at),
                    REQUIRED,
                    'OWNER-APPROVER-1 stands: a sole-owner approval was used after another person could approve',
                  );
                  await take(ana);
                  assert.equal(await move(recordId, at), 'succeeded');
                  // Another person's request, the owner outside the role.
                  assert.equal(await ownerDecides(buyers), 'decided');
                  assert.match(
                    (await ownerReads(waiting, buyers))!,
                    /^Approved by the owner; nobody else could decide it\./u,
                  );
                },
              );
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
