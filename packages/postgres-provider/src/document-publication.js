import { AsyncLocalStorage } from 'node:async_hooks';
import { DOCUMENT_ATTACH_CAPABILITY, documentAttachOperation, documentAttachPermission, documentGenerateOperation, documentPaperPermission, } from '../../canonical-model/src/documents.js';
import { DocumentRequestError, } from '../../runtime/src/document-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION, SEMANTIC_OPERATION_RESULT_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
/** The original request can publish only its scanned staging input. */
export class PostgresDocumentPublication {
    capabilityId = DOCUMENT_ATTACH_CAPABILITY;
    #staged = new AsyncLocalStorage();
    async publish(stage, operations, mediation) {
        return this.#staged.run(stage, async () => {
            const result = await operations.invoke(stage.view, {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: publicationOperation(stage),
                confirmationGrant: null,
                idempotencyKey: stage.uploadId,
                input: {
                    recordId: stage.record.recordId,
                    expectedRevision: stage.record.revision,
                    uploadId: stage.uploadId,
                },
            }, mediation.issueInvocation(stage.view, 'UI'));
            if (result.outcome !== 'succeeded' || !stage.receipt)
                throw new DocumentRequestError(409, 'The attachment could not be published.');
            return stage.receipt;
        });
    }
    resolveStagedOperation(view, operationId) {
        const stage = this.#staged.getStore();
        if (!stage ||
            stage.view !== view ||
            operationId !== publicationOperation(stage))
            return;
        return {
            operationId,
            permissionId: stage.generated && stage.byTick
                ? documentPaperPermission(stage.record.entityId)
                : documentAttachPermission(stage.record.entityId),
            lifecycle: 'active',
            tier: 'o1',
            confirmation: 'none',
            precondition: {
                kind: 'booleanPredicate',
                schemaVersion: 'v6',
                value: true,
            },
            readBackQueryId: stage.query.queryId,
            effect: {
                kind: 'registeredCapabilityEffect',
                schemaVersion: 'v6',
                capability: {
                    kind: 'capabilityReference',
                    targetId: this.capabilityId,
                    schemaVersion: 'v6',
                },
            },
            inputContract: {
                schemaVersion: 'northstar.module-input-contract/v1',
                closedArgumentKeys: ['recordId', 'expectedRevision', 'uploadId'],
                fields: [],
                relationInputs: [],
                writableFieldIds: [],
            },
        };
    }
    async prepareAuthorization(request) {
        const stage = this.#boundStage(request);
        const scope = stage.query.legalEntityScope;
        return {
            decisionInput: stage.companyId ? { legalEntityId: stage.companyId } : {},
            legalEntityReadScopeIds: stage.companyId ? [stage.companyId] : [],
            readBackArguments: {
                recordId: stage.record.recordId,
                ...(scope && stage.companyId
                    ? {
                        [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                            ? stage.companyId
                            : [stage.companyId],
                    }
                    : {}),
            },
        };
    }
    async execute(request) {
        const stage = this.#boundStage(request);
        if (stage.receipt ||
            request.idempotencyKey !== stage.uploadId ||
            request.policyVersion !== stage.view.entryPolicyVersion)
            throw new DocumentRequestError(409, 'This attachment request expired.');
        stage.receipt = await stage.commit();
        return {
            kind: 'semanticOperationResult',
            schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: stage.record,
            trust: null,
            unsupportedReason: null,
        };
    }
    #boundStage(request) {
        const stage = this.#staged.getStore();
        const input = request.input;
        if (!stage ||
            stage.view !== request.view ||
            request.definition.operationId !== publicationOperation(stage) ||
            request.readBackDefinition.queryId !== stage.query.queryId ||
            typeof input !== 'object' ||
            input === null ||
            Array.isArray(input) ||
            !('uploadId' in input) ||
            input.uploadId !== stage.uploadId ||
            !('recordId' in input) ||
            input.recordId !== stage.record.recordId ||
            !('expectedRevision' in input) ||
            input.expectedRevision !== stage.record.revision)
            throw new DocumentRequestError(404, 'This staged attachment is unavailable.');
        return stage;
    }
}
function publicationOperation(stage) {
    return stage.generated
        ? documentGenerateOperation(stage.record.entityId)
        : documentAttachOperation(stage.record.entityId);
}
