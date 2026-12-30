"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const read = (path) => (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8');
(0, node_test_1.default)('Freeze D has one provider-neutral RequestRuntimeView authority and preserves request-context exports', () => {
    const runtime = read('packages/runtime/src/request-runtime-view.ts');
    const requestContext = read('packages/runtime/src/request-context.ts');
    const manifest = JSON.parse(read('packages/runtime/package.json'));
    const productionSources = (0, node_fs_1.readdirSync)((0, node_path_1.resolve)('packages/runtime/src'))
        .filter((name) => name.endsWith('.ts'))
        .map((name) => read(`packages/runtime/src/${name}`))
        .join('\n');
    strict_1.default.equal([...productionSources.matchAll(/interface RequestRuntimeView\s*\{/g)]
        .length, 1);
    strict_1.default.equal(manifest.exports['.'], './src/request-context.ts');
    strict_1.default.equal(manifest.exports['./request-context'], './src/request-context.ts');
    strict_1.default.equal(manifest.exports['./request-runtime-view'], './src/request-runtime-view.ts');
    strict_1.default.deepEqual(manifest.dependencies, {
        '@north-star/canonical-model': 'workspace:*',
    });
    strict_1.default.match(requestContext, /class AuthenticatedRequestEntryAdapter/);
    strict_1.default.match(requestContext, /issuedContexts = new WeakSet/);
    strict_1.default.match(runtime, /class AuthenticatedRequestRuntimeEntryAdapter/);
    strict_1.default.match(runtime, /this\.requestEntry\.enter\(request\)/);
    strict_1.default.match(runtime, /issuedViews = new WeakSet/);
    strict_1.default.doesNotMatch(runtime, /@north-star\/(?:compiler|postgres-provider|platform-runtime)/);
    strict_1.default.doesNotMatch(runtime, /AsyncLocalStorage|defaultTenant|defaultEnvironment|globalActiveRelease|reloadOnAccess|Uint8Array/);
});
(0, node_test_1.default)('policy stays live and deferred pinning stays explicit and serializable', () => {
    const runtime = read('packages/runtime/src/request-runtime-view.ts');
    strict_1.default.match(runtime, /interface CurrentPolicyGateway/);
    strict_1.default.match(runtime, /readCurrentVersion\(/);
    strict_1.default.match(runtime, /authorize\(/);
    strict_1.default.match(runtime, /authorizeCurrentPolicy/);
    strict_1.default.match(runtime, /const decision = await gateway\.authorize\(request\)/);
    strict_1.default.doesNotMatch(runtime, /ReleaseApproval|approver|executor.*policy/i);
    strict_1.default.match(runtime, /interface PinnedRuntimeContextEnvelope/);
    strict_1.default.match(runtime, /createPinnedRuntimeContextEnvelope/);
    strict_1.default.match(runtime, /parsePinnedRuntimeContextEnvelope/);
    strict_1.default.doesNotMatch(runtime, /(?:fromAmbient|reconstructFromProcess|currentPinnedContext|ambientContext)/);
    for (const field of [
        'tenantId',
        'environmentId',
        'principalId',
        'entryPolicyVersion',
        'pointerId',
        'pointerFence',
        'releaseId',
        'releaseContentHash',
    ]) {
        strict_1.default.match(runtime, new RegExp(`readonly ${field}:`));
    }
    strict_1.default.match(runtime, /status: 'STALE_RELEASE_REPLAN'/);
    strict_1.default.match(runtime, /status: 'CURRENT'/);
});
(0, node_test_1.default)('PostgreSQL owns same-statement fill, P4b invalidation, and no release mutation authority', () => {
    const provider = read('packages/postgres-provider/src/request-runtime-view-service.ts');
    const manifest = JSON.parse(read('packages/postgres-provider/package.json'));
    strict_1.default.equal(manifest.exports['./request-runtime-view-service'], './src/request-runtime-view-service.ts');
    strict_1.default.match(provider, /ReleaseInvalidationFenceState/);
    strict_1.default.match(provider, /ReleaseActivationInvalidationEvent/);
    strict_1.default.match(provider, /shouldDiscardFenceTaggedCache/);
    strict_1.default.match(provider, /const authoritativeSnapshotSql =/);
    strict_1.default.match(provider, /FROM \$\{servingPointersSql\} AS pointer[\s\S]*LEFT JOIN platform\.tenant_releases[\s\S]*read_tenant_release_artifacts[\s\S]*tenant_release_projection_links[\s\S]*tenant_release_chunk_links/);
    strict_1.default.match(provider, /All mutable pointer and immutable release\/artifact facts are read by this[\s\S]*one statement/);
    strict_1.default.match(provider, /await this\.#readPointerAuthority\(context\)/);
    strict_1.default.match(provider, /definitionMatchesAuthority/);
    strict_1.default.doesNotMatch(provider, /\bcompileApplication\s*\(/);
    strict_1.default.doesNotMatch(provider, /(?:UPDATE|INSERT\s+INTO|DELETE\s+FROM)\s+platform\.active_release_pointers/i);
    strict_1.default.doesNotMatch(provider, /AsyncLocalStorage|defaultTenant|globalActiveRelease/);
});
(0, node_test_1.default)('issued legal-entity read scope is generic, explicit, and complete across read dispatch', () => {
    const runtime = read('packages/runtime/src/request-runtime-view.ts');
    const gateway = read('packages/runtime/src/semantic-query-gateway.ts');
    const interpreter = read('packages/postgres-provider/src/module-runtime-interpreter.ts');
    const requestContext = read('packages/postgres-provider/src/request-context.ts');
    const savedFilters = read('packages/postgres-provider/src/saved-filter-executor.ts');
    const compiler = read('packages/compiler/src/storage.ts');
    const scopeMechanism = interpreter.slice(interpreter.indexOf('export function legalEntityReadScopeRequirement'), interpreter.indexOf('function createChanges'));
    strict_1.default.match(runtime, /issuedLegalEntityReadScopes = new WeakMap/);
    strict_1.default.match(runtime, /for \(const legalEntityId of legalEntityIds\)/);
    strict_1.default.match(runtime, /issuedLegalEntityReadScopes\.get\(value\) !== view/);
    strict_1.default.match(gateway, /await verifyLegalEntityReadScope\(\s*this\.currentPolicy,\s*executionContext\.legalEntityReadScope,\s*view,\s*definition\.sourceEntityId,\s*\)/u);
    strict_1.default.match(scopeMechanism, /Object\.hasOwn\(entity, 'legalEntity'\)/);
    strict_1.default.match(scopeMechanism, /MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED/);
    strict_1.default.match(scopeMechanism, /MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND/);
    strict_1.default.match(scopeMechanism, /= ANY\(\$1::uuid\[\]\)/);
    strict_1.default.doesNotMatch(scopeMechanism, /inventory|INVENTORY|entityId\.(?:includes|endsWith)|moduleId/u);
    strict_1.default.match(interpreter, /legalEntityReadScopeJoinConjunction\(\s*plan\.target,\s*readScope,\s*values,\s*plan\.tableAlias/u);
    strict_1.default.ok([...interpreter.matchAll(/appendLegalEntityReadScopePredicate\(/gu)]
        .length >= 7);
    strict_1.default.match(savedFilters, /this\.#requiredFallback\(\)\.execute\(request\)/);
    strict_1.default.match(savedFilters, /return fallback\.executeAggregate\(request\)/);
    strict_1.default.doesNotMatch(savedFilters, /FROM north_star_module/u);
    strict_1.default.doesNotMatch(requestContext, /set_config\('north_star\.legal_entity/u);
    strict_1.default.match(compiler, /legalEntity\?: \{[\s\S]*familyClassification: 'entityOwned'/u);
    const victimControls = [
        [
            runtime,
            'issuedLegalEntityReadScopes.get(value) !== view',
            /issuedLegalEntityReadScopes\.get\(value\) !== view/,
        ],
        [
            scopeMechanism,
            "Object.hasOwn(entity, 'legalEntity')",
            /Object\.hasOwn\(entity, 'legalEntity'\)/,
        ],
        [
            scopeMechanism,
            'MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED',
            /MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED/,
        ],
        [
            scopeMechanism,
            'MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND',
            /MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND/,
        ],
        [
            gateway,
            'await verifyLegalEntityReadScope(',
            /await verifyLegalEntityReadScope\(/,
        ],
        [
            interpreter,
            'legalEntityReadScopeJoinConjunction(',
            /legalEntityReadScopeJoinConjunction\(/,
        ],
        [
            savedFilters,
            'this.#requiredFallback().execute(request)',
            /this\.#requiredFallback\(\)\.execute\(request\)/,
        ],
        [
            savedFilters,
            'return fallback.executeAggregate(request)',
            /return fallback\.executeAggregate\(request\)/,
        ],
    ];
    for (const [source, victim, invariant] of victimControls) {
        const mutant = source.replaceAll(victim, '/* victim removed */');
        strict_1.default.doesNotMatch(mutant, invariant, `mutation survived: ${victim}`);
    }
});
