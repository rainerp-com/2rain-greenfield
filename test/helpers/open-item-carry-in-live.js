"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertWithheldFromAssistant = assertWithheldFromAssistant;
/**
 * OO-2a fix round 2: the live release's agent discovery and operation catalog,
 * read from storage, for the two carry-in activation files
 * (test/postgres/open-item-carry-in*.test.ts).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
/** The active release's projection payload of one family, read from storage. */
async function activePayload(pool, tenantSlug, familyId) {
    const rows = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS payload
         FROM platform.active_release_pointers p
         JOIN platform.tenants tn ON tn.id = p.tenant_id
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
           AND blob.artifact_kind = 'projectionChunk'
        WHERE tn.slug = $1 AND projection.projection_family_id = $2`, [tenantSlug, familyId])).rows;
    strict_1.default.equal(rows.length, 1, `one ${familyId} chunk`);
    return rows[0].payload;
}
/** The live release withholds the carry-in from the assistant, by its marker. */
async function assertWithheldFromAssistant(pool, tenantSlug) {
    const agent = await activePayload(pool, tenantSlug, index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery);
    const offered = agent.operations.map(({ operationId }) => operationId);
    strict_1.default.ok(offered.includes(open_item_fixture_js_1.ISSUE_NOTE), 'discovery offers no fee-note action');
    strict_1.default.ok(!offered.includes(open_item_fixture_js_1.CARRY_IN_NOTE), 'the live release offers the assistant the carry-in');
    strict_1.default.ok(!JSON.stringify(agent.reversibility ?? {}).includes(open_item_fixture_js_1.CARRY_IN_NOTE), 'the live release offers the assistant the carry-in');
    strict_1.default.deepEqual(agent.withheldOperations, [{ operationId: open_item_fixture_js_1.CARRY_IN_NOTE, reason: 'notYetExecutable' }], 'the live release declares no withholding of the carry-in');
    const catalog = await activePayload(pool, tenantSlug, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    strict_1.default.ok(catalog.operations.some(({ operationId }) => operationId === open_item_fixture_js_1.CARRY_IN_NOTE), 'the declared carry-in left the live operation catalog');
}
