"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COMBINED-BUSINESS-1: the rental, repair and distribution discovery
 * configurations composed into ONE application (test/helpers/combined-business.ts),
 * compiled incrementally, one publishable change at a time, by the real
 * compiler in process. The PostgreSQL shards publish and operate it
 * (test/postgres/combined-business-*.test.ts). This file also freezes the gap
 * list (test/helpers/combined-business-gaps.ts) and observes the gaps that
 * show at composition.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const combined_business_gaps_js_1 = require("../helpers/combined-business-gaps.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const count = (a, key) => a[key].length;
const composed = (0, combined_business_js_1.composeBusinesses)();
const batches = (0, combined_business_js_1.publishBatches)(composed.chain);
(0, node_test_1.default)('the three configurations compose into one application, with nothing refused', () => {
    strict_1.default.deepEqual(composed.refused, {});
    const kept = (business) => composed.kept.filter((k) => k.startsWith(`${business}:`)).length;
    strict_1.default.deepEqual([kept('rental'), kept('repair'), kept('distribution')], [37, 27, 24]);
    // Every step its own discovery test keeps is here, or adapted (ADAPTED).
    for (const [business, steps] of combined_business_js_1.BUSINESSES)
        for (const step of steps.filter(combined_business_js_1.keptAlone)) {
            const key = `${business}:${step.id.split(' ')[0]}`;
            strict_1.default.ok(composed.kept.includes(key) || combined_business_js_1.ADAPTED[key] === null, `${key} is missing from the combined application`);
        }
    strict_1.default.deepEqual(Object.keys(combined_business_js_1.ADAPTED), ['repair:H35', 'repair:H36']);
    strict_1.default.deepEqual(['entities', 'surfaces', 'operations'].map((k) => [
        count(combined_business_js_1.base, k),
        count(composed.authored, k),
    ]), [
        [40, 86],
        [123, 265],
        // SUPPLIER-RETURN-1 ships one more, Return to supplier (194, 481 before).
        // FIXED-ASSETS-WIRING-1 ships four fixed-asset Tasks in the base (190, 477 before).
        [195, 482],
    ]);
});
(0, node_test_1.default)("G01 closed: the repair business's own Invoice uses the rental business's Invoice through the reuse block", () => {
    // Alone, the repair business's Invoice is still refused as a duplicate.
    const [, repair] = combined_business_js_1.BUSINESSES[1];
    const h35 = repair.find((s) => s.id.startsWith('H35 '));
    const parsed = (0, index_js_1.parseCustomizationPatch)(h35.build(composed.authored, []));
    strict_1.default.equal(parsed.status, 'parsed');
    const applied = (0, index_js_1.applyCustomizationPatches)(combined_business_js_1.base, [...composed.chain, parsed.patch], undefined, true);
    strict_1.default.equal(applied.status, 'refused');
    strict_1.default.equal(applied.code, 'CUSTOMIZE_RECORD_TYPE_EXISTS');
    // With the owner's choice, every same part maps and only the Job link is
    // added; every incoming part (the receivable rules too) is listed.
    const [report, ...more] = composed.reused['repair:H35'];
    strict_1.default.equal(more.length, 0);
    strict_1.default.equal(report.entity, 'northstar.app:entity.custom_invoice');
    strict_1.default.deepEqual(report.parts.filter((p) => p.outcome !== 'same').map((p) => p.name), ['Job']);
    strict_1.default.deepEqual(report.parts.filter((p) => p.part === 'rule').map((p) => p.name), ['declareLifecycle', 'declareOpenItem', 'declareOpenItemPosting']);
    // The recorded change is the one added member plus its stored report
    // (owner ruling 3); the members the shards publish are unchanged.
    const index = composed.kept.indexOf('repair:H35');
    strict_1.default.deepEqual(composed.chain[index], {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addLink',
                entity: 'northstar.app:entity.custom_invoice',
                label: 'Job',
                target: 'northstar.app:entity.custom_job',
                required: false,
            },
        ],
        reuseReport: composed.reused['repair:H35'],
    });
});
(0, node_test_1.default)('G02: the combined business publishes as fifteen reviewed changes of at most sixteen members', () => {
    const sizes = batches.map((b) => b.kind === 'changeSet' ? b.patches.length : 1);
    strict_1.default.equal(batches.length, 15);
    strict_1.default.ok(sizes.every((n) => n <= 16));
    strict_1.default.equal(sizes.reduce((a, b) => a + b, 0), composed.chain.reduce((a, c) => a + (c.kind === 'changeSet' ? c.patches.length : 1), 0));
});
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu;
/** JSON with each distinct UUID numbered by its first appearance. */
function numberedUuids(value) {
    const seen = new Map();
    return JSON.stringify(value).replaceAll(UUID, (id) => {
        if (!seen.has(id))
            seen.set(id, seen.size);
        return `uuid#${String(seen.get(id))}`;
    });
}
(0, node_test_1.default)('the PostgreSQL shards compose the same changes through the chain applier', () => {
    // fix-245: the shards (combinedBatches) continue each step's check from
    // the previous one; this file replays every step from the base. The
    // drafters mint random identifiers, so UUIDs are numbered before comparing.
    const applier = (0, index_js_1.createChainApplier)();
    const continued = (0, combined_business_js_1.composeBusinesses)(applier);
    strict_1.default.ok(applier.work.fullReplays < continued.kept.length);
    strict_1.default.deepEqual(continued.kept, composed.kept);
    strict_1.default.deepEqual(continued.refused, composed.refused);
    strict_1.default.equal(numberedUuids((0, combined_business_js_1.publishBatches)(continued.chain)), numberedUuids(batches));
});
(0, node_test_1.default)('the combined application compiles after every publishable change (in process)', () => {
    for (let n = 1; n <= batches.length; n++) {
        const result = (0, combined_business_js_1.compileChain)(batches.slice(0, n));
        strict_1.default.equal(result.status, 'compiled', `after change ${String(n)}: ${JSON.stringify(result).slice(0, 600)}`);
    }
});
(0, node_test_1.default)('the gap list is frozen: one plain line each, observed by a named test', () => {
    strict_1.default.deepEqual(combined_business_gaps_js_1.COMBINED_BUSINESS_GAPS.map((g) => g.id), [
        'G02-publish-time',
        'G03-employee-role',
        'G04-stock-books',
        'G05-sale-invoice-books',
        'G06-books-setup',
        'G07-part-cost',
        'G08-labour-rate',
        'G09-job-stock',
        'G10-rental-charges',
        'G11-rental-approval',
        'G12-rental-not-stock',
    ]);
    for (const gap of combined_business_gaps_js_1.COMBINED_BUSINESS_GAPS) {
        strict_1.default.ok(gap.line.length > 40 && !gap.line.includes('\n'), gap.id);
        strict_1.default.match(gap.seenIn, /^(unit|postgres)\/combined-business-[a-z]+(-[a-z]+)*\.test\.ts$/u);
        strict_1.default.ok((0, node_fs_1.existsSync)(`test/${gap.seenIn}`), `${gap.id}: ${gap.seenIn}`);
    }
});
