// postgres-suite: postgres-77 (estimate 30 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  confirmMapping,
  postgresConnectionMappingStore,
  runMapping,
  type MappingKey,
} from '../../packages/postgres-provider/src/connection-mapping-store.js';
import type { ProposalRow } from '../../packages/postgres-provider/src/connection-mapping-proposer.js';
import {
  stampMappingRules,
  type MappingTarget,
} from '../../packages/runtime/src/connection-mapping.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// INT-3 (INTEGRATIONS design §3.3, I5) over INT-1a's 0142 functions: the
// mapping a person confirms is the one a run reads back, an unconfirmed one
// runs nothing, a person without the configure grant confirms nothing, and a
// retired field holds the run. One tenant, one company, one draft connection.

const CONFIGURE = 'northstar.runtime:permission.connector_configure';
const CONNECTIONS = 'northstar.runtime:connector.connections';
const ENTITY = 'example.office:entity.customer';
const hex = (text: string) => createHash('sha256').update(text).digest('hex');

const targets: MappingTarget[] = [
  { id: 'f.name', label: 'Name', kind: 'textFieldType', required: true },
  {
    id: 'f.amount',
    label: 'Amount',
    kind: 'moneyFieldType',
    required: false,
    precision: 18,
    minorUnit: 2,
    scale: 2,
    money: true,
  },
  {
    id: 'f.tier',
    label: 'Tier',
    kind: 'enumFieldType',
    required: false,
    optionIds: ['gold', 'silver'],
  },
];
const row = (
  column: string,
  target: string,
  converter: ProposalRow['converter'],
  options?: Record<string, unknown>,
): ProposalRow => ({
  column,
  target,
  converter,
  ...(options ? { options } : {}),
  reason: 'r',
  confidence: 'high',
  proposedBy: 'ai',
  check: false,
});
const rows = [
  row('Customer', 'f.name', 'text'),
  row('Balance', 'f.amount', 'decimal', { decimalMark: ',', grouping: '.' }),
  row('Level', 'f.tier', 'choice', { values: { G: 'gold' } }),
];

