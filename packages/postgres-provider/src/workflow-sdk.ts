import {
  LEGACY_WORKFLOW_SDK_VERSION,
  WORKFLOW_SDK_VERSION,
  RemovedWorkflowAction,
} from './workflow-sdk-version.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import { assertRequestRuntimeView } from '@north-star/runtime/request-runtime-view';

import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  acceptedLegalEntityScopeSelection,
  bindQueryParameters,
  registeredSemanticQueryFromPinnedView,
  type RegisteredSemanticQueryDefinition,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  parseMutationInput,
  requiredSearchText,
  requiredUuid,
} from './module-runtime-interpreter.js';
import {
  assertReadInput,
  pinnedReads,
  readDeclaration,
  type WorkflowReads,
} from './workflow-engine-reads.js';
import {
  workflowStatesProblem,
  type WorkflowStates,
} from '../../canonical-model/src/workflow-ring.js';
import type { PaperFill } from '../../canonical-model/src/paper-fill.js';
import type { WorkflowTrigger } from '../../canonical-model/src/schemas.js';
import {
  askedOfCode,
  isEngineAct,
  preparedEntry,
} from '../../canonical-model/src/prepared-acts.js';
import type { StepButtonEntry } from '../../canonical-model/src/step-catalog.js';
import { actedElsewhere } from '../../canonical-model/src/workflow-sources.js';
import { workflowEventDeclaration } from '../../canonical-model/src/workflow-trigger-events.js';
import {
  FLOW_CALL_ENVELOPES,
  FLOW_METHODS,
  flowCallProblem,
  flowDeclarations,
  isFlowCallKind,
  saysProblem,
  type FlowBranch,
} from '../../canonical-model/src/workflow-flow.js';

export interface WorkflowGrants {
  readonly queries: readonly string[];
  readonly operations: readonly string[];
  /** CODE-FLOW-1: what it may propose to a person; absent, it proposes and
   * waits for nothing. */
  readonly proposes?: readonly string[] | undefined;
  /** Sources and figures of engines the body reads. */
  readonly reads?: readonly string[] | undefined;
  /** BILL-IN-1: the record types a paper may be read into. */
  readonly papers?: readonly PaperFill[] | undefined;
  /** RING-1: what it fills in and waits for; every call is held to it. */
  readonly states?: WorkflowStates | undefined;
}

/** Generated per member from WORKFLOW_TRIGGER_EVENT_FIELDS (ADR-0073 A1). */
export type WorkflowEvent =
  | {
      readonly type: 'goodsReceiptPosted';
      readonly eventId: string;
      readonly receiptId: string;
      readonly legalEntityId: string;
    }
  | {
      readonly type: 'recordCreated';
      readonly eventId: string;
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly legalEntityId: string;
    }
  | {
      readonly type: 'recordTransitioned';
      readonly eventId: string;
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly fromStateId: string;
      readonly toStateId: string;
      readonly legalEntityId: string;
    }
  | {
      readonly type: 'engineFactChanged';
      readonly eventId: string;
      readonly factId: string;
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly subjectId: string;
      readonly fromValueId: string;
      readonly toValueId: string;
      readonly legalEntityId: string;
    }
  | {
      readonly type: 'scheduledOnField';
      readonly eventId: string;
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly fieldId: string;
      readonly anchor: string;
      readonly dueAt: string;
      readonly legalEntityId: string;
    }
  | {
      readonly type: 'conditionOnRecord';
      readonly eventId: string;
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly edgeGeneration: string;
      readonly revision: string;
      readonly legalEntityId: string;
    }
  | {
      readonly type: 'clock';
      readonly eventId: string;
      readonly clockId: string;
      readonly day: string;
      readonly dueAt: string;
      readonly late: 'true' | 'false';
      /** Empty where the clock looks for no record. */
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly legalEntityId: string;
    }
  | {
      /** MAIL-2: what a stranger wrote; a value like any other, never a word of
       * the program. */
      readonly type: 'mail';
      readonly eventId: string;
      readonly mailId: string;
      readonly arrivedAt: string;
      readonly from: string;
      readonly fromName: string;
      readonly subject: string;
      readonly text: string;
      readonly files: string;
      readonly senderCheck: 'failed' | 'passed' | 'notChecked';
      /** The record whose email it answers; empty where it answers none. */
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly legalEntityId: string;
    }
  | {
      readonly type: 'file';
      readonly eventId: string;
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly fieldId: string;
      readonly handedInAt: string;
      readonly legalEntityId: string;
    };

