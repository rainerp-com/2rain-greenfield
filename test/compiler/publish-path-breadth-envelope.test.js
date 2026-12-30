"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const definition_js_1 = require("../../packages/domain/src/catalog/definition.js");
const definition_js_2 = require("../../packages/domain/src/location/definition.js");
const definition_js_3 = require("../../packages/domain/src/party/definition.js");
const APPLICATION_NAMESPACE = 'northstar.breadth';
const PACKAGE_ID = `${APPLICATION_NAMESPACE}:package.application`;
const COMPILE_SAMPLES_PER_POINT = 5;
const firstPartyModules = [
    definition_js_3.partyModuleDefinition,
    definition_js_1.catalogModuleDefinition,
    definition_js_2.locationModuleDefinition,
];
(0, node_test_1.default)('the recorded breadth artifact carries shape-valid appendable runs', () => {
    const artifact = JSON.parse((0, node_fs_1.readFileSync)('docs/operations/publish-path-breadth-envelope.json', 'utf8'));
    assertBreadthArtifactShape(artifact);
});
(0, node_test_1.default)('records a shape-valid publish-path breadth curve over first-party modules', () => {
    const measuredAtSha = (0, node_child_process_1.execFileSync)('git', ['rev-parse', 'HEAD'], {
        encoding: 'utf8',
    }).trim();
    const points = firstPartyModules.map((_, index) => measureBreadthPoint(index + 1, measuredAtSha));
    const curve = { points };
    assertBreadthCurveShape(curve);
    process.stdout.write(`publish-path-breadth-envelope=${JSON.stringify(curve)}\n`);
});
(0, node_test_1.default)('breadth shape rejects absent points and missing dimensions', () => {
    strict_1.default.throws(() => assertBreadthCurveShape({ points: [] }), /at least one point/u);
    strict_1.default.throws(() => assertBreadthCurveShape({
        points: [
            {
                compileWallClockMilliseconds: 1,
                measuredAtSha: 'a'.repeat(40),
                moduleCount: 1,
                moduleIds: ['northstar.test:module.one'],
                physicalIndexCountByEntity: [],
                totalFieldCount: 1,
            },
        ],
    }), /searchableFieldCount/u);
});
(0, node_test_1.default)('breadth shape rejects non-increasing N and non-finite values', () => {
    const point = validShapePoint();
    strict_1.default.throws(() => assertBreadthCurveShape({ points: [point, point] }), /strictly increase/u);
    strict_1.default.throws(() => assertBreadthCurveShape({
        points: [{ ...point, compileWallClockMilliseconds: Number.NaN }],
    }), /compileWallClockMilliseconds/u);
});
function measureBreadthPoint(moduleCount, measuredAtSha) {
    const definition = composeFirstPartyModules(moduleCount);
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(normalized));
    const input = {
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    };
    const samples = [];
    let compiled = null;
    for (let index = 0; index < COMPILE_SAMPLES_PER_POINT; index += 1) {
        const started = process.hrtime.bigint();
        const result = (0, index_js_2.compileApplication)(input);
        const elapsedMilliseconds = Number(process.hrtime.bigint() - started) / 1e6;
        if (result.status !== 'compiled') {
            throw new Error(JSON.stringify(result.diagnostics));
        }
        strict_1.default.equal(result.attestation.compileMode, 'coldFull');
        compiled = result;
        samples.push(elapsedMilliseconds);
    }
    strict_1.default.ok(compiled, 'measurement produced no compiled result');
    const storage = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const moduleIds = normalized.modules.map(({ moduleId }) => moduleId);
    return {
        compileWallClockMilliseconds: roundToMicrosecond(median(samples)),
        entityCount: storage.entities.length,
        measuredAtSha,
        moduleCount: moduleIds.length,
        moduleIds,
        physicalIndexCountByEntity: storage.entities
            .map(({ entityId, indexes }) => ({
            entityId,
            physicalIndexCount: indexes.length,
        }))
            .sort((left, right) => left.entityId.localeCompare(right.entityId)),
        searchableFieldCount: normalized.fields.filter(({ searchable }) => searchable).length,
        totalFieldCount: normalized.fields.length,
    };
}
function composeFirstPartyModules(moduleCount) {
    const definitions = firstPartyModules
        .slice(0, moduleCount)
        .map((create) => create(APPLICATION_NAMESPACE));
    const first = definitions[0];
    if (!first)
        throw new TypeError('at least one module is required');
    const composed = structuredClone(first);
    for (const [name, value] of Object.entries(first)) {
        if (!Array.isArray(value))
            continue;
        if (name === 'capabilityRequirements') {
            const sharedCapability = collection(first, name)[0];
            for (const definition of definitions.slice(1)) {
                strict_1.default.deepEqual(collection(definition, name), [sharedCapability]);
            }
            composed[name] = [sharedCapability];
            continue;
        }
        if (name === 'modules') {
            composed[name] = definitions.map((definition, index) => {
                const [module] = collection(definition, name);
                if (!isRecord(module)) {
                    throw new TypeError('a first-party module definition is missing');
                }
                return {
                    ...module,
                    orderKey: (index + 1) * 10,
                    ownerPackageId: PACKAGE_ID,
                };
            });
            continue;
        }
        composed[name] = definitions.flatMap((definition) => collection(definition, name));
    }
    const packageDefinition = requiredRecord(first.package, 'package');
    composed.package = {
        ...packageDefinition,
        namespace: APPLICATION_NAMESPACE,
        packageId: PACKAGE_ID,
    };
    return composed;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    if (!reference)
        throw new Error(`missing projection ${familyId}`);
    const manifestArtifact = compiled.bundle.artifacts.find((entry) => entry.contentHash === reference.artifactRoot);
    if (!manifestArtifact)
        throw new Error(`missing manifest ${familyId}`);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((entry) => entry.contentHash === manifest.chunks[0]?.contentHash);
    if (!chunk)
        throw new Error(`missing chunk ${familyId}`);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function assertBreadthCurveShape(value) {
    const curve = requiredRecord(value, 'curve');
    const points = curve.points;
    strict_1.default.ok(Array.isArray(points), 'points must be an array');
    strict_1.default.ok(points.length > 0, 'curve must carry at least one point');
    let previousModuleCount = 0;
    for (const [index, candidate] of points.entries()) {
        const point = requiredRecord(candidate, `points[${index}]`);
        const moduleCount = finiteCount(point.moduleCount, 'moduleCount');
        strict_1.default.ok(Number.isInteger(moduleCount) && moduleCount > previousModuleCount, 'moduleCount must strictly increase');
        previousModuleCount = moduleCount;
        const totalFieldCount = finiteCount(point.totalFieldCount, 'totalFieldCount');
        const searchableFieldCount = finiteCount(point.searchableFieldCount, 'searchableFieldCount');
        strict_1.default.ok(searchableFieldCount <= totalFieldCount, 'searchableFieldCount must not exceed totalFieldCount');
        finiteNumber(point.compileWallClockMilliseconds, 'compileWallClockMilliseconds');
        const entityCount = finiteCount(point.entityCount, 'entityCount');
        strict_1.default.match(requiredString(point.measuredAtSha, 'measuredAtSha'), /^[0-9a-f]{40}$/u);
        strict_1.default.ok(Array.isArray(point.moduleIds), 'moduleIds must be an array');
        strict_1.default.equal(point.moduleIds.length, moduleCount);
        for (const moduleId of point.moduleIds) {
            requiredString(moduleId, 'moduleId');
        }
        strict_1.default.ok(Array.isArray(point.physicalIndexCountByEntity), 'physicalIndexCountByEntity must be an array');
        strict_1.default.ok(point.physicalIndexCountByEntity.length > 0, 'physicalIndexCountByEntity must carry at least one entity');
        strict_1.default.equal(point.physicalIndexCountByEntity.length, entityCount);
        const entityIds = new Set();
        for (const physicalCount of point.physicalIndexCountByEntity) {
            const entity = requiredRecord(physicalCount, 'physicalIndexCountByEntity');
            entityIds.add(requiredString(entity.entityId, 'entityId'));
            finiteCount(entity.physicalIndexCount, 'physicalIndexCount');
        }
        strict_1.default.equal(entityIds.size, entityCount, 'entityIds must be unique');
    }
}
function assertBreadthArtifactShape(value) {
    const artifact = requiredRecord(value, 'artifact');
    strict_1.default.ok(Array.isArray(artifact.runs), 'runs must be an array');
    strict_1.default.ok(artifact.runs.length > 0, 'artifact must carry at least one run');
    for (const run of artifact.runs)
        assertBreadthCurveShape(run);
}
function finiteNumber(value, name) {
    if (typeof value !== 'number') {
        throw new TypeError(`${name} must be a number`);
    }
    strict_1.default.ok(Number.isFinite(value), `${name} must be finite`);
    strict_1.default.ok(value >= 0, `${name} must not be negative`);
    return value;
}
function finiteCount(value, name) {
    const count = finiteNumber(value, name);
    strict_1.default.ok(Number.isInteger(count), `${name} must be an integer`);
    return count;
}
function requiredString(value, name) {
    if (typeof value !== 'string' || value.length === 0) {
        throw new TypeError(`${name} must be a non-empty string`);
    }
    return value;
}
function validShapePoint() {
    return {
        compileWallClockMilliseconds: 1,
        entityCount: 1,
        measuredAtSha: 'a'.repeat(40),
        moduleCount: 1,
        moduleIds: ['northstar.test:module.one'],
        physicalIndexCountByEntity: [
            { entityId: 'northstar.test:entity.one', physicalIndexCount: 1 },
        ],
        searchableFieldCount: 1,
        totalFieldCount: 1,
    };
}
function median(values) {
    const ordered = [...values].sort((left, right) => left - right);
    const middle = ordered[Math.floor(ordered.length / 2)];
    if (middle === undefined)
        throw new TypeError('median requires samples');
    return middle;
}
function roundToMicrosecond(value) {
    return Math.round(value * 1_000) / 1_000;
}
function collection(definition, name) {
    const value = definition[name];
    if (!Array.isArray(value)) {
        throw new TypeError(`module definition is missing ${name}`);
    }
    return value;
}
function requiredRecord(value, name) {
    if (!isRecord(value))
        throw new TypeError(`${name} must be an object`);
    return value;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
