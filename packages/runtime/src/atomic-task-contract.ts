/**
 * ATOMIC-TASK S1: the runtime contract of a Task declared `commit: 'together'`
 * (docs/design-notes/ATOMIC-TASK.md §4.1, §6, §7). The gateway runs it with
 * `invokeTask`; the provider holds the one transaction (`runTask`).
 */
import { createHash } from 'node:crypto';

import type { ImmutableJsonValue } from './request-runtime-view.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

export const TASK_REQUEST_VERSION = 'northstar.task-request/v1' as const;
export const TASK_RESULT_VERSION = 'northstar.task-result/v1' as const;

/** One declared step's page-resolved input. Values bound to an earlier
 * step's result are filled by the gateway inside the Task. */
export interface TaskStepRequest {
  readonly stepId: string;
  readonly input: Readonly<Record<string, ImmutableJsonValue>>;
}

export interface TaskRequestEnvelope {
  readonly schemaVersion: typeof TASK_REQUEST_VERSION;
  readonly actionId: string;
  readonly recordId: string;
  /** `K`: minted by the page at the first confirmation, reused by Retry. */
  readonly idempotencyKey: string;
  readonly confirmationGrant: string | null;
  readonly steps: readonly TaskStepRequest[];
}

/** What one step's executor says it will do, read before the Task (§5.1). */
export interface TaskStepPlan {
  /** `run`: an ordinary step. `take`/`adopt`/`nothing`: a line-stock take. */
  readonly plan: 'run' | 'take' | 'adopt' | 'nothing';
  /** The reviewed set a later derived step is compared with (§4.4). */
  readonly reviewed: ImmutableJsonValue;
  /** Stock identities this step (or the issue that follows it) posts. */
  readonly identities: readonly {
    readonly legalEntityId: string;
    readonly itemId: string;
    readonly locationId: string;
  }[];
}

export interface TaskReview {
  readonly actionId: string;
  readonly recordId: string;
  readonly company: string | null;
  readonly steps: readonly (TaskStepPlan & { readonly stepId: string })[];
  /** Present when any step needs a person's confirmation. */
  readonly grant: string | null;
}

export interface TaskStepOutcome {
  readonly stepId: string;
  readonly skipped: boolean;
  readonly invocationId: string | null;
  readonly recordId: string | null;
}

export interface TaskResultEnvelope {
  readonly schemaVersion: typeof TASK_RESULT_VERSION;
  readonly kind: 'taskResult';
  readonly outcome: 'succeeded';
  readonly actionId: string;
  /** True when Retry found the committed Task: "Already done." */
  readonly replayed: boolean;
  readonly steps: readonly TaskStepOutcome[];
  readonly trust: {
    readonly invocationId: string;
    readonly changeDocumentId: string;
    readonly domainEventId: string;
    readonly outboxId: string;
  };
}

/** The provider's side: one held transaction for the whole Task. */
export interface TaskRunRequest {
  readonly view: RequestRuntimeView;
  readonly actionId: string;
  readonly idempotencyKey: string;
  readonly inputDigest: string;
  readonly channel: 'UI' | 'AGENT' | 'API';
  readonly policyVersion: string;
  readonly policyEvaluatorVersion: string;
  readonly record: { readonly entityId: string; readonly recordId: string };
  readonly identities: TaskStepPlan['identities'];
}

export interface TaskRunReceipt {
  readonly replayed: boolean;
  readonly steps: readonly TaskStepOutcome[];
  readonly trust: TaskResultEnvelope['trust'];
}

export interface StoredTaskReceipt {
  readonly inputDigest: string;
  readonly principalId: string;
  readonly steps: readonly TaskStepOutcome[];
  readonly trust: TaskResultEnvelope['trust'];
}

/**
 * A Task was not done. Nothing it did is kept: the transaction rolled back.
 * `stepId` names the step that stopped it; `code` is that step's refusal.
 */
export class TaskRefusedError extends Error {
  readonly code: string;
  override readonly name = 'TaskRefusedError';
  constructor(
    readonly actionId: string,
    readonly stepId: string | null,
    code: string,
    override readonly cause: unknown,
    /** True only when COMMIT itself could not be confirmed (§9). */
    readonly commitUncertain = false,
  ) {
    super(
      `task ${actionId} was not done at ${stepId ?? 'its start'}: ${code}${
        cause instanceof Error ? ` (${cause.name}: ${cause.message})` : ''
      }`,
    );
    this.code = code;
  }
}

/** RFC 4122 name-based UUID (version 5, SHA-1) under a UUID namespace. */
export function taskUuidV5(namespace: string, name: string): string {
  const ns = Buffer.from(namespace.replace(/-/gu, ''), 'hex');
  if (ns.length !== 16) throw new TypeError('namespace is not a UUID');
  const hash = createHash('sha1')
    .update(ns)
    .update(Buffer.from(name, 'utf8'))
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Each step's request key derives from `K`: a Retry runs the same keys. */
export function taskStepKey(taskKey: string, stepId: string): string {
  return taskUuidV5(taskKey, `northstar.task-step/v1\u0000${stepId}`);
}

/** Read a field of a step's read-back record the way the page reads one. */
export function taskRecordValue(
  record: {
    readonly recordId: string;
    readonly revision: number;
    readonly values?: Readonly<Record<string, unknown>>;
  } | null,
  field: string,
): ImmutableJsonValue {
  if (!record) return null;
  if (field === 'recordId') return record.recordId;
  if (field === 'revision') return record.revision;
  const value = record.values?.[field];
  return (value ?? null) as ImmutableJsonValue;
}
