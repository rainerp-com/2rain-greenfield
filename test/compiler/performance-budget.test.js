"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_perf_hooks_1 = require("node:perf_hooks");
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const inventory_document_posting_js_1 = require("../../packages/canonical-model/src/inventory-document-posting.js");
const conformance_js_1 = require("../../packages/compiler/src/conformance.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const helpers_js_1 = require("./helpers.js");
const FULL_COMPILE_BUDGET_MILLISECONDS = 5_000;
const FULL_COMPILE_SAMPLE_COUNT = 5;
const FULL_COMPILE_PROCESS_ARGUMENT = '--full-compile-budget-process';
const MINIMUM_CPU_IDLE_FRACTION = 0.9;
// CI-only carve-out (lanes.md): an INDETERMINATE reading may be re-measured
// in-job after a settle wait; the floor and the bound never move.
const CI_MAXIMUM_MEASUREMENT_ATTEMPTS = 3;
const CI_SETTLE_MILLISECONDS = 25_000;
const CPU_AVAILABILITY_SAMPLE_MILLISECONDS = 300;
const isFullCompileProcess = process.argv.includes(FULL_COMPILE_PROCESS_ARGUMENT);
const defaultOptions = {
    minimumCpuIdleFraction: MINIMUM_CPU_IDLE_FRACTION,
    readCpuIdleFraction: observeCurrentCpuIdleFraction,
    sampleCount: FULL_COMPILE_SAMPLE_COUNT,
};
const maximumFieldBytes = (() => {
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v1');
    const template = structuredClone(authored.fields[0]);
    authored.fields = Array.from({ length: index_js_1.STRUCTURAL_LIMITS_V0.families.fields }, (_, index) => index === 0
        ? template
        : {
            ...structuredClone(template),
            fieldId: `northstar.bootstrap:field.maximum_${String(index).padStart(4, '0')}`,
            label: `Field ${index}`,
            orderKey: (index + 1) * 10,
        });
    const bytes = (0, helpers_js_1.normalizedBytes)(authored);
    strict_1.default.equal(authored.fields.length, index_js_1.STRUCTURAL_LIMITS_V0.families.fields);
    strict_1.default.ok(bytes.byteLength <= index_js_1.STRUCTURAL_LIMITS_V0.maximumNormalizedBytes);
    return bytes;
})();
/**
 * THE PACKAGE-BYTE ENVELOPE (STRUCTURAL-LIMITS-RAISE, ADR-0070 -- owner ruling
 * 2026-10-05). `compiler-slos.md` requires every package-byte bounds raise to rerun
 * this gate at the new ceiling. The field envelope above stays the family
 * stress; this one is the byte stress, shaped like the real application rather
 * than padded with long strings, because a padded package compiles far faster
 * per byte than the queries and surfaces that actually fill Rain.
 *
 * It is a FROZEN snapshot of the application plus renamed copies of itself
 * until the next copy would not fit (bytes or any family maximum), then one
 * partial copy that drops whole modules from the end until it fits. The
 * snapshot is a byte copy of `apps/web/release/app.authored.json` at `fe97b63b`
 * (2026-10-05), frozen like the field envelope's fixture so every run measures
 * the same input and the gate survives merges: a version built from the live
 * file broke on the INTEGRATION trial merge, where copies of `item` and the
 * order entities lost projections and shrank to shells. Refresh it on purpose,
 * and say so in compiler-slos.md, when the application's shape changes a lot.
 *
 * A copy renames every id in the package namespace (except the package id) and
 * shares definitions declared in other namespaces. It leaves out, with
 * everything that names them, the entities that exist once per application:
 * first those the compiler pins by identity (fact storage, provider-written
 * read models, the period lock), the legacy inventory posting routes pinned
 * by operation identity, then any copied entity the compiler reports as
 * having lost a mandatory projection because of those exclusions. Any other
 * refusal fails here. The result must compile and land within
 * `PACKAGE_BYTE_ENVELOPE_MINIMUM_FRACTION` of the maximum.
 */
const APPLICATION_SNAPSHOT_PATH = 'test/fixtures/g1/compiler/package-byte-envelope.authored.json';
const PACKAGE_BYTE_ENVELOPE_MINIMUM_FRACTION = 0.85;
const PACKAGE_BYTE_ENVELOPE_EXCLUSION_ROUNDS = 12;
/** A copied id carries `c<copy>_` at the start of its last segment. */
const COPY_MARKER = /c\d+_(?=[^.:]*$)/u;
const COPIED_FAMILY_PRIMARY_KEYS = Object.freeze({
    assertions: 'assertionId',
    capabilityRequirements: 'capabilityId',
    entities: 'entityId',
    fields: 'fieldId',
    modules: 'moduleId',
    operations: 'operationId',
    permissions: 'permissionId',
    queries: 'queryId',
    relations: 'relationId',
    stateMachines: 'machineId',
    storageMappings: 'storageMappingId',
    surfaces: 'surfaceId',
});
function packageByteEnvelope() {
    const base = JSON.parse((0, node_fs_1.readFileSync)(APPLICATION_SNAPSHOT_PATH, 'utf8'));
    const { packageId } = base.package;
    const excluded = new Set(base.entities
        .map((entity) => String(entity.entityId))
        .filter((entityId) => (0, conformance_js_1.resolvePinnedInventoryFactStorage)(packageId, entityId) ||
        (0, conformance_js_1.resolvePinnedInventoryProviderWrittenReadModel)(packageId, entityId) ||
        (0, conformance_js_1.resolvePinnedInventoryPeriodLockStorage)(entityId)));
    for (let round = 1; round <= PACKAGE_BYTE_ENVELOPE_EXCLUSION_ROUNDS; round += 1) {
        const filled = filledToMaximum(base, excluded);
        const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)(filled.normalizedDefinitionBytes));
        if (result.status === 'compiled') {
            const maximum = index_js_1.STRUCTURAL_LIMITS_V0.maximumNormalizedBytes;
            const byteLength = filled.normalizedDefinitionBytes.byteLength;
            strict_1.default.ok(byteLength <= maximum &&
                byteLength >= maximum * PACKAGE_BYTE_ENVELOPE_MINIMUM_FRACTION, `package-byte envelope is ${byteLength} bytes; it must land between ${PACKAGE_BYTE_ENVELOPE_MINIMUM_FRACTION} x ${maximum} and ${maximum}`);
            return {
                ...filled,
                compiled: result,
                excludedEntityCount: excluded.size,
            };
        }
        for (const entityId of copiedEntitiesMissingProjections(result.diagnostics)) {
            excluded.add(entityId);
        }
    }
    strict_1.default.fail(`package-byte envelope did not compile within ${PACKAGE_BYTE_ENVELOPE_EXCLUSION_ROUNDS} exclusion rounds`);
}
/**
 * The base entity ids whose COPIES lost a mandatory projection. Every other
 * diagnostic is a real refusal of the envelope and fails the gate here.
 */
