import type { TrustedRequestContext } from '@north-star/runtime/request-context';
import type { SurfaceMessageRef } from './message-render.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  recordReadState,
  type RecordReadState,
} from '../../../packages/runtime/src/record-read-state.js';

export const WORKFLOW_APPROVALS_HREF = '/?approvals';

interface ApprovalSelection {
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

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

export async function loadWorkflowApprovals(
  actor: TrustedRequestContext,
  service: WorkflowApprovalsService,
  submission: Readonly<Record<string, string>> | null,
  /** BATCH-250A fix (review M2-b, M2-d): the page's read gateway. */
  readState?: (plan: ApprovalPlan) => Promise<RecordReadState | null>,
  /**
   * READ-SCOPE-1: the plan as this person may read it, by the question that
   * the approvals of records ask; null: it is about somebody else's record,
   * which is nothing to them, as one that does not exist.
   */
  asRead: (plan: ApprovalPlan) => Promise<ApprovalPlan | null> = async (plan) =>
    plan,
) {
  const refusal = async (plan: ApprovalPlan | undefined) => {
    if (!plan) return null;
    if (plan.valuesHidden) return plan.readRefused ?? 'policy';
    const state = readState ? await readState(plan) : null;
    return state === null || state === 'read' ? null : state;
  };
  let message: SurfaceMessageRef | null = null;
  let results: Awaited<ReturnType<WorkflowApprovalsService['remedy']>> = null;
  if (submission) {
    const { action, runId, digest, cursor, fence } = submission;
    if (
      (action === 'approve' || action === 'decline') &&
      runId &&
      uuid.test(runId) &&
      cursor &&
      /^(?:[0-9]|[1-5][0-9]|6[0-3])$/u.test(cursor) &&
      fence &&
      /^[1-9][0-9]{0,18}$/u.test(fence) &&
      BigInt(fence) <= 9223372036854775807n &&
      digest &&
      /^[0-9a-f]{64}$/u.test(digest)
    ) {
      // Approve is refused, before the worker is asked, where the page's
      // read gateway refuses the step's record.
      const plan = (await service.worklist(actor)).approvals.find(
        (one) => one.runId === runId,
      );
      const seen = plan && (await asRead(plan));
      const refused =
        seen === null ||
        (action === 'approve' &&
          (seen?.withheldFieldIds !== undefined || (await refusal(seen))));
      const decided =
        !refused &&
        (await service.decide(
          actor,
          { runId, cursor: Number(cursor), fence, digest },
          action === 'approve' ? 'APPROVED' : 'DECLINED',
        ));
      message = {
        code: decided
          ? 'WORKFLOW_APPROVAL_DECIDED'
          : 'WORKFLOW_APPROVAL_REFUSED',
      };
    } else if (action === 'retry' || action === 'cancel') {
      const runIds = Object.keys(submission)
        .filter((name) => name.startsWith('run-'))
        .map((name) => name.slice(4));
      if (
        runIds.length &&
        runIds.length <= 100 &&
        runIds.every((id) => uuid.test(id))
      )
        results = await service.remedy(actor, runIds, action);
      if (!results) message = { code: 'WORKFLOW_REMEDY_REFUSED' };
    } else {
      message = { code: 'WORKFLOW_APPROVAL_REFUSED' };
    }
  }
  const listed = await service.worklist(actor);
  const mine = (await Promise.all(listed.approvals.map(asRead))).filter(
    (plan) => plan !== null,
  );
  const approvals = await Promise.all(
    mine.map(async (plan): Promise<ApprovalPlan> => {
      const refused = await refusal(plan);
      return refused
        ? {
            ...plan,
            summary: '',
            input: null,
            valuesHidden: true,
            readRefused: refused,
          }
        : plan;
    }),
  );
  const worklist = { ...listed, approvals };
  return { worklist, message, results };
}

export type WorkflowApprovalsData = Awaited<
  ReturnType<typeof loadWorkflowApprovals>
>;