export type WorkflowCall =
  | { readonly kind: 'now' }
  | { readonly kind: 'sleep'; readonly milliseconds: number }
  | {
      readonly kind: 'waitForEvent';
      readonly eventType: 'goodsReceiptPosted';
      readonly timeoutMs: number;
    }
  | { readonly kind: 'requestApproval'; readonly summary: string }
  | {
      readonly kind: 'requestApproval';
      readonly summary: string;
      readonly operationId: string;
      readonly input: ImmutableJsonValue;
    }
  | {
      readonly kind: 'query' | 'operation';
      readonly id: string;
      readonly input: ImmutableJsonValue;
    }
  | {
      readonly kind: 'propose';
      readonly act: string;
      readonly input: Readonly<Record<string, ImmutableJsonValue>>;
      readonly says: string;
    }
  | {
      /** BILL-IN-1: file number `file` of the email that began this run; 1 is
       * the one file of a run that a handed-in file began. */
      readonly kind: 'readPaper';
      readonly file: number;
      readonly as: string;
    }
  | { readonly kind: 'withdraw'; readonly ticket: number }
  | { readonly kind: 'waitFor'; readonly branches: readonly FlowBranch[] };

export interface WorkflowSdk {
  readonly release: RequestRuntimeView['release'] &
    Pick<RequestRuntimeView, 'tenantId' | 'environmentId'>;
  readonly declarations: string;
  readonly version:
    typeof WORKFLOW_SDK_VERSION | typeof LEGACY_WORKFLOW_SDK_VERSION;
  admitCall(call: unknown): WorkflowCall;
}

