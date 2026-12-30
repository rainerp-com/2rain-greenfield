"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MANAGER = void 0;
exports.refusalOf = refusalOf;
exports.prepareStructureWorld = prepareStructureWorld;
/**
 * BOM-3a on PostgreSQL: a fresh tenant, a parts list built through the
 * Customize service a person uses, and "Lines can contain another list" on
 * its lines. Lists and lines are written through the lines' own operations
 * (every channel a writer uses), and read back through `structure-read.ts`
 * under the module runtime role, as BOM-4 and BOM-6b will call it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const structure_js_1 = require("../../packages/canonical-model/src/structure.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const structure_fixture_js_1 = require("./structure-fixture.js");
exports.MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** "CODE: message" of a refused result or a thrown typed error. */
async function refusalOf(promise) {
    try {
        const r = (await promise);
        return `${r.error?.code ?? r.code ?? r.outcome}: ${r.error?.message ?? r.message ?? ''}`;
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)}`;
    }
}
async function prepareStructureWorld(connection, pool, slug, 
/** More record types with lines, shipped with no structure (Kit). */
options = {}) {
    const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl,
        tenantSlug: slug,
        port: 0,
    });
    const opened = await (0, composition_root_js_1.openCustomizeService)({ databaseUrl, tenantSlug: slug });
    const ship = async (change) => {
        const drafted = await opened.service.draft(change, 'visualBuilder');
        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await opened.service.approve(drafted.patchId);
        const activated = await opened.service.activate(drafted.patchId);
        strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated));
    };
    // One change, as one activation: the parts list, its structure, and any
    // plain record types a test declares a structure on later.
    await ship({
        kind: 'changeSet',
        patches: [
            ...(0, structure_fixture_js_1.listChange)().patches,
            ...(options.plainTypes ?? []).flatMap((label) => (0, structure_fixture_js_1.listChange)({ label }).patches),
            (0, structure_fixture_js_1.structureMember)(),
        ],
    });
    const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), databaseUrl, slug);
    /** Invoke an operation on any trusted channel (UI, AGENT, IMPORT, …). */
    const invoke = (local, input, channel = 'UI') => app.runtime.entry.run(exports.MANAGER, async (view) => {
        const operationId = `northstar.app:operation.${local}`;
        const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((value) => value.operationId === operationId);
        if (!operation)
            throw new Error(`no operation ${operationId}`);
        return app.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operation.confirmation === 'humanRequired'
                ? app.runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, app.runtime.operationMediation.issueInvocation(view, channel));
    });
    const succeeded = (result) => {
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    /** A parts list in `company` (default the demo company). */
    const list = async (name, makes, options = {}) => {
        const recordId = options.recordId ?? (0, node_crypto_1.randomUUID)();
        succeeded(await invoke('custom_parts_list_create', {
            recordId,
            legalEntityId: options.company ?? agent_world_js_1.COMPANY,
            values: { [structure_fixture_js_1.NAME]: name, ...(makes ? { [structure_fixture_js_1.MAKES]: makes } : {}) },
            relations: options.item ? { [structure_fixture_js_1.MAKES_ITEM]: options.item } : {},
        }));
        return recordId;
    };
    // An item, copied from the demo seed's (startComposedApplication seeds it).
    const seededItem = (0, seed_js_1.composedApplicationSeed)('distributor').find((r) => r.operationId === 'northstar.app:operation.item_create');
    const item = async (sku, name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        succeeded(await invoke('item_create', {
            recordId,
            values: {
                ...seededItem.values,
                'northstar.app:field.item_sku': sku,
                'northstar.app:field.item_name': name,
            },
            relations: {},
        }));
        return recordId;
    };
    let lineNumber = 0;
    /** The input of a new line of `listId`. */
    const lineInput = (listId, qty, options = {}) => ({
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: options.company ?? agent_world_js_1.COMPANY,
        values: {
            [(0, structure_fixture_js_1.fld)('parts_list_lines_line_number')]: String((lineNumber += 1)),
            [structure_fixture_js_1.QTY]: qty,
        },
        relations: {
            [structure_fixture_js_1.PARENT]: listId,
            ...(options.child ? { [structure_fixture_js_1.CHILD]: options.child } : {}),
            ...(options.item ? { [structure_fixture_js_1.ITEM]: options.item } : {}),
        },
    });
    const addLine = (listId, qty, options = {}) => invoke('custom_parts_list_lines_create', lineInput(listId, qty, options), options.channel);
    const line = async (listId, qty, options = {}) => succeeded(await addLine(listId, qty, options)).recordId;
    // The active release's projections, for physical names and the binding.
    const projection = async (family) => (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS payload
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
            AND blob.artifact_kind = 'projectionChunk'
          WHERE p.tenant_id = $1
            AND projection.projection_family_id = $2`, [app.runtime.identity.tenantId, family])).rows[0].payload;
    const storage = await projection('northstar.compiler:projection-family.storage-target');
    const catalog = await projection('northstar.compiler:projection-family.operation-catalog');
    const binding = (0, structure_js_1.structureBindings)(catalog)[0].binding;
    const entity = (entityId) => storage.entities.find((e) => e.entityId === entityId);
    const table = (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)(entity(entityId).physicalTableName)}`;
    const column = (entityId, fieldId) => (0, pg_1.escapeIdentifier)(entity(entityId).columns.find((c) => c.canonicalFieldId === fieldId)
        .physicalName);
    const relation = (relationId) => (0, pg_1.escapeIdentifier)(storage.relations.find((r) => r.relationId === relationId).relationColumn
        .physicalName);
    /** Run `read` as the module runtime role in this tenant, as the runtime does. */
    const asRuntime = async (read) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
                set_config('north_star.environment_id', $2, true)`, [app.runtime.identity.tenantId, app.runtime.identity.environmentId]);
            await client.query('SET LOCAL ROLE north_star_module_runtime');
            return await read(client);
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    /** Archive a row directly (a state no operation reaches under `restrict`). */
    const archiveRow = (entityId, recordId, company = agent_world_js_1.COMPANY) => pool.query(`UPDATE ${table(entityId)} SET archived_at = now(), revision = revision + 1
        WHERE record_id = $1 AND legal_entity_id = $2`, [recordId, company]);
    const revision = async (entityId, recordId) => (await pool.query(`SELECT revision::int AS revision FROM ${table(entityId)}
          WHERE record_id = $1 AND legal_entity_id = $2`, [recordId, agent_world_js_1.COMPANY])).rows[0].revision;
    return {
        app,
        opened,
        ship,
        world,
        pool,
        invoke,
        succeeded,
        list,
        item,
        line,
        lineInput,
        addLine,
        storage,
        catalog,
        binding,
        table,
        column,
        relation,
        asRuntime,
        archiveRow,
        revision,
        LIST: structure_fixture_js_1.LIST,
        LINES: structure_fixture_js_1.LINES,
        async close() {
            await opened.close();
            await app.close();
        },
    };
}
