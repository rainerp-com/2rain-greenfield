// postgres-suite: postgres-338 (estimate 134 s)
// The preceding server is asked about the release that ships (BOOKS-PARTS-1).
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import { identityHandler } from '../../apps/api/src/staff-identity-http.js';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import pg from 'pg';
import { scoped, StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { csrf, digest, secret } from '../../apps/api/src/staff-protocol.js';
import {
  staffRequestEntry,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  partyModuleDefinition,
  PARTY_IDS,
} from '../fixtures/g2/party/definition.js';
import {
  PARTY_TEST_SCOPE,
  withRealPartyRuntime,
} from '../fixtures/g2/party/runtime-harness.js';

import {
  changeRecordLink,
  ownerCeremony,
} from '../helpers/staff-link-ceremony.js';
import { ACCOUNT_LINK_TARGET_MODEL_READER } from '../../packages/canonical-model/src/index.js';
import { archivedBillingQuery } from '../helpers/archived-billing-probes.js';
import { withArchivedCustomizationRuntime } from '../helpers/archived-runtime-process.js';
import {
  demoItem,
  withBookingApplication,
} from '../helpers/booking-release.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const ids = PARTY_IDS;
const option = (name: string) => ids.namespace + ':option.' + name;

// The first-party declaration is real. The fixture adds W2's future choice to
// its domain so W1 can exercise eligible and ineligible records independently.
function linkedDefinition() {
  const definition = partyModuleDefinition();
  type Entity = { entityId: string; accountLinkTarget?: unknown };
  const product = partyModuleDefinition(ids.namespace, {
    salesMasterData: true,
  });
  const target = (product.entities as Entity[]).find(
    (e) => e.entityId === ids.entityIds.party,
  )!;
  assert.ok(target.accountLinkTarget);
  (definition.entities as Entity[]).find(
    (e) => e.entityId === ids.entityIds.party,
  )!.accountLinkTarget = target.accountLinkTarget;
  type Option = { optionId: string; label: string; orderKey: number };
  const kind = (
    definition.fields as { fieldId: string; fieldType: { options: Option[] } }[]
  ).find((f) => f.fieldId === ids.fieldIds.roleKind)!;
  kind.fieldType.options.push({
    ...kind.fieldType.options[0]!,
    optionId: option('worker'),
    label: 'Worker',
    orderKey: 40,
  });
  return definition;
}

test('an owner links one live scoped account and record with durable attribution', async () => {
  await withRealPartyRuntime(
    'staff-record-link',
    async (runtime) => {
      const db = runtime.adminPool,
        serving = runtime.runtimePool;
      const { tenantId: t, environmentId: e } = PARTY_TEST_SCOPE.a;
      const realm = {
        tenantId: t,
        environmentId: e,
        rpId: 'localhost',
        identityOrigin: 'https://localhost:6100',
        erpOrigin: 'https://erp.localhost:6101',
      };
      const identity = new pg.Pool({
        ...db.options,
        user: 'north_star_identity',
        application_name: 'link-owner-test',
      });
      const worker = new pg.Pool({
        ...db.options,
        user: 'north_star_workflow_worker',
      });
      try {
        const admin = new StaffIdentity(identity, realm, randomBytes(32));
        async function account(role: string) {
          const principal = randomUUID(),
            token = secret(),
            erp = secret();
          await db.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
          VALUES($1,$2,$3,$4,'Staff','attended','active')`,
            [t, e, principal, randomBytes(32)],
          );
          await db.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3) ON CONFLICT DO NOTHING',
            [t, e, role],
          );
          await db.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
          SELECT $1,$2,gen_random_uuid(),$3,role_id FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$4`,
            [t, e, principal, role],
          );
          await db.query(
            `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
          identity_digest,application_digest,handoff_deadline,browser_binding)
          VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
            [t, e, principal, digest(token), digest(erp), randomBytes(32)],
          );
          return { principal, token, erp };
        }
        const owner = await account('staff-owner'),
          member = await account('staff-member');
        const subject = member.principal;
        const plan = runtime.storage.accountLinkTarget;
        assert.ok(
          plan?.eligibility,
          'the active release must compile the target and its eligibility',
        );
        const qualifier = plan.eligibility;
        const table = runtime.storage.entities.find(
          (x) => x.entityId === ids.entityIds.party,
        )!;
        const related = runtime.storage.entities.find(
          (x) => x.entityId === ids.entityIds.role,
        )!;
        const column = (entity: typeof table, id: string) =>
          entity.columns.find((c) => c.canonicalFieldId === id)!.physicalName;
        const kind = column(related, ids.fieldIds.roleKind),
          status = column(related, ids.fieldIds.roleStatus);
        async function record(tenant = t, env = e, role = 'worker') {
          const id = randomUUID();
          await db.query(
            `INSERT INTO north_star_module.${table.physicalTableName}(tenant_id,environment_id,${table.recordIdentity.column},
          ${column(table, ids.fieldIds.number)},${column(table, ids.fieldIds.name)}) VALUES($1,$2,$3,$3::uuid::text,'Same name')`,
            [tenant, env, id],
          );
          await db.query(
            `INSERT INTO north_star_module.${related.physicalTableName}(tenant_id,environment_id,${related.recordIdentity.column},${kind},${status},${qualifier.relation})
          VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
            [tenant, env, option(role), option('active'), id],
          );
          return id;
        }
        const first = await record(),
          second = await record();
        const foreignEnv = randomUUID();
        await db.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'other-link-env')",
          [t, foreignEnv],
        );
        const foreign = await record(t, foreignEnv),
          other = await record(
            PARTY_TEST_SCOPE.b.tenantId,
            PARTY_TEST_SCOPE.b.environmentId,
          );
        const assign = (who: string, recordId: string, session = owner.token) =>
          changeRecordLink(identity, realm, session, who, recordId, true);
        const unlink = (who: string, recordId: string, session = owner.token) =>
          changeRecordLink(identity, realm, session, who, recordId, false);
        const refused = { message: 'staff record link refused', code: 'P0001' };
        const resolveSql = 'SELECT * FROM platform.staff_linked_record()';
        const resolve = (principal = subject) =>
          scoped(serving, realm, async (c) => {
            await c.query(
              "SELECT set_config('north_star.principal_id',$1,true)",
              [principal],
            );
            return (await c.query(resolveSql)).rows;
          });
        const expected = [{ entity_id: ids.entityIds.party, record_id: first }];
        assert.deepEqual(await resolve(), []);
        for (const pool of [serving, worker]) {
          const access =
            await pool.query(`SELECT has_any_column_privilege(current_user,'platform.staff_record_links','INSERT') AS insert,
          has_any_column_privilege(current_user,'platform.staff_record_links','UPDATE') AS update,
          has_table_privilege(current_user,'platform.staff_record_links','DELETE,TRUNCATE') AS remove`);
          assert.equal(
            access.rows[0].insert,
            false,
            'a serving or workflow login can insert assignments',
          );
          assert.equal(access.rows[0].update, false);
          assert.equal(access.rows[0].remove, false);
          await assert.rejects(
            pool.query(
              'INSERT INTO platform.staff_record_links DEFAULT VALUES',
            ),
            { code: '42501' },
          );
          await assert.rejects(
            pool.query(
              'SELECT platform.staff_change_record_link($1,$2,$3,true)',
              [digest(owner.token), subject, first],
            ),
            { code: '42501' },
          );
        }
        const companyOwner = await account('staff-owner');
        await db.query(
          'UPDATE platform.current_policy_memberships SET legal_entity_id=$1 WHERE principal_id=$2',
          [randomUUID(), companyOwner.principal],
        );
        await assert.rejects(
          assign(subject, first, companyOwner.token),
          refused,
        );
        await assert.rejects(assign(subject, first, member.token), refused);
        await assert.rejects(assign(subject, first, secret()), refused);
        await assert.rejects(assign(subject, randomUUID()), refused);
        await assert.rejects(
          assign(subject, foreign),
          refused,
          'a target from another environment was admitted',
        );
        await assert.rejects(assign(subject, other), refused);
        await assert.rejects(
          assign(subject, await record(t, e, 'supplier')),
          refused,
        );
        // The owner's act is a finished passkey ceremony, not a bare request.
        const ceremony = async (
          action: 'link-record' | 'unlink-record',
          who: string,
          recordId: string,
          actor = owner,
        ) =>
          (
            await ownerCeremony(db, admin, realm, actor, {
              action,
              subject: who,
              record: recordId,
            })
          )();
        const server = createServer(identityHandler(admin));
        try {
          await new Promise<void>((done) =>
            server.listen(0, '127.0.0.1', done),
          );
          const address = server.address();
          assert.ok(address && typeof address === 'object');
          const flow = secret();
          const direct = await new Promise<number | undefined>(
            (done, reject) => {
              const req = request(
                {
                  hostname: '127.0.0.1',
                  port: address.port,
                  path: '/link-record',
                  method: 'POST',
                  headers: {
                    host: new URL(realm.identityOrigin).host,
                    origin: realm.identityOrigin,
                    'content-type': 'application/json',
                    cookie: `__Host-identity-flow=${flow}; __Host-identity-session=${owner.token}`,
                    'x-erp-csrf': csrf(flow),
                  },
                },
                (res) => {
                  res.resume();
                  res.on('end', () => done(res.statusCode));
                },
              );
              req.on('error', reject);
              req.end(JSON.stringify({ subject, record: first }));
            },
          );
          assert.notEqual(
            direct,
            200,
            'a bare request linked a record without a passkey ceremony',
          );
        } finally {
          await new Promise<void>((done) => server.close(() => done()));
        }
        assert.deepEqual(
          (await db.query('SELECT 1 FROM platform.staff_record_links')).rows,
          [],
        );
        await assert.rejects(
          ceremony('link-record', subject, first, member),
          () => true,
          'a member completed an owner ceremony',
        );
        await ceremony('link-record', subject, first);

        await assert.rejects(
          assign(subject, second),
          refused,
          'a second live assignment for the account was admitted',
        );
        await assert.rejects(
          assign(owner.principal, first),
          refused,
          'a second live assignment for the record was admitted',
        );
        await assert.rejects(unlink(subject, first, member.token), refused);
        assert.deepEqual(await resolve(), expected);
        await db.query(
          "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
          [subject],
        );
        assert.deepEqual(
          await resolve(),
          [],
          'a deactivated account still resolved a record',
        );
        await db.query(
          "UPDATE platform.staff_accounts SET status='active',decisions_after=now()+interval '24 hours' WHERE principal_id=$1",
          [subject],
        );
        const signed = await staffRequestEntry(serving, () => ({
          tenantId: t,
          environmentId: e,
          digest: digest(member.erp),
          foreground: false,
        })).enter({});
        assert.deepEqual(
          await withTrustedRequestTransaction(
            serving,
            signed,
            async (c) => (await c.query(resolveSql)).rows,
          ),
          expected,
          'ordinary work lost its record during recovery cool-off',
        );
        await db.query(
          `UPDATE north_star_module.${related.physicalTableName} SET ${status}=$1 WHERE ${qualifier.relation}=$2`,
          [option('inactive'), first],
        );
        assert.deepEqual(await resolve(), []);
        await db.query(
          `UPDATE north_star_module.${related.physicalTableName} SET ${status}=$1 WHERE ${qualifier.relation}=$2`,
          [option('active'), first],
        );
        await db.query(
          `UPDATE north_star_module.${table.physicalTableName} SET ${table.archive.archivedAtColumn}=now() WHERE ${table.recordIdentity.column}=$1`,
          [first],
        );
        assert.deepEqual(await resolve(), []);
        await db.query(
          `UPDATE north_star_module.${table.physicalTableName} SET ${table.archive.archivedAtColumn}=NULL WHERE ${table.recordIdentity.column}=$1`,
          [first],
        );

        // Observe the blocked backend itself before letting the resolver commit.
        let pending: Promise<void> | undefined;
        try {
          await scoped(serving, realm, async (c) => {
            await c.query(
              "SELECT set_config('north_star.principal_id',$1,true)",
              [subject],
            );
            assert.deepEqual((await c.query(resolveSql)).rows, expected);
            const pid = (await c.query('SELECT pg_backend_pid() AS pid'))
              .rows[0].pid;
            pending = unlink(subject, first);
            void pending.catch(() => undefined);
            const deadline = performance.now() + 10000;
            while (
              !(
                await db.query(
                  "SELECT FROM pg_stat_activity WHERE application_name='link-owner-test' AND $1=ANY(pg_blocking_pids(pid))",
                  [pid],
                )
              ).rowCount
            ) {
              assert.ok(
                performance.now() < deadline,
                'unlink did not wait for the resolving transaction',
              );
              await delay(20);
            }
          });
        } finally {
          await pending;
        }
        assert.deepEqual(await resolve(), []);
        await assign(owner.principal, first);
        assert.deepEqual(await resolve(), []);
        assert.deepEqual(await resolve(owner.principal), expected);
        const history =
          await db.query(`SELECT principal_id,previous_principal_id,linked_by,unlinked_by,unlinked_at IS NOT NULL AS ended
        FROM platform.staff_record_links ORDER BY link_id`);
        assert.deepEqual(history.rows, [
          {
            principal_id: subject,
            previous_principal_id: null,
            linked_by: owner.principal,
            unlinked_by: owner.principal,
            ended: true,
          },
          {
            principal_id: owner.principal,
            previous_principal_id: subject,
            linked_by: owner.principal,
            unlinked_by: null,
            ended: false,
          },
        ]);
        await db.query(
          'UPDATE platform.staff_sessions SET revoked_at=now() WHERE identity_digest=$1',
          [digest(owner.token)],
        );
        await assert.rejects(unlink(owner.principal, first), refused);
      } finally {
        await Promise.all([identity.end(), worker.end()]);
      }
    },
    linkedDefinition(),
  );
});