export function generateWorkflowSdk(
  view: RequestRuntimeView,
  grants: WorkflowGrants,
  version: WorkflowSdk['version'] = WORKFLOW_SDK_VERSION,
  legacyApproval = false,
  trigger: WorkflowTrigger = 'goodsReceiptPosted',
  /** What the engines of a design give; a draft hands in its own design's. */
  known: WorkflowReads = pinnedReads(view),
): WorkflowSdk {
  if (typeof trigger !== 'string' && version === LEGACY_WORKFLOW_SDK_VERSION)
    throw new Error('A general workflow trigger needs the current SDK');
  assertRequestRuntimeView(view);
  const queries = new Map(
    grants.queries.map((id) => {
      const query = registeredSemanticQueryFromPinnedView(view, id);
      if (
        query?.lifecycle !== 'active' ||
        ('readModel' in query && query.readModel)
      )
        throw new Error(`Workflow query grant does not resolve: ${id}`);
      return [id, query] as const;
    }),
  );
  const catalog =
    grants.operations.length || grants.proposes?.length
      ? parsePinnedOperationCatalog(view.projections.operation.payload)
      : [];
  const operations = new Map(
    grants.operations.map((id) => {
      const operation = catalog.find((entry) => entry.operationId === id);
      if (
        operation?.lifecycle !== 'active' ||
        operation.tier !== 'o0' ||
        !operation.inputContract
      ) {
        throw new Error(
          `Workflow operation has no supported pinned input contract: ${id}`,
        );
      }
      return [id, operation] as const;
    }),
  );

  const flows = grants.proposes !== undefined;
  if (flows && version === LEGACY_WORKFLOW_SDK_VERSION)
    throw new Error('A workflow that proposes needs the current SDK');
  const engineActs = new Map(
    (grants.proposes ?? []).flatMap((id) => {
      const entry = preparedEntry(id);
      return entry ? [[id, entry] as const] : [];
    }),
  );
  const proposed = new Map(
    (grants.proposes ?? []).flatMap((id) => {
      if (engineActs.has(id)) return [];
      const operation = catalog.find((entry) => entry.operationId === id);
      if (
        operation?.lifecycle !== 'active' ||
        !operation.inputContract ||
        !Object.hasOwn(PROPOSED_INPUT, operation.effect.kind)
      )
        throw new Error(`Workflow act cannot be proposed: ${id}`);
      return [[id, operation] as const];
    }),
  );
  // A record is waited for only where one can be read, by a granted read.
  const readable = new Set(
    flows
      ? [...queries.values()].flatMap((query) =>
          query.queryType === 'get' ? [query.sourceEntityId] : [],
        )
      : [],
  );

  const papers = new Set(
    (grants.papers ?? []).map(({ recordTypeId }) => recordTypeId),
  );
  if (papers.size && version === LEGACY_WORKFLOW_SDK_VERSION)
    throw new Error('A workflow that reads papers needs the current SDK');
  const startedBy = typeof trigger === 'object' ? trigger.kind : trigger;
  if (papers.size && startedBy !== 'mail' && startedBy !== 'file')
    throw new Error(
      'A workflow reads the files of the email, or the file, that starts it: let one of them start it',
    );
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
    ${approvalMethods ? `${approvalMethods}\n    ` : ''}${flows ? `${[...[...proposed.values()].map(proposeDeclaration), ...[...engineActs].map(([id, entry]) => engineDeclaration(id, entry))].join('\n')}${FLOW_METHODS}\n    ` : ''}${papers.size ? readPaperDeclaration([...papers].sort(), startedBy === 'file') : ''}}
  `;
  const sdk: WorkflowSdk = Object.freeze({
    release: Object.freeze({
      ...view.release,
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    }),
    declarations,
    version,
    admitCall(value: unknown): WorkflowCall {
      if (!isRecord(value)) throw new Error('Invalid workflow call envelope');
      if (isFlowCallKind(value.kind)) {
        if (!flows)
          throw new Error(`Workflow may not ${value.kind}: no such grant`);
        assertKeys(value, FLOW_CALL_ENVELOPES[value.kind]);
        if (value.kind === 'propose') {
          const operation =
            typeof value.act === 'string' ? proposed.get(value.act) : undefined;
          const engine =
            typeof value.act === 'string'
              ? engineActs.get(value.act)
              : undefined;
          if (!(operation ?? engine) || !isRecord(value.input))
            throw new Error(
              `Workflow act was never granted to be proposed: ${String(value.act)}`,
            );
          const problem = saysProblem(value.says);
          if (problem) throw new Error(`Workflow proposal: ${problem}`);
          const input = value.input as Record<string, ImmutableJsonValue>;
          if (operation) assertProposedInput(operation, input, view);
          else assertEngineInput(engine!, input);
          return {
            kind: 'propose',
            act: value.act as string,
            input,
            says: value.says as string,
          };
        }
        const call = value as unknown as Extract<
          WorkflowCall,
          { kind: 'withdraw' | 'waitFor' }
        >;
        const problem = flowCallProblem(call, readable);
        if (problem) throw new Error(`Workflow ${value.kind}: ${problem}`);
        return call;
      }
      switch (value.kind) {
        case 'readPaper':
          assertKeys(value, WORKFLOW_CALL_ENVELOPES.readPaper);
          if (typeof value.as !== 'string' || !papers.has(value.as))
            throw new Error(
              `Workflow may not read a paper into ${String(value.as)}: no such grant`,
            );
          if (
            typeof value.file !== 'number' ||
            !Number.isInteger(value.file) ||
            value.file < 1 ||
            value.file > MOST_FILES_OF_AN_EMAIL
          )
            throw new Error(
              `Workflow readPaper: file is the number of a file, from 1 to ${String(MOST_FILES_OF_AN_EMAIL)}`,
            );
          return { kind: 'readPaper', file: value.file, as: value.as };
        case 'query':
        case 'operation': {
          const { kind, id, input } = value;
          assertKeys(value, WORKFLOW_CALL_ENVELOPES[kind]);
          if (typeof id !== 'string' || !isRecord(input))
            throw new Error('Invalid workflow call input');
          // The worker wire decoder has already admitted canonical JSON.
          const argumentsValue = input as Record<string, ImmutableJsonValue>;
          if (kind === 'query') {
            const query = queries.get(id);
            if (!query && grants.reads?.includes(id)) {
              assertReadInput(known, id, argumentsValue);
              return { kind, id, input: argumentsValue };
            }
            if (!query) throw new Error(`Workflow query grant refused: ${id}`);
            assertQueryInput(query, argumentsValue, flows);
          } else {
            const operation = operations.get(id);
            if (!operation || operation.tier !== 'o0')
              throw new Error(`Workflow operation grant refused: ${id}`);
            parseMutationInput(
              operation,
              argumentsValue,
              view.projections.surface.payload,
              view.projections.operation.payload,
            );
          }
          return { kind, id, input: argumentsValue };
        }
        case 'now':
          assertKeys(value, WORKFLOW_CALL_ENVELOPES.now);
          return { kind: 'now' };
        case 'sleep': {
          assertKeys(value, WORKFLOW_CALL_ENVELOPES.sleep);
          const milliseconds = duration(value.milliseconds);
          if (
            version !== LEGACY_WORKFLOW_SDK_VERSION &&
            milliseconds > 7_776_000_000
          )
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
          if (
            version !== LEGACY_WORKFLOW_SDK_VERSION &&
            /[\p{Cc}\u2028\u2029]/u.test(value.summary)
          )
            throw new Error(
              'Workflow approval summary must be a single line without control characters',
            );
          if (!legacyApproval && Object.hasOwn(value, 'operationId')) {
            assertKeys(value, WORKFLOW_CALL_ENVELOPES.requestApproval);
            const operation =
              typeof value.operationId === 'string'
                ? operations.get(value.operationId)
                : undefined;
            if (!operation || operation.tier !== 'o0' || !isRecord(value.input))
              throw new Error('Workflow approval operation grant refused');
            const input = value.input as Record<string, ImmutableJsonValue>;
            parseMutationInput(
              operation,
              input,
              view.projections.surface.payload,
              view.projections.operation.payload,
            );
            return {
              kind: 'requestApproval',
              summary: value.summary,
              operationId: operation.operationId,
              input,
            };
          }
          if (!legacyApproval)
            throw new Error(
              `Workflow approval needs an exact operation and input: ${
                workflowKeyProblem(
                  value,
                  WORKFLOW_CALL_ENVELOPES.requestApproval,
                ) ?? ''
              }`,
            );
          assertKeys(value, ['kind', 'summary']);
          return { kind: 'requestApproval', summary: value.summary };
        default:
          throw new Error('Unknown workflow call');
      }
    },
  });
  const { states } = grants;
  if (!states) return sdk;
  // RING-1: a call that is granted is held to what the workflow states.
  return Object.freeze({
    ...sdk,
    admitCall(value: unknown): WorkflowCall {
      const call = sdk.admitCall(value);
      const problem = workflowStatesProblem(states, call);
      if (problem) throw new Error(`Workflow ${call.kind}: ${problem}`);
      return call;
    },
  });
}

/** As many as MAIL-2 keeps of one email. */
const MOST_FILES_OF_AN_EMAIL = 10;
const readPaperDeclaration = (types: readonly string[], handedIn: boolean) =>
  `/** Reads ${handedIn ? 'the file that was handed in (file: 1)' : 'file number `file` of the email (1 is the first line of event.files)'} into a DRAFT of this type, for a person to check. "refused" says why, and nothing was made. doubts: how many places of the draft that person has to look at. */
      readPaper(input: { file: number; as: ${types.map((one) => JSON.stringify(one)).join(' | ')} }): Readonly<{ outcome: "made" | "there" | "refused"; recordId: string | null; reason: string; doubts: number }>;
    `;

/**
 * CODE-FLOW-1: the record type an act is on, by the read of its own operation:
 * the one place that says it for every kind of act. Null: the view has no such
 * act, or no read of one record for it.
 */
export function actedType(
  view: RequestRuntimeView,
  operationId: string,
  /** What an act of an engine is on, as the body says it; the database looks
   * for the record in that very type. */
  input: ImmutableJsonValue = null,
): string | null {
  if (isEngineAct(operationId))
    return isRecord(input) && typeof input.recordTypeId === 'string'
      ? input.recordTypeId
      : null;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((entry) => entry.operationId === operationId);
  const elsewhere = operation && actedElsewhere(operation);
  if (elsewhere) return elsewhere;
  const read =
    operation &&
    registeredSemanticQueryFromPinnedView(view, operation.readBackQueryId);
  return read?.queryType === 'get' ? read.sourceEntityId : null;
}

/** The granted read of ONE record of a type, asked for one company; null where
 * none is granted: then nothing is told of such a record, not even a change. */
export function grantedRecordRead(
  view: RequestRuntimeView,
  grants: WorkflowGrants,
  recordTypeId: string,
  recordId: string,
  companyId: string,
): Extract<WorkflowCall, { kind: 'query' | 'operation' }> | null {
  for (const id of grants.queries) {
    const query = registeredSemanticQueryFromPinnedView(view, id);
    const scope = query?.legalEntityScope;
    if (
      query?.queryType === 'get' &&
      query.sourceEntityId === recordTypeId &&
      scope
    )
      return {
        kind: 'query',
        id,
        input: {
          recordId,
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? companyId : [companyId],
        },
      };
  }
  return null;
}

/** The records the finished reads of a run gave, each as it was read last. */
export function recordsRead(
  view: RequestRuntimeView,
  finished: readonly { readonly call: unknown; readonly result: unknown }[],
): readonly {
  readonly recordTypeId: string;
  readonly recordId: string;
  readonly revision: number;
}[] {
  const seen = new Map<
    string,
    { recordTypeId: string; recordId: string; revision: number }
  >();
  for (const { call, result } of finished) {
    if (!isRecord(call) || call.kind !== 'query' || !isRecord(result)) continue;
    const query = registeredSemanticQueryFromPinnedView(view, String(call.id));
    if (query?.queryType !== 'get' || !Array.isArray(result.records)) continue;
    for (const { recordId, revision } of result.records as readonly {
      readonly recordId: string;
      readonly revision: number;
    }[])
      seen.set(`${query.sourceEntityId} ${recordId}`, {
        recordTypeId: query.sourceEntityId,
        recordId,
        revision,
      });
  }
  return [...seen.values()];
}

function queryDeclaration(
  query: RegisteredSemanticQueryDefinition,
  flows: boolean,
): string {
  const keys = (query.parameters ?? []).map(
    ({ parameterId, parameterType }) => {
      let type = scalarType(parameterType.kind);
      if (parameterId === query.legalEntityScope?.operand.parameterId) {
        type =
          query.legalEntityScope.cardinality === 'exactlyOne'
            ? 'string'
            : 'readonly string[]';
      } else if (
        parameterType.kind === 'enumFieldType' &&
        Array.isArray(parameterType.options)
      ) {
        type =
          parameterType.options
            .map((option) =>
              isRecord(option) ? JSON.stringify(option.optionId) : 'never',
            )
            .join(' | ') || 'never';
      }
      return `${JSON.stringify(parameterId)}: ${type}`;
    },
  );
  if (query.queryType === 'get') keys.push('recordId: string');
  // CODE-FLOW-1: up to four links of the record, answered as `relationLabels`.
  if (query.queryType === 'get' && flows)
    keys.push('relationTargets?: readonly string[]');
  if (query.queryType === 'search' || query.queryType === 'resolve')
    keys.push('text: string');
  const result =
    query.queryType === 'aggregate'
      ? 'Readonly<{ outcome: "exact"; value: Json }>'
      : 'Readonly<{ outcome: "exact" | "ambiguous" | "not-found" | "unsupported"; records: readonly RecordResult[] }>';
  return `query(id: ${JSON.stringify(query.queryId)}, input: ${objectType(keys)}): ${result};`;
}

// Discovery is optional. Never offer a workflow action whose complete input
// the SDK cannot express. Explicit workflow grants still use the strict
// declaration path below, including the check for unsupported arguments.
export function workflowDraftOperationIds(
  catalog: readonly RegisteredOperationDefinition[],
): string[] {
  const ids: string[] = [];
  for (const op of catalog) {
    if (
      op.lifecycle !== 'active' ||
      op.tier !== 'o0' ||
      !op.inputContract ||
      !/:operation\.custom_/u.test(op.operationId)
    )
      continue;
    const declarations = operationArgumentDeclarations(op);
    if (
      !op.inputContract.closedArgumentKeys.every((key) => declarations.has(key))
    )
      continue;
    ids.push(op.operationId);
    if (ids.length === 64) break;
  }
  return ids;
}

/**
 * CODE-FLOW-1: the acts on a company's own record types a body may be drafted
 * to propose. What the act asks and the body cannot say is asked of the person
 * who says yes, so none is left out for that.
 */
export function workflowDraftProposedIds(
  catalog: readonly RegisteredOperationDefinition[],
): string[] {
  return catalog
    .filter(
      (operation) =>
        operation.lifecycle === 'active' &&
        operation.inputContract !== undefined &&
        Object.hasOwn(PROPOSED_INPUT, operation.effect.kind) &&
        /:operation\.custom_/u.test(operation.operationId),
    )
    .map(({ operationId }) => operationId)
    .slice(0, 64);
}

function operationArgumentDeclarations(
  operation: RegisteredOperationDefinition,
) {
  const contract = operation.inputContract!;
  const fields = contract.fields.map((field) => {
    const type = field.enumOptionIds.length
      ? field.enumOptionIds.map((id) => JSON.stringify(id)).join(' | ')
      : scalarType(field.fieldKind);
    return `${JSON.stringify(field.fieldId)}${field.required ? '' : '?'}: ${type}${field.required ? '' : ' | null'}`;
  });
  const relations = contract.relationInputs.map(
    ({ relationId, required }) =>
      `${JSON.stringify(relationId)}${required ? '' : '?'}: string`,
  );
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

function operationInputDeclaration(
  operation: RegisteredOperationDefinition,
): string {
  const contract = operation.inputContract!;
  const declarations = operationArgumentDeclarations(operation);
  const keys = contract.closedArgumentKeys.map((key) => {
    const declaration = declarations.get(key);
    if (!declaration)
      throw new Error(`Unsupported workflow operation argument: ${key}`);
    return declaration;
  });
  return `id: ${JSON.stringify(operation.operationId)}, input: ${objectType(keys)}`;
}

function operationDeclaration(
  operation: RegisteredOperationDefinition,
): string {
  return `operation(${operationInputDeclaration(operation)}): Readonly<{ outcome: "succeeded" | "unsupported"; readBack: RecordResult | null }>;`;
}

function approvalDeclaration(operation: RegisteredOperationDefinition): string {
  return `requestApproval(summary: string, ${operationInputDeclaration(operation)}): boolean;`;
}

/**
 * CODE-FLOW-1: what a body says of an act it proposes, by the act's effect.
 * Never the revision, the company or the grant: whoever says yes does so to
 * the record as it stands then. A new record is not among them: one is made by
 * a button of the record it belongs to, which makes it once, or by the run
 * itself (`requestApproval`). Nor what a move asks of whoever does it, a
 * reason for example: the person who says yes fills it in (STANDING-YES-1A).
 */
const PROPOSED_INPUT = Object.freeze({
  updateRecordEffect: ['patch', 'recordId'],
  transitionStateEffect: ['recordId'],
  archiveRecordEffect: ['recordId'],
  restoreRecordEffect: ['recordId'],
  registeredCapabilityEffect: ['recordId'],
} as const satisfies Record<string, readonly string[]>);
type ProposedEffect = keyof typeof PROPOSED_INPUT;

function proposeDeclaration(operation: RegisteredOperationDefinition): string {
  const declarations = operationArgumentDeclarations(operation);
  const keys = PROPOSED_INPUT[operation.effect.kind as ProposedEffect].map(
    (key) => declarations.get(key)!,
  );
  return `propose(act: ${JSON.stringify(operation.operationId)}, input: ${objectType(keys)}, says: string): number;`;
}

/** STANDING-YES-1: the same for an act of an engine: on which record, and what
 * the code answers of what it asks. The rest a person fills in. */
function engineDeclaration(actId: string, entry: StepButtonEntry): string {
  const answers = askedOfCode(entry).map(
    ({ id, label }) =>
      `/** ${label.replaceAll('*/', '')} */ ${JSON.stringify(id)}?: string`,
  );
  return `/** ${entry.button.does.replaceAll('*/', '')} */ propose(act: ${JSON.stringify(actId)}, input: { recordTypeId: string; recordId: string; answers: ${objectType(answers)} }, says: string): number;`;
}
function assertEngineInput(
  entry: StepButtonEntry,
  input: Record<string, ImmutableJsonValue>,
): void {
  assertKeys(input, ['recordTypeId', 'recordId', 'answers']);
  requiredUuid(input.recordId, 'recordId');
  const { answers } = input;
  const asked = new Set(askedOfCode(entry).map(({ id }) => id));
  if (
    typeof input.recordTypeId !== 'string' ||
    !isRecord(answers) ||
    Object.entries(answers).some(
      ([id, said]) =>
        !asked.has(id) || typeof said !== 'string' || said.length > 2_000,
    )
  )
    throw new Error(
      `Workflow proposal: “${entry.button.label}” is told by its record type, its record and answers in text to ${[...asked].join(', ') || 'nothing'}`,
    );
}

