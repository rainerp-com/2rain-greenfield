// postgres-suite: postgres-131 (estimate 497 s)
import '../helpers/use-orders-design.js';
import { draftBeforeCompanyAccessIndex } from '../helpers/archived-runtime-process.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mountDocumentHttp } from '../../apps/web/src/document-http.js';
import { applicationBeforeStockCountWorkflow } from '../helpers/application-before-stock-count-workflow.js';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  readCompiledApplication,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  DOCUMENT_DEMO_SCANNER_LABEL,
  DOCUMENT_FILES_SURFACE_FLOOR,
  DOCUMENT_BLOB_MAX_BYTES,
  documentAttachOperation,
} from '../../packages/canonical-model/src/documents.js';
import {
  DocumentRequestError,
  type DocumentMetadata,
} from '../../packages/runtime/src/document-gateway.js';
import {
  rolePool,
  createComposedApplicationRuntime,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';

import { worldOver } from '../agent/agent-world.js';
import {
  archivedRuntimeRead,
  assertArchivedTenantEnvelopeForChange,
  withArchivedCustomizationRuntime,
} from '../helpers/archived-customization-runtime.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGOoBwAAgQCA05RTSgAAAABJRU5ErkJggg==',
  'base64',
);
const itemSurface = 'northstar.app:surface.item_detail';
const companySurface = 'northstar.app:surface.inventory_transaction_detail';

