// postgres-suite: postgres-161 (estimate 15 s)
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { PostgresTrustService } from '../../packages/postgres-provider/src/trust/postgres-trust-service.js';
import { TrustedActorEnvelopeIssuer } from '../../packages/postgres-provider/src/trust/trusted-actor-envelope.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../packages/platform-runtime/src/trust/contracts.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { scoped, StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';

// INT-1a (INTEGRATIONS design §3, §5 I1/I4/I5, §6; design read amendments 5
// and 7). Tenant T1 holds companies A and B; tenant T2 reuses T1's environment
// and company A's uuids, so only the tenant column separates them. Every wall
// subtest runs its attacks in a transaction that is always rolled back, so a
// mutated function that lets an attack through changes nothing another
// subtest reads: each expected-red control kills exactly its own subtest.

const CORE = '0150_connection_core.sql';
// TRAIN-8: INT-1a's last migration; later members' migrations are not INT-1a's.
const MAPPINGS = '0151_connection_mappings.sql';
const CONFIGURE = 'northstar.runtime:permission.connector_configure';
const CONNECTIONS = 'northstar.runtime:connector.connections';
const ENTITY = 'example.office:entity.customer';
const hex = (text: string) => createHash('sha256').update(text).digest('hex');

const census = async (c: pg.Pool) =>
  (
    await c.query<{ fact: string }>(`
              SELECT 'trigger '||tgrelid::regclass||' '||tgname AS fact FROM pg_trigger WHERE NOT tgisinternal
              UNION ALL SELECT 'policy '||polrelid::regclass||' '||polname FROM pg_policy
              UNION ALL SELECT 'acl '||oid::regclass||' '||coalesce(relacl::text,'') FROM pg_class
                WHERE relnamespace::regnamespace::text IN ('platform','north_star_internal','north_star_module')
              UNION ALL SELECT 'routine '||p.oid::regprocedure||' '||md5(p.prosrc)||' '||coalesce(p.proacl::text,'')
                FROM pg_proc p WHERE p.pronamespace::regnamespace::text IN ('platform','north_star_internal')
              UNION ALL SELECT 'member '||r.rolname||' '||m.rolname FROM pg_auth_members a
                JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member`)
  ).rows.map((r) => r.fact);

interface Scope {
  t: string;
  e: string;
  p?: string;
}

