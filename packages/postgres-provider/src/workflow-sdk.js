import { LEGACY_WORKFLOW_SDK_VERSION, WORKFLOW_SDK_VERSION, RemovedWorkflowAction, } from './workflow-sdk-version.js';
import { assertRequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { acceptedLegalEntityScopeSelection, bindQueryParameters, registeredSemanticQueryFromPinnedView, } from '../../runtime/src/semantic-query-gateway.js';
import { parseMutationInput, requiredSearchText, requiredUuid, } from './module-runtime-interpreter.js';
import { assertReadInput, pinnedReads, readDeclaration, } from './workflow-engine-reads.js';
import { workflowEventDeclaration } from '../../canonical-model/src/workflow-trigger-events.js';
import { FLOW_CALL_ENVELOPES, FLOW_METHODS, flowCallProblem, flowDeclarations, isFlowCallKind, saysProblem, } from '../../canonical-model/src/workflow-flow.js';
export function generateWorkflowSdk(view, grants, version = WORKFLOW_SDK_VERSION, legacyApproval = false, trigger = 'goodsReceiptPosted', 
/** What the engines of a design give; a draft hands in its own design's. */
known = pinnedReads(view)) {
    if (typeof trigger !== 'string' && version === LEGACY_WORKFLOW_SDK_VERSION)
        throw new Error('A general workflow trigger needs the current SDK');
    assertRequestRuntimeView(view);
    const queries = new Map(grants.queries.map((id) => {
        const query = registeredSemanticQueryFromPinnedView(view, id);
        if (query?.lifecycle !== 'active' ||
            ('readModel' in query && query.readModel))
            throw new Error(`Workflow query grant does not resolve: ${id}`);
        return [id, query];
    }));
    const catalog = grants.operations.length || grants.proposes?.length
        ? parsePinnedOperationCatalog(view.projections.operation.payload)
        : [];
    const operations = new Map(grants.operations.map((id) => {
        const operation = catalog.find((entry) => entry.operationId === id);
        if (operation?.lifecycle !== 'active' ||
            operation.tier !== 'o0' ||
            !operation.inputContract) {
            throw new Error(`Workflow operation has no supported pinned input contract: ${id}`);
        }
        return [id, operation];
    }));
    const flows = grants.proposes !== undefined;
    if (flows && version === LEGACY_WORKFLOW_SDK_VERSION)
        throw new Error('A workflow that proposes needs the current SDK');
    const proposed = new Map((grants.proposes ?? []).map((id) => {
        const operation = catalog.find((entry) => entry.operationId === id);
        if (operation?.lifecycle !== 'active' ||
            !operation.inputContract ||
            !Object.hasOwn(PROPOSED_INPUT, operation.effect.kind))
            throw new Error(`Workflow act cannot be proposed: ${id}`);
        return [id, operation];
    }));
    // A record is waited for only where one can be read, by a granted read.
    const readable = new Set(flows
        ? [...queries.values()].flatMap((query) => query.queryType === 'get' ? [query.sourceEntityId] : [])
        : []);
    const approvalMethods = legacyApproval
        ? ''
        : [...operations.values()].map(approvalDeclaration).join('\n');
    const declarations = `
    type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
    ${workflowEventDeclaration(trigger)}
    type RecordResult = Readonly<{ recordId: string; revision: number; values: Readonly<Record<string, Json>>${flows ? '; /** The linked records asked for in relationTargets, by relation ID. */ relationLabels?: Readonly<Record<string, Readonly<{ recordId: string | null; label: string | null }>>>' : ''} }>;${flows ? flowDeclarations([...readable].sort()) : ''}
    interface WorkflowSdk {
      now(): string;
      ${version === LEGACY_WORKFLOW_SDK_VERSION ? "sleep(milliseconds: number): void;\n      waitForEvent(type: ReceiptEvent['type'], timeoutMs: number): ReceiptEvent | null;" : '/** Maximum 90 days (7776000000 ms). */\n      sleep(milliseconds: number): void;'}
      ${legacyApproval ? 'requestApproval(summary: string): boolean;\n      ' : ''}${[...[...queries.values()].map((one) => queryDeclaration(one, flows)), ...(grants.reads ?? []).map((id) => readDeclaration(known, id))].join('\n')}
      ${[...operations.values()].map(operationDeclaration).join('\n')}
    ${approvalMethods ? `${approvalMethods}\n    ` : ''}${flows ? `${[...proposed.values()].map(proposeDeclaration).join('\n')}${FLOW_METHODS}\n    ` : ''}}
  `;
    return Object.freeze({
        release: Object.freeze({
            ...view.release,
            tenantId: view.tenantId,
            environmentId: view.environmentId,
        }),
        declarations,
        version,
        admitCall(value) {
            if (!isRecord(value))
                throw new Error('Invalid workflow call envelope');
            if (isFlowCallKind(value.kind)) {
                if (!flows)
                    throw new Error(`Workflow may not ${value.kind}: no such grant`);
                assertKeys(value, FLOW_CALL_ENVELOPES[value.kind]);
                if (value.kind === 'propose') {
                    const operation = typeof value.act === 'string' ? proposed.get(value.act) : undefined;
                    if (!operation || !isRecord(value.input))
                        throw new Error(`Workflow act was never granted to be proposed: ${String(value.act)}`);
                    const problem = saysProblem(value.says);
                    if (problem)
                        throw new Error(`Workflow proposal: ${problem}`);
                    const input = value.input;
                    assertProposedInput(operation, input, view);
                    return {
                        kind: 'propose',
                        act: operation.operationId,
                        input,
                        says: value.says,
                    };
                }
                const call = value;
                const problem = flowCallProblem(call, readable);
                if (problem)
                    throw new Error(`Workflow ${value.kind}: ${problem}`);
                return call;
            }
            switch (value.kind) {
                case 'query':
                case 'operation': {
                    const { kind, id, input } = value;
                    assertKeys(value, WORKFLOW_CALL_ENVELOPES[kind]);
                    if (typeof id !== 'string' || !isRecord(input))
                        throw new Error('Invalid workflow call input');
                    // The worker wire decoder has already admitted canonical JSON.
                    const argumentsValue = input;
                    if (kind === 'query') {
                        const query = queries.get(id);
                        if (!query && grants.reads?.includes(id)) {
                            assertReadInput(known, id, argumentsValue);
                            return { kind, id, input: argumentsValue };
                        }
                        if (!query)
                            throw new Error(`Workflow query grant refused: ${id}`);
                        assertQueryInput(query, argumentsValue, flows);
                    }
                    else {
                        const operation = operations.get(id);
                        if (!operation || operation.tier !== 'o0')
                            throw new Error(`Workflow operation grant refused: ${id}`);
                        parseMutationInput(operation, argumentsValue, view.projections.surface.payload, view.projections.operation.payload);
                    }
                    return { kind, id, input: argumentsValue };
                }
                case 'now':
                    assertKeys(value, WORKFLOW_CALL_ENVELOPES.now);
                    return { kind: 'now' };
                case 'sleep': {
                    assertKeys(value, WORKFLOW_CALL_ENVELOPES.sleep);
                    const milliseconds = duration(value.milliseconds);
                    if (version !== LEGACY_WORKFLOW_SDK_VERSION &&
                        milliseconds > 7_776_000_000)
                        throw new Error('Workflow sleep exceeds 90 days');
                    return { kind: 'sleep', milliseconds };
                }
                case 'waitForEvent':
                    if (version !== LEGACY_WORKFLOW_SDK_VERSION)
                        throw new RemovedWorkflowAction();
                    assertKeys(value, ['kind', 'eventType', 'timeoutMs']);
                    if (value.eventType !== 'goodsReceiptPosted')
                        throw new Error('Unknown workflow event type');
                    return {
                        kind: 'waitForEvent',
                        eventType: value.eventType,
                        timeoutMs: duration(value.timeoutMs),
                    };
                case 'requestApproval':
                    if (typeof value.summary !== 'string' || !value.summary.trim())
                        throw new Error('Workflow approval needs a summary');
                    if (version !== LEGACY_WORKFLOW_SDK_VERSION &&
                        /[\p{Cc}\u2028\u2029]/u.test(value.summary))
                        throw new Error('Workflow approval summary must be a single line without control characters');
                    if (!legacyApproval && Object.hasOwn(value, 'operationId')) {
                        assertKeys(value, WORKFLOW_CALL_ENVELOPES.requestApproval);
                        const operation = typeof value.operationId === 'string'
                            ? operations.get(value.operationId)
                            : undefined;
                        if (!operation || operation.tier !== 'o0' || !isRecord(value.input))
                            throw new Error('Workflow approval operation grant refused');
                        const input = value.input;
                        parseMutationInput(operation, input, view.projections.surface.payload, view.projections.operation.payload);
                        return {
                            kind: 'requestApproval',
                            summary: value.summary,
                            operationId: operation.operationId,
                            input,
                        };
                    }
                    if (!legacyApproval)
                        throw new Error(`Workflow approval needs an exact operation and input: ${workflowKeyProblem(value, WORKFLOW_CALL_ENVELOPES.requestApproval) ?? ''}`);
                    assertKeys(value, ['kind', 'summary']);
                    return { kind: 'requestApproval', summary: value.summary };
                default:
                    throw new Error('Unknown workflow call');
            }
        },
    });
}
/**
 * CODE-FLOW-1: the record type an act is on, by the read of its own operation:
 * the one place that says it for every kind of act. Null: the view has no such
 * act, or no read of one record for it.
 */
export function actedType(view, operationId) {
    const operation = parsePinnedOperationCatalog(view.projections.operation.payload).find((entry) => entry.operationId === operationId);
    const read = operation &&
        registeredSemanticQueryFromPinnedView(view, operation.readBackQueryId);
    return read?.queryType === 'get' ? read.sourceEntityId : null;
}
/** The granted read of ONE record of a type, asked for one company; null where
 * none is granted: then nothing is told of such a record, not even a change. */
export function grantedRecordRead(view, grants, recordTypeId, recordId, companyId) {
    for (const id of grants.queries) {
        const query = registeredSemanticQueryFromPinnedView(view, id);
        const scope = query?.legalEntityScope;
        if (query?.queryType === 'get' &&
            query.sourceEntityId === recordTypeId &&
            scope)
            return {
                kind: 'query',
                id,
                input: {
                    recordId,
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? companyId : [companyId],
                },
            };
    }
    return null;
}
/** The records the finished reads of a run gave, each as it was read last. */
export function recordsRead(view, finished) {
    const seen = new Map();
    for (const { call, result } of finished) {
        if (!isRecord(call) || call.kind !== 'query' || !isRecord(result))
            continue;
        const query = registeredSemanticQueryFromPinnedView(view, String(call.id));
        if (query?.queryType !== 'get' || !Array.isArray(result.records))
            continue;
        for (const { recordId, revision } of result.records)
            seen.set(`${query.sourceEntityId} ${recordId}`, {
                recordTypeId: query.sourceEntityId,
                recordId,
                revision,
            });
    }
    return [...seen.values()];
}
function queryDeclaration(query, flows) {
    const keys = (query.parameters ?? []).map(({ parameterId, parameterType }) => {
        let type = scalarType(parameterType.kind);
        if (parameterId === query.legalEntityScope?.operand.parameterId) {
            type =
                query.legalEntityScope.cardinality === 'exactlyOne'
                    ? 'string'
                    : 'readonly string[]';
        }
        else if (parameterType.kind === 'enumFieldType' &&
            Array.isArray(parameterType.options)) {
            type =
                parameterType.options
                    .map((option) => isRecord(option) ? JSON.stringify(option.optionId) : 'never')
                    .join(' | ') || 'never';
        }
        return `${JSON.stringify(parameterId)}: ${type}`;
    });
    if (query.queryType === 'get')
        keys.push('recordId: string');
    // CODE-FLOW-1: up to four links of the record, answered as `relationLabels`.
    if (query.queryType === 'get' && flows)
        keys.push('relationTargets?: readonly string[]');
    if (query.queryType === 'search' || query.queryType === 'resolve')
        keys.push('text: string');
    const result = query.queryType === 'aggregate'
        ? 'Readonly<{ outcome: "exact"; value: Json }>'
        : 'Readonly<{ outcome: "exact" | "ambiguous" | "not-found" | "unsupported"; records: readonly RecordResult[] }>';
    return `query(id: ${JSON.stringify(query.queryId)}, input: ${objectType(keys)}): ${result};`;
}
// Discovery is optional. Never offer a workflow action whose complete input
// the SDK cannot express. Explicit workflow grants still use the strict
// declaration path below, including the check for unsupported arguments.
export function workflowDraftOperationIds(catalog) {
    const ids = [];
    for (const op of catalog) {
        if (op.lifecycle !== 'active' ||
            op.tier !== 'o0' ||
            !op.inputContract ||
            !/:operation\.custom_/u.test(op.operationId))
            continue;
        const declarations = operationArgumentDeclarations(op);
        if (!op.inputContract.closedArgumentKeys.every((key) => declarations.has(key)))
            continue;
        ids.push(op.operationId);
        if (ids.length === 64)
            break;
    }
    return ids;
}
/**
 * CODE-FLOW-1: the acts on a company's own record types a body may be drafted
 * to propose. What the act asks and the body cannot say is asked of the person
 * who says yes, so none is left out for that.
 */
export function workflowDraftProposedIds(catalog) {
    return catalog
        .filter((operation) => operation.lifecycle === 'active' &&
        operation.inputContract !== undefined &&
        Object.hasOwn(PROPOSED_INPUT, operation.effect.kind) &&
        /:operation\.custom_/u.test(operation.operationId))
        .map(({ operationId }) => operationId)
        .slice(0, 64);
}
function operationArgumentDeclarations(operation) {
    const contract = operation.inputContract;
    const fields = contract.fields.map((field) => {
        const type = field.enumOptionIds.length
            ? field.enumOptionIds.map((id) => JSON.stringify(id)).join(' | ')
            : scalarType(field.fieldKind);
        return `${JSON.stringify(field.fieldId)}${field.required ? '' : '?'}: ${type}${field.required ? '' : ' | null'}`;
    });
    const relations = contract.relationInputs.map(({ relationId, required }) => `${JSON.stringify(relationId)}${required ? '' : '?'}: string`);
    return new Map([
        ['recordId', 'recordId: string'],
        ['expectedRevision', 'expectedRevision: number'],
        ['legalEntityId', 'legalEntityId: string'],
        ['values', `values: ${objectType(fields)}`],
        ['patch', `patch: Partial<${objectType(fields)}>`],
        [
            'relations',
            `relations${contract.relationInputs.some(({ required }) => required) ? '' : '?'}: ${objectType(relations)}`,
        ],
    ]);
}
function operationInputDeclaration(operation) {
    const contract = operation.inputContract;
    const declarations = operationArgumentDeclarations(operation);
    const keys = contract.closedArgumentKeys.map((key) => {
        const declaration = declarations.get(key);
        if (!declaration)
            throw new Error(`Unsupported workflow operation argument: ${key}`);
        return declaration;
    });
    return `id: ${JSON.stringify(operation.operationId)}, input: ${objectType(keys)}`;
}
function operationDeclaration(operation) {
    return `operation(${operationInputDeclaration(operation)}): Readonly<{ outcome: "succeeded" | "unsupported"; readBack: RecordResult | null }>;`;
}
function approvalDeclaration(operation) {
    return `requestApproval(summary: string, ${operationInputDeclaration(operation)}): boolean;`;
}
/**
 * CODE-FLOW-1: what a body says of an act it proposes, by the act's effect.
 * Never the revision, the company or the grant: whoever says yes does so to
 * the record as it stands then. A new record is not among them: one is made by
 * a button of the record it belongs to, which makes it once, or by the run
 * itself (`requestApproval`). `arguments` may be given in part; what is
 * missing is said to the body's author when the act cannot do without it.
 */
const PROPOSED_INPUT = Object.freeze({
    updateRecordEffect: ['patch', 'recordId'],
    transitionStateEffect: ['arguments', 'recordId'],
    archiveRecordEffect: ['recordId'],
    restoreRecordEffect: ['recordId'],
    registeredCapabilityEffect: ['recordId'],
});
/** The fields a move of its own asks for; none for most. */
const asksFields = (operation) => operation.effect.kind === 'transitionStateEffect' &&
    operation.inputContract.fields.length > 0;
function proposeDeclaration(operation) {
    const declarations = operationArgumentDeclarations(operation);
    const effect = operation.effect.kind;
    const fields = operation.inputContract.fields.map(({ fieldId, enumOptionIds, fieldKind }) => `${JSON.stringify(fieldId)}?: ${enumOptionIds.length ? enumOptionIds.map((id) => JSON.stringify(id)).join(' | ') : scalarType(fieldKind)}`);
    const keys = PROPOSED_INPUT[effect].flatMap((key) => key === 'arguments'
        ? asksFields(operation)
            ? [`arguments?: ${objectType(fields)}`]
            : []
        : [declarations.get(key)]);
    return `propose(act: ${JSON.stringify(operation.operationId)}, input: ${objectType(keys)}, says: string): number;`;
}
function assertProposedInput(operation, input, view) {
    const effect = operation.effect.kind;
    const allowed = PROPOSED_INPUT[effect].filter((key) => key !== 'arguments' || asksFields(operation));
    assertKeys(input, allowed.filter((key) => key !== 'arguments' || Object.hasOwn(input, key)));
    requiredUuid(input.recordId, 'recordId');
    if (operation.tier !== 'o0')
        return;
    // The rest of a move's fields is the person's to fill in: only what is given
    // is held against the contract.
    const given = input.arguments;
    const contract = given === undefined || !isRecord(given)
        ? operation.inputContract
        : {
            ...operation.inputContract,
            fields: operation.inputContract.fields.map((field) => ({
                ...field,
                required: field.required && Object.hasOwn(given, field.fieldId),
            })),
        };
    if (effect === 'transitionStateEffect' && given === undefined)
        return;
    if (effect === 'archiveRecordEffect' || effect === 'restoreRecordEffect')
        return;
    parseMutationInput({ ...operation, inputContract: contract }, { ...input, expectedRevision: 1 }, view.projections.surface.payload, view.projections.operation.payload);
}
function assertQueryInput(query, input, flows) {
    const keys = (query.parameters ?? []).map(({ parameterId }) => parameterId);
    if (query.queryType === 'get') {
        keys.push('recordId');
        // Which links and how many is the gateway's own to refuse.
        if (flows && Array.isArray(input.relationTargets))
            keys.push('relationTargets');
        requiredUuid(input.recordId, 'recordId');
    }
    if (query.queryType === 'search' || query.queryType === 'resolve') {
        keys.push('text');
        requiredSearchText(input.text);
    }
    assertKeys(input, keys);
    if (query.legalEntityScope)
        acceptedLegalEntityScopeSelection(query, query.legalEntityScope, input);
    bindQueryParameters(query, input);
}
function objectType(fields) {
    return fields.length ? `{ ${fields.join('; ')} }` : 'Record<string, never>';
}
function scalarType(kind) {
    // Numeric fields use canonical strings in both semantic gateways.
    return kind === 'booleanFieldType' ? 'boolean' : 'string';
}
function duration(value) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
        throw new Error('Invalid workflow duration');
    return value;
}
function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/**
 * The exact keys of each call envelope a fixture lists (current SDK). The
 * admission below and the drafter's prompt both read this table, so the
 * stated shape and the checked shape cannot drift apart (AI-BUILD-1 slice 2).
 */
