import type { TrustedRequestContext } from '@north-star/runtime/request-context';
import type { SurfaceMessageRef } from './message-render.js';
import type { RecordReadState } from '../../../packages/runtime/src/record-read-state.js';
import {
  workflowStepReadState,
  type ApprovalPlan,
  type WorkflowApprovalsService,
} from '../../../packages/runtime/src/workflow-plans.js';

export const WORKFLOW_APPROVALS_HREF = '/?approvals';

export {
  workflowStepReadState,
  type ApprovalPlan,
  type WorkflowApprovalsService,
};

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
