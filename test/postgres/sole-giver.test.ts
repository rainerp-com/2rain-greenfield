// postgres-suite: postgres-780 (estimate 176 s)
/**
 * SOLE-GIVER-1 on PostgreSQL: the only person of a company who can give rights
 * gives themself the right to correct time, and nothing else, and corrects a
 * forgotten clock-out with it. Every other role, a second person who can give
 * rights, and a role that later holds more, are refused.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  FIXES_AND_READS,
  FIXES_BOTH,
  FIXES_VISITS,
  READ,
  READS,
  roleOf,
  soleGiverApplication,
} from '../helpers/sole-giver-fixture.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';
import { VISIT } from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { outcome } from '../helpers/time-clock-world.js';
import {
  CORRECT,
  CORRECT_PERMISSION,
} from '../helpers/time-corrections-fixture.js';
import { named } from '../helpers/time-correctors.js';
import { settle, waiters } from '../helpers/write-fence-race.js';

const SOMEONE =
  /^Someone else can give rights in this company, so ask them.*If they cannot give it, because they do not hold it themself, give this role to someone else, who then corrects the time\.$/u;
const ONLY_THIS =
  /^You can give yourself only a role that holds the right to correct time and nothing else/u;

test('the only person who can give rights gives themself Correct time, and nothing else', async (t) => {
  const { compiled } = soleGiverApplication();
  await withEphemeralPostgres(
    'sole-giver',
    async ({ connection, pool }) => {
      const database = String(connection.database);
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
      const tenantSlug = 'sole-giver';
      const runtime = await openComposedApplicationRuntime({
        compiledApplication: compiled,
        databaseUrl,
        tenantSlug,
      });
      const s = await timeBillingWorld(
        tenantSlug,
        compiled,
        Object.assign(worldOver(runtime, database, databaseUrl, tenantSlug), {
          close: () => runtime.close(),
        }),
      );
      const { w } = s;
      const scope = { tenantId: w.tenant, environmentId: w.environment };
      try {
        await withStaffOwner(
          pool,
          connection,
          scope,
          async ({ owner, erpHandle, signedIn, account, give }) => {
            const { identity, handle, sign, apply } = signedIn;
            const versionOf = async (label: string) => {
              const role = (
                await identity.companyRoleChoices(COMPANY, handle)
              ).find((one) => one.label === label);
              assert.ok(role, `no role ${label}`);
              return role.version;
            };
            const toMyself = async (
              label: string,
              company: string = COMPANY,
            ) => ({
              kind: 'grant' as const,
              outcome: 'grant' as const,
              company,
              targets: [owner, await versionOf(label)],
            });
            /** The review's words, or the sentence of its refusal. */
            const review = async (label: string, company: string = COMPANY) =>
              identity
                .reviewInWords(await toMyself(label, company), handle)
                .then(
                  (reviewed) => String(reviewed.words),
                  (error: Error & { hint?: string }) => {
                    assert.equal(error.message, 'decision authority refused');
                    return error.hint ?? 'refused without a word';
                  },
                );
            const giveMyself = async (
              label: string,
              company: string = COMPANY,
            ) => {
              const selection = await toMyself(label, company);
              return apply(selection, await sign(selection));
            };
            const held = async (company: string = COMPANY) =>
              (
                await pool.query<{ key: string }>(
                  `SELECT split_part(r.role_key,':',2) AS key FROM platform.current_policy_memberships m
                     JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
                    WHERE (m.tenant_id,m.environment_id,m.principal_id,m.legal_entity_id)=($1,$2,$3,$4)
                      AND m.staff_company_assignment AND m.revoked_at IS NULL`,
                  [w.tenant, w.environment, owner, company],
                )
              ).rows.map(({ key }) => key);
            const status = (person: string, to: string) =>
              pool.query(
                'UPDATE platform.staff_accounts SET status=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
                [w.tenant, w.environment, person, to],
              );

            // Every part starts with the owner alone and without a role.
            t.beforeEach(async () => {
              await pool.query(
                `UPDATE platform.staff_accounts SET status='inactive'
                  WHERE (tenant_id,environment_id)=($1,$2) AND principal_id<>ALL($3::uuid[]) AND status<>'inactive'`,
                [
                  w.tenant,
                  w.environment,
                  [owner, w.ana.principal, w.ben.principal],
                ],
              );
              await pool.query(
                `UPDATE platform.current_policy_memberships SET revoked_at=now()
                  WHERE principal_id=$1 AND staff_company_assignment AND revoked_at IS NULL`,
                [owner],
              );
            });

            // A forgotten clock-out: 2:00 stands where 1:30 was worked.
            const visit = await s.visit('Forgotten clock-out', '64');
            const entryId = await s.clocked(
              w.ben,
              VISIT,
              visit,
              '2025-01-06T16:00:00Z',
              120,
            );
            const { documentId } = await s.press(VISIT, visit);
            assert.equal(
              (await s.issue(documentId!, '128')).outcome,
              'succeeded',
            );
            const billed = await s.lines(documentId!);
            const seconds = async () =>
              (await w.entries('manager', VISIT, visit)).map(
                (one) => one.seconds,
              );
            const ownerEntry = new AuthenticatedRequestRuntimeEntryAdapter(
              staffRequestEntry(w.runtimePool, () => ({
                ...scope,
                digest: digest(erpHandle),
                foreground: true,
              })),
              new PostgresRequestRuntimeViewService(w.runtimePool),
              new PostgresCurrentPolicyGateway(w.runtimePool, []),
            );
            const correct = (reason = 'Forgot to clock out') =>
              outcome(
                ownerEntry.run({}, async (view) => {
                  const done = await runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: `${NS}:operation.${CORRECT(VISIT)}`,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: null,
                      input: {
                        recordId: visit,
                        arguments: {
                          act: 'correct',
                          reason,
                          entryId,
                          entryRevision: 2,
                          startedAt: '2025-01-06T09:00',
                          endedAt: '2025-01-06T10:30',
                        },
                      },
                    },
                    runtime.operationMediation.issueInvocation(view, 'UI'),
                  );
                  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
                }),
              );

            await t.test('no other right can be self-given', async () => {
              for (const label of [
                FIXES_AND_READS,
                READS,
                'Admin',
                'Mechanic/Driver',
              ])
                assert.match(
                  await review(label),
                  ONLY_THIS,
                  `the sole giver was offered ${label} for themself`,
                );
              assert.match(
                await review(FIXES_AND_READS),
                /“Fixes and reads” is not such a role\. In Customize, make a role with only that right/u,
              );
              await assert.rejects(
                identity.review(
                  {
                    kind: 'revoke',
                    outcome: 'revoke',
                    company: COMPANY,
                    targets: [owner],
                  },
                  handle,
                ),
                { message: 'decision authority refused' },
                'a person may take a role from themself',
              );
              assert.deepEqual(await held(), []);
            });

            await t.test(
              'a right that opens more is not this right',
              async () => {
                const right = `${NS}:permission.visit_correct_time`;
                const guards = (operation: string) => ({
                  permission: { targetId: right },
                  timeClock: { operation },
                });
                const rights = async (more: object) =>
                  (
                    await pool.query<{ rights: string[] }>(
                      'SELECT north_star_internal.staff_time_rights($1) AS rights',
                      [
                        {
                          permissions: [
                            {
                              permissionId: right,
                              lifecycle: 'active',
                              byNameOnly: true,
                            },
                          ],
                          operations: [guards('correct')],
                          ...more,
                        },
                      ],
                    )
                  ).rows[0]!.rights;
                assert.deepEqual(await rights({}), [right]);
                assert.deepEqual(
                  await rights({
                    operations: [guards('correct'), guards('clockIn')],
                  }),
                  [],
                  'a right that also opens another action counts as Correct time',
                );
                assert.deepEqual(
                  await rights({
                    queries: [{ permission: { targetId: right } }],
                  }),
                  [],
                );
              },
            );

            await t.test('who counts as a second person', async () => {
              const [manager, invited, robot] = [
                await account('Mia Manager'),
                await account('Ina Invited'),
                await account('Rob Robot'),
              ];
              await give(manager, 'Admin');
              assert.match(
                await review(FIXES_VISITS),
                SOMEONE,
                'a second person who can give rights was not counted',
              );
              // She gives rights in this company only: in the other one the
              // owner is alone.
              assert.match(
                await review(FIXES_VISITS, w.companyB),
                /You are the only one who can give rights here\. This is written in the history\.$/u,
              );
              await status(manager, 'inactive');
              assert.match(await review(FIXES_VISITS), /only one who can/u);
              // Getting a new passkey: still a person of the company.
              await status(manager, 'pending');
              await pool.query(
                `INSERT INTO platform.staff_invitations(tenant_id,environment_id,principal_id,issuer_id,kind,token_digest,expires_at)
                 VALUES($1,$2,$3,$4,'recover',$5,now()+interval '1 hour')`,
                [w.tenant, w.environment, manager, owner, randomBytes(32)],
              );
              assert.match(
                await review(FIXES_VISITS),
                SOMEONE,
                'a person getting a new passkey was not counted',
              );
              await status(manager, 'inactive');
              // A seat nobody signed in to.
              await give(invited, 'Admin');
              await status(invited, 'pending');
              assert.match(await review(FIXES_VISITS), /only one who can/u);
              await status(invited, 'inactive');
              // A robot with every right.
              await give(robot, 'Admin');
              assert.match(await review(FIXES_VISITS), SOMEONE);
              // (No path gives a robot a staff account; past the guards.)
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SET LOCAL session_replication_role='replica'",
                );
                await client.query(
                  `INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by)
                   VALUES($1,$2,$3,'Rob Robot',$4)`,
                  [w.tenant, w.environment, robot, owner],
                );
                await client.query('COMMIT');
              } finally {
                client.release();
              }
              assert.match(
                await review(FIXES_VISITS),
                /only one who can/u,
                'a robot was counted as a person',
              );
            });

            await t.test(
              'a second person who appears after the press ends it',
              async () => {
                const second = await account('Sam Second');
                await give(second, 'Admin');
                await status(second, 'inactive');
                const selection = await toMyself(FIXES_VISITS);
                const proof = await sign(selection);
                // The second person is let in at the moment the decision is
                // applied: it waits for them, reads them, and is refused.
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    "UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1",
                    [second],
                  );
                  const applied = settle(apply(selection, proof));
                  await waiters(pool, 1, applied);
                  await client.query('COMMIT');
                  const done = await applied;
                  assert.ok(
                    !done.ok &&
                      /decision authority refused/u.test(String(done.error)),
                    'two people who can give rights, and one gave themself a role',
                  );
                } finally {
                  client.release();
                }
                assert.deepEqual(await held(), []);
                const receipt = (await identity.receipt(proof, handle)) as {
                  refusal?: string;
                };
                assert.equal(receipt.refusal, 'role-ceiling-changed');
              },
            );

            await t.test('no other role of the person is lost', async () => {
              const { rows } = await pool.query<{ id: string }>(
                `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment)
                 SELECT $1,$2,gen_random_uuid(),$3,$4,$5,true RETURNING membership_id::text AS id`,
                [
                  w.tenant,
                  w.environment,
                  owner,
                  await (async () => {
                    const reader = await account('Rita Reader');
                    await give(reader, READS);
                    return versionOf(READS);
                  })(),
                  COMPANY,
                ],
              );
              assert.match(
                await review(FIXES_VISITS),
                /^You already have another role in this company, and this one would take its place\./u,
                'a role was offered in the place of another',
              );
              await pool.query(
                'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE membership_id=$1',
                [rows[0]!.id],
              );
            });

            await t.test('alone, the owner corrects the time', async () => {
              assert.notEqual(await correct(), 'succeeded');
              assert.equal(
                await review(FIXES_VISITS),
                `Give yourself, Olive Owner (Staff ID ${owner}), the role Fixes visit time in the company with ID ${COMPANY} (chosen by ID, so its name is not shown). You are the only one who can give rights here. This is written in the history.`,
              );
              await giveMyself(FIXES_VISITS);
              assert.deepEqual(await held(), ['fixes-visit-time']);
              assert.deepEqual(await held(w.companyB), []);
              assert.notEqual(
                await correct(''),
                'succeeded',
                'no reason asked',
              );
              assert.equal(await correct(), 'succeeded');
              assert.deepEqual(await seconds(), [5400]);
              assert.deepEqual(
                await s.lines(documentId!),
                billed,
                'an issued invoice changed',
              );
              // Two rights to correct time are still only that.
              await giveMyself(FIXES_BOTH);
              assert.deepEqual(await held(), ['fixes-all-time']);
              await giveMyself(FIXES_VISITS);
            });

            await t.test(
              'a role edited later to hold more is not gained',
              async () => {
                await giveMyself(FIXES_VISITS);
                const before = await versionOf(FIXES_VISITS);
                // Who drafts a role holds what it names (the local designer).
                const drop = await named(
                  w,
                  { ...w.ana, principal: runtime.identity.principalId },
                  [
                    [CORRECT_PERMISSION(VISIT), VISIT],
                    [READ(VISIT), VISIT],
                  ],
                  null,
                );
                const { service, close } = await openCustomizeService({
                  compiledApplication: compiled,
                  databaseUrl,
                  tenantSlug,
                });
                try {
                  const drafted = await service.draft(
                    roleOf(FIXES_VISITS, [
                      CORRECT_PERMISSION(VISIT),
                      READ(VISIT),
                    ]) as never,
                    'visualBuilder',
                  );
                  assert.ok(
                    drafted.status === 'drafted',
                    JSON.stringify(drafted),
                  );
                  await service.approve(drafted.patchId);
                  assert.equal(
                    (await service.activate(drafted.patchId)).status,
                    'activated',
                  );
                } finally {
                  await close();
                  await drop();
                }
                assert.notEqual(await versionOf(FIXES_VISITS), before);
                const { rows } = await pool.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM platform.current_policy_memberships m
                     JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                    WHERE m.principal_id=$1 AND m.staff_company_assignment AND m.revoked_at IS NULL
                      AND g.permission_id=$2`,
                  [owner, READ(VISIT)],
                );
                assert.deepEqual(await held(), ['fixes-visit-time']);
                assert.equal(
                  rows[0]!.n,
                  0,
                  'the edit widened a self-given role',
                );
                assert.match(
                  await review(FIXES_VISITS),
                  ONLY_THIS,
                  'a role that holds more now was offered for oneself',
                );
              },
            );

            await t.test(
              'what was given stays, and a second person reads who gave it',
              async () => {
                const other = await account('Nora Next');
                const history = async (key = handle) =>
                  (await identity.selfGiven(key)).given.map(
                    ({ name, role, company, held }) => ({
                      name,
                      role,
                      company,
                      held,
                    }),
                  );
                await giveMyself(FIXES_BOTH);
                const all = await history();
                const line = { name: 'Olive Owner', company: COMPANY };
                assert.deepEqual(all[0], {
                  ...line,
                  role: FIXES_BOTH,
                  held: true,
                });
                assert.deepEqual(all[1], {
                  ...line,
                  role: FIXES_VISITS,
                  held: false,
                });
                const session = randomBytes(32).toString('base64url');
                await pool.query(
                  `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
                   VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
                  [
                    w.tenant,
                    w.environment,
                    other,
                    digest(session),
                    randomBytes(32),
                    randomBytes(32),
                  ],
                );
                assert.deepEqual(
                  await history(session),
                  [],
                  'a person who may not give rights reads who did',
                );
                await give(other, 'Admin', w.companyB);
                assert.deepEqual(
                  await history(session),
                  [],
                  'the history of one company is read in another',
                );
                await give(other, 'Admin');
                assert.deepEqual(await history(session), all);
                assert.deepEqual(await held(), ['fixes-all-time']);
                assert.match(
                  await review(FIXES_BOTH),
                  SOMEONE,
                  'beside a second person the owner may give themself a role again',
                );
              },
            );
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
