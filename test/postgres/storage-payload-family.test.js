"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-149 (estimate 1 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
(0, node_test_1.default)('the runtime admits the compiler-owned storage payload family and rejects unknown versions', () => {
    strict_1.default.deepEqual(index_js_1.SUPPORTED_STORAGE_TARGET_PAYLOAD_VERSIONS, [
        index_js_1.STORAGE_TARGET_PAYLOAD_VERSION,
        protocol_js_1.STORAGE_TARGET_PAYLOAD_V2_VERSION,
        protocol_js_1.STORAGE_TARGET_PAYLOAD_V3_VERSION,
    ]);
    for (const version of index_js_1.SUPPORTED_STORAGE_TARGET_PAYLOAD_VERSIONS) {
        strict_1.default.doesNotThrow(() => (0, module_runtime_interpreter_js_1.assertSupportedStorageTargetArtifactVersions)({
            projectionPayloadSchemaVersion: version,
            referencePayloadSchemaVersion: version,
            targetSchemaVersion: version,
        }));
    }
    strict_1.default.throws(() => (0, module_runtime_interpreter_js_1.assertSupportedStorageTargetArtifactVersions)({
        projectionPayloadSchemaVersion: 'northstar.storage-target-payload/v999',
        referencePayloadSchemaVersion: 'northstar.storage-target-payload/v999',
        targetSchemaVersion: 'northstar.storage-target-payload/v999',
    }), (error) => assertModuleRuntimeError(error, 'MODULE_STORAGE_PROJECTION_MISSING'));
    strict_1.default.throws(() => (0, module_runtime_interpreter_js_1.assertSupportedStorageTargetArtifactVersions)({
        projectionPayloadSchemaVersion: protocol_js_1.STORAGE_TARGET_PAYLOAD_V2_VERSION,
        referencePayloadSchemaVersion: index_js_1.STORAGE_TARGET_PAYLOAD_VERSION,
        targetSchemaVersion: index_js_1.STORAGE_TARGET_PAYLOAD_VERSION,
    }), (error) => assertModuleRuntimeError(error, 'MODULE_STORAGE_PROJECTION_MALFORMED'));
    strict_1.default.throws(() => (0, module_runtime_interpreter_js_1.assertSupportedStorageTargetArtifactVersions)({
        projectionPayloadSchemaVersion: index_js_1.STORAGE_TARGET_PAYLOAD_VERSION,
        referencePayloadSchemaVersion: index_js_1.STORAGE_TARGET_PAYLOAD_VERSION,
        targetSchemaVersion: protocol_js_1.STORAGE_TARGET_PAYLOAD_V2_VERSION,
    }), (error) => assertModuleRuntimeError(error, 'MODULE_STORAGE_TARGET_MALFORMED'));
});
function assertModuleRuntimeError(error, code) {
    strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
    strict_1.default.equal(error.code, code);
    return true;
}
