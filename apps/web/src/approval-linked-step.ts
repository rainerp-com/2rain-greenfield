import {
  approvalStepRefusal,
  approvalStepSentence,
} from '../../../packages/runtime/src/approval-linked-step.js';
import type { RecordApprovalRequest } from '../../../packages/runtime/src/record-approvals.js';
import type { RegisteredOperationDefinition } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { listWholeness } from '../../../packages/customization/src/step-list-words.js';
import { stateLabelFromId } from './linked-step-review.js';

/**
 * ONE-DOOR-1 (b): what the approver reads of the linked step an action also
 * does, on the Record approvals page and in the record page's own rail alike.
 */
const h = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function recordApprovalSteps(
  operations: readonly RegisteredOperationDefinition[],
  request: Pick<RecordApprovalRequest, 'linkedSteps'>,
  /** The record type's name on the application's own pages. */
  typeLabel: (entityId: string) => string,
  /** STEPS-2 (a): what a field, or a choice of it, is called. */
  fieldLabel: (id: string) => string = (id) => stateLabelFromId(id),
  /** STEPS-2: how the page draws the figures a step posts. */
  table?: (
    columns: readonly string[],
    rows: readonly (readonly string[])[],
  ) => string,
): string {
  const steps = request.linkedSteps ?? [];
  // STEPS-1: the approver reads every step, in the order they run.
  const told = steps
    .map(
      (step, at) =>
        `<p data-approval-linked-step="${step.access}">${steps.length > 1 ? `Step ${String(at + 1)} of ${String(steps.length)}. ` : ''}${h(
          approvalStepSentence(step, operations, {
            target: typeLabel(step.targetEntityId),
            state: (stateId) => stateLabelFromId(stateId, step.targetEntityId),
            listed: steps.length > 1,
            field: fieldLabel,
          }),
        )}</p>${table ? figureTables(step.figures, table) : ''}`,
    )
    .join('');
  return steps.length > 1
    ? `${told}<p data-approval-steps-together>The action and its steps are one confirmation. ${listWholeness(steps.some(({ whenRefused }) => whenRefused !== undefined))}</p>`
    : told;
}

/** Why Approve is withheld for the step's sake, or null. */
export const recordApprovalStepRefusal = (
  request: Pick<RecordApprovalRequest, 'linkedSteps'>,
): string | null => approvalStepRefusal(request.linkedSteps);

/** Each readable linked record's display name, under the reader's own read. */
export async function nameApprovalSteps(
  requests: readonly RecordApprovalRequest[],
  nameOf: (
    entityId: string,
    recordId: string,
    company: string,
  ) => Promise<string | null>,
): Promise<readonly RecordApprovalRequest[]> {
  return Promise.all(
    requests.map(async (request) =>
      request.linkedSteps
        ? {
            ...request,
            linkedSteps: await Promise.all(
              request.linkedSteps.map(async (step) => {
                const name =
                  step.access === 'read' && step.targetRecordId
                    ? await nameOf(
                        step.targetEntityId,
                        step.targetRecordId,
                        request.companyId ?? '',
                      )
                    : null;
                return name ? { ...step, name } : step;
              }),
            ),
          }
        : request,
    ),
  );
}

/** STEPS-2: the figures of a posting step, then the lines of its invoice. */
function figureTables(
  figures: NonNullable<RecordApprovalRequest['linkedSteps']>[number]['figures'],
  table: (
    columns: readonly string[],
    rows: readonly (readonly string[])[],
  ) => string,
): string {
  if (!figures) return '';
  return [
    ...(figures.rows.length ? [table(figures.columns, figures.rows)] : []),
    ...(figures.lines?.tables ?? []).map(
      ({ title, columns, rows, more }) =>
        `<p>${h(title)}</p>${rows.length ? table(columns, rows) : '<p>No lines.</p>'}${more ? `<p>And ${String(more)} more lines.</p>` : ''}`,
    ),
  ].join('');
}
