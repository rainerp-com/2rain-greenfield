/**
 * MARK-SENT-1: who sent an issued document, how, to whom and when.
 *
 * - The writer: a person-confirmed capability under the document's own Issue
 *   permission. The gateway decides for the record's STORED company; the
 *   confirmation is spent once in SQL; `open_item_send_apply` (0243) locks the
 *   document, asks the permission again in its company and writes what was
 *   confirmed. The document itself is not changed.
 * - The reader: what was recorded for documents the page already read.
 */
import { randomUUID } from 'node:crypto';
import { PROJECTION_FAMILY_IDS, } from '@north-star/compiler';
import { DOCUMENT_SEND_CAPABILITY, DocumentNotSentArguments, DocumentSentArguments, isDocumentSendWay, } from '../../canonical-model/src/document-send.js';
import { OPEN_ITEM_EVENT_SCHEMA_VERSION } from '../../canonical-model/src/open-item.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { documentSendOf, mayReadAddress, mayReadAddressee, } from '../../runtime/src/document-send-operations.js';
import { documentEmailOf } from '../../runtime/src/document-email-operations.js';
import { readableRecordTypes } from '../../runtime/src/press-notes.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_RESULT_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf, isCurrentPolicyVersion, } from './current-policy.js';
import { auditFieldId, withModuleRuntimeRole, } from './module-runtime-interpreter.js';
import { OpenItemStorage } from './open-item-capability-executor.js';
import { withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const INVALID = 'openItem.sendInput';
const object = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
function refused(reason = INVALID) {
    throw Object.assign(new Error(reason), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    });
}
class DocumentPressExecutor {
    context;
    press;
    capabilityId;
    #prepared = new WeakMap();
    #storage;
    constructor(context, storage, press) {
        this.context = context;
        this.press = press;
        this.capabilityId = press.capabilityId;
        this.#storage = new OpenItemStorage(storage);
    }
    async prepareAuthorization(request) {
        const entityId = this.press.entityOf(request.definition);
        const { input } = request;
        const scope = request.readBackDefinition.legalEntityScope;
        if (!entityId ||
            request.readBackDefinition.queryType !== 'get' ||
            !object(input) ||
            Object.keys(input).some((key) => !['recordId', 'expectedRevision', 'arguments'].includes(key)) ||
            typeof input.recordId !== 'string' ||
            !UUID.test(input.recordId) ||
            !Number.isSafeInteger(input.expectedRevision) ||
            Number(input.expectedRevision) < 1 ||
            !this.press.accepts(request.definition, input.arguments))
            return refused();
        const recordId = input.recordId;
        // The company is the document's stored one, never an input: a person of
        // one company naming another's document is decided for the document's.
        const { locate } = this.press;
        const elsewhere = locate?.applies(request.definition) ?? false;
        if (!elsewhere &&
            (request.readBackDefinition.sourceEntityId !== entityId ||
                scope?.cardinality !== 'exactlyOne'))
            return refused();
        const found = await withTrustedRequestTransaction(this.context.pool, request.context, async (client) => {
            if (elsewhere)
                return locate.read(client, recordId);
            const entity = this.#storage.entity(entityId);
            const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT ${this.#storage.company(entity)}::text AS company FROM ${this.#storage.table(entity)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`, [request.context.tenantId, request.context.environmentId, recordId]));
            return rows[0] && { company: rows[0].company, readBackId: recordId };
        });
        if (!found)
            return refused('openItem.recordMissing');
        const { company } = found;
        await this.press.admit?.(this.context, request.view, request.definition, company);
        const authorization = Object.freeze({
            decisionInput: Object.freeze({ legalEntityId: company }),
            legalEntityReadScopeIds: Object.freeze([company]),
            readBackArguments: Object.freeze({
                ...(scope && {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? company : [company],
                }),
                recordId: found.readBackId,
            }),
        });
        this.#prepared.set(authorization, {
            request,
            entityId,
            company,
            recordId,
        });
        return authorization;
    }
    async execute(request) {
        const prepared = this.#prepared.get(request.authorization);
        this.#prepared.delete(request.authorization);
        const { context, definition, view } = request;
        if (!prepared ||
            prepared.request.context !== context ||
            prepared.request.definition !== definition ||
            prepared.request.input !== request.input ||
            prepared.request.inputDigest !== request.inputDigest ||
            prepared.request.readBackDefinition !== request.readBackDefinition ||
            prepared.request.view !== view)
            return refused();
        const { company, recordId } = prepared;
        const grant = this.context.verifyConfirmation?.(view, definition, request.input, request.confirmationGrant ?? null);
        const actor = await this.context.actorIssuer.issue(context);
        const human = actor.actor.approvingHumanId ??
            (actor.actor.executionPrincipal.kind === 'HUMAN'
                ? actor.actor.executionPrincipal.principalId
                : null);
        if (!this.context.approvalPool || !grant || !human)
            return refused('openItem.approvalRequired');
        const confirmed = [
            view.release.releaseId,
            view.pointer.fence,
            definition.operationId,
            request.idempotencyKey,
            JSON.stringify(this.press.confirmed(request.input)),
            request.channel,
        ];
        await this.context.approvalPool.query('SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [
            grant,
            this.capabilityId,
            context.tenantId,
            context.environmentId,
            context.principalId,
            human,
            ...confirmed,
        ]);
        const { stands } = this.press;
        const { target } = this.#storage;
        const opens = stands &&
            (await readableRecordTypes(view, this.context.queryGateway, company, stands.reads(view, target)));
        const trust = await new PostgresTrustService(this.context.pool).executeIdempotentAcceptedMutation(context, actor, {
            actionId: definition.operationId,
            idempotencyKey: request.idempotencyKey,
            inputDigest: request.inputDigest,
            releaseContentHash: view.release.contentHash,
            releaseId: view.release.releaseId,
            pointerId: view.pointer.pointerId,
            fence: view.pointer.fence,
        }, async (client) => {
            const invocationId = (await client.query('SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7,$8) AS invocation', [grant, this.capabilityId, ...confirmed])).rows[0].invocation;
            // The policy the gateway decided under still holds, held to commit.
            if (!isCurrentPolicyVersion(request.policyVersion))
                return refused('openItem.policyUnverifiable');
            const epoch = await client.query('SELECT platform.lock_current_policy_epoch($1,$2) AS version', [context.tenantId, context.environmentId]);
            if (currentPolicyVersionOf(epoch.rows[0]?.version) !==
                request.policyVersion)
                return refused('openItem.policyChanged');
            const sentence = stands &&
                (await withModuleRuntimeRole(client, () => stands.refusal({ client, storage: target, view, company }, { entityId: prepared.entityId, recordId }, (queryId) => Promise.resolve(opens.has(queryId)))));
            if (sentence)
                throw Object.assign(new Error('openItem.notOpen'), {
                    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
                    sentence,
                });
            const written = await this.press
                .write(client, grant, recordId, request.input)
                .catch((error) => {
                const reason = error instanceof Error &&
                    /^openItem\.[A-Za-z]+$/u.exec(error.message)?.[0];
                if (reason)
                    return refused(reason);
                throw error;
            });
            const { facts } = written;
            const metadata = Object.fromEntries(Object.entries({
                legalEntityId: company,
                operationId: definition.operationId,
                ...written.metadata,
                ...facts,
            }).map(([key, value]) => [
                key,
                { classification: 'INTERNAL', value },
            ]));
            return {
                mutationResult: { recordId, revision: written.revision },
                command: {
                    actionId: definition.operationId,
                    causationId: null,
                    channel: request.channel,
                    correlationId: randomUUID(),
                    invocationId,
                    metadata,
                    releaseContentHash: view.release.contentHash,
                    releaseId: view.release.releaseId,
                    policy: {
                        decision: 'ALLOW',
                        evaluatorVersion: request.policyEvaluatorVersion,
                        policyVersion: request.policyVersion,
                        relevantInputs: metadata,
                        schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
                    },
                    change: {
                        changeDocumentId: randomUUID(),
                        recordId,
                        recordType: prepared.entityId,
                        revision: written.revision,
                        changes: Object.entries(facts).map(([key, value]) => ({
                            classification: 'INTERNAL',
                            fieldId: auditFieldId(`northstar.openitem:field.send_${key.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}`),
                            oldState: { state: 'ABSENT' },
                            newState: { state: 'VALUE', value },
                        })),
                    },
                    event: {
                        eventId: randomUUID(),
                        eventSchemaVersion: OPEN_ITEM_EVENT_SCHEMA_VERSION,
                        eventType: definition.operationId.replace(':operation.', ':event.'),
                        payload: metadata,
                    },
                    outbox: {
                        outboxId: randomUUID(),
                        deduplicationKey: `${definition.operationId}:${context.principalId}:${request.idempotencyKey}`,
                    },
                },
            };
        });
        let readBack = null;
        try {
            const read = await this.context.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: request.readBackDefinition.queryId,
                arguments: request.authorization.readBackArguments,
            });
            readBack = read.records.find((row) => row.recordId === recordId) ?? null;
        }
        catch (error) {
            if (!(error instanceof SemanticQueryPolicyDeniedError))
                throw error;
        }
        return {
            kind: 'semanticOperationResult',
            schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
            operationId: definition.operationId,
            outcome: 'succeeded',
            readBack,
            trust: {
                changeDocumentId: trust.changeDocumentId,
                domainEventId: trust.domainEventId,
                invocationId: trust.invocationId,
                outboxId: trust.outboxId,
            },
            unsupportedReason: null,
        };
    }
}
export const documentPressFactory = (press) => Object.freeze({
    capabilityId: press.capabilityId,
    singleUseConfirmation: true,
    verificationRefusal: {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        reason: INVALID,
    },
    create(context) {
        return new DocumentPressExecutor(context, context.projection(PROJECTION_FAMILY_IDS.storageTarget)
            .payload, press);
    },
});
export const DOCUMENT_SEND_FACTORY = documentPressFactory({
    capabilityId: DOCUMENT_SEND_CAPABILITY,
    entityOf: (definition) => definition.documentSend?.entityId,
    accepts: (definition, said) => (definition.documentSend?.action === 'sent'
        ? DocumentSentArguments
        : DocumentNotSentArguments).safeParse(said).success,
    confirmed: (input) => input,
    async write(client, grant, recordId) {
        const { rows } = await client.query('SELECT platform.open_item_send_apply($1,$2) AS result', [grant, recordId]);
        const written = rows[0].result;
        return {
            revision: written.revision,
            metadata: { sendNo: String(written.sendNo) },
            facts: Object.fromEntries(['sentOn', 'way', 'sentTo', 'reason'].flatMap((key) => written[key] === undefined ? [] : [[key, written[key]]])),
        };
    },
});
export function documentSendReader(pool, queries) {
    return async (view, entityId, companies, recordIds) => {
        const operations = parsePinnedOperationCatalog(view.projections.operation.payload);
        const send = documentSendOf(operations, entityId)?.documentSend;
        const shown = !!send && (await mayReadAddressee(view, queries, send, companies));
        // ROLE-SEND-1: one that went by email names the customer's address.
        const email = documentEmailOf(operations, entityId)?.documentEmail;
        const address = shown &&
            (!email || (await mayReadAddress(view, queries, email, companies)));
        return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
            const found = new Map();
            if (!recordIds.length)
                return found;
            const { rows } = await client.query('SELECT * FROM platform.open_item_sends_of($1,$2::uuid[],$3::uuid[])', [entityId, companies, recordIds]);
            for (const row of rows) {
                const sends = found.get(row.record_id)?.sends ?? [];
                found.set(row.record_id, { sends, carriedIn: row.carried_in });
                if (row.send_no === null)
                    continue;
                if (!isDocumentSendWay(row.way))
                    throw new Error('a recorded send has an unknown way');
                sends.push({
                    sendNo: row.send_no,
                    sentOn: row.sent_on,
                    way: row.way,
                    sentTo: shown && (row.way !== 'email' || address) ? row.sent_to : null,
                    recordedBy: row.recorded_by,
                    recordedOn: row.recorded_on,
                    withdrawn: row.withdrawn_reason === null
                        ? null
                        : {
                            reason: row.withdrawn_reason,
                            recordedBy: row.withdrawn_by,
                            recordedOn: row.withdrawn_on,
                        },
                });
            }
            return found;
        });
    };
}
