"use strict";
var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-559 (estimate 237 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:inspector/promises");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const board_revision_js_1 = require("../../packages/customization/src/board-revision.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const tenantSlug = 'boot-capabilities';
const deal = 'northstar.app:entity.custom_deal';
(0, node_test_1.default)('Board queries work at the supported floor and refuse before policy parsing above it', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ connection, pool }) => {
        const env_1 = { stack: [], error: void 0, hasError: false };
        try {
            const options = {
                databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug,
            };
            const coverage = __addDisposableResource(env_1, policyCoverage(), false);
            const initial = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
            const opened = await (0, composition_root_js_1.openCustomizeService)(options);
            try {
                const activate = async (change) => {
                    const drafted = await opened.service.draft(change, 'visualBuilder');
                    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                    await opened.service.approve(drafted.patchId);
                    await opened.service.activate(drafted.patchId);
                };
                await activate({
                    kind: 'changeSet',
                    patches: [
                        {
                            kind: 'addRecordType',
                            label: 'Deal',
                            companyOwnership: 'entityOwned',
                            fields: [{ label: 'Name', type: 'text', required: true }],
                        },
                        {
                            kind: 'declareLifecycle',
                            entity: deal,
                            initial: 'Open',
                            states: [{ label: 'Open' }, { label: 'Won' }],
                            transitions: [{ from: 'Open', to: 'Won', label: 'Mark won' }],
                        },
                    ],
                });
                const recordId = (0, node_crypto_1.randomUUID)();
                const world = (0, agent_world_js_1.worldOver)(initial.runtime, String(connection.database));
                const dealCreated = await world.invoke('custom_deal_create', {
                    legalEntityId: agent_world_js_1.COMPANY,
                    recordId,
                    values: { 'northstar.app:field.custom_deal_name': 'Known deal' },
                });
                strict_1.default.equal(dealCreated.outcome, 'succeeded');
                const compatibleRelease = await initial.runtime.entry.run({ headers: {} }, (view) => view.release.releaseId);
                const target = (await opened.service.targets()).boards?.find(({ frame }) => frame.entityId === deal);
                strict_1.default.ok(target);
                const choices = (0, board_revision_js_1.defaultBoardChoices)(target);
                const board = (0, board_revision_js_1.draftBoardRevision)(target, 'Deals', choices);
                await activate(board);
                const query = {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: board.body.listQuery.queryId,
                    arguments: {
                        'northstar.app:parameter.custom_deal_list_legal_entity_scope': agent_world_js_1.COMPANY,
                        boardPage: {
                            surfaceId: board.surfaceId,
                            revisionId: board.revisionId,
                            stages: board.body.grouping.stages.map(({ stateId }) => stateId),
                            filters: [],
                        },
                    },
                };
                await coverage.start();
                const capable = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
                const boardView = await capable.entry
                    .run({ headers: {} }, async (view) => {
                    strict_1.default.notEqual(view.release.releaseId, compatibleRelease);
                    const result = await capable.queryGateway.invoke(view, query);
                    strict_1.default.deepEqual(result.records.map(({ recordId }) => recordId), [recordId]);
                    return view;
                })
                    .finally(() => capable.close());
                strict_1.default.ok((await coverage.policyParses()) > 0);
                const surfaceReader = request_runtime_view_js_1.SUPPORTED_RUNTIME_CAPABILITIES[request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface];
                const supportedVersion = surfaceReader.maximumSupportedVersion;
                const requirement = boardView.projections.surface.requiredRuntimeCapability;
                strict_1.default.ok(requirement);
                const olderVersion = requirement.minimumVersion - 1;
                const releaseId = boardView.release.releaseId;
                const original = await pool.query(`SELECT revision.revision_id, revision.desired_state
               FROM platform.tenant_releases AS release
               JOIN platform.app_package_revisions AS revision
                 ON revision.tenant_id = release.tenant_id
                AND revision.revision_id = release.app_package_revision_id
              WHERE release.release_id = $1`, [releaseId]);
                const row = original.rows[0];
                strict_1.default.ok(row);
                const definition = JSON.parse(row.desired_state.toString('utf8'));
                const declaredBoard = definition.surfaces.find((surface) => surface.board)?.board;
                strict_1.default.ok(declaredBoard);
                // Model a later Board shape with its own reader rung. The persisted
                // projection requirements come from the real Board activation.
                declaredBoard.futureBoardOption = true;
                await replaceDefinition(pool, row.revision_id, Buffer.from(JSON.stringify(definition)));
                surfaceReader.maximumSupportedVersion = olderVersion;
                const refusal = {
                    code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                    message: `release ${releaseId}: runtime capability ${requirement.capabilityId} requires version ${String(requirement.minimumVersion)} and this runtime supports ${String(olderVersion)}`,
                };
                try {
                    const releases = release_repository_js_1.PostgresImmutableReleaseRepository.prototype;
                    const releaseRead = t.mock.method(releases, 'getTenantRelease');
                    await strict_1.default.rejects((0, composition_root_js_1.openComposedApplicationRuntime)(options).then(async (runtime) => {
                        await runtime.close();
                        strict_1.default.fail('boot must refuse');
                    }), refusal);
                    strict_1.default.equal(await coverage.policyParses(), 0);
                    strict_1.default.equal(releaseRead.mock.calls.filter(({ arguments: [, id] }) => id === releaseId).length, 1, 'boot does not re-open the refused release through fallback');
                    // The top-level request loader already refuses a higher floor.
                    await strict_1.default.rejects(initial.runtime.entry.run({ headers: {} }, () => strict_1.default.fail('request must refuse')), {
                        code: refusal.code,
                    });
                    // Use an authentic Board view to reach the lazy serving route
                    // independently of the request-view loader's existing gate.
                    await strict_1.default.rejects(initial.runtime.queryGateway.invoke(boardView, query), refusal);
                    strict_1.default.equal(await coverage.policyParses(), 0);
                }
                finally {
                    surfaceReader.maximumSupportedVersion = supportedVersion;
                    await replaceDefinition(pool, row.revision_id, row.desired_state);
                }
                await opened.service.rollback(releaseId);
                const recovered = await initial.runtime.entry.run({ headers: {} }, (view) => {
                    strict_1.default.equal(view.release.releaseId, compatibleRelease);
                    return initial.runtime.queryGateway.invoke(view, {
                        ...query,
                        arguments: {
                            'northstar.app:parameter.custom_deal_list_legal_entity_scope': agent_world_js_1.COMPANY,
                        },
                    });
                });
                strict_1.default.deepEqual(recovered.records.map(({ recordId }) => recordId), [recordId]);
            }
            finally {
                await opened.close();
                await initial.close();
            }
        }
        catch (e_1) {
            env_1.error = e_1;
            env_1.hasError = true;
        }
        finally {
            __disposeResources(env_1);
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
function policyCoverage() {
    const session = new promises_1.Session();
    session.connect();
    return {
        async start() {
            await session.post('Profiler.enable');
            await session.post('Profiler.startPreciseCoverage', {
                callCount: true,
                detailed: false,
            });
        },
        async policyParses() {
            const { result } = await session.post('Profiler.takePreciseCoverage');
            const script = result.find(({ url }) => url.endsWith('/serving-gateways.ts'));
            return (script?.functions.find(({ functionName }) => functionName === 'releasePolicyBindings')?.ranges[0]?.count ?? 0);
        },
        [Symbol.dispose]() {
            session.disconnect();
        },
    };
}
async function replaceDefinition(pool, revisionId, bytes) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('ALTER TABLE platform.app_package_revisions DISABLE RULE app_package_revisions_reject_update');
        const updated = await client.query('UPDATE platform.app_package_revisions SET desired_state = $2 WHERE revision_id = $1', [revisionId, bytes]);
        strict_1.default.equal(updated.rowCount, 1);
        await client.query('ALTER TABLE platform.app_package_revisions ENABLE RULE app_package_revisions_reject_update');
        await client.query('COMMIT');
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}
