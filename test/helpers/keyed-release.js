"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.keyedRelease = keyedRelease;
/**
 * FIND-AND-NOTICE-1: a next version of the shipped application, compiled as the
 * changes of a company are today, with the stored search key of each type. The
 * other fixtures compile for older readers, which know no key.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
function keyedRelease(authored) {
    const { application, applications, bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(normalized));
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)((0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), normalized.package.packageId), new Set(normalized.permissions.map((one) => one.permissionId)));
    const compiled = (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(application.compiled),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, {
        ...acknowledgement,
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            ...(0, index_js_3.customPermissionBindings)(authored),
        ],
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v2',
        applications: [
            ...applications.map(index_js_3.serializeRelease),
            (0, index_js_3.serializeRelease)({ compiled, normalizedDefinitionBytes }),
        ],
        bootstrap: (0, index_js_3.serializeRelease)(bootstrap),
    };
}
