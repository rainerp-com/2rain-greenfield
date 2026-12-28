/**
 * What an automation wants a person's yes for, as that person may read it. The
 * page of the automations and the act beside a row of a list ask the same
 * questions here, before the yes and once more with it.
 */
import type { RequestRuntimeView } from './request-runtime-view.js';
import type { TrustedRequestContext } from './request-context.js';
import type { RecordApprovalGateway } from './record-approvals.js';
import { recordReadState, type RecordReadState } from './record-read-state.js';
import { parsePinnedOperationCatalog } from './semantic-operation-gateway.js';
import type { SemanticQueryGateway } from './semantic-query-gateway.js';

export interface ApprovalSelection {
  readonly runId: string;
  readonly cursor: number;
  readonly fence: string;
  readonly digest: string;
}

export interface ApprovalPlan extends ApprovalSelection {
  readonly companyId: string | null;
  readonly operationId: string;
  readonly summary: string;
  readonly input: unknown;
  /** BATCH-250A: the operator may not read the record; no inputs, no Approve. */
  readonly valuesHidden?: true;
  /**
   * BATCH-250A fix (review M2-b, M2-c, M2-d): why, when the page's read
   * gateway refused it: `policy` may not read, `unavailable` could not be
   * read. The summary is then hidden too.
   */
  readonly readRefused?: 'policy' | 'undeclared' | 'unavailable';
  /**
   * READ-SCOPE-1: the fields of the inputs that this person may not see. Their
   * values are absent, and so is the summary, which may name one; no Approve.
   */
  readonly withheldFieldIds?: readonly string[];
}

const ownerBuilt = (id: string | null) =>
  (id?.split(':')[1] ?? '').split('.')[1]?.startsWith('custom_') === true;

/**
 * BATCH-250A fix (review M2-d, ruling): a waiting workflow step on an
 * owner-built record is shown and approved only if the operator may read that
 * record, asked of the same read gateway as the record page (the record
 * type's get query as this person, narrowed reads included). A step on a
 * record not written yet asks the type's read in the step's company. Null:
 * not a step on an owner-built record (no question asked, as built). An
 * operation the live release no longer has fails closed.
 */
export async function workflowStepReadState(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
  plan: Pick<ApprovalPlan, 'operationId' | 'companyId' | 'input'>,
): Promise<RecordReadState | null> {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === plan.operationId);
  if (!operation) return ownerBuilt(plan.operationId) ? 'unavailable' : null;
  if (operation.effect.kind === 'registeredCapabilityEffect') return null;
  const recordType = operation.effect.entity.targetId;
  if (!ownerBuilt(recordType)) return null;
  // A create's input may carry the new record's ID before it exists; the
  // type's read is asked for it, not the record.
  const recordId =
    operation.effect.kind === 'createRecordEffect'
      ? null
      : (plan.input as { recordId?: unknown } | null)?.recordId;
  return recordReadState(queries, view, {
    recordType,
    recordId: typeof recordId === 'string' ? recordId : null,
    companyId: plan.companyId,
  });
}

export interface WorkflowApprovalsService {
  worklist(actor: TrustedRequestContext): Promise<{
    readonly approvals: readonly ApprovalPlan[];
    readonly waitingStarts?: readonly {
      readonly instanceId: string;
      readonly workflowId: string;
      readonly disposition: string;
      readonly notBefore: Date;
    }[];
    readonly suspended: readonly {
      readonly runId: string;
      readonly workflowId: string;
      readonly reason: string;
    }[];
  }>;
  decide(
    actor: TrustedRequestContext,
    selection: ApprovalSelection,
    decision: 'APPROVED' | 'DECLINED',
  ): Promise<boolean>;
  remedy(
    actor: TrustedRequestContext,
    runIds: readonly string[],
    action: 'retry' | 'cancel',
  ): Promise<
    readonly { readonly runId: string; readonly outcome: string }[] | null
  >;
}

/**
 * BATCH-250A fix (review M2-b, M2-c): a workflow step on a record the
 * operator may not read, or that could not be read. No owner is named: who
 * else may approve a workflow step is not known here.
 */
export const WORKFLOW_READ_REQUIRED_SENTENCE =
  'You may not read this record, so you cannot approve this step. You can decline it; another person who may read the record and approve workflow steps approves it.';
export const WORKFLOW_READ_UNAVAILABLE_SENTENCE =
  'This record could not be read just now, so this step cannot be approved. Try again in a moment, or decline it.';

/** READ-RIGHT-1: nothing in the release reads a record of that type. */
export const WORKFLOW_READ_UNDECLARED_SENTENCE =
  'This application has nothing that reads a record of this type for a person, so nobody can approve this step. You can decline it.';
export const WORKFLOW_READ_REFUSALS = {
  policy: [
    'A step on a record you may not read',
    'you may not read this record',
    WORKFLOW_READ_REQUIRED_SENTENCE,
  ],
  undeclared: [
    'A step on a record nobody can read here',
    'nobody can read this record here',
    WORKFLOW_READ_UNDECLARED_SENTENCE,
  ],
  unavailable: [
    'A step on a record that could not be read just now',
    'this record could not be read just now',
    WORKFLOW_READ_UNAVAILABLE_SENTENCE,
  ],
} as const;

/** The plan as this person may read it, by the question that the approvals of
 * records ask (READ-SCOPE-1): without the values they may not see, which it
 * names; null when it is about somebody else's record, which is nothing to them,
 * as one that does not exist. */
export const planAsRead = async (
  view: RequestRuntimeView,
  approvals: Pick<RecordApprovalGateway, 'readStep'> | undefined,
  plan: ApprovalPlan,
): Promise<ApprovalPlan | null> => {
  const read = await approvals?.readStep?.(view, plan);
  return read === undefined
    ? plan
    : read && {
        ...plan,
        ...(read.withheldFieldIds ? { ...read, summary: '' } : {}),
      };
};