test('connection core: storage, walls and the nothing-twice rules', async (t) => {
  // A database that stops before 0150: the "nothing changes" baseline. Roles
  // are cluster-wide, so it is a server of its own.
  const coreAt = (await loadMigrations('db/migrations')).findIndex(
    (m) => m.name === CORE,
  );
  assert.ok(coreAt > 0, 'migration 0150 is in the stream');
  const baselineFacts = await withEphemeralPostgres(
    'connection-core-baseline',
    async ({ pool }) => {
      const c = await pool.connect();
      try {
        await runMigrations(
          c,
          (await loadMigrations('db/migrations')).slice(0, coreAt),
        );
      } finally {
        c.release();
      }
      const grants = await pool.query(
        'SELECT count(*)::int AS n FROM platform.current_policy_permission_grants',
      );
      return { facts: await census(pool), grants: grants.rows[0]!.n as number };
    },
  );
  await withEphemeralPostgres(
    'connection-core',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      const runtime = new pg.Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 3,
      });
      const worker = new pg.Pool({
        ...connection,
        user: 'north_star_connector_worker',
        max: 2,
      });
      // Teardown stops the server under idle clients; their errors are not the test's.
      const pools: pg.Pool[] = [];
      for (const p of [runtime, worker]) p.on('error', () => undefined);
      try {
        const migrations = await loadMigrations('db/migrations');
        // TRAIN-8: the census of "nothing changes" is taken right after
        // INT-1a's own migrations; the train's later ones (CLOSE-1's 0152
        // replaces a ledger routine) are not INT-1a's change.
        const mappingsAt = migrations.findIndex((m) => m.name === MAPPINGS);
        assert.ok(mappingsAt > coreAt, 'migration 0151 follows 0150');
        await runMigrations(admin, migrations.slice(0, mappingsAt + 1));
        const afterCore = await census(pool);
        await runMigrations(admin, migrations);

        const t1 = randomUUID(),
          t2 = randomUUID(),
          env = randomUUID(),
          companyA = randomUUID(),
          companyB = randomUUID();
        const manager = randomUUID(),
          managerB = randomUUID(),
          reader = randomUUID(),
          foreign = randomUUID();
        for (const [tenant, slug] of [
          [t1, 'conn-one'],
          [t2, 'conn-two'],
        ] as const) {
          await admin.query(
            'INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)',
            [tenant, slug],
          );
          await admin.query(
            'INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,$3)',
            [tenant, env, slug],
          );
        }
        const member = async (
          tenant: string,
          principal: string,
          company: string | null,
          manage: boolean,
        ) => {
          const role = randomUUID();
          await admin.query(
            "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'r'||$4)",
            [tenant, env, role, role.slice(0, 8)],
          );
          await admin.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
            [tenant, env, principal, role, company],
          );
          if (manage)
            await admin.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [tenant, env, role, CONFIGURE, CONNECTIONS],
            );
        };
        await member(t1, manager, companyA, true);
        await member(t1, managerB, companyB, true);
        await member(t1, reader, companyA, false);
        await member(t2, foreign, companyA, true);
        // The owner of tenant 1, a tenant-wide manager too. DOOR-1: a connection of
        // any kind is made, signed and turned on again from the owner's seat alone.
        const wide = randomUUID();
        await member(t1, wide, null, true);
        for (const [tenant, principal] of [
          [t1, wide],
          [t2, foreign],
        ]) {
          const seat = randomUUID();
          await admin.query(
            "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'staff-owner')",
            [tenant, env, seat],
          );
          await admin.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
            [tenant, env, principal, seat],
          );
        }

        // One released storage per tenant: a company master (the legal-entity
        // registry) and a company-owned customer record type.
        const storageChunk = JSON.stringify({
          entities: [
            {
              entityId: 'example.office:entity.company',
              physicalTableName: 'test_company',
              legalEntityMaster: {
                fieldColumns: { status: 'status' },
                activeStatusValue: 'active',
              },
            },
            {
              entityId: ENTITY,
              physicalTableName: 'test_customer',
              legalEntity: { column: 'legal_entity_id' },
            },
          ],
        });
        await admin.query(`CREATE TABLE north_star_module.test_company (tenant_id uuid, environment_id uuid,
          record_id uuid, archived_at timestamptz, status text, PRIMARY KEY (tenant_id,environment_id,record_id))`);
        await admin.query(`CREATE TABLE north_star_module.test_customer (tenant_id uuid, environment_id uuid,
          legal_entity_id uuid, record_id uuid PRIMARY KEY)`);
        const releaseContentHash = 'c'.repeat(64);
        const chunkHash = hex(storageChunk),
          manifestHash = 'e'.repeat(64);
        await admin.query(
          `INSERT INTO platform.release_artifact_blobs VALUES($1,'releaseManifest','fixture',
          'application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2),
          ($2,'projectionChunk','fixture','application/vnd.northstar.canonical+json',convert_to($3::text,'UTF8'),octet_length($3::text)),
          ($4,'projectionManifest','fixture','application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`,
          [releaseContentHash, chunkHash, storageChunk, manifestHash],
        );
        const releases = new Map<
          string,
          { releaseId: string; pointer: { pointer_id: string; fence: string } }
        >();
        for (const tenant of [t1, t2]) {
          const releaseId = randomUUID(),
            revision = randomUUID();
          await admin.query(
            `INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,normalization_profile_version,
            canonicalization_profile_version,hash_algorithm,content_hash,desired_state,provenance,created_by)
            VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`,
            [tenant, revision, manager],
          );
          await admin.query(
            `INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
            compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
            VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',$5,repeat('b',64),gen_random_uuid(),$6)`,
            [tenant, env, releaseId, revision, releaseContentHash, manager],
          );
          await admin.query(
            `INSERT INTO platform.tenant_release_artifact_links VALUES ($1,$2,$3,$4,'projectionChunk'),($1,$2,$3,$5,'projectionManifest')`,
            [tenant, env, releaseId, chunkHash, manifestHash],
          );
          await admin.query(
            `INSERT INTO platform.tenant_release_projection_links(tenant_id,environment_id,release_id,projection_instance_id,projection_family_id,projection_manifest_hash)
            VALUES ($1,$2,$3,'storage','northstar.compiler:projection-family.storage-target',$4)`,
            [tenant, env, releaseId, manifestHash],
          );
          await admin.query(
            `INSERT INTO platform.tenant_release_chunk_links(tenant_id,environment_id,release_id,projection_instance_id,chunk_id,chunk_hash)
            VALUES ($1,$2,$3,'storage','payload',$4)`,
            [tenant, env, releaseId, chunkHash],
          );
          const pointer = (
            await admin.query<{ pointer_id: string; fence: string }>(
              `UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1
              WHERE tenant_id=$1 AND environment_id=$2 RETURNING pointer_id, fence`,
              [tenant, env, releaseId],
            )
          ).rows[0]!;
          releases.set(tenant, { releaseId, pointer });
        }
        for (const [tenant, company] of [
          [t1, companyA],
          [t1, companyB],
          [t2, companyA],
        ] as const)
          await admin.query(
            "INSERT INTO north_star_module.test_company VALUES ($1,$2,$3,NULL,'active')",
            [tenant, env, company],
          );
        // A customer record of a company: the record an import writes.
        const customer = async (company: string, tenant = t1) => {
          const id = randomUUID();
          await admin.query(
            'INSERT INTO north_star_module.test_customer VALUES ($1,$2,$3,$4)',
            [tenant, env, company, id],
          );
          return id;
        };

        // One transaction as a login, with the trusted context set locally.
        const tx = async <T>(
          login: pg.Pool,
          scope: Scope,
          work: (c: PoolClient) => Promise<T>,
          keep = true,
        ): Promise<T> => {
          const c = await login.connect();
          try {
            await c.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await c.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [scope.t, scope.e, scope.p ?? ''],
            );
            const out = await work(c);
            await c.query(keep ? 'COMMIT' : 'ROLLBACK');
            return out;
          } catch (error) {
            await c.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            c.release();
          }
        };
        const q = <R extends pg.QueryResultRow = pg.QueryResultRow>(
          login: pg.Pool,
          scope: Scope,
          text: string,
          params: unknown[] = [],
          keep = true,
        ) =>
          tx(
            login,
            scope,
            async (c) => (await c.query<R>(text, params)).rows,
            keep,
          );
        const A: Scope = { t: t1, e: env, p: manager };
        const B: Scope = { t: t1, e: env, p: managerB };
        const T2: Scope = { t: t2, e: env, p: foreign };
        const W1: Scope = { t: t1, e: env };
        const W2: Scope = { t: t2, e: env };
        const one = async <R extends pg.QueryResultRow>(
          login: pg.Pool,
          scope: Scope,
          text: string,
          params: unknown[] = [],
        ) => (await q<R>(login, scope, text, params))[0]!;

        const ownerOf = (scope: Scope): Scope => ({
          ...scope,
          p: scope.t === t1 ? wide : foreign,
        });
        const add = async (
          scope: Scope,
          company: string,
          connector: string,
          account: string | null,
        ) =>
          (
            await one<{ id: string }>(
              runtime,
              ownerOf(scope),
              'SELECT platform.connection_add($1,$2,1,$3) AS id',
              [company, connector, account],
            )
          ).id;
        // Activation consumes a staff decision proof (ADR-0080): one signed-in
        // decider per tenant, the tenant-wide manager in T1 and T2's manager.
        const identityPool = new pg.Pool({
          ...connection,
          user: 'north_star_identity',
          max: 2,
        });
        const verifier = new pg.Pool({
          ...connection,
          user: 'north_star_activation_verifier',
          max: 2,
        });
        for (const p of [identityPool, verifier])
          p.on('error', () => undefined);
        pools.push(identityPool, verifier);
        const deciders = new Map<
          string,
          { principal: string; handle: string }
        >();
        for (const [tenant, principal] of [
          [t1, wide],
          [t2, foreign],
        ] as const) {
          const handle = secret();
          await admin.query(
            "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Decider','attended','active')",
            [tenant, env, principal, randomBytes(32)],
          );
          await admin.query(
            `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
            VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
            [
              tenant,
              env,
              principal,
              digest(handle),
              digest(secret()),
              randomBytes(32),
            ],
          );
          deciders.set(tenant, { principal, handle });
        }
        const activate = async (
          scope: Scope,
          company: string,
          id: string,
          decider = deciders.get(scope.t)!,
        ) => {
          const realm = {
            tenantId: scope.t,
            environmentId: scope.e,
            identityOrigin: 'https://localhost:6100',
            erpOrigin: 'https://erp.localhost:6101',
            rpId: 'localhost',
          };
          const identity = new StaffIdentity(
            identityPool,
            realm,
            randomBytes(32),
          );
          const kind = 'connectionActivate';
          const reviewed = await identity.review(
            { kind, company, targets: [id] },
            decider.handle,
          );
          const proof = await scoped(
            identityPool,
            realm,
            async (client) =>
              (
                await client.query<{ id: string }>(
                  "SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes') AS id",
                  [
                    scope.t,
                    scope.e,
                    digest(decider.handle),
                    decider.principal,
                    company,
                    kind,
                    [id],
                    reviewed.digest,
                  ],
                )
              ).rows[0]!.id,
          );
          await applyStaffDecision(verifier, realm, {
            proof_id: proof as never,
            decision_kind: kind,
            company_id: company,
          });
          return proof;
        };

        // Company A's world: an active connection with a link, a run, a held
        // item, an inbox row, a subscription, a sealed secret and a mapping.
        const conn = await add(A, companyA, 'fake-books', 'realm-a');
        // draft -> active never goes through set_status: it consumes a staff
        // decision proof (ADR-0080), offered only in a store claimed for the demo.
        const unproved = await q(
          runtime,
          ownerOf(A),
          'SELECT platform.connection_set_status($1,$2,$3,1)',
          [companyA, conn, 'active'],
        ).then(
          () => 'activated',
          (error: Error) => error.message,
        );
        const undemo = await activate(A, companyA, conn).then(
          () => 'activated',
          (error: Error) => error.message,
        );
        await admin.query("SELECT platform.claim_staff_store_mode('demo')");
        const enabledBy = await activate(A, companyA, conn);
        const connB = await add(B, companyB, 'fake-books', 'realm-b');
        await activate(B, companyB, connB);
        const recordA = await customer(companyA);
        await q(
          runtime,
          A,
          'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,1,$7,NULL,NULL)',
          [companyA, conn, 'customer', 'C-1', ENTITY, recordA, hex('c1')],
        );
        const run = (
          await one<{ id: string }>(
            worker,
            W1,
            'SELECT platform.connection_run_open($1,$2,$3,NULL,false) AS id',
            [companyA, conn, 'import'],
          )
        ).id;
        const heldKey = hex('held');
        const held = (
          await one<{ item_id: string }>(
            worker,
            W1,
            'SELECT * FROM platform.connection_item_put($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
            [
              companyA,
              conn,
              run,
              'inbound',
              'customer',
              'C-9',
              1,
              hex('c9'),
              heldKey,
              '{}',
            ],
          )
        ).item_id;
        const claim = randomUUID();
        const claimed = await q<{ item_id: string }>(
          worker,
          W1,
          'SELECT * FROM platform.connection_item_claim($1,30)',
          [claim],
        );
        assert.deepEqual(
          claimed.map((r) => r.item_id),
          [held],
        );
        await q(
          worker,
          W1,
          "SELECT platform.connection_item_settle($1,$2,$3,'held','fixture.unknownCode',0)",
          [companyA, held, claim],
        );
        // A second item left running under its claim: the target of the
        // worker's attempt and settle walls.
        const runningKey = hex('running');
        const running = (
          await one<{ item_id: string }>(
            worker,
            W1,
            'SELECT * FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,$6,$7,$8,$9)',
            [
              companyA,
              conn,
              'outbound',
              'customer',
              null,
              null,
              null,
              runningKey,
              '{}',
            ],
          )
        ).item_id;
        const runningClaim = randomUUID();
        assert.deepEqual(
          (
            await q<{ item_id: string }>(
              worker,
              W1,
              'SELECT item_id FROM platform.connection_item_claim($1,300)',
              [runningClaim],
            )
          ).map((r) => r.item_id),
          [running],
        );
        const inbox = (
          await one<{ inbox_id: string }>(
            worker,
            W1,
            "SELECT * FROM platform.connection_inbox_put($1,$2,'orders','E-1',$3,'k1','{}')",
            [companyA, conn, hex('body')],
          )
        ).inbox_id;
        const subscription = (
          await one<{ id: string }>(
            runtime,
            A,
            "SELECT platform.webhook_subscription_put($1,$2,NULL,ARRAY['created'],'https://hooks.example.com/in','signing') AS id",
            [companyA, conn],
          )
        ).id;
        await q(
          runtime,
          A,
          "SELECT platform.connection_secret_put($1,$2,'token',1,'kek-1',$3,$4)",
          [companyA, conn, Buffer.alloc(12, 1), Buffer.alloc(32, 2)],
        );
        const mapping = randomUUID();
        const rules = JSON.stringify([
          { source: 'DisplayName', target: 'f.name', converter: 'text' },
        ]);
        await q(
          runtime,
          A,
          "SELECT platform.connection_mapping_propose($1,$2,$3,'customer',$4,$5,$6,ARRAY['f.name'])",
          [companyA, conn, mapping, ENTITY, rules, 'a'.repeat(64)],
        );

        const refused = async (
          work: Promise<unknown>,
          code: RegExp,
          message: string,
        ) => {
          await assert.rejects(work, code, message);
        };
        // An attack must find nothing: a refusal by name or an empty result.
        const blind = async (work: Promise<unknown[]>, message: string) => {
          let rows: unknown[] = [];
          try {
            rows = await work;
          } catch (error) {
            assert.match(
              String((error as Error).message),
              /connection\.(notFound|denied)|item\.claimLost/,
              message,
            );
            return;
          }
          assert.deepEqual(
            rows.filter((row) =>
              Object.values(row as object).some(
                (v) => v !== null && v !== false && v !== 0 && v !== '0',
              ),
            ),
            [],
            message,
          );
        };

        await t.test(
          'nothing changes for a business that adds no connection',
          async () => {
            const prior = new Set(baselineFacts.facts);
            const after = afterCore;
            const changed = [...prior].filter((fact) => !after.includes(fact));
            assert.deepEqual(changed, [], 'an existing object changed');
            const added = after.filter((fact) => !prior.has(fact));
            const strange = added.filter(
              (fact) =>
                (!fact.startsWith('acl north_star_module.test_') &&
                  !/(connection|webhook)/.test(fact)) ||
                /^acl platform\.(?!connection|webhook)/.test(fact),
            );
            assert.deepEqual(strange, [], 'only connection objects were added');
            // No product writer grants the configure permission: no grant row
            // names the connections resource in a fresh database.
            assert.equal(baselineFacts.grants, 0);
          },
        );

        await t.test(
          'making a connection needs the owner’s seat, managing one the configure permission',
          async () => {
            for (const p of [reader, manager])
              await refused(
                q(
                  runtime,
                  { t: t1, e: env, p },
                  'SELECT platform.connection_add($1,$2,1,NULL)',
                  [companyA, 'fake-files'],
                ),
                /connection\.ownerOnly/,
                'who is not the owner added a connection',
              );
            await refused(
              q(
                runtime,
                { t: t1, e: env, p: reader },
                'SELECT platform.connection_set_status($1,$2,$3,2)',
                [companyA, conn, 'paused'],
                false,
              ),
              /connection\.denied/,
              'a member without the configure permission turned one off',
            );
            const listed = await q(
              runtime,
              { t: t1, e: env, p: reader },
              'SELECT connection_id FROM platform.connection_list($1)',
              [companyA],
            );
            assert.ok(listed.length >= 1, 'a member reads the list');
            await refused(
              q(
                runtime,
                { t: '', e: '', p: manager },
                'SELECT platform.connection_list($1)',
                [companyA],
              ),
              /connection\.denied/,
              'a call without a trusted tenant read the list',
            );
          },
        );

        await t.test(
          'guard: a membership reaches only the company it covers',
          async () => {
            await refused(
              q(
                runtime,
                B,
                'SELECT connection_id FROM platform.connection_list($1)',
                [companyA],
              ),
              /connection\.denied/,
              "company B's manager read company A's connections",
            );
          },
        );

        await t.test(
          "guard: a principal's membership counts only in its own tenant",
          async () => {
            await refused(
              q(
                runtime,
                { t: t1, e: env, p: foreign },
                'SELECT connection_id FROM platform.connection_list($1)',
                [companyA],
              ),
              /connection\.denied/,
              'a tenant T2 membership was honoured in tenant T1',
            );
          },
        );

        await t.test(
          'one company per provider account, platform-wide',
          async () => {
            // A draft in another tenant reserves nothing here: no squatting.
            const squat = await add(T2, companyA, 'fake-books', 'Realm-Shared');
            const live = await add(A, companyA, 'fake-books', 'realm-shared');
            await activate(A, companyA, live);
            await refused(
              add(B, companyB, 'fake-books', 'REALM-SHARED'),
              /connection\.accountTaken/,
              'a second company in the tenant took the same provider account',
            );
            await refused(
              activate(T2, companyA, squat),
              /connection\.accountTaken/,
              'a company in another tenant took the same provider account',
            );
            // Another connector may use the same account text.
            await add(B, companyB, 'fake-shop', 'realm-shared');
            await refused(
              add({ t: t1, e: env, p: wide }, randomUUID(), 'fake-files', null),
              /connection\.companyUnknown/,
              'a connection was added for a company that does not exist',
            );
          },
        );

        await t.test(
          'a link maps one external object to one record, both ways',
          async () => {
            const other = await customer(companyA);
            await refused(
              q(
                runtime,
                A,
                'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,2,$7,NULL,NULL)',
                [
                  companyA,
                  conn,
                  'customer',
                  'C-1',
                  ENTITY,
                  other,
                  hex('c1-v2'),
                ],
                false,
              ),
              /link\.duplicateExternal/,
              'an external id was linked to a second record',
            );
            await refused(
              q(
                runtime,
                A,
                'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,1,$7,NULL,NULL)',
                [companyA, conn, 'customer', 'C-2', ENTITY, recordA, hex('c2')],
                false,
              ),
              /link\.duplicateExternal/,
              'a record was linked to a second external id',
            );
          },
        );

        await t.test(
          'the link decides "already imported" before the idempotency key',
          async () => {
            // The same external object at the same revision under a new mapping
            // revision (so a new idempotency key) is skipped, not imported again.
            const rows = await q<{ state: string; reason_code: string }>(
              worker,
              W1,
              'SELECT state,reason_code FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,1,$6,$7,$8)',
              [
                companyA,
                conn,
                'inbound',
                'customer',
                'C-1',
                hex('c1'),
                hex('c1|mapping-2'),
                '{}',
              ],
              false,
            );
            assert.deepEqual(
              rows.map((r) => [r.state, r.reason_code]),
              [['skipped', 'link.alreadyImported']],
              'an already-imported external object was queued again under a new key',
            );
          },
        );

        await t.test(
          'an older external revision never overwrites a newer one',
          async () => {
            const record = await customer(companyA);
            await q(
              runtime,
              A,
              'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,5,$7,NULL,NULL)',
              [companyA, conn, 'customer', 'C-5', ENTITY, record, hex('c5-r5')],
            );
            await refused(
              q(
                runtime,
                A,
                'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,4,$7,NULL,NULL)',
                [
                  companyA,
                  conn,
                  'customer',
                  'C-5',
                  ENTITY,
                  record,
                  hex('c5-r4'),
                ],
              ),
              /link\.staleRevision/,
              'an older revision was applied over a newer one',
            );
            const stored = await admin.query(
              "SELECT revision_rank::text AS r FROM platform.connection_links WHERE connection_id=$1 AND external_id='C-5'",
              [conn],
            );
            assert.equal(stored.rows[0]!.r, '5');
            const queued = await q<{ state: string; reason_code: string }>(
              worker,
              W1,
              'SELECT state,reason_code FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,4,$6,$7,$8)',
              [
                companyA,
                conn,
                'inbound',
                'customer',
                'C-5',
                hex('c5-r4'),
                hex('c5-r4-key'),
                '{}',
              ],
              false,
            );
            assert.deepEqual(
              queued.map((r) => [r.state, r.reason_code]),
              [['skipped', 'link.staleRevision']],
            );
          },
        );

        // A real trust chain: one release, the trust service writing the change
        // document of an IMPORT-channel invocation in the link's transaction.
        const { releaseId, pointer } = releases.get(t1)!;
        // DOOR-1: the principal is minted with the connection, never set; here it
        // is a member of company A (read only).
        const service = (
          await admin.query<{ p: string }>(
            'SELECT service_principal AS p FROM platform.connections WHERE connection_id=$1',
            [conn],
          )
        ).rows[0]!.p;
        await member(t1, service, companyA, false);
        const context = await new AuthenticatedRequestEntryAdapter(
          async () => ({
            tenantId: t1,
            environmentId: env,
            principalId: service,
          }),
        ).enter({});
        const actor = await new TrustedActorEnvelopeIssuer({
          async resolve() {
            return {
              approvingHumanId: null,
              delegation: null,
              executionPrincipal: { kind: 'SERVICE', principalId: service },
              initiatingHumanId: null,
              subject: null,
            };
          },
        }).issue(context);
        const trust = new PostgresTrustService(runtime);
        const importRecord = (
          record: string,
          linkInTransaction: { external: string } | null,
        ) => {
          const invocationId = randomUUID(),
            idempotencyKey = randomUUID();
          const inputDigest = hex(record);
          return trust
            .executeIdempotentAcceptedMutation(
              context,
              actor,
              {
                actionId: 'example.office:operation.customer_create',
                idempotencyKey,
                inputDigest,
                pointerId: pointer.pointer_id,
                fence: Number(pointer.fence),
                releaseContentHash,
                releaseId,
              },
              async (client) => {
                if (linkInTransaction)
                  await client.query(
                    'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,1,$7,NULL,$8)',
                    [
                      companyA,
                      conn,
                      'customer',
                      linkInTransaction.external,
                      ENTITY,
                      record,
                      hex(linkInTransaction.external),
                      invocationId,
                    ],
                  );
                return {
                  mutationResult: { record },
                  command: {
                    actionId: 'example.office:operation.customer_create',
                    releaseId,
                    releaseContentHash,
                    correlationId: randomUUID(),
                    causationId: null,
                    channel: 'IMPORT',
                    invocationId,
                    metadata: {},
                    policy: {
                      schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
                      decision: 'ALLOW',
                      policyVersion: 'northstar.current-policy/0',
                      evaluatorVersion: 'fixture/v1',
                      relevantInputs: {},
                    },
                    change: {
                      recordType: ENTITY,
                      recordId: record,
                      changeDocumentId: randomUUID(),
                      revision: 1,
                      changes: [
                        {
                          classification: 'INTERNAL',
                          fieldId: 'name',
                          oldState: { state: 'ABSENT' },
                          newState: { state: 'VALUE', value: 'Imported' },
                        },
                      ],
                    },
                    event: {
                      eventId: randomUUID(),
                      eventType: 'example.office:event.created',
                      eventSchemaVersion: 'example.office:v1',
                      payload: {},
                    },
                    outbox: {
                      outboxId: randomUUID(),
                      deduplicationKey: idempotencyKey,
                    },
                  },
                };
              },
            )
            .then((receipt) => receipt.invocationId);
        };

        await t.test(
          'the record write and its link commit in one transaction',
          async () => {
            const together = await customer(companyA);
            await importRecord(together, { external: 'C-T1' });
            const linked = await admin.query(
              "SELECT record_id FROM platform.connection_links WHERE connection_id=$1 AND external_id='C-T1'",
              [conn],
            );
            assert.equal(linked.rows[0]?.record_id, together);
            // The crash window: the record committed alone, the link later.
            const apart = await customer(companyA);
            const invocation = await importRecord(apart, null);
            await refused(
              q(
                runtime,
                { t: t1, e: env, p: service },
                'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,1,$7,NULL,$8)',
                [
                  companyA,
                  conn,
                  'customer',
                  'C-T2',
                  ENTITY,
                  apart,
                  hex('C-T2'),
                  invocation,
                ],
              ),
              /link\.recordNotInTransaction/,
              'a link committed in a transaction that did not write its record',
            );
            await refused(
              q(
                runtime,
                { t: t1, e: env, p: service },
                'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,1,$7,NULL,NULL)',
                [
                  companyA,
                  conn,
                  'customer',
                  'C-T3',
                  ENTITY,
                  apart,
                  hex('C-T3'),
                ],
              ),
              /link\.invocationRequired/,
              'the import path linked without naming its write',
            );
          },
        );

        await t.test(
          'a run is complete only when every reconciliation pair is equal',
          async () => {
            const r = (
              await one<{ id: string }>(
                worker,
                W1,
                "SELECT platform.connection_run_open($1,$2,'import',NULL,true) AS id",
                [companyA, conn],
              )
            ).id;
            await q(
              worker,
              W1,
              "SELECT platform.connection_run_reconcile($1,$2,'CAD','receivable',20000,20000,'aged')",
              [companyA, r],
            );
            await q(
              worker,
              W1,
              "SELECT platform.connection_run_reconcile($1,$2,'CAD','payable',7000,6999,'aged')",
              [companyA, r],
            );
            const verdict = await one<{ v: string }>(
              worker,
              W1,
              'SELECT platform.connection_run_finish($1,$2) AS v',
              [companyA, r],
            );
            assert.equal(
              verdict.v,
              'held',
              'a run one minor unit short completed',
            );
            const clean = (
              await one<{ id: string }>(
                worker,
                W1,
                "SELECT platform.connection_run_open($1,$2,'import',NULL,true) AS id",
                [companyA, conn],
              )
            ).id;
            await q(
              worker,
              W1,
              "SELECT platform.connection_run_reconcile($1,$2,'CAD','receivable',1,1,'aged')",
              [companyA, clean],
            );
            assert.equal(
              (
                await one<{ v: string }>(
                  worker,
                  W1,
                  'SELECT platform.connection_run_finish($1,$2) AS v',
                  [companyA, clean],
                )
              ).v,
              'complete',
            );
            assert.equal(
              (
                await one<{ v: string }>(
                  worker,
                  W1,
                  'SELECT platform.connection_run_finish($1,$2) AS v',
                  [companyA, run],
                )
              ).v,
              'held',
              'a run with a held item completed',
            );
          },
        );

        await t.test(
          'the inbox keeps one entry per event and quarantines a changed body',
          async () => {
            const again = await one<{ outcome: string; inbox_id: string }>(
              worker,
              W1,
              "SELECT * FROM platform.connection_inbox_put($1,$2,'orders','E-1',$3,'k1','{}')",
              [companyA, conn, hex('body')],
            );
            assert.deepEqual(
              [again.outcome, again.inbox_id],
              ['duplicate', inbox],
            );
            const changed = await one<{ outcome: string }>(
              worker,
              W1,
              "SELECT * FROM platform.connection_inbox_put($1,$2,'orders','E-1',$3,'k1','{\"x\":1}')",
              [companyA, conn, hex('other body')],
            );
            assert.equal(changed.outcome, 'bodyChanged');
            const rows = await admin.query(
              'SELECT count(*)::int AS n FROM platform.connection_inbox WHERE connection_id=$1',
              [conn],
            );
            assert.equal(rows.rows[0]!.n, 1);
          },
        );

        await t.test(
          'only the worker opens a secret; rotation retires the old version',
          async () => {
            await refused(
              q(
                runtime,
                A,
                "SELECT * FROM platform.connection_secret_read($1,$2,'token')",
                [companyA, conn],
              ),
              /permission denied/,
              'the runtime login opened a secret',
            );
            await q(
              runtime,
              A,
              "SELECT platform.connection_secret_put($1,$2,'token',2,'kek-1',$3,$4)",
              [companyA, conn, Buffer.alloc(12, 3), Buffer.alloc(32, 4)],
            );
            const read = await q<{ version: number; aad: string }>(
              worker,
              W1,
              "SELECT version,aad FROM platform.connection_secret_read($1,$2,'token')",
              [companyA, conn],
            );
            assert.deepEqual(
              read.map((r) => [r.version, r.aad]),
              [[2, `${t1}|${env}|${companyA}|${conn}|token|2`]],
            );
            await refused(
              q(
                runtime,
                A,
                "SELECT platform.connection_secret_put($1,$2,'token',2,'kek-1',$3,$4)",
                [companyA, conn, Buffer.alloc(12, 3), Buffer.alloc(32, 4)],
              ),
              /secret\.versionTaken/,
              'a version was written twice',
            );
            const tables = await admin.query(
              "SELECT count(*)::int AS n FROM information_schema.role_table_grants WHERE table_schema='platform' AND table_name='connection_secret_slots' AND grantee <> current_user",
            );
            assert.equal(tables.rows[0]!.n, 0);
          },
        );

        await t.test(
          'only a confirmed mapping revision runs; expressions are refused',
          async () => {
            const head = () =>
              q<{ revision: number }>(
                worker,
                W1,
                "SELECT revision FROM platform.connection_mapping_head($1,$2,'customer',$3)",
                [companyA, conn, ENTITY],
              );
            assert.deepEqual(
              await head(),
              [],
              'an unconfirmed revision was returned',
            );
            await q(
              runtime,
              A,
              'SELECT platform.connection_mapping_confirm($1,$2,1)',
              [companyA, mapping],
            );
            assert.deepEqual(
              (await head()).map((r) => r.revision),
              [1],
            );
            await refused(
              q(
                runtime,
                A,
                "SELECT platform.connection_mapping_propose($1,$2,$3,'customer',$4,$5,$6,ARRAY['f.name'])",
                [
                  companyA,
                  conn,
                  mapping,
                  ENTITY,
                  JSON.stringify([
                    {
                      source: 'a',
                      target: 'f.name',
                      converter: 'expression',
                      options: {},
                    },
                  ]),
                  'a'.repeat(64),
                ],
              ),
              /mapping\.expressionRefused/,
              'a converter outside the closed set was accepted',
            );
            await refused(
              q(
                runtime,
                A,
                "SELECT platform.connection_mapping_propose($1,$2,$3,'customer',$4,$5,$6,ARRAY['f.name'])",
                [
                  companyA,
                  conn,
                  mapping,
                  ENTITY,
                  JSON.stringify([
                    { source: 'a', target: 'f.other', converter: 'text' },
                  ]),
                  'a'.repeat(64),
                ],
              ),
              /mapping\.expressionRefused/,
              'a rule reached a field the revision does not list',
            );
          },
        );

        await t.test(
          'the worker claims due items of active connections in its tenant only',
          async () => {
            const fresh = await q<{ item_id: string }>(
              worker,
              W1,
              'SELECT * FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,1,$6,$7,$8)',
              [
                companyB,
                connB,
                'inbound',
                'customer',
                'B-1',
                hex('b1'),
                hex('b1-key'),
                '{}',
              ],
            );
            await q(
              runtime,
              B,
              'SELECT platform.connection_set_status($1,$2,$3,2)',
              [companyB, connB, 'paused'],
            );
            assert.deepEqual(
              await q(
                worker,
                W1,
                'SELECT item_id FROM platform.connection_item_claim($1,30)',
                [randomUUID()],
                false,
              ),
              [],
              'an item of a paused connection was claimed',
            );
            // Whoever manages connections turned it off; the owner turns it on.
            await refused(
              q(
                runtime,
                B,
                'SELECT platform.connection_set_status($1,$2,$3,3)',
                [companyB, connB, 'active'],
              ),
              /connection\.ownerOnly/,
              'who is not the owner turned a connection on again',
            );
            await q(
              runtime,
              ownerOf(B),
              'SELECT platform.connection_set_status($1,$2,$3,3)',
              [companyB, connB, 'active'],
            );
            const got = await q<{ item_id: string }>(
              worker,
              W1,
              'SELECT item_id FROM platform.connection_item_claim($1,30)',
              [randomUUID()],
              false,
            );
            assert.deepEqual(
              got.map((r) => r.item_id),
              fresh.map((r) => r.item_id),
            );
            await refused(
              q(
                runtime,
                A,
                'SELECT * FROM platform.connection_item_claim($1,30)',
                [randomUUID()],
              ),
              /permission denied/,
              'the runtime login claimed work',
            );
          },
        );

        await t.test(
          'a company keeps at most twenty live webhook subscriptions',
          async () => {
            await tx(
              runtime,
              B,
              async (c) => {
                for (let i = 0; i < 20; i += 1)
                  await c.query(
                    "SELECT platform.webhook_subscription_put($1,$2,NULL,ARRAY['created'],'https://hooks.example.com/x','signing')",
                    [companyB, connB],
                  );
                await assert.rejects(
                  c.query(
                    "SELECT platform.webhook_subscription_put($1,$2,NULL,ARRAY['created'],'https://hooks.example.com/x','signing')",
                    [companyB, connB],
                  ),
                  /webhook\.subscriptionLimit/,
                );
              },
              false,
            );
          },
        );

        // Review fix round (INT-1a-review findings 1-10).
        const link = (
          scope: Scope,
          external: string,
          record: string,
          rank: number | null,
          digest: string | null,
          invocation: string | null = null,
          keep = false,
        ) =>
          q(
            runtime,
            scope,
            'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9) AS v',
            [
              companyA,
              conn,
              'customer',
              external,
              ENTITY,
              record,
              rank,
              digest,
              invocation,
            ],
            keep,
          );

        await t.test(
          'fix 1: an external object at its own revision never links a second record',
          async () => {
            await refused(
              link(A, 'C-1', await customer(companyA), 1, hex('c1')),
              /link\.duplicateExternal/,
              'the same external object at the same revision linked a second record',
            );
          },
        );

        await t.test(
          'fix 3: the link write never skips its permission check',
          async () => {
            await refused(
              link(
                { t: t1, e: env, p: '' },
                'C-NP',
                await customer(companyA),
                1,
                hex('np'),
                randomUUID(),
              ),
              /connection\.denied/,
              'a session with no principal wrote a link',
            );
            // The connection's own service principal, once it holds no membership in
            // the company.
            const stands = (on: boolean) =>
              admin.query(
                `UPDATE platform.current_policy_memberships SET revoked_at=${on ? 'NULL' : 'clock_timestamp()'}
                  WHERE tenant_id=$1 AND principal_id=$2`,
                [t1, service],
              );
            await stands(false);
            try {
              await refused(
                link(
                  { t: t1, e: env, p: service },
                  'C-ST',
                  await customer(companyA),
                  1,
                  hex('st'),
                  randomUUID(),
                ),
                /connection\.denied/,
                'a service principal with no membership in the company wrote a link',
              );
            } finally {
              await stands(true);
            }
          },
        );

        const propose = (
          rulesJson: unknown,
          fields: (string | null)[],
          id = mapping,
        ) =>
          q<{ r: number }>(
            runtime,
            A,
            "SELECT platform.connection_mapping_propose($1,$2,$3,'customer',$4,$5,$6,$7) AS r",
            [
              companyA,
              conn,
              id,
              ENTITY,
              JSON.stringify(rulesJson),
              'a'.repeat(64),
              fields,
            ],
          );
        await t.test(
          'fix 2: a mapping rule missing a key or meeting a NULL field is refused',
          async () => {
            for (const [rulesJson, fields, what] of [
              [[{ converter: 'text' }], ['f.name'], 'no source and no target'],
              [[{ source: 'a', converter: 'text' }], ['f.name'], 'no target'],
              [
                [{ source: 'a', target: 'f.secret', converter: 'text' }],
                ['f.name', null],
                'a NULL listed field',
              ],
              [[{ source: 'a', target: 'f.name' }], ['f.name'], 'no converter'],
              [
                [{ source: 'a', target: 'f.name', converter: null }],
                ['f.name'],
                'a NULL converter',
              ],
            ] as const)
              await refused(
                propose(rulesJson, [...fields]),
                /mapping\.expressionRefused/,
                `a rule with ${what} was accepted`,
              );
          },
        );

        await t.test(
          'fix 6: confirming an older revision never moves the head back',
          async () => {
            const m = randomUUID();
            const r1 = (
              await propose(
                [{ source: 'a', target: 'f.name', converter: 'text' }],
                ['f.name'],
                m,
              )
            )[0]!.r;
            const r2 = (
              await propose(
                [{ source: 'b', target: 'f.name', converter: 'text' }],
                ['f.name'],
                m,
              )
            )[0]!.r;
            await q(
              runtime,
              A,
              'SELECT platform.connection_mapping_confirm($1,$2,$3)',
              [companyA, m, r2],
            );
            await refused(
              q(
                runtime,
                A,
                'SELECT platform.connection_mapping_confirm($1,$2,$3)',
                [companyA, m, r1],
              ),
              /mapping\.olderThanHead/,
              'confirming an older revision moved the head back',
            );
          },
        );

        await t.test(
          'fix 4: a finished run is final and holds only its own items',
          async () => {
            const done = (
              await one<{ id: string }>(
                worker,
                W1,
                "SELECT platform.connection_run_open($1,$2,'sync',NULL,false) AS id",
                [companyA, conn],
              )
            ).id;
            assert.equal(
              (
                await one<{ v: string }>(
                  worker,
                  W1,
                  'SELECT platform.connection_run_finish($1,$2) AS v',
                  [companyA, done],
                )
              ).v,
              'complete',
            );
            await refused(
              q(
                worker,
                W1,
                'SELECT * FROM platform.connection_item_put($1,$2,$3,$4,$5,$6,1,$7,$8,$9)',
                [
                  companyA,
                  conn,
                  done,
                  'inbound',
                  'customer',
                  'R-LATE',
                  hex('late'),
                  hex('late-key'),
                  '{}',
                ],
              ),
              /run\.finished/,
              'an item joined a finished run',
            );
            const second = await add(A, companyA, 'fake-files', null);
            await activate(A, companyA, second);
            const open = (
              await one<{ id: string }>(
                worker,
                W1,
                "SELECT platform.connection_run_open($1,$2,'sync',NULL,false) AS id",
                [companyA, conn],
              )
            ).id;
            await refused(
              q(
                worker,
                W1,
                'SELECT * FROM platform.connection_item_put($1,$2,$3,$4,$5,$6,1,$7,$8,$9)',
                [
                  companyA,
                  second,
                  open,
                  'inbound',
                  'customer',
                  'R-OTHER',
                  hex('other'),
                  hex('other-key'),
                  '{}',
                ],
              ),
              /run\.finished/,
              "an item joined another connection's run",
            );
            const money = (
              await one<{ id: string }>(
                worker,
                W1,
                "SELECT platform.connection_run_open($1,$2,'import',NULL,true) AS id",
                [companyA, conn],
              )
            ).id;
            assert.equal(
              (
                await one<{ v: string }>(
                  worker,
                  W1,
                  'SELECT platform.connection_run_finish($1,$2) AS v',
                  [companyA, money],
                )
              ).v,
              'held',
              'a money run with no reconciliation pair completed',
            );
          },
        );

        await t.test('fix 4: a run with a pending item is held', async () => {
          const r = (
            await one<{ id: string }>(
              worker,
              W1,
              "SELECT platform.connection_run_open($1,$2,'sync',NULL,false) AS id",
              [companyA, conn],
            )
          ).id;
          await q(
            worker,
            W1,
            'SELECT * FROM platform.connection_item_put($1,$2,$3,$4,$5,$6,1,$7,$8,$9)',
            [
              companyA,
              conn,
              r,
              'inbound',
              'customer',
              'R-PEND',
              hex('pend'),
              hex('pend-key'),
              '{}',
            ],
          );
          assert.equal(
            (
              await one<{ v: string }>(
                worker,
                W1,
                'SELECT platform.connection_run_finish($1,$2) AS v',
                [companyA, r],
              )
            ).v,
            'held',
            'a run with a pending item completed',
          );
        });

        await t.test(
          'fix 7: an object with no revision rank is never re-queued once linked',
          async () => {
            const rows = await q<{ state: string; reason_code: string }>(
              worker,
              W1,
              'SELECT state,reason_code FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,NULL,NULL,$6,$7)',
              [
                companyA,
                conn,
                'inbound',
                'customer',
                'C-1',
                hex('c1-norank'),
                '{}',
              ],
              false,
            );
            assert.deepEqual(
              rows.map((r) => [r.state, r.reason_code]),
              [['skipped', 'link.alreadyImported']],
              'a linked object with no revision rank was queued again',
            );
          },
        );

        await t.test(
          'fix round 2: a revision rank with no digest is never filed as imported',
          async () => {
            const put = (rank: number, key: string) =>
              q<{ state: string; reason_code: string | null }>(
                worker,
                W1,
                'SELECT state,reason_code FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,$6,NULL,$7,$8)',
                [
                  companyA,
                  conn,
                  'inbound',
                  'customer',
                  'C-1',
                  rank,
                  hex(key),
                  '{}',
                ],
                false,
              ).then((rows) => rows.map((r) => [r.state, r.reason_code]));
            assert.deepEqual(
              await put(2, 'c1-newer-nodigest'),
              [['pending', null]],
              'a newer revision with no digest was skipped as already imported',
            );
            assert.deepEqual(
              await put(1, 'c1-equal-nodigest'),
              [['held', 'link.revisionConflict']],
              'an equal revision with no digest was not held as a conflict',
            );
          },
        );

        await t.test(
          'fix round 2: only a manager of the company in its tenant may decide a connection',
          async () => {
            // A member of company A whose role grants another permission.
            const viewer = randomUUID();
            const role = randomUUID();
            await admin.query(
              "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'r'||$4)",
              [t1, env, role, role.slice(0, 8)],
            );
            await admin.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [t1, env, viewer, role, companyA],
            );
            await admin.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [
                t1,
                env,
                role,
                'northstar.runtime:permission.connector_view',
                CONNECTIONS,
              ],
            );
            const may = async (principal: string, company: string | null) =>
              (
                await admin.query<{ v: boolean }>(
                  "SELECT north_star_internal.connection_staff_authority($1,$2,$3,$4,'connectionActivate','activate',ARRAY[]::uuid[]) AS v",
                  [t1, env, principal, company],
                )
              ).rows[0]!.v;
            assert.equal(await may(wide, companyA), true);
            assert.equal(
              await may(manager, companyA),
              false,
              'who manages connections and is not the owner may decide one',
            );
            assert.equal(
              await may(viewer, companyA),
              false,
              'a member without the configure permission may decide a connection',
            );
            assert.equal(
              await may(managerB, companyA),
              false,
              "company B's manager may decide company A's connection",
            );
            assert.equal(
              await may(foreign, companyA),
              false,
              "another tenant's manager may decide this tenant's connection",
            );
            assert.equal(
              await may(wide, null),
              false,
              'a connection decision with no company was authorized',
            );
          },
        );

        await t.test(
          'TRAIN-8: configure on another resource does not authorize a connection decision',
          async () => {
            // A member of company A whose role grants connector_configure on a
            // resource other than the connections (INT-1a confirm 2, item 8).
            const elsewhere = randomUUID();
            const role = randomUUID();
            await admin.query(
              "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'r'||$4)",
              [t1, env, role, role.slice(0, 8)],
            );
            await admin.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [t1, env, elsewhere, role, companyA],
            );
            await admin.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [t1, env, role, CONFIGURE, 'northstar.runtime:connector.other'],
            );
            const may = async (principal: string) =>
              (
                await admin.query<{ v: boolean }>(
                  "SELECT north_star_internal.connection_staff_authority($1,$2,$3,$4,'connectionActivate','activate',ARRAY[]::uuid[]) AS v",
                  [t1, env, principal, companyA],
                )
              ).rows[0]!.v;
            assert.equal(await may(wide), true);
            assert.equal(
              await may(elsewhere),
              false,
              'configure on another resource authorized a connection decision',
            );
          },
        );

        await t.test(
          'TRAIN-8: a signed-in decider without authority over the company is refused through the proof flow',
          async () => {
            // Company B's manager signs in as a staff decider in T1 and tries
            // to activate a draft connection of company A (INT-1a confirm 2,
            // item 8: no test drove an unauthorized decider through the flow).
            const handle = secret();
            await admin.query(
              "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Decider B','attended','active')",
              [t1, env, managerB, randomBytes(32)],
            );
            await admin.query(
              `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
              VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
              [
                t1,
                env,
                managerB,
                digest(handle),
                digest(secret()),
                randomBytes(32),
              ],
            );
            const draft = await add(A, companyA, 'fake-books', 'realm-train8');
            const outcome = await activate(A, companyA, draft, {
              principal: managerB,
              handle,
            }).then(
              () => 'activated',
              (error: Error) => error.message,
            );
            assert.notEqual(
              outcome,
              'activated',
              "company B's manager activated company A's connection through the proof flow",
            );
            const row = (
              await admin.query<{ status: string; enabled_by: string | null }>(
                'SELECT status, enabled_by FROM platform.connections WHERE connection_id=$1',
                [draft],
              )
            ).rows[0]!;
            assert.deepEqual(
              { status: row.status, enabled_by: row.enabled_by },
              { status: 'draft', enabled_by: null },
              'a refused decision still moved the connection',
            );
          },
        );

        await t.test(
          'fix 8: the same revision with another body is a held conflict',
          async () => {
            await refused(
              link(A, 'C-1', recordA, 1, hex('c1-other-body')),
              /link\.revisionConflict/,
              'an equal revision with a different body was applied',
            );
            const rows = await q<{ state: string; reason_code: string }>(
              worker,
              W1,
              'SELECT state,reason_code FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,1,$6,$7,$8)',
              [
                companyA,
                conn,
                'inbound',
                'customer',
                'C-1',
                hex('c1-other-body'),
                hex('c1-conflict-key'),
                '{}',
              ],
              false,
            );
            assert.deepEqual(
              rows.map((r) => [r.state, r.reason_code]),
              [['held', 'link.revisionConflict']],
            );
          },
        );

        await t.test(
          'fix 8: the secret read checks the worker login itself',
          async () => {
            // Even with the grant, a session that is not the worker is refused.
            await admin.query('BEGIN');
            try {
              await admin.query(
                'GRANT EXECUTE ON FUNCTION platform.connection_secret_read(uuid,uuid,text) TO north_star_runtime',
              );
              await admin.query('SET LOCAL ROLE north_star_runtime');
              await admin.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [t1, env, manager],
              );
              await assert.rejects(
                admin.query(
                  "SELECT * FROM platform.connection_secret_read($1,$2,'token')",
                  [companyA, conn],
                ),
                /connection\.denied/,
                'a session other than the worker opened a secret',
              );
            } finally {
              await admin.query('ROLLBACK');
            }
          },
        );

        await t.test(
          'fix 10: a link binds a record of its own company only',
          async () => {
            await refused(
              link(
                A,
                'C-OTHER-CO',
                await customer(companyB),
                1,
                hex('oc'),
                null,
                true,
              ),
              /link\.recordOtherCompany/,
              "company A's connection linked company B's record",
            );
            await refused(
              link(A, 'C-NOWHERE', randomUUID(), 1, hex('nw'), null, true),
              /link\.recordUnknown/,
              'a link named a record that does not exist',
            );
          },
        );

        await t.test(
          'fix 10: activation consumes a decision proof and records it',
          async () => {
            assert.match(
              unproved,
              /connection\.activationNeedsProof/,
              'a connection activated with no decision proof',
            );
            assert.notEqual(
              undemo,
              'activated',
              'a connection was offered for activation outside the demo',
            );
            const row = (
              await admin.query<{ enabled_by: string | null; status: string }>(
                'SELECT enabled_by,status FROM platform.connections WHERE connection_id=$1',
                [conn],
              )
            ).rows[0]!;
            assert.deepEqual(
              row,
              { enabled_by: enabledBy, status: 'active' },
              'the activating decision is not recorded on the connection',
            );
            // A live connection with no decision is refused by the table itself.
            await admin.query('BEGIN');
            await refused(
              admin.query(
                'UPDATE platform.connections SET enabled_by=NULL WHERE connection_id=$1',
                [conn],
              ),
              /check constraint/,
              'a live connection was stored with no activating decision',
            );
            await admin.query('ROLLBACK');
          },
        );

        // The wall: company B's manager (same tenant) and tenant T2's manager
        // of a company with A's uuid, and the worker of T2 or scoped to B, reach
        // nothing of company A through any function.
        const attacks: Record<
          string,
          (
            scope: Scope,
            company: string,
            login: 'person' | 'worker',
          ) => Promise<unknown[]>
        > = {
          connection_set_status: (s, c) =>
            q(
              runtime,
              s,
              'SELECT platform.connection_set_status($1,$2,$3,2)',
              [c, conn, 'paused'],
              false,
            ),
          connection_list: (s, c) =>
            q(
              runtime,
              s,
              "SELECT connection_id FROM platform.connection_list($1) WHERE connector_id='fake-books' AND account_ref='realm-a'",
              [c],
              false,
            ),
          connection_secret_put: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.connection_secret_put($1,$2,'token',3,'kek-1',$3,$4)",
              [c, conn, Buffer.alloc(12), Buffer.alloc(32)],
              false,
            ),
          connection_secret_retire: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.connection_secret_retire($1,$2,'token') AS n",
              [c, conn],
              false,
            ),
          connection_secret_read: (s, c) =>
            q(
              worker,
              { t: s.t, e: s.e },
              "SELECT version FROM platform.connection_secret_read($1,$2,'token')",
              [c, conn],
              false,
            ),
          connection_link_decide: (s, c) =>
            q(
              runtime,
              s,
              "SELECT record_id FROM platform.connection_link_decide($1,$2,'customer','C-1',1,$3)",
              [c, conn, hex('c1')],
              false,
            ),
          connection_link_apply: (s, c) =>
            q(
              runtime,
              s,
              'SELECT platform.connection_link_apply($1,$2,$3,$4,$5,$6,9,$7,NULL,NULL)',
              [c, conn, 'customer', 'C-1', ENTITY, recordA, hex('c1-x')],
              false,
            ),
          connection_links_for_record: (s, c) =>
            q(
              runtime,
              s,
              'SELECT external_id FROM platform.connection_links_for_record($1,$2,$3)',
              [c, ENTITY, recordA],
              false,
            ),
          connection_run_open: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.connection_run_open($1,$2,'import',NULL,true)",
              [c, conn],
              false,
            ),
          connection_run_reconcile: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.connection_run_reconcile($1,$2,'CAD','x',1,1,'x')",
              [c, run],
              false,
            ),
          connection_run_finish: (s, c) =>
            q(
              runtime,
              s,
              'SELECT platform.connection_run_finish($1,$2)',
              [c, run],
              false,
            ),
          connection_item_put: (s, c) =>
            q(
              runtime,
              s,
              'SELECT item_id FROM platform.connection_item_put($1,$2,NULL,$3,$4,$5,1,$6,$7,$8)',
              [
                c,
                conn,
                'inbound',
                'customer',
                'X-1',
                hex('x1'),
                hex('x1-key'),
                '{}',
              ],
              false,
            ),
          connection_item_claim: (s) =>
            q(
              worker,
              { t: s.t, e: s.e },
              'SELECT item_id FROM platform.connection_item_claim($1,30)',
              [randomUUID()],
              false,
            ),
          connection_item_attempt: (s, c) =>
            q(
              worker,
              { t: s.t, e: s.e },
              "SELECT platform.connection_item_attempt($1,$2,$3,$4,'retry',NULL,NULL)",
              [c, running, runningClaim, hex('adapter')],
              false,
            ),
          connection_item_settle: (s, c) =>
            q(
              worker,
              { t: s.t, e: s.e },
              "SELECT platform.connection_item_settle($1,$2,$3,'done',NULL,0)",
              [c, running, runningClaim],
              false,
            ),
          connection_item_attention: (s, c) =>
            q(
              runtime,
              s,
              'SELECT item_id FROM platform.connection_item_attention($1)',
              [c],
              false,
            ),
          connection_item_act: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.connection_item_act($1,$2,'skip','not ours',NULL)",
              [c, held],
              false,
            ),
          connection_inbox_put: (s, c) =>
            q(
              worker,
              { t: s.t, e: s.e },
              "SELECT inbox_id FROM platform.connection_inbox_put($1,$2,'orders','E-1',$3,'k1','{}')",
              [c, conn, hex('body')],
              false,
            ),
          webhook_subscription_put: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.webhook_subscription_put($1,$2,NULL,ARRAY['created'],'https://hooks.example.com/y','signing')",
              [c, conn],
              false,
            ),
          webhook_subscription_set_status: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.webhook_subscription_set_status($1,$2,'paused') AS changed",
              [c, subscription],
              false,
            ),
          webhook_subscription_list: (s, c) =>
            q(
              runtime,
              s,
              'SELECT subscription_id FROM platform.webhook_subscription_list($1) WHERE subscription_id=$2',
              [c, subscription],
              false,
            ),
          webhook_event_source_mark: (s, c) =>
            q(
              worker,
              { t: s.t, e: s.e },
              "SELECT platform.webhook_event_source_mark($1,$2,gen_random_uuid(),'queued') AS marked",
              [c, subscription],
              false,
            ),
          // Company B proposes through its own connection with A's mapping id.
          connection_mapping_propose: (s, c) =>
            q(
              runtime,
              s,
              "SELECT platform.connection_mapping_propose($1,$2,$3,'customer',$4,$5,$6,ARRAY['f.name'])",
              [
                c,
                c === companyB ? connB : conn,
                mapping,
                ENTITY,
                rules,
                'a'.repeat(64),
              ],
              false,
            ),
          connection_mapping_confirm: (s, c) =>
            q(
              runtime,
              s,
              'SELECT platform.connection_mapping_confirm($1,$2,1) AS confirmed',
              [c, mapping],
              false,
            ),
          connection_mapping_head: (s, c) =>
            q(
              runtime,
              s,
              "SELECT revision FROM platform.connection_mapping_head($1,$2,'customer',$3)",
              [c, conn, ENTITY],
              false,
            ),
        };
        await t.test('every function is attacked', async () => {
          const declared = (
            await admin.query<{ name: string }>(
              `SELECT p.proname AS name FROM pg_proc p WHERE p.pronamespace='platform'::regnamespace
                AND p.prosecdef AND (p.proname LIKE 'connection\\_%' OR p.proname LIKE 'webhook\\_%')
                AND p.proname NOT IN ('connection_add','connection_inbound_target')
                -- DOOR-1's are attacked in program-door.test.ts: they ask the
                -- owner's seat, or answer a login that nobody here has.
                AND p.proname !~ '^connection_(key|call|calls|pass)_' ORDER BY 1`,
            )
          ).rows.map((r) => r.name);
          assert.deepEqual(declared, Object.keys(attacks).toSorted());
        });
        for (const [fn, attack] of Object.entries(attacks)) {
          await t.test(`wall: ${fn}`, async () => {
            if (fn !== 'connection_item_claim')
              await blind(
                attack(B, companyB, 'person'),
                `${fn}: company B reached company A`,
              );
            await blind(
              attack(T2, companyA, 'person'),
              `${fn}: tenant T2 reached tenant T1`,
            );
          });
        }
        await t.test('wall: connection_inbound_target', async () => {
          await refused(
            q(
              runtime,
              A,
              'SELECT * FROM platform.connection_inbound_target($1)',
              [conn],
            ),
            /permission denied/,
            'the runtime login resolved an inbound target',
          );
          const target = await q<{ company_id: string }>(
            worker,
            W2,
            'SELECT company_id FROM platform.connection_inbound_target($1)',
            [conn],
          );
          assert.deepEqual(
            target.map((r) => r.company_id),
            [companyA],
            'the route learns the scope from the connection row',
          );
        });
      } finally {
        admin.release();
        await runtime.end();
        await worker.end();
        await Promise.all(pools.map((p) => p.end()));
      }
    },
  );
});
