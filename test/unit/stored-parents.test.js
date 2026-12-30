"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITTEN-AT-APPLY-1: old words of ours never stop a platform upgrade. Where
 * the old design made with today's code no longer fits a later change, that
 * change is given the design it was drafted on, and only that one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const stored_design_js_1 = require("../../packages/customization/src/stored-design.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const stock_dimensions_fixture_js_1 = require("../helpers/stock-dimensions-fixture.js");
const origins = ['first', 'second', 'third'].map((patchId) => ({
    patchId,
    differentBase: true,
}));
const stoppedAt = (patchIndex) => ({
    status: 'rejected',
    replayDiagnostics: {
        findings: [
            {
                code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                subject: 'declareLineStock',
                expected: null,
                observed: null,
                patchIndex,
            },
        ],
        blocked: [],
    },
});
(0, node_test_1.default)('a change that needs our older words is given the design it was drafted on', async () => {
    const asked = [];
    const result = await (0, index_js_2.replayOnStoredParents)(origins, async (given) => {
        asked.push(given.map(({ parent }) => parent !== undefined));
        const missing = given.findIndex(({ parent }, index) => index > 0 && !parent);
        return missing < 0 ? { status: 'compiled' } : stoppedAt(missing);
    }, async (index) => ({ draftedOn: index }));
    strict_1.default.deepEqual(result, { status: 'compiled' });
    strict_1.default.deepEqual(asked, [
        [false, false, false],
        [false, true, false],
        [false, true, true],
    ]);
    strict_1.default.equal(origins[1].parent, undefined, 'the caller’s list was changed');
});
(0, node_test_1.default)('one that does not fit the design it was drafted on either is reported, once', async () => {
    let times = 0;
    const result = await (0, index_js_2.replayOnStoredParents)(origins, async () => {
        times += 1;
        return stoppedAt(2);
    }, async () => ({}));
    strict_1.default.deepEqual(result, stoppedAt(2));
    strict_1.default.equal(times, 2);
});
(0, node_test_1.default)('the next change reads of a live design what it read of the applied one: also what goes without saying', () => {
    const first = (0, line_stock_fixture_js_1.applyChain)([(0, stock_dimensions_fixture_js_1.sellingUnitHost)()]);
    strict_1.default.ok(first.status === 'applied');
    const stored = (0, index_js_1.normalizeApplicationPackage)(structuredClone(first.authored));
    const bytes = (0, index_js_1.canonicalize)(stored);
    const live = (0, stored_design_js_1.authoredOfStored)(new TextEncoder().encode(bytes));
    strict_1.default.equal((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(structuredClone(live))), bytes, 'the live design is not the stored one any more');
    // It looks for fields of the lines that are said to be optional.
    const next = (0, index_js_2.parseCustomizationPatch)((0, stock_dimensions_fixture_js_1.sellingUnitMember)());
    strict_1.default.ok(next.status === 'parsed', JSON.stringify(next));
    const [onApplied, onLive] = [first.authored, live].map((design) => (0, index_js_2.applyCustomizationPatches)(design, [next.patch]));
    strict_1.default.equal(onApplied.status, 'applied', JSON.stringify(onApplied));
    strict_1.default.equal(onLive.status, 'applied', JSON.stringify(onLive));
});
