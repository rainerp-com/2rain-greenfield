"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.admitEmptyPlanRelease = admitEmptyPlanRelease;
exports.definitionWithoutAssertions = definitionWithoutAssertions;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
async function admitEmptyPlanRelease(pool, repository, context, command) {
    strict_1.default.equal((0, release_verification_service_js_1.releaseVerificationBinding)(command.compiledRelease).plan.scenarios.length, 0, 'this fixture helper is restricted to genuinely empty verification plans');
    const staged = await repository.stageTenantReleaseCandidate(context, {
        appPackageRevisionId: command.appPackageRevisionId,
        compiledRelease: command.compiledRelease,
        createdBy: command.createdBy,
        environmentId: command.environmentId,
        releaseId: command.releaseId,
        tenantId: command.tenantId,
    });
    strict_1.default.equal(staged.verificationEvidenceId, command.verificationEvidenceId);
    await new release_verification_service_js_1.PostgresReleaseVerificationService(pool).executeSemanticCandidateAndPersist(context, {
        compiledRelease: command.compiledRelease,
        evidenceId: staged.verificationEvidenceId,
        releaseId: command.releaseId,
    });
    return repository.registerTenantRelease(context, command);
}
function definitionWithoutAssertions(bytes, version) {
    const definition = JSON.parse(new TextDecoder().decode(bytes));
    definition.assertions = [];
    if (typeof definition.package !== 'object' || definition.package === null) {
        throw new TypeError('fixture package definition is missing');
    }
    definition.package.version = version;
    return new TextEncoder().encode((0, index_js_1.canonicalize)(definition));
}