function assertProposedInput(
  operation: RegisteredOperationDefinition,
  input: Record<string, ImmutableJsonValue>,
  view: RequestRuntimeView,
): void {
  const effect = operation.effect.kind as ProposedEffect;
  assertKeys(input, PROPOSED_INPUT[effect]);
  requiredUuid(input.recordId, 'recordId');
  if (operation.tier !== 'o0') return;
  // What a move asks is the person's to fill in.
  if (
    effect === 'transitionStateEffect' ||
    effect === 'archiveRecordEffect' ||
    effect === 'restoreRecordEffect'
  )
    return;
  parseMutationInput(
    operation as Parameters<typeof parseMutationInput>[0],
    { ...input, expectedRevision: 1 },
    view.projections.surface.payload,
    view.projections.operation.payload,
  );
}

function assertQueryInput(
  query: RegisteredSemanticQueryDefinition,
  input: Record<string, ImmutableJsonValue>,
  flows: boolean,
): void {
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

function objectType(fields: readonly string[]): string {
  return fields.length ? `{ ${fields.join('; ')} }` : 'Record<string, never>';
}

function scalarType(kind: ImmutableJsonValue | undefined): string {
  // Numeric fields use canonical strings in both semantic gateways.
  return kind === 'booleanFieldType' ? 'boolean' : 'string';
}

function duration(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid workflow duration');
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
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
  readPaper: ['kind', 'file', 'as'],
} as const);

