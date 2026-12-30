"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PUBLISH-RETRY-1 review round 2, the ports onto batch 248B (the staff
 * worker): the two misses the review named as silent.
 *
 * 1. The staff worker reports a verification integrity error as "not
 *    reproducible", except the leftover and cleanup refusals of this family:
 *    every code with a sentence keeps its own code and sentence (the set is
 *    built from the sentence map, so a code added there is never reported
 *    otherwise).
 * 2. Every admission call in the Customize service (the approval and its
 *    staged form, the staff worker's pass, the upgrade staging) puts the sentence first in a refusal
 *    of this family: each call's error path ends in
 *    `leadWithVerificationSentence`, never in a bare `throw error`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const verification_leftovers_js_1 = require("../../packages/postgres-provider/src/verification-leftovers.js");
(0, node_test_1.default)('every leftover and cleanup refusal keeps its own code at the staff worker, never "not reproducible"', () => {
    const codes = Object.keys(verification_leftovers_js_1.VERIFICATION_REFUSAL_SENTENCES);
    for (const code of [
        'VERIFICATION_PROBE_RECORDS_TOUCHED',
        'VERIFICATION_LEFTOVER_CLEANUP_FAILED',
        'VERIFICATION_CLEANUP_INCOMPLETE',
        'VERIFICATION_CLEANUP_CONNECTION_WAIT',
    ])
        strict_1.default.ok(codes.includes(code), `${code} has no sentence`);
    for (const code of codes) {
        strict_1.default.ok(customization_service_js_1.VERIFICATION_PROBE_LEFTOVER_CODES.has(code), `the staff worker's leftover codes leave out ${code}`);
        strict_1.default.equal((0, customization_service_js_1.staffReviewNotReproducible)(new release_verification_service_js_1.ReleaseVerificationIntegrityError(code, code)), false, `the staff worker reports ${code} as not reproducible`);
    }
    strict_1.default.equal((0, customization_service_js_1.staffReviewNotReproducible)(new release_verification_service_js_1.ReleaseVerificationIntegrityError('VERIFICATION_EVIDENCE_NOT_REPRODUCED', 'x')), true);
});
(0, node_test_1.default)('every admission call in the Customize service leads a refusal of this family with its sentence', () => {
    const source = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/customization-service.ts', 'utf8');
    const lines = source.split('\n');
    const calls = lines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => /\b(ensureReleaseAdmitted|admitReleaseVerifiedHere)\b/u.test(line) &&
        !/^\s*(import|\*|\/\/|ensureReleaseAdmitted,|admitReleaseVerifiedHere,)/u.test(line));
    strict_1.default.ok(calls.length >= 3, `expected the approval's, the staff worker's and the upgrade staging's admission calls: ${calls.length}`);
    for (const { index } of calls) {
        // The call's error path: the lines up to its first `throw` of the error.
        const after = lines.slice(index, index + 45);
        const thrown = after.findIndex((line) => /throw (leadWithVerificationSentence\(error\)|error);/u.test(line));
        strict_1.default.ok(thrown >= 0 &&
            /leadWithVerificationSentence\(error\)/u.test(after[thrown]), `the admission call at customization-service.ts:${String(index + 1)} rethrows a refusal without its sentence`);
    }
});
