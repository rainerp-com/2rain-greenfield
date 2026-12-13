/**
 * OO-2a fix round 2: the live release's agent discovery and operation catalog,
 * read from storage, for the two carry-in activation files
 * (test/postgres/open-item-carry-in*.test.ts).
 */
import assert from 'node:assert/strict';

import type { Pool } from 'pg';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { CARRY_IN_NOTE, ISSUE_NOTE } from './open-item-fixture.js';

type Payload = Record<string, unknown>;

/** The active release's projection payload of one family, read from storage. */
async function activePayload(
  pool: Pool,
  tenantSlug: string,
  familyId: string,
): Promise<Payload> {
  const rows = (
    await pool.query<{ payload: Payload }>(
      `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS payload
         FROM platform.active_release_pointers p
         JOIN platform.tenants tn ON tn.id = p.tenant_id
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
           AND blob.artifact_kind = 'projectionChunk'
        WHERE tn.slug = $1 AND projection.projection_family_id = $2`,
      [tenantSlug, familyId],
    )
  ).rows;
  assert.equal(rows.length, 1, `one ${familyId} chunk`);
  return rows[0]!.payload;
}

/** The live release withholds the carry-in from the assistant, by its marker. */
export async function assertWithheldFromAssistant(
  pool: Pool,
  tenantSlug: string,
) {
  const agent = await activePayload(
    pool,
    tenantSlug,
    PROJECTION_FAMILY_IDS.agentDiscovery,
  );
  const offered = (agent.operations as { operationId: string }[]).map(
    ({ operationId }) => operationId,
  );
  assert.ok(
    offered.includes(ISSUE_NOTE),
    'discovery offers no fee-note action',
  );
  assert.ok(
    !offered.includes(CARRY_IN_NOTE),
    'the live release offers the assistant the carry-in',
  );
  assert.ok(
    !JSON.stringify(agent.reversibility ?? {}).includes(CARRY_IN_NOTE),
    'the live release offers the assistant the carry-in',
  );
  assert.deepEqual(
    agent.withheldOperations,
    [{ operationId: CARRY_IN_NOTE, reason: 'notYetExecutable' }],
    'the live release declares no withholding of the carry-in',
  );
  const catalog = await activePayload(
    pool,
    tenantSlug,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  assert.ok(
    (catalog.operations as { operationId: string }[]).some(
      ({ operationId }) => operationId === CARRY_IN_NOTE,
    ),
    'the declared carry-in left the live operation catalog',
  );
}