test('the preceding server answers an item query and refuses the release that declares the account link', async () => {
  type Entry = { normalizedDefinitionBytesBase64: string };
  const release = readCompiledRelease('apps/web/release/app.compiled') as {
    application?: Entry;
    applications?: Entry[];
  };
  // After a pre-tenant re-baseline (ADR-0066) the first entry declares it, and
  // no released application without it is left for the older server to answer.
  const lineage = release.applications ?? [release.application!];
  const first = lineage.findIndex((application) => {
    const definition = JSON.parse(
      Buffer.from(
        application.normalizedDefinitionBytesBase64,
        'base64',
      ).toString('utf8'),
    ) as { entities: object[] };
    return definition.entities.some((entity) =>
      Object.hasOwn(entity, 'accountLinkTarget'),
    );
  });
  assert.ok(first >= 0, 'the release declares the account link');
  await withArchivedCustomizationRuntime(
    'eb688b9fe4c57b146a673ee63ce00b5aedc6adbb',
    async (run) => {
      for (const [end, expected] of [
        [first, { outcome: 'exact', recordIds: [demoItem] }],
        [
          first + 1,
          release.applications
            ? {
                outcome: 'refused',
                code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                message: `runtime capability northstar.runtime:capability.semantic-model requires version ${ACCOUNT_LINK_TARGET_MODEL_READER} and this runtime supports 1`,
              }
            : // The one entry of a re-baselined release holds every declaration
              // since; that server refuses it at an earlier check.
              {
                outcome: 'refused',
                code: 'MALFORMED_REQUIRED_PROJECTION',
                message:
                  'document-posting operations disagree with the released declarations',
              },
        ],
      ] as const) {
        if (end === 0) continue;
        await withBookingApplication(
          release.applications
            ? { ...release, applications: lineage.slice(0, end) }
            : release,
          async ({ app, databaseUrl }) => {
            const result = await run(archivedBillingQuery, {
              databaseUrl,
              identity: app.runtime.identity,
              item: demoItem,
            });
            assert.deepEqual(result, expected);
          },
        );
      }
    },
  );
});
