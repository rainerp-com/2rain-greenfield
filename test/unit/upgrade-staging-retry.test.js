"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const index_js_1 = require("../../packages/customization/src/index.js");
// STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M1): a staging refused before
// it prepared anything is tried again by itself, 30 s after the first refusal
// and twice as long after each next one, never more than 30 minutes apart;
// one that prepared storage waits 30 minutes.
(0, node_test_1.default)('a refused upgrade staging is retried with a growing wait of at most 30 minutes', () => {
    strict_1.default.deepEqual([1, 2, 3, 4, 5, 6, 7, 20].map((tries) => (0, customization_service_js_1.upgradeStagingRetryDelay)(tries, false)), [30_000, 60_000, 120_000, 240_000, 480_000, 960_000, 1_800_000, 1_800_000]);
    strict_1.default.equal((0, customization_service_js_1.upgradeStagingRetryDelay)(1, true), 1_800_000);
    strict_1.default.equal((0, customization_service_js_1.upgradeStagingRetryDelay)(9, true), 1_800_000);
});
// M2: older or newer is the platform package version, segment by segment.
(0, node_test_1.default)('platform package versions compare numerically by segment', () => {
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.0.0', '1.0.1'), -1);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.10.0', '1.9.9'), 1);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('2.0', '2.0.0'), 0);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.0.0', '1.0.0'), 0);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('0.9.12', '1.0.0'), -1);
    // STAFF-APPROVAL-MERGE-1 review L3: a pre-release is older than its
    // release; build metadata does not order.
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.0.0-rc1', '1.0.0'), -1);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.0.0', '1.0.0-rc1'), 1);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.0.0-rc1', '1.0.0-rc2'), -1);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.0.0+build7', '1.0.0'), 0);
    strict_1.default.equal((0, customization_service_js_1.comparePackageVersions)('1.0.1-rc1', '1.0.0'), 1);
});
// BATCH-248A (STAFF-APPROVAL-MERGE-1 r2, BATCH-247A port 4): a change set's
// stored sharing report is bound into the reviewed text by one helper, which
// the approval, the review page and the staff worker all call.
(0, node_test_1.default)('a stored sharing report is part of the reviewed text; a change without one is left as it is', () => {
    const binding = { renderedText: 'Diff', renderedDigest: 'digest' };
    const report = [
        { incoming: 'Invoice', label: 'Invoice', kind: 'reuse', parts: [] },
    ];
    const sharing = {
        kind: 'changeSet',
        patches: [],
        reuseReport: report,
    };
    const bound = (0, customization_service_js_1.withStoredSharingReport)(binding, sharing);
    strict_1.default.equal(bound.renderedText, 'Diff\n\n' + (0, index_js_1.reuseReportText)(report));
    strict_1.default.notEqual(bound.renderedDigest, 'digest');
    const plain = {
        kind: 'changeSet',
        patches: [],
    };
    strict_1.default.equal((0, customization_service_js_1.withStoredSharingReport)(binding, plain), binding);
    strict_1.default.equal((0, customization_service_js_1.withStoredSharingReport)(binding, undefined), binding);
});
// BATCH-248A (PUBLISH-RETRY-1 port 4, on PUBLISH-SPEED-3-CLEANUP's codes): a
// leftover probe record is not "not reproducible"; evidence that does not
// reproduce, and any other verification integrity error, still is.
(0, node_test_1.default)('leftover probe records keep their own refusal; other verification integrity errors are not reproducible', () => {
    const integrity = (code) => new release_verification_service_js_1.ReleaseVerificationIntegrityError(code, code);
    strict_1.default.equal((0, customization_service_js_1.staffReviewNotReproducible)(integrity('VERIFICATION_EVIDENCE_NOT_REPRODUCED')), true);
    strict_1.default.equal((0, customization_service_js_1.staffReviewNotReproducible)(integrity('VERIFICATION_OPERATION_FAILED')), true);
    for (const code of [
        'VERIFICATION_PROBE_RECORDS_LEFT_LIVE',
        'VERIFICATION_PROBE_RECORD_UNREADABLE',
    ])
        strict_1.default.equal((0, customization_service_js_1.staffReviewNotReproducible)(integrity(code)), false, 'a leftover probe record was reported as not reproducible: ' + code);
    strict_1.default.equal((0, customization_service_js_1.staffReviewNotReproducible)(new Error('other')), false);
});
