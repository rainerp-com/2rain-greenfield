"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const helpers_js_1 = require("../compiler/helpers.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
(0, node_test_1.default)('a declaring release carries its plan and preserves pre-billing release bytes when absent', async () => {
    const authored = JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/g1/compiler/vertical-v1.authored.json', 'utf8')
        .replaceAll('"v3"', '"v6"')
        .replaceAll('northstar.normalization/v3', 'northstar.normalization/v6'));
    const input = {
        ...authored,
        billingPlans: [
            {
                schemaVersion: 'v6',
                id: 'capacity',
                version: '1',
                currency: 'USD',
                serviceUnit: 'seat',
                slots: [{ kind: 'money', id: 'fee', currency: 'USD', scale: 2 }],
                schedule: { kind: 'onServiceEnd' },
                components: [
                    {
                        id: 'end',
                        kind: 'fixed',
                        stage: 'afterCapBeforeTax',
                        taxClassification: 'untaxed',
                        base: 'enrollment',
                        amount: 'fee',
                        occurrence: { kind: 'oneOff', at: 'serviceEnd' },
                    },
                ],
            },
        ],
    };
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(input)));
    const family = index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest;
    const payload = (0, helpers_js_1.projectionPayload)(compiled, family);
    strict_1.default.equal(payload.billingPlans[0].id, 'capacity');
    const ref = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family);
    strict_1.default.equal(ref.requiredRuntimeCapability.minimumVersion, billing_js_1.BILLING_READER);
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, ref.requiredRuntimeCapability), null);
    const absent = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)));
    strict_1.default.ok(!Object.hasOwn((0, helpers_js_1.projectionPayload)(absent, family), 'billingPlans'));
    await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('f25df5af44df132045c67ba29eb9aebe1084dcc7', async (run) => {
        const previous = (await run(`
     import {readFileSync} from 'node:fs';
     import {compilerInput,normalizedBytes,mustCompile} from './test/compiler/helpers.ts';
     const input=JSON.parse(readFileSync(process.argv[2],'utf8'));
     const result=mustCompile(compilerInput(normalizedBytes(input)));
     console.log(JSON.stringify(result.releaseRoot));
   `, authored));
        // The archived server compiles at its own adopted profile (v2); the
        // byte claim is about the billing member, so compare at that profile
        // (compiler profile v4 was adopted later, by LIST-SEARCH-1).
        const absentAtV2 = (0, helpers_js_1.mustCompile)({
            ...(0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)),
            profile: {
                ...(0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)).profile,
                compilerSemanticProfileVersion: index_js_1.COMPILER_SEMANTIC_PROFILE_V2_VERSION,
            },
        });
        strict_1.default.equal(previous, absentAtV2.releaseRoot);
        await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
    });
    strict_1.default.throws(() => (0, helpers_js_1.normalizedBytes)({
        ...input,
        billingPlans: [{ ...input.billingPlans[0], currency: 'CAD' }],
    }), /CANON_SCHEMA_INVALID/);
    strict_1.default.ok((0, canonicalize_js_1.canonicalize)(payload).includes('oneOff'));
});
