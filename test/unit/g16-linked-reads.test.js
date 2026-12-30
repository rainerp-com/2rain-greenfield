"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const formula_validation_path_js_1 = require("../../packages/canonical-model/src/formula-validation-path.js");
const NS = 'northstar.app';
const job = `${NS}:entity.custom_job`;
const account = `${NS}:entity.custom_account`;
const limit = `${NS}:field.custom_account_credit_limit`;
const relationId = `${NS}:relation.custom_job_account`;
const ref = (targetId) => ({ targetId });
const scope = {
    cardinality: 'exactlyOne',
    kind: 'queryLegalEntityScope',
    operand: { parameterId: `${NS}:parameter.custom_account_get_scope` },
};
function revision(options) {
    return {
        entities: [
            { entityId: job, lifecycle: 'active', companyOwnership: options.source },
            {
                entityId: account,
                lifecycle: 'active',
                companyOwnership: options.target,
            },
        ],
        relations: [
            {
                relationId,
                lifecycle: 'active',
                cardinality: 'manyToOne',
                sourceEntity: ref(job),
                targetEntity: ref(account),
            },
        ],
        fields: [
            {
                fieldId: limit,
                lifecycle: 'active',
                entity: ref(account),
                classification: 'internal',
            },
        ],
        queries: [
            {
                queryId: `${NS}:query.custom_account_get`,
                lifecycle: 'active',
                tier: 'q0',
                queryType: 'get',
                filter: { kind: 'booleanPredicate', value: true },
                ...(options.scoped ? { legalEntityScope: scope } : {}),
                sourceEntity: ref(account),
                selections: [{ field: ref(limit) }],
            },
        ],
    };
}
const operand = {
    schemaVersion: 'v6',
    kind: 'path',
    relationIds: [relationId],
    fieldId: limit,
};
(0, node_test_1.default)('G16: a company-owned link target is read through its company-scoped get', () => {
    const owned = revision({
        source: 'entityOwned',
        target: 'entityOwned',
        scoped: true,
    });
    strict_1.default.equal((0, formula_validation_path_js_1.resolveValidationPath)(operand, job, owned)?.reader.queryId, `${NS}:query.custom_account_get`);
});
(0, node_test_1.default)('G16: a company-owned target is refused from a shared source or without a scoped get', () => {
    for (const shape of [
        { source: 'tenantShared', target: 'entityOwned', scoped: true },
        { source: undefined, target: 'entityOwned', scoped: true },
        { source: 'entityOwned', target: 'entityOwned', scoped: false },
        { source: 'entityOwned', target: 'tenantShared', scoped: true },
    ])
        strict_1.default.equal((0, formula_validation_path_js_1.resolveValidationPath)(operand, job, revision(shape)), null, JSON.stringify(shape));
});
(0, node_test_1.default)('G16: a shared target keeps its unscoped reader', () => {
    const shared = revision({ source: 'entityOwned', scoped: false });
    strict_1.default.ok((0, formula_validation_path_js_1.resolveValidationPath)(operand, job, shared));
});