test(
  'internal files use live record authority, scoped dedupe, bounded ingress and immutable audit',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'documents-internal',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'documents-internal',
          port: 0,
        };
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const app = await startComposedApplication({
          ...options,
          documentDemoScanner: true,
        });
        try {
          const item = app.seededRecords.find(
            (row) => row.operationId === 'northstar.app:operation.item_create',
          )!;
          const world = worldOver(app.runtime, String(connection.database));
          const transactionId = randomUUID();
          const transactionValues = {
            actor_id: 'document-test',
            recorded_at: new Date().toISOString(),
            source_id: transactionId,
            source_type: 'inventoryTransaction',
            state: 'northstar.app:option.inventory_transaction_state_draft',
            effective_at: new Date().toISOString(),
            reason_code: 'SETUP',
            reason_narrative: 'Attachment evidence',
            type: 'northstar.app:option.inventory_transaction_type_adjustment',
          };
          const transaction = await world.create(
            'inventory_transaction',
            transactionValues,
            {},
            transactionId,
          );
          const company = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
          const itemUrl = documentUrl(app.baseUrl, itemSurface, item.recordId);
          const companyUrl = documentUrl(
            app.baseUrl,
            companySurface,
            transaction.recordId,
            company,
          );
          assert.equal(
            app.runtime.documents?.scannerLabel,
            DOCUMENT_DEMO_SCANNER_LABEL,
          );
          const retryKey = randomUUID();
          await assert.rejects(
            app.runtime.entry.run({}, (view) =>
              app.runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: 'northstar.semantic-operation-request/v1',
                  operationId: documentAttachOperation(
                    'northstar.app:entity.item',
                  ),
                  idempotencyKey: retryKey,
                  confirmationGrant: null,
                  input: {
                    recordId: item.recordId,
                    expectedRevision: 1,
                    uploadId: retryKey,
                  },
                },
                app.runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            ),
            { code: 'NO_SUCH_REGISTERED_OPERATION' },
          );

          await pool.query(`CREATE SEQUENCE public.observed_document_blob_writes;
            GRANT USAGE ON SEQUENCE public.observed_document_blob_writes TO north_star_runtime;
            CREATE FUNCTION public.count_document_blob_write() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN PERFORM nextval('public.observed_document_blob_writes'); RETURN NULL; END $$;
            CREATE TRIGGER observe_blob_write AFTER INSERT OR UPDATE ON platform.document_blobs
              FOR EACH ROW EXECUTE FUNCTION public.count_document_blob_write()`);
          const first = await upload(itemUrl, pixel, { retryKey });
          assert.equal(first.status, 201, await first.clone().text());
          const attachment = (await first.json()) as DocumentMetadata;
          const persisted = await pool.query<{ upload_id: string }>(
            'SELECT upload_id FROM platform.document_versions WHERE link_id = $1',
            [attachment.linkId],
          );
          assert.notEqual(persisted.rows[0]!.upload_id, retryKey);
          const retry = await upload(itemUrl, pixel, { retryKey });
          assert.deepEqual(await retry.json(), attachment);
          const second = await upload(itemUrl, pixel);
          assert.equal(second.status, 201, await second.clone().text());
          assert.notEqual(
            ((await second.json()) as DocumentMetadata).versionId,
            attachment.versionId,
          );
          const companyUpload = await upload(companyUrl, pixel);
          assert.equal(companyUpload.status, 201);
          const companyFile = (await companyUpload.json()) as DocumentMetadata;
          await t.test(
            'new and duplicate uploads both write the admitted bytes',
            async () => {
              const writes = await pool.query(
                'SELECT last_value::integer AS writes FROM public.observed_document_blob_writes',
              );
              assert.equal(
                writes.rows[0]?.writes,
                3,
                'each fresh upload writes its complete payload',
              );
            },
          );
          const counts = async () =>
            (
              await pool.query(
                `SELECT (SELECT count(*)::int FROM platform.document_blobs) AS blobs,
                (SELECT count(*)::int FROM platform.document_versions) AS versions,
                (SELECT count(*)::int FROM platform.document_attachment_audit) AS audit`,
              )
            ).rows[0];
          const admitted = await counts();
          assert.equal(
            admitted?.blobs,
            2,
            'identical bytes were pooled across ownership scopes',
          );
          assert.equal(
            admitted?.versions,
            3,
            'an upload retry changed the version count',
          );
          // Parts of their own: what comes after them still runs, so a control on
          // one of them reddens only what it breaks.
          await t.test('every published version has its audit row', () => {
            assert.equal(
              admitted?.audit,
              3,
              'published attachments missed their audit rows',
            );
          });

          const preview = await fetch(byteUrl(itemUrl, attachment, 'preview'));
          assert.equal(preview.status, 200);
          assert.match(
            preview.headers.get('content-disposition') ?? '',
            /^inline/u,
          );
          assert.equal(preview.headers.get('content-type'), 'image/png');
          assert.equal(
            preview.headers.get('x-content-type-options'),
            'nosniff',
          );
          assert.deepEqual(Buffer.from(await preview.arrayBuffer()), pixel);
          const download = await fetch(
            byteUrl(itemUrl, attachment, 'download'),
          );
          assert.match(
            download.headers.get('content-disposition') ?? '',
            /^attachment/u,
          );
          await download.arrayBuffer();
          assert.equal(
            (await fetch(byteUrl(companyUrl, attachment, 'download'))).status,
            404,
          );
          assert.equal(
            (
              await upload(
                documentUrl(
                  app.baseUrl,
                  companySurface,
                  transaction.recordId,
                  randomUUID(),
                ),
                pixel,
              )
            ).status,
            404,
          );
          assert.equal(
            (await upload(itemUrl, pixel.subarray(0, 20))).status,
            415,
          );
          assert.equal(
            (await upload(itemUrl, pixel, { contentType: 'image/jpeg' }))
              .status,
            415,
          );
          assert.equal(
            (await upload(itemUrl, Buffer.alloc(DOCUMENT_BLOB_MAX_BYTES + 1)))
              .status,
            413,
          );
          assert.deepEqual(await counts(), admitted, 'a refusal wrote a file');

          await t.test(
            'publication requires scanner evidence before writing a version or audit',
            async () => {
              const db = rolePool(options.databaseUrl, 'north_star_runtime', 1);
              const uploadId = randomUUID();
              try {
                const context = await trustedContext(app.runtime.identity);
                await withTrustedRequestTransaction(db, context, (client) =>
                  client.query(
                    "SELECT platform.stage_document_upload('shared','northstar.app:entity.item',$1,$2,NULL,NULL,'pending.png','image/png',$3)",
                    [item.recordId, uploadId, pixel],
                  ),
                );
                await assert.rejects(
                  withTrustedRequestTransaction(db, context, (client) =>
                    client.query(
                      "SELECT platform.publish_document_upload($1,encode(sha256($2::bytea),'hex'),'fixture/v1',$3,1,NULL,NULL)",
                      [uploadId, pixel, app.runtime.activeReleaseId],
                    ),
                  ),
                  { code: 'D0409' },
                );
                assert.deepEqual(await counts(), admitted);
              } finally {
                await db.end();
              }
            },
          );
          await t.test(
            'file lists return bounded nonoverlapping cursor pages',
            async () => {
              const page = listUrl(itemUrl);
              page.searchParams.set('limit', '1');
              const firstPage = await fetch(page);
              const rows = (await firstPage.json()) as DocumentMetadata[];
              assert.equal(
                rows.length,
                1,
                'list respects the requested page bound',
              );
              const next = firstPage.headers.get('x-next-document-link');
              assert.equal(next, rows[0]!.linkId);
              page.searchParams.set('after', next!);
              const lastPage = await fetch(page);
              const lastRows = (await lastPage.json()) as DocumentMetadata[];
              assert.equal(lastRows.length, 1);
              assert.notEqual(rows[0]!.linkId, lastRows[0]!.linkId);
              assert.equal(lastPage.headers.get('x-next-document-link'), null);
            },
          );
          await t.test(
            'the SQL authority bounds Node rows and refuses stale or inaccessible records',
            async () => {
              const { tenantId, environmentId, principalId } =
                app.runtime.identity;
              const client = await pool.connect();
              const entity = 'northstar.app:entity.item';
              const target = ['shared', entity, item.recordId];
              const scanDigest = createHash('sha256')
                .update(pixel)
                .digest('hex');
              const uploadId = randomUUID();
              const policy = 'sql-fixture/v1';
              const scanArgs = [
                tenantId,
                environmentId,
                principalId,
                uploadId,
                scanDigest,
                policy,
              ];
              const stage = (id = uploadId, record = target) =>
                client.query(
                  'SELECT platform.stage_document_upload($1,$2,$3,$4,NULL,NULL,$5,$6,$7)',
                  [...record, id, 'sql-fixture.png', 'image/png', pixel],
                );
              const list = (limit: number) =>
                client.query(
                  'SELECT * FROM platform.list_document_versions($1,$2,$3,NULL,$4)',
                  [...target, limit],
                );
              const read = () =>
                client.query(
                  'SELECT * FROM platform.read_document_version($1,$2,$3,$4,$5)',
                  [...target, attachment.linkId, attachment.versionId],
                );
              async function withRole<T>(
                role: 'north_star_runtime' | 'north_star_document_scanner',
                operation: () => Promise<T>,
              ) {
                await client.query('SAVEPOINT role_test');
                await client.query('SET LOCAL ROLE ' + role);
                try {
                  const result = await operation();
                  await client.query('RESET ROLE');
                  return result;
                } catch (error) {
                  await client.query('ROLLBACK TO SAVEPOINT role_test');
                  throw error;
                } finally {
                  await client.query('RELEASE SAVEPOINT role_test');
                }
              }
              const serving = <T>(run: () => Promise<T>) =>
                withRole('north_star_runtime', run);
              const scanner = <T>(run: () => Promise<T>) =>
                withRole('north_star_document_scanner', run);
              try {
                await client.query('BEGIN');
                await client.query(
                  `SELECT set_config('north_star.tenant_id',$1,true),
                set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)`,
                  [tenantId, environmentId, principalId],
                );
                const fixture = await client.query<{ release_id: string }>(
                  'SELECT release_id FROM platform.document_versions WHERE link_id = $1',
                  [attachment.linkId],
                );
                const publish = (revision: number) =>
                  client.query(
                    'SELECT platform.publish_document_upload($1,$2,$3,$4,$5,NULL,NULL)',
                    [
                      uploadId,
                      scanDigest,
                      policy,
                      fixture.rows[0]!.release_id,
                      revision,
                    ],
                  );
                const versions = await client.query(
                  `INSERT INTO platform.document_versions
                (tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,record_id,
                 record_revision,field_id,category_id,retention_class,file_name,actor_id,release_id,scan_policy_version)
                SELECT tenant_id,environment_id,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),owner_scope,
                  digest,entity_id,record_id,record_revision,field_id,category_id,retention_class,file_name,actor_id,
                  release_id,scan_policy_version
                FROM platform.document_versions CROSS JOIN generate_series(1,55) WHERE link_id = $1`,
                  [attachment.linkId],
                );
                assert.equal(versions.rowCount, 55);
                assert.equal(
                  (await serving(() => list(51))).rows.length,
                  51,
                  'pg buffered more rows than the SQL page',
                );
                assert.equal((await serving(read)).rows.length, 1);
                await serving(stage);
                await scanner(() =>
                  client.query(
                    'SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,true)',
                    scanArgs,
                  ),
                );
                await assert.rejects(
                  serving(() => publish(999)),
                  { code: 'D0409' },
                );
                await assert.rejects(
                  serving(() =>
                    stage(randomUUID(), [
                      randomUUID(),
                      'northstar.app:entity.inventory_transaction',
                      transaction.recordId,
                    ]),
                  ),
                  { code: 'D0404' },
                );

                await client.query('SAVEPOINT boundary_test');
                const revoked = await client.query(
                  `UPDATE platform.current_policy_permission_grants
                SET revoked_at = clock_timestamp() WHERE (tenant_id,environment_id) = ($1,$2)
                  AND permission_id = 'northstar.runtime:permission.semantic-query-boundary'`,
                  [tenantId, environmentId],
                );
                assert.ok(revoked.rowCount);
                assert.equal((await serving(() => list(51))).rows.length, 0);
                assert.equal((await serving(read)).rows.length, 0);
                await assert.rejects(
                  serving(() => stage(randomUUID())),
                  { code: 'D0404' },
                );
                await assert.rejects(
                  serving(() => publish(1)),
                  { code: 'D0404' },
                );
                await client.query('ROLLBACK TO SAVEPOINT boundary_test');

                const table = await client.query<{
                  name: string;
                  archive: string;
                }>(
                  `SELECT quote_ident(value->>'physicalTableName') AS name,
                  quote_ident(value #>> '{archive,archivedAtColumn}') AS archive
                  FROM jsonb_array_elements(platform.document_storage($1,$2)->'entities')
                  WHERE value->>'entityId' = $3`,
                  [tenantId, environmentId, entity],
                );
                const { name, archive } = table.rows[0]!;
                const archived = await client.query(
                  `UPDATE north_star_module.${name} SET ${archive} = clock_timestamp()
                WHERE (tenant_id,environment_id,record_id) = ($1,$2,$3)`,
                  [tenantId, environmentId, item.recordId],
                );
                assert.equal(archived.rowCount, 1);
                assert.equal((await serving(() => list(51))).rows.length, 0);
                assert.equal((await serving(read)).rows.length, 0);
                await assert.rejects(
                  serving(() => stage(randomUUID())),
                  { code: 'D0404' },
                );
                await assert.rejects(
                  serving(() => publish(1)),
                  { code: 'D0404' },
                );
                await assert.rejects(
                  scanner(() =>
                    client.query(
                      'SELECT platform.lock_document_scan($1,$2,$3,$4,$5,$6)',
                      scanArgs,
                    ),
                  ),
                  { code: 'D0409' },
                );
                await assert.rejects(
                  scanner(() =>
                    client.query(
                      'SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,true)',
                      scanArgs,
                    ),
                  ),
                  { code: 'D0409' },
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            },
          );
          await t.test(
            'published versions and attachment audit reject every mutation',
            async () => {
              for (const table of [
                'document_versions',
                'document_attachment_audit',
              ]) {
                for (const statement of [
                  `UPDATE platform.${table} SET link_id = link_id WHERE false`,
                  `DELETE FROM platform.${table} WHERE false`,
                  `TRUNCATE platform.${table} CASCADE`,
                ]) {
                  const client = await pool.connect();
                  try {
                    await client.query('BEGIN');
                    await assert.rejects(client.query(statement), {
                      code: '55000',
                    });
                  } finally {
                    await client.query('ROLLBACK');
                    client.release();
                  }
                }
              }
            },
          );
          const { tenantId, environmentId, principalId } = app.runtime.identity;
          const scopedRead = async (
            scope: string,
            entity: string,
            id: string,
            file: DocumentMetadata,
          ) => {
            const db = rolePool(options.databaseUrl, 'north_star_runtime', 1);
            try {
              return await withTrustedRequestTransaction(
                db,
                await trustedContext(app.runtime.identity),
                (client) =>
                  client.query(
                    'SELECT metadata FROM platform.read_document_version($1,$2,$3,$4,$5)',
                    [scope, entity, id, file.linkId, file.versionId],
                  ),
              );
            } finally {
              await db.end();
            }
          };
          await t.test(
            'a company membership authorizes both boundaries in its own company only',
            async () => {
              const otherCompany = randomUUID();
              assert.equal(
                (
                  await world.invoke('legal_entity_create', {
                    recordId: otherCompany,
                    relations: {},
                    values: {
                      'northstar.app:field.legal_entity_code':
                        'DOCUMENTS-OTHER',
                      'northstar.app:field.legal_entity_is_default': false,
                      'northstar.app:field.legal_entity_name':
                        'Other documents company',
                      'northstar.app:field.legal_entity_status':
                        'northstar.app:option.legal_entity_status_active',
                    },
                  })
                ).outcome,
                'succeeded',
              );
              const otherRecord = randomUUID();
              assert.equal(
                (
                  await world.invoke('inventory_transaction_create', {
                    recordId: otherRecord,
                    legalEntityId: otherCompany,
                    relations: {},
                    values: Object.fromEntries(
                      Object.entries({
                        ...transactionValues,
                        source_id: otherRecord,
                      }).map(([key, value]) => [
                        'northstar.app:field.inventory_transaction_' + key,
                        value,
                      ]),
                    ),
                  })
                ).outcome,
                'succeeded',
              );
              const otherUrl = documentUrl(
                app.baseUrl,
                companySurface,
                otherRecord,
                otherCompany,
              );
              const other = await upload(otherUrl, pixel);
              assert.equal(other.status, 201, await other.clone().text());
              const otherFile = (await other.json()) as DocumentMetadata;
              const restricted = await pool.query<{ membership_id: string }>(
                `UPDATE platform.current_policy_memberships SET legal_entity_id=$4
              WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3
              AND legal_entity_id IS NULL RETURNING membership_id`,
                [tenantId, environmentId, principalId, company],
              );
              assert.ok(restricted.rowCount);
              try {
                const entity = 'northstar.app:entity.inventory_transaction';
                assert.equal(
                  (
                    await scopedRead(
                      company,
                      entity,
                      transaction.recordId,
                      companyFile,
                    )
                  ).rowCount,
                  1,
                  'the company-scoped principal lost its own attachment query grant',
                );
                assert.equal(
                  (
                    await scopedRead(
                      otherCompany,
                      entity,
                      otherRecord,
                      otherFile,
                    )
                  ).rowCount,
                  0,
                );
                assert.equal(
                  (await upload(companyUrl, pixel)).status,
                  201,
                  'the company-scoped principal lost its own attachment operation grant',
                );
                assert.equal((await upload(otherUrl, pixel)).status, 404);
              } finally {
                await pool.query(
                  'UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE membership_id=ANY($1::uuid[])',
                  [restricted.rows.map((row) => row.membership_id)],
                );
              }
            },
          );
          const revoked = await pool.query(
            `UPDATE platform.current_policy_permission_grants
            SET revoked_at = clock_timestamp()
          WHERE tenant_id = $1 AND environment_id = $2
            AND permission_id = 'northstar.documents:permission.download'
            AND role_id IN (SELECT role_id FROM platform.current_policy_memberships
              WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3)`,
            [tenantId, environmentId, principalId],
          );
          assert.ok(revoked.rowCount);
          await t.test(
            'revoked download is refused by the database',
            async () => {
              assert.equal(
                (
                  await scopedRead(
                    'shared',
                    'northstar.app:entity.item',
                    item.recordId,
                    attachment,
                  )
                ).rowCount,
                0,
                'the database returned bytes after download revocation',
              );
            },
          );
          assert.equal(
            (await fetch(byteUrl(itemUrl, attachment, 'download'))).status,
            404,
            'a revoked download grant still returned bytes',
          );
          assert.equal(
            (await fetch(byteUrl(itemUrl, attachment, 'preview'))).status,
            404,
          );
          assert.equal((await fetch(listUrl(itemUrl))).status, 200);
          await pool.query(
            `UPDATE platform.current_policy_permission_grants
            SET revoked_at = clock_timestamp()
          WHERE tenant_id = $1 AND environment_id = $2
            AND permission_id = 'northstar.documents:permission.view'
            AND role_id IN (SELECT role_id FROM platform.current_policy_memberships
              WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3)`,
            [tenantId, environmentId, principalId],
          );
          assert.equal((await fetch(listUrl(itemUrl))).status, 404);

          const manager = { cookie: 'northstar-demo-actor=manager' };
          const beforeQuota = (await counts())!;
          // FILE-ROOM-1: this company may keep 100 MiB, so that a test can fill it.
          const DOCUMENT_TENANT_MAX_BYTES = 100 * 1024 * 1024;
          await pool.query(
            `INSERT INTO platform.file_room (tenant_id,environment_id,most_bytes,most_by,most_since)
             VALUES ($1,$2,$3,'a test',now()) ON CONFLICT (tenant_id,environment_id) DO UPDATE
               SET most_bytes=excluded.most_bytes, most_by=excluded.most_by, most_since=excluded.most_since`,
            [tenantId, environmentId, DOCUMENT_TENANT_MAX_BYTES],
          );
          await pool.query(
            `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
         SELECT $1, $2, 'shared', encode(sha256(bytes), 'hex'), 'image/png', bytes
           FROM (SELECT decode(repeat(lpad(to_hex(i), 2, '0'), $3::integer), 'hex') bytes
                   FROM generate_series(1, 1) i) quota`,
            [tenantId, environmentId, DOCUMENT_TENANT_MAX_BYTES / 5],
          );
          await pool.query(
            `INSERT INTO platform.document_versions
            SELECT v.tenant_id,v.environment_id,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),v.owner_scope,
              b.digest,v.entity_id,v.record_id,v.record_revision,v.field_id,v.category_id,v.retention_class,
              v.file_name,v.actor_id,v.release_id,v.scan_policy_version,clock_timestamp()
            FROM platform.document_versions v JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope)
            CROSS JOIN generate_series(1,5) WHERE v.link_id = $1 AND b.byte_length > 1000`,
            [attachment.linkId],
          );
          await t.test(
            'quota charges each published version of shared bytes',
            async () => {
              const differentPixel = Buffer.from(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGOoAwAAgAB/ZMWU5gAAAABJRU5ErkJggg==',
                'base64',
              );
              assert.equal(differentPixel.length, pixel.length);
              const duplicate = await upload(itemUrl, pixel, {
                headers: manager,
              });
              const fresh = await upload(itemUrl, differentPixel, {
                headers: manager,
              });
              assert.equal(
                duplicate.status,
                413,
                'quota charges every version even when all five reference one blob',
              );
              assert.equal(fresh.status, duplicate.status);
              assert.deepEqual(await fresh.json(), await duplicate.json());
            },
          );
          await pool.query(
            `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
         SELECT $1, $2, 'shared', encode(sha256(bytes), 'hex'), 'image/png', bytes
           FROM (SELECT decode(repeat(lpad(to_hex(i), 2, '0'), $3::integer), 'hex') bytes
                   FROM generate_series(2, 5) i) quota`,
            [tenantId, environmentId, DOCUMENT_TENANT_MAX_BYTES / 5],
          );
          const overQuota = await upload(itemUrl, pixel, { headers: manager });
          await t.test(
            'a full store refuses even a file it already holds',
            () => {
              assert.equal(
                overQuota.status,
                413,
                'the stored-byte quota allowed publication',
              );
            },
          );
          await t.test(
            'refusals leave attachment counts unchanged',
            async () => {
              assert.deepEqual(await counts(), {
                blobs: beforeQuota.blobs + 5,
                versions: beforeQuota.versions + 5,
                audit: beforeQuota.audit,
              });
            },
          );

          await t.test(
            'runtime has only scoped attachment entries and no scanner authority',
            async () => {
              const runtimePool = rolePool(
                options.databaseUrl,
                'north_star_runtime',
                1,
              );
              const context = await trustedContext(app.runtime.identity);
              try {
                await withTrustedRequestTransaction(
                  runtimePool,
                  context,
                  async (client) => {
                    const access = await client.query<{
                      table_name: string;
                      direct_access: boolean;
                    }>(
                      `SELECT name AS table_name, has_table_privilege(current_user, 'platform.' || name, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS direct_access
                     FROM unnest(ARRAY['document_versions','document_blobs','document_attachment_audit','document_upload_staging']) AS name`,
                    );
                    assert.ok(
                      access.rows.every((row) => !row.direct_access),
                      'the serving role has direct attachment table access',
                    );
                    assert.equal(
                      (
                        await client.query(`SELECT has_function_privilege(current_user,
                  'platform.record_document_scan(uuid,uuid,uuid,uuid,text,text,boolean)', 'EXECUTE') AS allowed`)
                      ).rows[0]?.allowed,
                      false,
                    );
                  },
                );
                await assert.rejects(
                  withTrustedRequestTransaction(
                    runtimePool,
                    context,
                    (client) =>
                      client.query(
                        'DELETE FROM platform.document_versions WHERE link_id = $1',
                        [attachment.linkId],
                      ),
                  ),
                  { code: '42501' },
                );
              } finally {
                await runtimePool.end();
              }
            },
          );
        } finally {
          await app.close();
        }
        await t.test(
          'demo scanner refuses an unverified database',
          async () => {
            await assert.rejects(async () => {
              await pool.query(
                'ALTER DATABASE postgres RESET north_star.isolated_document_demo',
              );
              const unverified = await startComposedApplication({
                ...options,
                documentDemoScanner: true,
              });
              await unverified.close();
            }, /verified isolated demo database/u);
          },
        );
        const scannerless = await startComposedApplication(options);
        try {
          const item = scannerless.seededRecords.find(
            (row) => row.operationId === 'northstar.app:operation.item_create',
          )!;
          assert.equal(
            (
              await upload(
                documentUrl(scannerless.baseUrl, itemSurface, item.recordId),
                pixel,
              )
            ).status,
            503,
          );
        } finally {
          await scannerless.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'staged attachment verdicts and deadlines govern publication',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'document-screening',
      async ({ pool, connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'documents-screening',
          port: 0,
        };
        // A scanner decision is durable across a second request with the same input.
        let clean = false;
        let scans = 0;
        let afterScan: (() => Promise<void>) | undefined;
        const seeded = await startComposedApplication(options);
        const recordId = seeded.seededRecords.find(
          (row) => row.operationId === 'northstar.app:operation.item_create',
        )!.recordId;
        await seeded.close();
        const screening = await createComposedApplicationRuntime({
          databaseUrl: options.databaseUrl,
          tenantSlug: options.tenantSlug,
          localDemoIdentity: true,
          compiledApplication: await readCompiledApplication(),
          migrationsDirectory: 'db/migrations',
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          documents: {
            scanner: {
              mode: 'real',
              label: 'Fixture scanner',
              policyVersion: 'fixture/v1',
              async scan({ digest }) {
                scans++;
                await afterScan?.();
                return { digest, clean };
              },
            },
          },
        });
        try {
          const retryKey = randomUUID();
          const manager = { cookie: 'northstar-demo-actor=manager' };
          const submit = () =>
            screening.entry.run({ headers: manager }, (view) =>
              screening.documents!.upload(
                view,
                { surfaceId: itemSurface, recordId, companyId: null },
                {
                  retryKey,
                  fieldId: null,
                  categoryId: null,
                  contentType: 'image/png',
                  fileName: 'fixture.png',
                },
                async () => pixel,
                new AbortController().signal,
              ),
            );
          await t.test(
            'rejected digest-bound scans survive retries',
            async () => {
              await assert.rejects(submit(), { status: 422 });
              clean = true;
              await assert.rejects(submit(), { status: 422 });
              assert.equal(scans, 1);
              const stage = (
                await pool.query<{
                  upload_id: string;
                  digest: string;
                  principal_id: string;
                  revision: string;
                }>(
                  `SELECT s.upload_id,s.digest,s.principal_id,
                      platform.document_record_revision(s.tenant_id,s.environment_id,
                        platform.document_storage(s.tenant_id,s.environment_id),s.entity_id,s.owner_scope,s.record_id) AS revision
                    FROM platform.document_upload_staging s WHERE s.scan_clean IS FALSE`,
                )
              ).rows[0]!;
              const role = rolePool(
                options.databaseUrl,
                'north_star_runtime',
                1,
              );
              try {
                await assert.rejects(
                  withTrustedRequestTransaction(
                    role,
                    await trustedContext({
                      ...screening.identity,
                      principalId: stage.principal_id,
                    }),
                    (client) =>
                      client.query(
                        "SELECT platform.publish_document_upload($1,$2,'fixture/v1',$3,$4,NULL,NULL)",
                        [
                          stage.upload_id,
                          stage.digest,
                          screening.activeReleaseId,
                          stage.revision,
                        ],
                      ),
                  ),
                  {
                    code: 'D0409',
                    message: 'This staged upload has no current clean verdict.',
                  },
                );
                assert.equal(
                  (
                    await pool.query(
                      'SELECT 1 FROM platform.document_versions WHERE upload_id=$1',
                      [stage.upload_id],
                    )
                  ).rowCount,
                  0,
                );
              } finally {
                await role.end();
              }
              const evidence =
                await pool.query(`SELECT scan_digest = digest AS bound, scan_policy
            FROM platform.document_upload_staging WHERE scan_clean IS FALSE`);
              assert.deepEqual(evidence.rows, [
                { bound: true, scan_policy: 'fixture/v1' },
              ]);
            },
          );
          clean = true;
          await t.test(
            'the HTTP deadline awaits a publication COMMIT already in flight',
            async () => {
              const responseMilliseconds = 2_000;
              const handle = mountDocumentHttp(
                screening.entry,
                screening.documents!,
                responseMilliseconds,
              );
              const server = createServer((request, response) => {
                void handle(
                  request,
                  response,
                  new URL(request.url!, 'http://localhost'),
                  true,
                );
              });
              await new Promise<void>((done) =>
                server.listen(0, '127.0.0.1', done),
              );
              const baseUrl =
                'http://127.0.0.1:' + (server.address() as AddressInfo).port;
              const locker = await pool.connect();
              let held = false;
              try {
                await pool.query(`CREATE FUNCTION public.pause_document_test_commit() RETURNS trigger
                  LANGUAGE plpgsql AS $$
                  BEGIN PERFORM pg_advisory_xact_lock(84217); RETURN NEW; END $$;
                  CREATE FUNCTION public.allow_test_commit_to_outlive_response() RETURNS trigger
                    LANGUAGE plpgsql AS $$
                    BEGIN PERFORM set_config('statement_timeout', '0', true); RETURN NEW; END $$;
                  CREATE TRIGGER allow_test_commit_to_outlive_response
                    BEFORE INSERT ON platform.document_versions
                    FOR EACH ROW WHEN (NEW.file_name = 'commit-evidence.png')
                    EXECUTE FUNCTION public.allow_test_commit_to_outlive_response();
                  CREATE CONSTRAINT TRIGGER pause_document_test_commit
                    AFTER INSERT ON platform.document_versions DEFERRABLE INITIALLY DEFERRED
                    FOR EACH ROW WHEN (NEW.file_name = 'commit-evidence.png')
                    EXECUTE FUNCTION public.pause_document_test_commit()`);
                const {
                  rows: [backend],
                } = await locker.query<{ pid: number }>(
                  'SELECT pg_backend_pid() AS pid',
                );
                await locker.query('BEGIN');
                held = true;
                await locker.query('SELECT pg_advisory_xact_lock(84217)');
                const started = performance.now();
                const response = upload(
                  documentUrl(baseUrl, itemSurface, recordId),
                  pixel,
                  { headers: manager, fileName: 'commit-evidence.png' },
                );
                async function waitForCommit() {
                  const until = performance.now() + 10_000;
                  while (
                    !(
                      await pool.query(
                        "SELECT FROM pg_stat_activity WHERE query = 'COMMIT' AND $1 = ANY(pg_blocking_pids(pid))",
                        [backend!.pid],
                      )
                    ).rowCount
                  ) {
                    assert.ok(
                      performance.now() < until,
                      'publication COMMIT did not reach the deferred trigger',
                    );
                    await new Promise<void>((resolve) => setImmediate(resolve));
                  }
                }
                const early = await Promise.race([
                  waitForCommit().then(() => undefined),
                  response,
                ]);
                assert.equal(
                  early,
                  undefined,
                  'response before COMMIT: ' + (early?.status ?? ''),
                );
                await delay(responseMilliseconds + 50);
                assert.ok(performance.now() - started > responseMilliseconds);
                assert.ok(
                  (
                    await pool.query(
                      "SELECT FROM pg_stat_activity WHERE query = 'COMMIT' AND $1 = ANY(pg_blocking_pids(pid))",
                      [backend!.pid],
                    )
                  ).rowCount,
                  'COMMIT must still be in flight after actual expiry',
                );
                await locker.query('ROLLBACK');
                held = false;
                const issued = await response;
                assert.equal(issued.status, 201, await issued.clone().text());
                const result = (await issued.json()) as DocumentMetadata;
                const stored = await pool.query(
                  'SELECT version_id FROM platform.document_versions WHERE link_id = $1',
                  [result.linkId],
                );
                assert.deepEqual(stored.rows, [
                  { version_id: result.versionId },
                ]);
              } finally {
                if (held) await locker.query('ROLLBACK');
                locker.release();
                server.closeAllConnections();
                await new Promise<void>((done) => server.close(() => done()));
              }
            },
          );
          // Pause the publisher at the actual SQL lock. An injected monotonic deadline
          // expires while it waits, before the lock is released.
          await t.test(
            'expiry during the publication lock rolls back the version',
            async () => {
              const locker = await pool.connect();
              const {
                rows: [backend],
              } = await locker.query<{ pid: number }>(
                'SELECT pg_backend_pid() AS pid',
              );
              const held = Promise.withResolvers<void>();
              const clock = { remaining: 30000 };
              const deadline = {
                signal: new AbortController().signal,
                remainingMilliseconds() {
                  if (!clock.remaining)
                    throw new DocumentRequestError(
                      408,
                      'The file response expired.',
                    );
                  return clock.remaining;
                },
              };
              let locked = false;
              try {
                afterScan = async () => {
                  await locker.query('BEGIN');
                  locked = true;
                  await locker.query(
                    "SELECT pg_advisory_xact_lock(hashtextextended('documents:' || $1 || ':' || $2,0))",
                    [
                      screening.identity.tenantId,
                      screening.identity.environmentId,
                    ],
                  );
                  held.resolve();
                };
                const before = (
                  await pool.query(
                    'SELECT count(*) FROM platform.document_versions',
                  )
                ).rows[0]!.count;
                const publication = screening.entry.run(
                  { headers: manager },
                  (view) =>
                    screening.documents!.upload(
                      view,
                      { surfaceId: itemSurface, recordId, companyId: null },
                      {
                        retryKey: randomUUID(),
                        fieldId: null,
                        categoryId: null,
                        fileName: 'deadline.png',
                        contentType: 'image/png',
                      },
                      async () => pixel,
                      deadline.signal,
                      deadline,
                    ),
                );
                // Surface an early request failure without waiting for the scanner barrier.
                await Promise.race([
                  held.promise,
                  publication.then(() => {
                    throw new Error('publication skipped scan');
                  }),
                ]);
                const until = performance.now() + 10000;
                while (
                  !(
                    await pool.query(
                      'SELECT FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
                      [backend!.pid],
                    )
                  ).rowCount
                ) {
                  if (performance.now() >= until)
                    throw new Error('publication never reached quota lock');
                  await new Promise((resolve) => setTimeout(resolve, 10));
                }
                clock.remaining = 0;
                await locker.query('ROLLBACK');
                locked = false;
                await assert.rejects(publication, { status: 408 });
                assert.equal(
                  (
                    await pool.query(
                      'SELECT count(*) FROM platform.document_versions',
                    )
                  ).rows[0]!.count,
                  before,
                );
              } finally {
                if (locked) await locker.query('ROLLBACK');
                locker.release();
              }
            },
          );
          await t.test(
            'a committed uploader revocation makes staged authority unusable after regrant',
            async (t) => {
              const { tenantId, environmentId, principalId } =
                screening.identity;
              const runtime = rolePool(
                options.databaseUrl,
                'north_star_runtime',
                1,
              );
              const scanner = rolePool(
                options.databaseUrl,
                'north_star_document_scanner',
                1,
              );
              const context = await trustedContext(screening.identity);
              const uploadId = randomUUID();
              const unscannedId = randomUUID();
              const hash = createHash('sha256').update(pixel).digest('hex');
              const run = <T>(
                operation: Parameters<
                  typeof withTrustedRequestTransaction<T>
                >[2],
              ) => withTrustedRequestTransaction(runtime, context, operation);
              const publish = () =>
                run((client) =>
                  client.query(
                    "SELECT platform.publish_document_upload($1,$2,'fixture/v1',$3,1,NULL,NULL)",
                    [uploadId, hash, screening.activeReleaseId],
                  ),
                );
              const permission =
                'northstar.runtime:permission.semantic-query-boundary';
              const scanArgs = (id: string) => [
                tenantId,
                environmentId,
                principalId,
                id,
                hash,
                'fixture/v1',
              ];
              const readScan = (id: string) =>
                scanner.query<{ clean: boolean | null }>(
                  'SELECT platform.lock_document_scan($1,$2,$3,$4,$5,$6) AS clean',
                  scanArgs(id),
                );
              const recordScan = (id: string) =>
                scanner.query(
                  'SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,true)',
                  scanArgs(id),
                );
              try {
                for (const id of [uploadId, unscannedId]) {
                  await run((client) =>
                    client.query(
                      "SELECT platform.stage_document_upload('shared','northstar.app:entity.item',$1,$2,NULL,NULL,'revoked.png','image/png',$3)",
                      [recordId, id, pixel],
                    ),
                  );
                }
                await recordScan(uploadId);
                assert.equal((await readScan(uploadId)).rows[0]?.clean, true);
                assert.equal(
                  (await readScan(unscannedId)).rows[0]?.clean,
                  null,
                );
                const grants = await pool.query<{ role_id: string }>(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
                WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL
                AND role_id IN (SELECT role_id FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL)
                RETURNING role_id`,
                  [tenantId, environmentId, permission, principalId],
                );
                assert.ok(grants.rowCount);
                await t.test(
                  'scanner cannot reuse a verdict while the uploader grant is revoked',
                  async () => {
                    await assert.rejects(readScan(uploadId), { code: 'D0409' });
                  },
                );
                await t.test(
                  'scanner cannot record a verdict while the uploader grant is revoked',
                  async () => {
                    await assert.rejects(recordScan(unscannedId), {
                      code: 'D0409',
                    });
                    const stage = await pool.query(
                      'SELECT scan_clean FROM platform.document_upload_staging WHERE upload_id=$1',
                      [unscannedId],
                    );
                    assert.deepEqual(stage.rows, [{ scan_clean: null }]);
                  },
                );
                await assert.rejects(publish(), { code: 'D0404' });
                await pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
                WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND role_id=ANY($4::uuid[])`,
                  [
                    tenantId,
                    environmentId,
                    permission,
                    grants.rows.map(({ role_id }) => role_id),
                  ],
                );
                await assert.rejects(publish(), {
                  code: 'D0404',
                  message: 'Unavailable staged upload authority',
                });
                assert.equal(
                  (
                    await pool.query(
                      'SELECT 1 FROM platform.document_versions WHERE upload_id=$1',
                      [uploadId],
                    )
                  ).rowCount,
                  0,
                );
              } finally {
                await runtime.end();
                await scanner.end();
              }
            },
          );
        } finally {
          await screening.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'live Customize adds file fields with category and count contracts to tenant and first-party records',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'documents-fields',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'documents-fields',
          compiledApplication: applicationBeforeStockCountWorkflow().release,
          port: 0,
        };
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const app = await startComposedApplication({
          ...options,
          documentDemoScanner: true,
        });
        const customize = await openCustomizeService(options);
        try {
          const { service } = customize;
          const item = app.seededRecords.find(
            (row) => row.operationId === 'northstar.app:operation.item_create',
          )!;
          const entityId = 'northstar.app:entity.custom_equipment';
          const fieldId = 'northstar.app:field.custom_equipment_photos';
          const categoryId = 'northstar.app:category.custom_equipment_evidence';
          const files = (entity: string, field: string) => ({
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            entityId: entity,
            fieldId: field,
            label: 'Evidence',
            type: 'files',
            maxCount: 1,
            required: true,
            allowedCategoryIds: [],
          });
          const equipmentDeclaration = {
            kind: 'addRecordType',
            label: 'Equipment',
            companyOwnership: 'entityOwned',
            fields: [{ type: 'text', label: 'Name', required: true }],
          };
          const fileChange = {
            kind: 'changeSet',
            patches: [
              equipmentDeclaration,
              files(
                'northstar.app:entity.item',
                'northstar.app:field.custom_item_evidence',
              ),
              {
                ...files(entityId, fieldId),
                maxCount: 5,
                allowedCategoryIds: [categoryId],
              },
              {
                kind: 'addUploadCategory',
                schemaVersion: 'northstar.document-category/v1',
                entityId,
                fieldId,
                categoryId,
                label: 'Photographs',
                contentTypes: ['image/png'],
                maxBytes: 1024,
                maxCount: 1,
                required: true,
                retentionClass: 'northstar.documents:retention.manual',
                visibility: 'internal',
                documentExpiryDate: null,
              },
            ],
          };
          const candidate = await draftBeforeCompanyAccessIndex(
            options,
            fileChange,
            'visualBuilder',
          );
          assert.equal(candidate.status, 'drafted', JSON.stringify(candidate));
          assert.match(
            candidate.renderedDiff,
            /Evidence.+Maximum 5.+Required.+Photographs/u,
          );
          await service.approve(candidate.patchId);
          const activate = () => service.activate(candidate.patchId);
          if (process.env.CI) {
            await withArchivedCustomizationRuntime(
              'b2b7877e58074b325c53c7b13f926535e83f39e5',
              async (run) => {
                const read = () =>
                  archivedRuntimeRead(run, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                  });
                assert.equal((await read()).outcome, 'loaded');
                await activate();
                assert.deepEqual(await read(), {
                  outcome: 'refused',
                  code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                  message: `runtime capability northstar.runtime:capability.surface-manifest requires version ${DOCUMENT_FILES_SURFACE_FLOOR} and this runtime supports 26`,
                });
              },
            );
          } else {
            await activate();
          }
          if (process.env.CI) {
            await withArchivedCustomizationRuntime(
              '2042780bcc3889022af36493a2dcaa3a62b8cb56',
              async (run) => {
                const archived = await assertArchivedTenantEnvelopeForChange(
                  run,
                  fileChange,
                );
                const expected = archived.artifacts
                  .filter((artifact) => {
                    if (artifact.artifactKind !== 'projectionChunk')
                      return false;
                    const payload = JSON.parse(
                      Buffer.from(
                        String(artifact.canonicalBytesBase64),
                        'base64',
                      ).toString('utf8'),
                    ) as { kind: string };
                    return payload.kind === 'documentsPayload';
                  })
                  .map(({ canonicalBytesBase64, contentHash }) => ({
                    bytes_base64: canonicalBytesBase64,
                    hash: contentHash,
                  }));
                assert.equal(
                  expected.length,
                  1,
                  'archived candidate must declare the Documents projection',
                );
                const { tenantId, environmentId } = app.runtime.identity;
                const persisted = await pool.query(
                  `
                SELECT replace(encode(blob.canonical_bytes,'base64'), chr(10), '') AS bytes_base64,
                    blob.content_hash AS hash
                  FROM platform.active_release_pointers ptr
                  JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
                  JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
                  JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash
                 WHERE (ptr.tenant_id,ptr.environment_id)=($1,$2)
                   AND projection.projection_family_id='northstar.compiler:projection-family.documents'`,
                  [tenantId, environmentId],
                );
                assert.deepEqual(
                  persisted.rows,
                  expected,
                  'file-only Documents projection bytes changed in storage',
                );
              },
            );
          }
          const world = worldOver(app.runtime, String(connection.database));
          const equipment = await world.create('custom_equipment', {
            name: 'Inspection camera',
          });
          const fieldUrl = documentUrl(
            app.baseUrl,
            'northstar.app:surface.custom_equipment_detail',
            equipment.recordId,
            COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
          );
          const recordUrl = new URL('/', app.baseUrl);
          recordUrl.searchParams.set(
            'surface',
            'northstar.app:surface.custom_equipment_detail',
          );
          recordUrl.searchParams.set('record', equipment.recordId);
          recordUrl.searchParams.set(
            'northstar.app:parameter.custom_equipment_get_legal_entity_scope',
            COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
          );
          const record = await fetch(recordUrl);
          assert.match(
            await record.text(),
            /name="photo" accept="image\/jpeg,image\/png" capture="environment"/u,
          );
          const wrongCategory = await upload(fieldUrl, pixel, {
            fieldId,
            categoryId: 'northstar.app:category.unknown',
          });
          assert.equal(
            wrongCategory.status,
            400,
            await wrongCategory.clone().text(),
          );
          const uploads = await Promise.all([
            upload(fieldUrl, pixel, { fieldId, categoryId }),
            upload(fieldUrl, pixel, { fieldId, categoryId }),
          ]);
          assert.deepEqual(
            uploads.map(({ status }) => status).sort(),
            [201, 409],
          );
          const published = (await uploads
            .find(({ status }) => status === 201)!
            .json()) as DocumentMetadata;
          const scope = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
          const uploadId = (
            await pool.query<{ upload_id: string }>(
              'SELECT upload_id FROM platform.document_versions WHERE version_id = $1',
              [published.versionId],
            )
          ).rows[0]!.upload_id;
          const generatedReceipt = async (templateId: string | null) => {
            const runtime = rolePool(
              options.databaseUrl,
              'north_star_runtime',
              1,
            );
            try {
              const context = await trustedContext(app.runtime.identity);
              return await withTrustedRequestTransaction(
                runtime,
                context,
                async (client) => {
                  const receipt = await client.query<{
                    metadata: DocumentMetadata | null;
                  }>(
                    'SELECT platform.read_generated_document_receipt($1,$2,$3,$4,$5) AS metadata',
                    [scope, entityId, equipment.recordId, uploadId, templateId],
                  );
                  return receipt.rows[0]!.metadata;
                },
              );
            } finally {
              await runtime.end();
            }
          };
          await t.test(
            'the generated receipt cannot return ordinary upload metadata',
            async () => {
              const list = await fetch(listUrl(fieldUrl));
              assert.equal(list.status, 200);
              assert.deepEqual(await list.json(), [published]);
              assert.equal(await generatedReceipt(null), null);
              assert.equal(
                await generatedReceipt('northstar.app:template.custom_pdf'),
                null,
              );
            },
          );
          await t.test(
            'the SQL boundary applies the compiled category count and retention',
            async () => {
              const { tenantId, environmentId, principalId } =
                app.runtime.identity;
              const runtime = rolePool(
                options.databaseUrl,
                'north_star_runtime',
                1,
              );
              const scanner = rolePool(
                options.databaseUrl,
                'north_star_document_scanner',
                1,
              );
              const context = await trustedContext(app.runtime.identity);
              const uploadId = randomUUID();
              const hash = createHash('sha256').update(pixel).digest('hex');
              const scope = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
              const original = (
                await pool.query<{
                  release_id: string;
                  retention_class: string;
                }>(
                  'SELECT release_id,retention_class FROM platform.document_versions WHERE version_id=$1',
                  [published.versionId],
                )
              ).rows[0]!;
              assert.equal(
                original.retention_class,
                'northstar.documents:retention.manual',
              );
              try {
                await withTrustedRequestTransaction(
                  runtime,
                  context,
                  (client) =>
                    client.query(
                      "SELECT platform.stage_document_upload($1,$2,$3,$4,$5,$6,'category-extra.png','image/png',$7)",
                      [
                        scope,
                        entityId,
                        equipment.recordId,
                        uploadId,
                        fieldId,
                        categoryId,
                        pixel,
                      ],
                    ),
                );
                await scanner.query(
                  'SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,true)',
                  [
                    tenantId,
                    environmentId,
                    principalId,
                    uploadId,
                    hash,
                    'fixture/v1',
                  ],
                );
                await assert.rejects(
                  withTrustedRequestTransaction(runtime, context, (client) =>
                    client.query(
                      "SELECT platform.publish_document_upload($1,$2,'fixture/v1',$3,1,99,'northstar.documents:retention.forged')",
                      [uploadId, hash, original.release_id],
                    ),
                  ),
                  {
                    code: 'D0409',
                    message: 'This file field or category is full.',
                  },
                );
                const fresh = await world.create('custom_equipment', {
                  name: 'Retention test',
                });
                const freshUpload = randomUUID();
                await withTrustedRequestTransaction(
                  runtime,
                  context,
                  (client) =>
                    client.query(
                      "SELECT platform.stage_document_upload($1,$2,$3,$4,$5,$6,'retention.png','image/png',$7)",
                      [
                        scope,
                        entityId,
                        fresh.recordId,
                        freshUpload,
                        fieldId,
                        categoryId,
                        pixel,
                      ],
                    ),
                );
                await scanner.query(
                  'SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,true)',
                  [
                    tenantId,
                    environmentId,
                    principalId,
                    freshUpload,
                    hash,
                    'fixture/v1',
                  ],
                );
                await withTrustedRequestTransaction(
                  runtime,
                  context,
                  (client) =>
                    client.query(
                      "SELECT platform.publish_document_upload($1,$2,'fixture/v1',$3,1,99,'northstar.documents:retention.forged')",
                      [freshUpload, hash, original.release_id],
                    ),
                );
                const version = await pool.query(
                  'SELECT retention_class FROM platform.document_versions WHERE upload_id=$1',
                  [freshUpload],
                );
                assert.deepEqual(version.rows, [
                  { retention_class: 'northstar.documents:retention.manual' },
                ]);
              } finally {
                await runtime.end();
                await scanner.end();
              }
            },
          );
          const firstParty = await upload(
            documentUrl(app.baseUrl, itemSurface, item.recordId),
            pixel,
            {
              fieldId: 'northstar.app:field.custom_item_evidence',
            },
          );
          assert.equal(firstParty.status, 201, await firstParty.clone().text());
          assert.equal((await fetch(listUrl(fieldUrl))).status, 200);
          const itemAttachment = (await firstParty.json()) as DocumentMetadata;
          await service.rollback();
          const itemUrl = documentUrl(app.baseUrl, itemSurface, item.recordId);
          await t.test(
            'a field ID activated on another entity keeps rolled-back files hidden',
            async () => {
              const reused = await service.draft(
                {
                  kind: 'changeSet',
                  patches: [
                    equipmentDeclaration,
                    files(entityId, 'northstar.app:field.custom_item_evidence'),
                  ],
                },
                'visualBuilder',
              );
              assert.equal(reused.status, 'drafted', JSON.stringify(reused));
              await service.approve(reused.patchId);
              await service.activate(reused.patchId);
              assert.deepEqual(
                await (await fetch(listUrl(itemUrl))).json(),
                [],
              );
              assert.equal(
                (await fetch(byteUrl(itemUrl, itemAttachment, 'download')))
                  .status,
                404,
              );
              assert.equal(
                (await fetch(byteUrl(fieldUrl, published, 'download'))).status,
                404,
              );
            },
          );
          await t.test(
            'reactivating the same file field without its category keeps the old version hidden',
            async () => {
              await service.rollback();
              const uncategorized = await service.draft(
                {
                  kind: 'changeSet',
                  patches: [equipmentDeclaration, files(entityId, fieldId)],
                },
                'visualBuilder',
              );
              assert.equal(
                uncategorized.status,
                'drafted',
                JSON.stringify(uncategorized),
              );
              await service.approve(uncategorized.patchId);
              await service.activate(uncategorized.patchId);
              const list = await fetch(listUrl(fieldUrl));
              assert.equal(list.status, 200);
              assert.deepEqual(await list.json(), []);
              assert.equal(
                (await fetch(byteUrl(fieldUrl, published, 'download'))).status,
                404,
              );
              assert.equal(await generatedReceipt(null), null);
            },
          );
          assert.equal(
            (
              await pool.query(
                'SELECT count(*)::int AS count FROM platform.document_versions',
              )
            ).rows[0]?.count,
            3,
          );
        } finally {
          await customize.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

function documentUrl(
  origin: string,
  surface: string,
  record: string,
  company?: string,
): URL {
  const url = new URL('/documents', origin);
  url.searchParams.set('surface', surface);
  url.searchParams.set('record', record);
  if (company) url.searchParams.set('company', company);
  return url;
}

function listUrl(target: URL): URL {
  const url = new URL(target);
  url.searchParams.set('mode', 'list');
  return url;
}

function byteUrl(
  target: URL,
  attachment: DocumentMetadata,
  mode: 'preview' | 'download',
): URL {
  const url = new URL(target);
  url.searchParams.set('mode', mode);
  url.searchParams.set('link', attachment.linkId);
  url.searchParams.set('version', attachment.versionId);
  return url;
}

function upload(
  target: URL,
  bytes: Buffer,
  options: {
    retryKey?: string;
    fieldId?: string;
    categoryId?: string;
    contentType?: string;
    fileName?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<Response> {
  const url = new URL(target);
  url.searchParams.set('mode', 'upload');
  url.searchParams.set('retryKey', options.retryKey ?? randomUUID());
  url.searchParams.set('fileName', options.fileName ?? 'evidence.png');
  if (options.fieldId) url.searchParams.set('field', options.fieldId);
  if (options.categoryId) url.searchParams.set('category', options.categoryId);
  return fetch(url, {
    method: 'POST',
    body: new Uint8Array(bytes),
    headers: {
      origin: url.origin,
      'content-type': options.contentType ?? 'image/png',
      ...options.headers,
    },
  });
}