test('connection mapping: confirm, read back, hold', async (t) => {
  await withEphemeralPostgres(
    'connection-mapping',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      const runtime = new pg.Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 2,
      });
      runtime.on('error', () => undefined);
      try {
        await runMigrations(admin, await loadMigrations('db/migrations'));
        const tenant = randomUUID(),
          env = randomUUID(),
          company = randomUUID(),
          manager = randomUUID(),
          reader = randomUUID();
        await admin.query(
          'INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)',
          [tenant, 'map-one'],
        );
        await admin.query(
          'INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,$3)',
          [tenant, env, 'map-one'],
        );
        for (const [principal, manage] of [
          [manager, true],
          [reader, false],
        ] as const) {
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
        }
        // The released storage: a legal-entity master, so the company is live.
        const storageChunk = JSON.stringify({
          entities: [
            {
              entityId: 'example.office:entity.company',
              physicalTableName: 'map_company',
              legalEntityMaster: {
                fieldColumns: { status: 'status' },
                activeStatusValue: 'active',
              },
            },
          ],
        });
        await admin.query(`CREATE TABLE north_star_module.map_company (tenant_id uuid, environment_id uuid,
        record_id uuid, archived_at timestamptz, status text, PRIMARY KEY (tenant_id,environment_id,record_id))`);
        const content = 'c'.repeat(64),
          chunk = hex(storageChunk),
          manifest = 'e'.repeat(64),
          release = randomUUID(),
          revision = randomUUID();
        await admin.query(
          `INSERT INTO platform.release_artifact_blobs VALUES($1,'releaseManifest','fixture',
        'application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2),
        ($2,'projectionChunk','fixture','application/vnd.northstar.canonical+json',convert_to($3::text,'UTF8'),octet_length($3::text)),
        ($4,'projectionManifest','fixture','application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`,
          [content, chunk, storageChunk, manifest],
        );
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
          [tenant, env, release, revision, content, manager],
        );
        await admin.query(
          `INSERT INTO platform.tenant_release_artifact_links VALUES ($1,$2,$3,$4,'projectionChunk'),($1,$2,$3,$5,'projectionManifest')`,
          [tenant, env, release, chunk, manifest],
        );
        await admin.query(
          `INSERT INTO platform.tenant_release_projection_links(tenant_id,environment_id,release_id,projection_instance_id,projection_family_id,projection_manifest_hash)
        VALUES ($1,$2,$3,'storage','northstar.compiler:projection-family.storage-target',$4)`,
          [tenant, env, release, manifest],
        );
        await admin.query(
          `INSERT INTO platform.tenant_release_chunk_links(tenant_id,environment_id,release_id,projection_instance_id,chunk_id,chunk_hash)
        VALUES ($1,$2,$3,'storage','payload',$4)`,
          [tenant, env, release, chunk],
        );
        await admin.query(
          'UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE tenant_id=$1 AND environment_id=$2',
          [tenant, env, release],
        );
        await admin.query(
          "INSERT INTO north_star_module.map_company VALUES ($1,$2,$3,NULL,'active')",
          [tenant, env, company],
        );

        const tx = async <T>(
          principal: string,
          work: (c: PoolClient) => Promise<T>,
        ) => {
          const c = await runtime.connect();
          try {
            await c.query('BEGIN');
            await c.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [tenant, env, principal],
            );
            const out = await work(c);
            await c.query('COMMIT');
            return out;
          } catch (error) {
            await c.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            c.release();
          }
        };
        const connectionId = await tx(
          manager,
          async (c) =>
            (
              await c.query<{ id: string }>(
                "SELECT platform.connection_add($1,'fake-provider',1,'account-1') AS id",
                [company],
              )
            ).rows[0]!.id,
        );
        const key: MappingKey = {
          company,
          connection: connectionId,
          objectKind: 'customer',
          targetEntityId: ENTITY,
        };
        const root = 'a'.repeat(64);
        // Stub only the gateway port. Transaction identity and grants are real.
        const authorization = (principalId: string) => {
          const operationId = 'example.office:operation.create';
          const view = {
            principalId,
            tenantId: tenant,
            environmentId: env,
            projections: {
              operation: {
                payload: {
                  kind: 'operationCatalogPayload',
                  schemaVersion:
                    'northstar.operation-catalog-payload/v0-provisional',
                  operations: [
                    {
                      operationId,
                      confirmation: 'none',
                      lifecycle: 'active',
                      tier: 'o0',
                      permissionId: 'example.office:permission.create',
                      readBackQueryId: 'example.office:query.get',
                      precondition: {
                        kind: 'booleanPredicate',
                        schemaVersion: 'v0-experimental',
                        value: true,
                      },
                      effect: {
                        kind: 'createRecordEffect',
                        schemaVersion: 'v0-experimental',
                        entity: {
                          kind: 'entityReference',
                          schemaVersion: 'v0-experimental',
                          targetId: ENTITY,
                        },
                      },
                    },
                  ],
                },
              },
            },
          } as unknown as Parameters<typeof confirmMapping>[1]['view'];
          return {
            view,
            operationId,
            gateway: {
              previewEligibility: () => Promise.resolve('eligible' as const),
            },
          };
        };
        const objects = [{ Customer: 'Ada', Balance: '1.234,50', Level: 'G' }];
        const run = (k: MappingKey, current = targets) =>
          tx(manager, async (c) => {
            const written: unknown[] = [];
            const outcome = await runMapping(
              postgresConnectionMappingStore(c),
              {
                key: k,
                targets: current,
                objects,
                resolveLink: () => Promise.resolve({ outcome: 'notFound' }),
              },
              (mapped) => {
                written.push(mapped.record.values);
                return Promise.resolve();
              },
            );
            return { outcome, written };
          });

        await t.test(
          'INT-3: a stored proposal no person confirmed runs zero writes',
          async () => {
            const proposalKey = { ...key, objectKind: 'supplier' };
            await tx(manager, (c) =>
              postgresConnectionMappingStore(c).propose(
                proposalKey,
                randomUUID(),
                stampMappingRules(
                  [{ source: 'Customer', target: 'f.name', converter: 'text' }],
                  targets,
                ),
                root,
                ['f.name'],
              ),
            );
            const { outcome, written } = await run(proposalKey);
            assert.equal(
              outcome.status === 'held' && outcome.gate.code,
              'mapping.unconfirmed',
            );
            assert.equal(
              written.length,
              0,
              'an unconfirmed mapping wrote records',
            );
          },
        );

        await t.test(
          'INT-3: the confirmed rows are the rules a run reads back, exactly',
          async () => {
            const confirmed = await tx(manager, (c) =>
              confirmMapping(postgresConnectionMappingStore(c), {
                key,
                rows,
                targets,
                releaseRoot: root,
                ...authorization(manager),
              }),
            );
            assert.equal(confirmed.revision, 1);
            const head = await tx(manager, (c) =>
              postgresConnectionMappingStore(c).head(key),
            );
            assert.equal(
              head?.confirmedBy,
              manager,
              'the confirming person is recorded',
            );
            assert.deepEqual(head?.targetFieldIds, [
              'f.amount',
              'f.name',
              'f.tier',
            ]);
            assert.deepEqual(head?.rules[1], {
              source: 'Balance',
              target: 'f.amount',
              converter: 'decimal',
              options: {
                decimalMark: ',',
                grouping: '.',
                targetKind: 'moneyFieldType',
                targetScale: 2,
                targetLength: null,
                targetPrecision: 18,
                targetMinorUnit: 2,
                proposedBy: 'ai',
              },
            });
            const { outcome, written } = await run(key);
            assert.equal(outcome.status, 'ran');
            assert.deepEqual(written, [
              { 'f.name': 'Ada', 'f.amount': '1234.5', 'f.tier': 'gold' },
            ]);
          },
        );

        await t.test(
          'INT-3: a view cannot confirm as a different database principal',
          async () => {
            await assert.rejects(
              tx(manager, (c) =>
                confirmMapping(postgresConnectionMappingStore(c), {
                  key: { ...key, objectKind: 'item' },
                  rows,
                  targets,
                  releaseRoot: root,
                  ...authorization(reader),
                }),
              ),
              /mapping\.targetNotWritable/,
            );
          },
        );

        await t.test(
          'INT-3: a member without the configure grant confirms nothing',
          async () => {
            await assert.rejects(
              tx(reader, (c) =>
                confirmMapping(postgresConnectionMappingStore(c), {
                  key: { ...key, objectKind: 'item' },
                  rows,
                  targets,
                  releaseRoot: root,
                  ...authorization(reader),
                }),
              ),
              /connection\.denied/,
            );
          },
        );

        await t.test(
          'INT-3: a field retired after confirmation holds the run with zero writes',
          async () => {
            const { outcome, written } = await run(
              key,
              targets.filter((target) => target.id !== 'f.tier'),
            );
            assert.equal(written.length, 0, 'a stale mapping wrote records');
            assert.equal(
              outcome.status === 'held' && outcome.gate.code,
              'mapping.stale',
            );
          },
        );
      } finally {
        admin.release();
        await runtime.end().catch(() => undefined);
      }
    },
  );
});
