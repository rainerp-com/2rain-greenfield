import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { type SerializedRelease } from '../../packages/customization/src/index.js';

export const archivedQuery = `
import { readFile } from 'node:fs/promises';
import { CAPABILITY_EXECUTOR_FACTORIES } from './apps/api/src/erp-capabilities.ts';
import { ObservabilityMetrics } from './packages/observability/src/index.ts';
import { rolePool, trustedContext } from './packages/postgres-provider/src/composed-application-runtime.ts';
import { composeServingGateways, loadServingRelease } from './packages/postgres-provider/src/serving-gateways.ts';
import { PostgresRequestRuntimeViewService } from './packages/postgres-provider/src/request-runtime-view-service.ts';
import { AuthenticatedRequestEntryAdapter } from './packages/runtime/src/request-context.ts';
import { AuthenticatedRequestRuntimeEntryAdapter } from './packages/runtime/src/request-runtime-view.ts';
import { SEMANTIC_QUERY_REQUEST_VERSION } from './packages/runtime/src/semantic-query-gateway.ts';
const {databaseUrl,identity}=JSON.parse(await readFile(process.argv[2],'utf8'));
const pool=rolePool(databaseUrl,'north_star_runtime',4);
let phase='load';
try {
  const loader=new PostgresRequestRuntimeViewService(pool);
  const context=await trustedContext(identity);
  const {release}=await loader.load(context);
  phase='query';
  const serving=await loadServingRelease(pool,context,release.releaseId);
  const {policy,queryGateway}=composeServingGateways(pool,pool,context,serving,new ObservabilityMetrics(),{
    providerErrorMappings:[],capabilityOperationExecutorFactories:CAPABILITY_EXECUTOR_FACTORIES,localDemoIdentity:true,
  });
  const entry=new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async()=>identity),loader,policy);
  const result=await entry.run({},view=>queryGateway.invoke(view,{schemaVersion:SEMANTIC_QUERY_REQUEST_VERSION,queryId:'northstar.app:query.legal_entity_list',arguments:{}}));
  console.log(JSON.stringify({outcome:'answered', ids:result.records.map(r=>r.recordId)}));
} catch(error) {
  console.log(JSON.stringify({outcome:'refused',phase,code:error.code,message:error.message}));
} finally { await pool.end(); }
`;

export async function assertStoredBytes(
  pool: Pool,
  releaseId: string,
  expected: SerializedRelease,
) {
  const revision = await pool.query<{
    content_hash: string;
    desired_state: Buffer;
  }>(
    `SELECT r.content_hash, p.desired_state FROM platform.tenant_releases r
     JOIN platform.app_package_revisions p ON p.tenant_id=r.tenant_id AND p.revision_id=r.app_package_revision_id
     WHERE r.release_id=$1`,
    [releaseId],
  );
  assert.equal(revision.rows[0]?.content_hash, expected.releaseRoot);
  assert.equal(
    revision.rows[0]?.desired_state.toString('base64'),
    expected.normalizedDefinitionBytesBase64,
  );
  const blobs = await pool.query<{
    content_hash: string;
    canonical_bytes: Buffer;
  }>(
    `SELECT l.content_hash, b.canonical_bytes FROM platform.tenant_release_artifact_links l
     JOIN platform.release_artifact_blobs b USING (content_hash) WHERE l.release_id=$1
     UNION ALL
     SELECT r.content_hash, b.canonical_bytes FROM platform.tenant_releases r
     JOIN platform.release_artifact_blobs b USING (content_hash) WHERE r.release_id=$1`,
    [releaseId],
  );
  assert.deepEqual(
    new Map(
      blobs.rows.map((b) => [
        b.content_hash,
        b.canonical_bytes.toString('base64'),
      ]),
    ),
    new Map(
      expected.artifacts.map((a) => [
        String(a.contentHash),
        String(a.canonicalBytesBase64),
      ]),
    ),
  );
}