function copiedEntitiesMissingProjections(diagnostics) {
    const learned = diagnostics.flatMap((entry) => entry.code === 'COMPILER_ENTITY_PROJECTION_MISSING' &&
        entry.subjectId !== null &&
        COPY_MARKER.test(entry.subjectId)
        ? [entry.subjectId.replace(COPY_MARKER, '')]
        : []);
    const unexpected = diagnostics.filter((entry) => entry.code !== 'COMPILER_DIAGNOSTIC_LIMIT_REACHED' &&
        !(entry.code === 'COMPILER_ENTITY_PROJECTION_MISSING' &&
            entry.subjectId !== null &&
            COPY_MARKER.test(entry.subjectId)));
    strict_1.default.deepEqual(unexpected, [], 'the package-byte envelope was refused for a reason other than a copied entity losing a projection');
    strict_1.default.ok(learned.length > 0, JSON.stringify(diagnostics));
    return learned;
}
function filledToMaximum(base, excludedEntityIds) {
    const moduleIds = [...base.modules]
        .sort((left, right) => Number(left.orderKey) - Number(right.orderKey))
        .map((module) => String(module.moduleId));
    let current = base;
    let currentBytes = normalizedBytesWithin(base);
    strict_1.default.ok(currentBytes, `${APPLICATION_SNAPSHOT_PATH} must fit by itself`);
    let applicationCopies = 1;
    let partialCopyModules = 0;
    for (let copy = 2; partialCopyModules === 0; copy += 1) {
        let next = null;
        let kept = moduleIds.length;
        for (; kept > 0 && !next; kept -= 1) {
            const application = withCopy(current, applicationCopy(base, copy, moduleIds.slice(kept), excludedEntityIds));
            const bytes = normalizedBytesWithin(application);
            if (bytes)
                next = { application, bytes };
        }
        if (!next)
            break;
        current = next.application;
        currentBytes = next.bytes;
        if (kept + 1 === moduleIds.length)
            applicationCopies = copy;
        else
            partialCopyModules = kept + 1;
    }
    return {
        applicationCopies,
        normalizedDefinitionBytes: currentBytes,
        partialCopyModules,
    };
}
/** Normalized bytes, or null when (and only when) a structural maximum refuses. */
function normalizedBytesWithin(application) {
    try {
        return (0, helpers_js_1.normalizedBytes)(application);
    }
    catch (error) {
        if (error instanceof index_js_1.CanonicalModelError &&
            error.diagnostics.every((entry) => entry.code === 'CANON_LIMIT_FAMILY_COUNT' ||
                entry.code === 'CANON_LIMIT_PACKAGE_BYTES' ||
                entry.code === 'CANON_LIMIT_NORMALIZED_BYTES')) {
            return null;
        }
        throw error;
    }
}
function withCopy(application, copy) {
    const merged = { ...application };
    for (const family of Object.keys(COPIED_FAMILY_PRIMARY_KEYS))
        merged[family] = [...application[family], ...copy[family]];
    return merged;
}
function applicationCopy(base, copy, droppedModuleIds, excludedEntityIds) {
    const { namespace } = base.package;
    const renamed = (id) => id.replace(/([^.:]*)$/u, `c${String(copy)}_$1`);
    const idPattern = new RegExp(`"(${namespace.replaceAll('.', '\\.')}:[^"]+)"`, 'gu');
    const moduleOrderKeyOffset = copy *
        (Math.max(...base.modules.map((module) => Number(module.orderKey))) + 1);
    const legacyInventoryOperations = base.operations
        .filter((operation) => {
        const effect = operation.effect;
        const capability = effect.capability;
        return (!operation.documentPosting &&
            effect.kind === 'registeredCapabilityEffect' &&
            capability?.targetId === inventory_document_posting_js_1.INVENTORY_DOCUMENT_POSTING_ENGINE.capabilityId);
    })
        .map((operation) => String(operation.operationId));
    const dropped = new Set([
        ...droppedModuleIds,
        ...excludedEntityIds,
        ...legacyInventoryOperations,
    ].map(renamed));
    const candidates = Object.entries(COPIED_FAMILY_PRIMARY_KEYS).flatMap(([family, primaryKey]) => base[family]
        .filter((element) => String(element[primaryKey]).startsWith(`${namespace}:`))
        .map((element) => {
        const text = JSON.stringify(element).replace(idPattern, (match, id) => String(id).startsWith(`${namespace}:package.`)
            ? match
            : `"${renamed(String(id))}"`);
        const copied = JSON.parse(text);
        if (family === 'modules')
            copied.orderKey = Number(copied.orderKey) + moduleOrderKeyOffset;
        return {
            copied,
            family,
            id: String(copied[primaryKey]),
            references: [...text.matchAll(/"([a-z0-9.-]+:[^"]+)"/gu)].map((match) => match[1]),
        };
    }));
    // Drop everything that names a dropped id, to a fixed point.
    let kept = candidates;
    for (let changed = true; changed;) {
        changed = false;
        kept = kept.filter((candidate) => {
            if (!candidate.references.some((id) => dropped.has(id)))
                return true;
            dropped.add(candidate.id);
            changed = true;
            return false;
        });
    }
    const result = Object.fromEntries(Object.keys(COPIED_FAMILY_PRIMARY_KEYS).map((family) => [family, []]));
    for (const candidate of kept)
        result[candidate.family].push(candidate.copied);
    return result;
}
if (isFullCompileProcess) {
    let invocationCount = 0;
    process.once('message', (message) => {
        invocationCount += 1;
        const input = (0, helpers_js_1.compilerInput)(message.normalizedDefinitionBytes);
        const startedCpu = process.cpuUsage();
        const startedWall = node_perf_hooks_1.performance.now();
        const result = (0, index_js_2.compileApplication)(input);
        const wallMilliseconds = node_perf_hooks_1.performance.now() - startedWall;
        const elapsedCpu = process.cpuUsage(startedCpu);
        process.send?.({
            cpuMilliseconds: (elapsedCpu.system + elapsedCpu.user) / 1_000,
            invocationCount,
            pid: process.pid,
            status: result.status,
            wallMilliseconds,
        }, () => process.disconnect());
    });
}
if (!isFullCompileProcess) {
    (0, node_test_1.default)('cold full compile stays within the numeric v0 maximum-field budget', async () => {
        const measurement = await measureCompileBudgetWithSettleRetry({
            ...defaultOptions,
            collectSamples: () => collectFreshProcessSamples(maximumFieldBytes, FULL_COMPILE_SAMPLE_COUNT),
        });
        const result = requireMeasuredWithinBudget(measurement);
        strict_1.default.equal(new Set(result.samples.map((sample) => sample.pid)).size, FULL_COMPILE_SAMPLE_COUNT, 'each cold compile budget sample must come from a distinct process');
        strict_1.default.deepEqual(result.samples.map((sample) => sample.invocationCount), Array.from({ length: FULL_COMPILE_SAMPLE_COUNT }, () => 1), 'each sample must time the first compile invocation in its process');
        process.stdout.write(`compile-budget: estimator=best-of-${FULL_COMPILE_SAMPLE_COUNT} cpu_ms=${result.bestSample.cpuMilliseconds.toFixed(1)} wall_ms=${result.bestSample.wallMilliseconds.toFixed(1)} cpu_idle_pct=${(result.beforeCpuIdleFraction * 100).toFixed(1)} budget_ms=${FULL_COMPILE_BUDGET_MILLISECONDS} sample_wall_ms=${result.samples.map((sample) => sample.wallMilliseconds.toFixed(1)).join(',')} sample_cpu_ms=${result.samples.map((sample) => sample.cpuMilliseconds.toFixed(1)).join(',')}\n`);
    });
    (0, node_test_1.default)('cold full compile stays within budget at the v0 package-byte maximum', async () => {
        const envelope = packageByteEnvelope();
        const stagedOutputBytes = envelope.compiled.stagedArtifacts.reduce((sum, artifact) => sum + artifact.canonicalBytes.byteLength, 0);
        strict_1.default.ok(stagedOutputBytes <= index_js_2.DEFAULT_COMPILER_LIMITS.maximumOutputBytes);
        const measurement = await measureCompileBudgetWithSettleRetry({
            ...defaultOptions,
            collectSamples: () => collectFreshProcessSamples(envelope.normalizedDefinitionBytes, FULL_COMPILE_SAMPLE_COUNT),
        });
        const result = requireMeasuredWithinBudget(measurement);
        strict_1.default.equal(new Set(result.samples.map((sample) => sample.pid)).size, FULL_COMPILE_SAMPLE_COUNT, 'each cold compile budget sample must come from a distinct process');
        strict_1.default.deepEqual(result.samples.map((sample) => sample.invocationCount), Array.from({ length: FULL_COMPILE_SAMPLE_COUNT }, () => 1), 'each sample must time the first compile invocation in its process');
        const normalizedByteLength = envelope.normalizedDefinitionBytes.byteLength;
        process.stdout.write(`compile-budget-package-bytes: normalized_bytes=${normalizedByteLength} maximum_bytes=${index_js_1.STRUCTURAL_LIMITS_V0.maximumNormalizedBytes} fraction_of_maximum=${(normalizedByteLength / index_js_1.STRUCTURAL_LIMITS_V0.maximumNormalizedBytes).toFixed(4)} application_copies=${envelope.applicationCopies} partial_copy_modules=${envelope.partialCopyModules} entities_kept_out_of_copies=${envelope.excludedEntityCount} staged_output_bytes=${stagedOutputBytes} output_cap_bytes=${index_js_2.DEFAULT_COMPILER_LIMITS.maximumOutputBytes} estimator=best-of-${FULL_COMPILE_SAMPLE_COUNT} cpu_ms=${result.bestSample.cpuMilliseconds.toFixed(1)} wall_ms=${result.bestSample.wallMilliseconds.toFixed(1)} cpu_idle_pct=${(result.beforeCpuIdleFraction * 100).toFixed(1)} budget_ms=${FULL_COMPILE_BUDGET_MILLISECONDS} sample_wall_ms=${result.samples.map((sample) => sample.wallMilliseconds.toFixed(1)).join(',')} sample_cpu_ms=${result.samples.map((sample) => sample.cpuMilliseconds.toFixed(1)).join(',')}\n`);
    });
    (0, node_test_1.default)('current CPU saturation makes the compile budget indeterminate, never green', async () => {
        let collectorRan = false;
        const saturated = MINIMUM_CPU_IDLE_FRACTION - 0.01;
        const measurement = await measureCompileBudget({
            ...defaultOptions,
            collectSamples: async () => {
                collectorRan = true;
                return [];
            },
            readCpuIdleFraction: async () => saturated,
        });
        strict_1.default.equal(collectorRan, false);
        strict_1.default.deepEqual(measurement, {
            minimumCpuIdleFraction: MINIMUM_CPU_IDLE_FRACTION,
            observedCpuIdleFraction: saturated,
            status: 'indeterminate',
        });
        strict_1.default.throws(() => requireMeasuredWithinBudget(measurement), /COMPILE_BUDGET_INDETERMINATE/u);
    });
    (0, node_test_1.default)('CI re-measures only an indeterminate budget reading, up to three attempts', async () => {
        const run = async (idleReadings, wallMilliseconds) => {
            let readIndex = 0;
            let collected = 0;
            let settled = 0;
            const logs = [];
            const measurement = await measureCompileBudgetWithSettleRetry({
                ...defaultOptions,
                collectSamples: async () => {
                    collected += 1;
                    return Array.from({ length: FULL_COMPILE_SAMPLE_COUNT }, (_, i) => controlledSample(i + 1, wallMilliseconds));
                },
                readCpuIdleFraction: async () => idleReadings[readIndex++],
            }, {
                maximumAttempts: 3,
                settle: async () => {
                    settled += 1;
                },
                log: (line) => logs.push(line),
            });
            return { collected, logs, measurement, reads: readIndex, settled };
        };
        const low = MINIMUM_CPU_IDLE_FRACTION - 0.1;
        const high = MINIMUM_CPU_IDLE_FRACTION + 0.05;
        const recovered = await run([low, low, high], 1_000);
        strict_1.default.equal(recovered.reads, 3);
        strict_1.default.equal(recovered.settled, 2);
        strict_1.default.equal(recovered.collected, 1);
        strict_1.default.equal(requireMeasuredWithinBudget(recovered.measurement).status, 'measured');
        strict_1.default.equal(recovered.logs.length, 3);
        const exhausted = await run([low, low, low, high], 1_000);
        strict_1.default.equal(exhausted.reads, 3);
        strict_1.default.equal(exhausted.settled, 2);
        strict_1.default.equal(exhausted.collected, 0);
        strict_1.default.throws(() => requireMeasuredWithinBudget(exhausted.measurement), /COMPILE_BUDGET_INDETERMINATE/u);
        const over = await run([high, high, high], FULL_COMPILE_BUDGET_MILLISECONDS + 100);
        strict_1.default.equal(over.reads, 1);
        strict_1.default.equal(over.settled, 0);
        strict_1.default.equal(over.collected, 1);
        strict_1.default.throws(() => requireMeasuredWithinBudget(over.measurement), /COMPILE_BUDGET_EXCEEDED/u);
    });
    (0, node_test_1.default)('one noisy sample no longer decides the best-of-five verdict', async () => {
        const noisyWallMilliseconds = FULL_COMPILE_BUDGET_MILLISECONDS + 250;
        const controlledSamples = [
            controlledSample(1, noisyWallMilliseconds),
            controlledSample(2, 4_100),
            controlledSample(3, 4_000),
            controlledSample(4, 4_200),
            controlledSample(5, 4_150),
        ];
        const measurement = await measureCompileBudget({
            ...defaultOptions,
            collectSamples: async () => controlledSamples,
            readCpuIdleFraction: async () => 1,
        });
        const result = requireMeasuredWithinBudget(measurement);
        strict_1.default.equal(noisyWallMilliseconds > FULL_COMPILE_BUDGET_MILLISECONDS, true);
        strict_1.default.equal(result.bestSample.wallMilliseconds, 4_000);
        process.stdout.write(`compile-budget-noise-control: old_single_wall_ms=${noisyWallMilliseconds.toFixed(1)} old_single_verdict=FAIL new_best_of_five_wall_ms=${result.bestSample.wallMilliseconds.toFixed(1)} new_verdict=PASS budget_ms=${FULL_COMPILE_BUDGET_MILLISECONDS}\n`);
    });
    (0, node_test_1.default)('five over-budget controlled samples fail the best-of-five verdict', async () => {
        const controlledSamples = Array.from({ length: FULL_COMPILE_SAMPLE_COUNT }, (_, index) => controlledSample(index + 1, FULL_COMPILE_BUDGET_MILLISECONDS + 100 + index));
        const measurement = await measureCompileBudget({
            ...defaultOptions,
            collectSamples: async () => controlledSamples,
            readCpuIdleFraction: async () => 1,
        });
        strict_1.default.throws(() => requireMeasuredWithinBudget(measurement), /COMPILE_BUDGET_EXCEEDED/u);
        process.stdout.write(`compile-budget-negative: best_wall_ms=${controlledSamples[0].wallMilliseconds.toFixed(1)} budget_ms=${FULL_COMPILE_BUDGET_MILLISECONDS}\n`);
    });
    (0, node_test_1.default)('an empty or malformed sample set cannot pass vacuously', async () => {
        await strict_1.default.rejects(measureCompileBudget({
            ...defaultOptions,
            collectSamples: async () => [],
            readCpuIdleFraction: async () => 1,
        }), /COMPILE_BUDGET_SAMPLE_COUNT_INVALID/u);
        await strict_1.default.rejects(measureCompileBudget({
            ...defaultOptions,
            collectSamples: async () => [
                controlledSample(1, Number.NaN),
                controlledSample(2, 4_000),
                controlledSample(3, 4_000),
                controlledSample(4, 4_000),
                controlledSample(5, 4_000),
            ],
            readCpuIdleFraction: async () => 1,
        }), /COMPILE_BUDGET_SAMPLE_INVALID/u);
    });
}
function collectFreshProcessSamples(normalizedDefinitionBytes, sampleCount) {
    return Array.from({ length: sampleCount }).reduce(async (samplesPromise) => [
        ...(await samplesPromise),
        await measureFirstInvocationInFreshProcess(normalizedDefinitionBytes),
    ], Promise.resolve([]));
}
function measureFirstInvocationInFreshProcess(normalizedDefinitionBytes) {
    return new Promise((resolve, reject) => {
        const child = (0, node_child_process_1.fork)(__filename, [FULL_COMPILE_PROCESS_ARGUMENT], {
            cwd: process.cwd(),
            execArgv: ['--import', 'tsx'],
            serialization: 'advanced',
            stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
        });
        let sample;
        child.once('message', (message) => {
            sample = message;
        });
        child.once('error', reject);
        child.once('exit', (code, signal) => {
            if (code !== 0) {
                reject(new Error(`full-compile process exited with code ${String(code)} signal ${String(signal)}`));
            }
            else if (!sample) {
                reject(new Error('full-compile process exited without a result'));
            }
            else {
                resolve(sample);
            }
        });
        child.send({ normalizedDefinitionBytes });
    });
}
async function measureCompileBudgetWithSettleRetry(options, retry = {
    maximumAttempts: process.env['CI'] ? CI_MAXIMUM_MEASUREMENT_ATTEMPTS : 1,
    settle: () => (0, promises_1.setTimeout)(CI_SETTLE_MILLISECONDS),
    log: (line) => process.stdout.write(line),
}) {
    let measurement = await measureCompileBudget(options);
    for (let attempt = 1;; attempt += 1) {
        if (measurement.status === 'indeterminate') {
            retry.log(`compile-budget-attempt: attempt=${attempt}/${retry.maximumAttempts} status=indeterminate cpu_idle_pct=${(measurement.observedCpuIdleFraction * 100).toFixed(1)} required_pct=${(measurement.minimumCpuIdleFraction * 100).toFixed(1)}\n`);
        }
        else {
            retry.log(`compile-budget-attempt: attempt=${attempt}/${retry.maximumAttempts} status=measured cpu_idle_pct=${(measurement.beforeCpuIdleFraction * 100).toFixed(1)} best_wall_ms=${measurement.bestSample.wallMilliseconds.toFixed(1)} best_cpu_ms=${measurement.bestSample.cpuMilliseconds.toFixed(1)}\n`);
        }
        // Only INDETERMINATE is re-measured; a measured result (including an
        // over-budget one) is returned at once for the caller to judge.
        if (measurement.status !== 'indeterminate' ||
            attempt >= retry.maximumAttempts) {
            return measurement;
        }
        await retry.settle();
        measurement = await measureCompileBudget(options);
    }
}
async function measureCompileBudget(options) {
    const beforeCpuIdleFraction = await options.readCpuIdleFraction();
    if (beforeCpuIdleFraction < options.minimumCpuIdleFraction) {
        return {
            minimumCpuIdleFraction: options.minimumCpuIdleFraction,
            observedCpuIdleFraction: beforeCpuIdleFraction,
            status: 'indeterminate',
        };
    }
    const samples = await options.collectSamples();
    if (samples.length !== options.sampleCount || samples.length === 0) {
        throw new Error(`COMPILE_BUDGET_SAMPLE_COUNT_INVALID: expected ${options.sampleCount}, received ${samples.length}`);
    }
    for (const sample of samples) {
        if (sample.status !== 'compiled' ||
            sample.invocationCount !== 1 ||
            !Number.isSafeInteger(sample.pid) ||
            sample.pid <= 0 ||
            !Number.isFinite(sample.cpuMilliseconds) ||
            sample.cpuMilliseconds < 0 ||
            !Number.isFinite(sample.wallMilliseconds) ||
            sample.wallMilliseconds < 0) {
            throw new Error(`COMPILE_BUDGET_SAMPLE_INVALID: ${JSON.stringify(sample)}`);
        }
    }
    const bestSample = samples.reduce((best, sample) => sample.wallMilliseconds < best.wallMilliseconds ? sample : best);
    return {
        beforeCpuIdleFraction,
        bestSample,
        samples,
        status: 'measured',
    };
}
function requireMeasuredWithinBudget(measurement) {
    if (measurement.status === 'indeterminate') {
        strict_1.default.fail(`COMPILE_BUDGET_INDETERMINATE: observed CPU idle ${(measurement.observedCpuIdleFraction * 100).toFixed(1)}% is below required ${(measurement.minimumCpuIdleFraction * 100).toFixed(1)}%; rerun the exclusive gate`);
    }
    strict_1.default.ok(measurement.bestSample.wallMilliseconds <= FULL_COMPILE_BUDGET_MILLISECONDS, `COMPILE_BUDGET_EXCEEDED: best of ${FULL_COMPILE_SAMPLE_COUNT} cold full compiles took ${measurement.bestSample.wallMilliseconds.toFixed(1)}ms; budget is ${FULL_COMPILE_BUDGET_MILLISECONDS}ms; samples were ${measurement.samples.map((sample) => sample.wallMilliseconds.toFixed(1)).join(', ')}ms`);
    return measurement;
}
function controlledSample(pid, wallMilliseconds) {
    return {
        cpuMilliseconds: wallMilliseconds,
        invocationCount: 1,
        pid,
        status: 'compiled',
        wallMilliseconds,
    };
}
async function observeCurrentCpuIdleFraction() {
    const before = readCpuStat();
    await (0, promises_1.setTimeout)(CPU_AVAILABILITY_SAMPLE_MILLISECONDS);
    const after = readCpuStat();
    const idleTicks = after.idleTicks - before.idleTicks;
    const totalTicks = after.totalTicks - before.totalTicks;
    strict_1.default.ok(totalTicks > 0, 'CPU_AVAILABILITY_SAMPLE_INVALID: no CPU ticks elapsed');
    strict_1.default.ok(idleTicks >= 0 && idleTicks <= totalTicks, 'CPU_AVAILABILITY_SAMPLE_INVALID: idle CPU ticks are outside the elapsed total');
    return idleTicks / totalTicks;
}
function readCpuStat() {
    const aggregate = (0, node_fs_1.readFileSync)('/proc/stat', 'utf8').split('\n')[0] ?? '';
    strict_1.default.ok(aggregate?.startsWith('cpu '), 'CPU_AVAILABILITY_SAMPLE_INVALID: /proc/stat has no aggregate CPU row');
    const ticks = aggregate
        .trim()
        .split(/\s+/u)
        .slice(1, 9)
        .map((value) => Number(value));
    strict_1.default.equal(ticks.length, 8, 'CPU_AVAILABILITY_SAMPLE_INVALID: aggregate CPU row is incomplete');
    strict_1.default.ok(ticks.every((value) => Number.isSafeInteger(value) && value >= 0), 'CPU_AVAILABILITY_SAMPLE_INVALID: aggregate CPU ticks are malformed');
    return {
        idleTicks: ticks[3],
        totalTicks: ticks.reduce((total, value) => total + value, 0),
    };
}