export const WORKFLOW_CALL_ENVELOPES = Object.freeze({
    operation: ['kind', 'id', 'input'],
    query: ['kind', 'id', 'input'],
    now: ['kind'],
    sleep: ['kind', 'milliseconds'],
    requestApproval: ['kind', 'summary', 'operationId', 'input'],
});
/**
 * Why a value's keys differ from the contract's, naming each missing and
 * unexpected key (bounded), or null when they agree. A repair turn can only
 * converge on a message that says which key is wrong.
 */
export function workflowKeyProblem(value, keys) {
    const missing = keys.filter((key) => !Object.hasOwn(value, key));
    const unexpected = Object.keys(value).filter((key) => !keys.includes(key));
    if (!missing.length && !unexpected.length)
        return null;
    const list = (names) => names
        .slice(0, 12)
        .map((name) => JSON.stringify(name.slice(0, 120)))
        .join(', ');
    return [
        'Workflow input keys disagree with the pinned contract',
        `expected exactly {${keys.join(', ')}}`,
        ...(missing.length ? [`missing ${list(missing)}`] : []),
        ...(unexpected.length ? [`unexpected ${list(unexpected)}`] : []),
    ].join('; ');
}
function assertKeys(value, keys) {
    const problem = workflowKeyProblem(value, keys);
    if (problem)
        throw new Error(problem);
}
