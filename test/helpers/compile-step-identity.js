"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stepDigest = stepDigest;
exports.compileOnReferencePath = compileOnReferencePath;
exports.assertSameAsReferencePath = assertSameAsReferencePath;
exports.assertEveryStepSameAsReferencePath = assertEveryStepSameAsReferencePath;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_child_process_1 = require("node:child_process");
const index_js_1 = require("../../packages/customization/src/index.js");
/**
 * COMPILE-PERF-2: the identity of one compiled Customize step -- its release,
 * its diff and its rendering, exactly as the isolated worker answered them.
 */
function stepDigest(step) {
    return (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(step)).digest('hex');
}
/**
 * The same request on the reference path: the composition before
 * COMPILE-PERF-1 and COMPILE-PERF-2 (no native or lazy canonical copy, no
 * normalize or canonical-text cache, no continued chain replay), switched on
 * in the isolated worker's own environment only.
 */
function compileOnReferencePath(request) {
    return (0, index_js_1.compileInSandbox)(request, {
        launch: (path, execArgv, environment) => (0, node_child_process_1.fork)(path, [], {
            env: { ...environment, NORTH_STAR_COMPILE_REFERENCE_PATH: '1' },
            execArgv: [...execArgv],
            serialization: 'advanced',
            stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        }),
    });
}
/**
 * Compiles the request's steps in the isolated worker on the fast path and on
 * the reference path and requires the same digest for every step.
 */
async function assertSameAsReferencePath(request) {
    const fast = await (0, index_js_1.compileInSandbox)(request);
    const reference = await compileOnReferencePath(request);
    const digests = (response) => {
        strict_1.default.equal(response.status, 'compiled', response.status === 'compiled'
            ? ''
            : JSON.stringify(response).slice(0, 2000));
        return response.status === 'compiled' ? response.steps.map(stepDigest) : [];
    };
    const left = digests(fast);
    strict_1.default.ok(left.length > 0);
    strict_1.default.deepEqual(left, digests(reference));
}
/**
 * COMPILE-PERF-3: EVERY step of a whole chain, fast path against reference
 * path. The fast side is one cold request for the whole chain (each prefix
 * continuing the previous one in the same worker), or the steps a test
 * already holds from exactly that request. The reference side compiles the
 * same chain in requests of `chunk` steps, each continuing from the
 * reference path's OWN previous release, so no reference request comes near
 * the worker's wall clock and no fast-path output feeds the reference path.
 * Returns the fast steps.
 */
async function assertEveryStepSameAsReferencePath(request, fastSteps, chunk = 10) {
    strict_1.default.equal(request.startAt ?? 0, 0);
    let fast = fastSteps;
    if (!fast) {
        const response = await (0, index_js_1.compileInSandbox)(request);
        strict_1.default.equal(response.status, 'compiled', response.status === 'compiled'
            ? ''
            : JSON.stringify(response).slice(0, 2000));
        fast = response.status === 'compiled' ? response.steps : [];
    }
    strict_1.default.equal(fast.length, request.chain.length);
    const reference = [];
    for (let start = 0; start < request.chain.length; start += chunk) {
        const answer = await compileOnReferencePath({
            ...request,
            chain: request.chain.slice(0, start + chunk),
            startAt: start,
            tip: start === 0 ? request.tip : reference[start - 1].release,
        });
        strict_1.default.equal(answer.status, 'compiled', answer.status === 'compiled' ? '' : JSON.stringify(answer).slice(0, 2000));
        if (answer.status === 'compiled')
            reference.push(...answer.steps);
    }
    strict_1.default.equal(reference.length, fast.length);
    fast.forEach((step, index) => strict_1.default.equal(stepDigest(step), stepDigest(reference[index]), `step ${String(index + 1)} of ${String(fast.length)}`));
    return fast;
}