/**
 * Why a value's keys differ from the contract's, naming each missing and
 * unexpected key (bounded), or null when they agree. A repair turn can only
 * converge on a message that says which key is wrong.
 */
export function workflowKeyProblem(
  value: Record<string, unknown>,
  keys: readonly string[],
): string | null {
  const missing = keys.filter((key) => !Object.hasOwn(value, key));
  const unexpected = Object.keys(value).filter((key) => !keys.includes(key));
  if (!missing.length && !unexpected.length) return null;
  const list = (names: readonly string[]) =>
    names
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

function assertKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  const problem = workflowKeyProblem(value, keys);
  if (problem) throw new Error(problem);
}

/**
 * START-1: why a workflow that starts by the clock or an email, without a record, cannot be
 * saved: it may link what it makes to the record that began it and to no other
 * (ADR-0073 A1), and nothing began this one. Null: it links nothing.
 */
export function linksWithoutRecord(
  {
    trigger,
    grants,
  }: { readonly trigger: unknown; readonly grants: WorkflowGrants },
  examples: readonly {
    readonly effects: readonly { readonly call: unknown }[];
  }[],
  catalog: readonly RegisteredOperationDefinition[],
): string | null {
  const { kind, each } = (
    typeof trigger === 'object' ? (trigger ?? {}) : {}
  ) as { readonly kind?: string; readonly each?: unknown };
  if ((kind !== 'clock' || each) && kind !== 'mail') return null;
  const needs = catalog.find(
    ({ operationId, inputContract }) =>
      grants.operations.includes(operationId) &&
      inputContract?.relationInputs.some(({ required }) => required),
  );
  const links = examples.some(({ effects }) =>
    effects.some(({ call }) => {
      const { kind: what, input } = call as {
        readonly kind?: string;
        readonly input?: { readonly relations?: object } | null;
      };
      return (
        (what === 'operation' || what === 'requestApproval') &&
        Object.keys(input?.relations ?? {}).length > 0
      );
    }),
  );
  if ((needs || links) && kind === 'mail')
    return 'An email starts this workflow and no record begins it, so what it makes by itself, after a yes or without one, cannot be linked to a record. Let it propose this to a person.';
  return needs || links
    ? 'This workflow starts by the clock and no record begins it, so what it makes by itself, after a yes or without one, cannot be linked to a record. Let it start once for each record of a view, or let it propose this to a person.'
    : null;
}
