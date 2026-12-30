"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.followsWorld = followsWorld;
/** RECORD-FOLLOWS-1: the composed application on the fixture's three trades,
 * pressed as the page presses: read what follows, then say yes to it. */
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("./postgres.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
async function followsWorld(run, slug = 'record-follows', release = (0, record_follows_fixture_js_1.followsRelease)()) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool: admin }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: release,
            databaseUrl,
            port: 0,
            tenantSlug: slug,
        });
        try {
            await run(await worldOf(app, databaseUrl, String(c.database), slug, admin));
        }
        finally {
            await app.close();
        }
    });
}
async function worldOf(app, databaseUrl, database, slug, admin) {
    const world = (0, agent_world_js_1.worldOver)(app.runtime, database, databaseUrl, slug);
    const gateway = app.runtime.operationGateway;
    const as = (actor, run) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, run);
    const envelope = (view, operationId, input, idempotencyKey) => {
        const operation = view.projections.operation.payload.operations.find((op) => op.operationId === operationId);
        return {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey,
            confirmationGrant: operation?.confirmation === 'humanRequired'
                ? app.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input)
                : null,
        };
    };
    /** What the page asks before it shows its Confirm. */
    const read = (operationId, input, actor) => as(actor, (view) => gateway.previewFollows(view, envelope(view, operationId, input, (0, node_crypto_1.randomUUID)()), app.runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)));
    /** An action that does steps: reviewed, read and confirmed as its page does. */
    const pressSteps = async (type, recordId, action) => as('manager', async (view) => {
        const operationId = (0, record_follows_fixture_js_1.act)(type, action);
        const ui = (follows) => app.runtime.operationMediation.issueInvocation(view, 'UI', undefined, undefined, follows);
        const prepared = await gateway.prepareMoveReview(view, ui(), operationId, recordId, agent_world_js_1.COMPANY);
        if (!prepared.grant)
            throw new Error(JSON.stringify(prepared.review).slice(0, 900));
        const request = {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: prepared.input,
            confirmationGrant: prepared.grant,
        };
        const asked = await gateway.previewFollows(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }, ui());
        const result = await gateway.invoke(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }, ui(asked?.digest));
        return {
            read: asked?.sentences ?? [],
            notes: result.capabilityResult
                ?.notes,
        };
    });
    const press = async (operationId, input, options = {}) => {
        const { actor = 'manager', key = (0, node_crypto_1.randomUUID)(), channel = 'UI' } = options;
        const asked = options.yes === undefined ? await read(operationId, input, actor) : null;
        const yes = options.yes === 'none' ? undefined : (options.yes ?? asked?.digest);
        const result = await as(actor, (view) => gateway.invoke(view, envelope(view, operationId, input, key), app.runtime.operationMediation.issueInvocation(view, channel, options.company ?? agent_world_js_1.COMPANY, undefined, yes)));
        if (result.outcome !== 'succeeded')
            throw new Error(JSON.stringify(result));
        return {
            read: asked?.sentences ?? [],
            notes: (result.capabilityResult
                ?.notes ?? []),
            recordId: result.readBack.recordId,
            revision: result.readBack.revision,
        };
    };
    const named = (type, kind, values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [
        (0, record_follows_fixture_js_1.id)(kind, `${type}_${name}`),
        value,
    ]));
    const stored = (type, recordId) => world.read(`custom_${type}`, recordId);
    const add = (type, values, links = {}, options = {}) => press((0, record_follows_fixture_js_1.id)('operation', `${type}_create`), {
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: options.company ?? agent_world_js_1.COMPANY,
        values: named(type, 'field', values),
        relations: named(type, 'relation', links),
    }, options);
    const edit = async (type, recordId, values, options = {}) => press((0, record_follows_fixture_js_1.id)('operation', `${type}_update`), {
        recordId,
        expectedRevision: options.revision ?? (await stored(type, recordId)).revision,
        patch: named(type, 'field', values),
    }, options);
    const move = async (type, recordId, action, options = {}) => press((0, record_follows_fixture_js_1.act)(type, action), {
        recordId,
        expectedRevision: options.revision ?? (await stored(type, recordId)).revision,
    }, options);
    /** One line of an order, as its form saves one. */
    const line = (order, name, stops, options = {}) => add(record_follows_fixture_js_1.LINE, {
        line_number: String((lines += 1)),
        name,
        ...(stops ? { stops_on: stops } : {}),
    }, { parent: order }, options);
    let lines = 0;
    const { rows: plans } = await admin.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
      WHERE p.tenant_id = $1 AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId]);
    const tableOf = (type) => plans[0].plan.entities.find((e) => e.entityId === (0, record_follows_fixture_js_1.id)('entity', type))
        .physicalTableName;
    /** Every record of a type that links to this one, as stored: its stage and
     * its day. Each follower type of the fixture has one link and one date. */
    const following = async (type, recordId) => {
        const { entities, relations } = plans[0].plan;
        const entity = entities.find((e) => e.entityId === (0, record_follows_fixture_js_1.id)('entity', type));
        const link = relations.find((r) => r.sourceEntityId === entity.entityId);
        const { rows } = await admin.query(`SELECT to_jsonb(f) AS row FROM north_star_module."${entity.physicalTableName}" f
        WHERE f."${link.relationColumn.physicalName}" = $1 AND f.archived_at IS NULL
        ORDER BY f.record_id`, [recordId]);
        return rows.map(({ row }) => {
            const cells = entity.columns.map(({ physicalName }) => String(row[physicalName]));
            return {
                recordId: String(row.record_id),
                stage: cells
                    .find((v) => v.includes(':state.'))
                    ?.split(`custom_${type}_`)[1],
                day: cells.find((v) => /^\d{4}-\d\d-\d\d$/u.test(v)) ?? null,
            };
        });
    };
    const plan = async (type, recordId) => (await following(type, recordId)).map(({ stage, day }) => `${String(stage)} ${String(day)}`);
    /** Takes these rights from every role the buyer has. */
    const take = async (...permissions) => {
        const buyerId = await as('buyer', (view) => Promise.resolve(view.principalId));
        const { rowCount } = await admin.query(`DELETE FROM platform.current_policy_permission_grants g
        WHERE g.permission_id = ANY($2::text[]) AND g.role_id IN
              (SELECT m.role_id FROM platform.current_policy_memberships m WHERE m.principal_id = $1)`, [buyerId, permissions.map((name) => (0, record_follows_fixture_js_1.id)('permission', name))]);
        if (!rowCount)
            throw new Error('no right was taken');
    };
    return {
        app,
        world,
        admin,
        as,
        read,
        press,
        pressSteps,
        add,
        line,
        edit,
        move,
        stored,
        following,
        plan,
        tableOf,
        take,
    };
}
