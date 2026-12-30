"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gatewayOperation = gatewayOperation;
exports.createRoleThroughGateway = createRoleThroughGateway;
// STORAGE-RETIRE-2 (review F3): a write through the real semantic operation
// gateway and the generic interpreter, on the live release the harness's
// scope points at. The database check may admit an option a refused change
// added; this is how a person's form, the API, imports, workflows and AI tools
// write, so it is where the application's own refusal is asserted.
const node_crypto_1 = require("node:crypto");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const allow = {
    async authorize() {
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'storage-retire-gateway/v1',
        };
    },
    async readCurrentVersion() {
        return { policyVersion: 'storage-retire-gateway/v1' };
    },
};
function humanActorIssuer() {
    return new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
        async resolve(context) {
            return {
                approvingHumanId: null,
                delegation: null,
                executionPrincipal: { kind: 'HUMAN', principalId: context.principalId },
                initiatingHumanId: context.principalId,
                subject: null,
            };
        },
    });
}
/** Invoke one operation of the fixture module as the harness's author. */
async function gatewayOperation(harness, localId, input) {
    const { tenantId, environmentId, principalId } = harness.context;
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        environmentId,
        principalId,
        tenantId,
    })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(harness.runtime), allow);
    const view = await entry.run({}, async (issued) => issued);
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(allow, new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(harness.runtime, humanActorIssuer()), mediation);
    const operationId = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.${localId}`;
    const confirmationRequired = view.projections.operation.payload.operations.some((candidate) => candidate.operationId === operationId &&
        candidate.confirmation === 'humanRequired');
    return gateway.invoke(view, {
        confirmationGrant: confirmationRequired
            ? mediation.issueConfirmationGrant(view, operationId, input)
            : null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(view, 'API'));
}
/** A parent record and a role on it with the given option, through the
 *  gateway. */
async function createRoleThroughGateway(harness, option) {
    const parentId = (0, node_crypto_1.randomUUID)();
    await gatewayOperation(harness, 'master_create', {
        recordId: parentId,
        relations: {},
        values: {
            [`${definitions_js_1.FIXTURE_IDS.namespace}:field.master_name`]: 'Gateway parent',
            [`${definitions_js_1.FIXTURE_IDS.namespace}:field.master_number`]: `R-${(0, node_crypto_1.randomUUID)()}`,
        },
    });
    return gatewayOperation(harness, 'master_role_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        relations: {
            [`${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_parent`]: parentId,
        },
        values: { [definitions_js_1.FIXTURE_IDS.fieldIds.childRole]: option },
    });
}
