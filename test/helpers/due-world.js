"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.plusDays = void 0;
exports.withDueWorld = withDueWorld;
/** SERVICE-DUE-1: the composed application on the fixture's four types. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const { escapeIdentifier } = pg_1.default;
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const due_fixture_js_1 = require("./due-fixture.js");
const postgres_js_1 = require("./postgres.js");
/** A civil day `n` days from `day`, by the test's own arithmetic. */
const plusDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
exports.plusDays = plusDays;
async function withDueWorld(slug, run, release = (0, due_fixture_js_1.dueRelease)()) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool: admin }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: release,
            databaseUrl,
            port: 0,
            tenantSlug: slug,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl, slug);
            const done = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const named = (type, values, kind) => Object.fromEntries(Object.entries(values).map(([name, value]) => [
                `${due_fixture_js_1.DUE_NS}:${kind}.custom_${type}_${name}`,
                value,
            ]));
            const due = (request = {}, actor = 'manager') => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => app.runtime.dueAgain.read(view, { company: agent_world_js_1.COMPANY, ...request }));
            const list = async (request, actor) => {
                const answer = await due(request, actor);
                strict_1.default.ok(answer.kind === 'due', JSON.stringify(answer));
                return answer;
            };
            await run({
                app,
                world,
                admin,
                company: agent_world_js_1.COMPANY,
                today: (await list()).today,
                due,
                list,
                tables: async () => {
                    const { rows } = await admin.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1 AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId]);
                    const { entities, relations } = rows[0].plan;
                    const entity = (id) => entities.find((e) => e.entityId === id);
                    return {
                        table: (id) => `north_star_module.${escapeIdentifier(entity(id).physicalTableName)}`,
                        column: (entityId, id) => entity(entityId).columns.find((x) => x.canonicalFieldId === id)
                            ?.physicalName ??
                            relations.find((r) => r.relationId === id).relationColumn
                                .physicalName,
                    };
                },
                secondCompany: async () => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    done(await world.invoke('legal_entity_create', {
                        recordId,
                        relations: {},
                        values: {
                            [`${due_fixture_js_1.DUE_NS}:field.legal_entity_name`]: 'Second company',
                            [`${due_fixture_js_1.DUE_NS}:field.legal_entity_code`]: 'DUEB',
                            [`${due_fixture_js_1.DUE_NS}:field.legal_entity_is_default`]: false,
                            [`${due_fixture_js_1.DUE_NS}:field.legal_entity_status`]: `${due_fixture_js_1.DUE_NS}:option.legal_entity_status_active`,
                        },
                    }));
                    return recordId;
                },
                add: async (type, values, links = {}, options = {}) => done(await world.invoke(`custom_${type}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: options.company ?? agent_world_js_1.COMPANY,
                    values: named(type, { name: `${type} ${(0, node_crypto_1.randomUUID)().slice(0, 8)}`, ...values }, 'field'),
                    relations: named(type, links, 'relation'),
                }, { actor: options.actor ?? 'manager' })),
                edit: async (type, record, values, actor = 'manager') => done(await world.invoke(`custom_${type}_update`, {
                    recordId: record.recordId,
                    expectedRevision: record.revision,
                    patch: named(type, values, 'field'),
                }, { actor })),
                press: async (operation, record, options = {}) => done(await world.invoke(operation, {
                    recordId: record.recordId,
                    expectedRevision: record.revision,
                }, options)),
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
