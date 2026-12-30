"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * APP-SIZE-1, cure 4: 150 record types of a company's own in one application,
 * and the byte limit as high as the cap on compiled output (16,777,216, in
 * every release's digest) allows for what an owner can build.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const large_company_js_1 = require("../helpers/large-company.js");
/** The design made live by its last change, as the isolated worker compiles it. */
function live(chain) {
    const compile = (upTo, parent) => {
        const made = (0, index_js_3.compileCustomizationCandidate)({
            acknowledgement: combined_business_js_1.acknowledgement,
            base: combined_business_js_1.base,
            chain: chain.slice(0, upTo),
            parent,
            sandbox: {
                kind: 'processIsolatedCompile',
                heapLimitBytes: 2 * 1024 * 1024 * 1024,
                wallClockLimitMilliseconds: 120_000,
            },
        });
        strict_1.default.ok(made.status === 'compiled', `not compiled: ${'message' in made ? made.message : made.status}`);
        return made;
    };
    const made = compile(chain.length, chain.length > 1 ? compile(chain.length - 1, combined_business_js_1.tip) : combined_business_js_1.tip);
    return {
        design: made.normalizedDefinitionBytes,
        output: made.compiled.bundle.artifacts.reduce((sum, { canonicalBytes }) => sum + canonicalBytes.byteLength, 0),
    };
}
(0, node_test_1.default)('150 record types of its own, in the everyday mix, fit in one application', () => {
    const { changes } = (0, large_company_js_1.largeCompany)(150, large_company_js_1.EVERYDAY);
    const { design, output } = live(changes.map(({ patch }) => patch));
    const definition = (0, index_js_1.parseNormalizedApplicationPackageJson)(design);
    strict_1.default.equal(definition.entities.filter(({ entityId }) => entityId.includes(':entity.custom_')).length, 150);
    console.log(`app-size-limits: design=${String(design.byteLength)} output=${String(output)} actions=${String(definition.operations.length)} pages=${String(definition.surfaces.length)}`);
    // Beside the smaller app that ships: 6.6 MB, 1,044 actions, 519 pages.
    strict_1.default.ok(design.byteLength > 6_500_000, String(design.byteLength));
    strict_1.default.ok(definition.operations.length >= 1_000);
    strict_1.default.ok(definition.surfaces.length >= 510);
    strict_1.default.ok(output < index_js_2.DEFAULT_COMPILER_LIMITS.maximumOutputBytes);
});
(0, node_test_1.default)('the largest design an owner’s densest record types make compiles within the cap on output', () => {
    const maximum = index_js_1.STRUCTURAL_LIMITS_V0.maximumNormalizedBytes;
    strict_1.default.equal(maximum, 7_667_712);
    strict_1.default.equal(index_js_2.DEFAULT_COMPILER_LIMITS.maximumOutputBytes, 16_777_216);
    const { changes } = (0, large_company_js_1.largeCompany)(104, large_company_js_1.DENSE);
    const { design, output } = live(changes.map(({ patch }) => patch));
    console.log(`app-size-limits: design=${String(design.byteLength)} output=${String(output)}`);
    // One more of these types would not fit any more.
    strict_1.default.ok(design.byteLength > maximum - 70_000, String(design.byteLength));
    strict_1.default.ok(output <= index_js_2.DEFAULT_COMPILER_LIMITS.maximumOutputBytes);
});
