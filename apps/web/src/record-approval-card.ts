/**
 * What a person is shown before they decide a record approval: the action or
 * change by name, the line, who asked and the proposed values, then the form.
 * The Record approvals page and the record page's own rail share it, so
 * neither offers Approve without saying what is approved (OWNER-APPROVER-1).
 */
import { SavedDateTimeSchema } from '../../../packages/canonical-model/src/date-time-field.js';
import {
  approvalDeciderSentence,
  approvalReadSentence,
  type RecordApprovalRequest,
} from '../../../packages/runtime/src/record-approvals.js';
import type { RegisteredOperationDefinition } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml as h } from './html.js';

/** The label the application's own screens give each field, by field ID. */
export function recordApprovalFieldLabels(
  view: RequestRuntimeView | undefined,
): ReadonlyMap<string, string> {
  type Placed = { fieldId?: unknown; label?: unknown };
  const surfaces = (
    view?.projections.surface.payload as
      | {
          surfaces?: readonly {
            form?: { fields?: readonly Placed[] };
            documentEditor?: { headerFields?: readonly Placed[] };
          }[];
        }
      | undefined
  )?.surfaces;
  const labels = new Map<string, string>();
  for (const surface of surfaces ?? [])
    for (const { fieldId, label } of [
      ...(surface.form?.fields ?? []),
      ...(surface.documentEditor?.headerFields ?? []),
    ])
      if (typeof fieldId === 'string' && typeof label === 'string')
        labels.set(fieldId, label);
  return labels;
}

const operationOf = (
  operations: readonly RegisteredOperationDefinition[],
  request: RecordApprovalRequest,
) =>
  operations.find((candidate) => candidate.operationId === request.operationId);

export function recordApprovalLabel(
  operations: readonly RegisteredOperationDefinition[],
  request: RecordApprovalRequest,
): string {
  return (
    operationOf(operations, request)?.label ??
    (request.kind === 'move' ? 'Action' : 'Record change')
  );
}

const row = (label: string, value: string, attribute = '') =>
  `<div><dt>${h(label)}</dt><dd${attribute}>${h(value)}</dd></div>`;

/** The line a request is about, when it is not the record itself. */
export function recordApprovalTarget(request: RecordApprovalRequest): string {
  return request.reviewedLine
    ? row('Line', request.reviewedLine.number) +
        request.reviewedLine.references
          .map(({ label, value }) => row(label, value))
          .join('')
    : request.targetRecordId && request.targetRecordId !== request.recordId
      ? row('Target record', request.targetRecordId)
      : '';
}

/** Who asked, and every proposed value (or why none is shown). */
export function recordApprovalFacts(
  request: RecordApprovalRequest,
  labels: ReadonlyMap<string, string>,
): string {
  const values =
    request.kind === 'change' ? request.input?.patch : request.input;
  const inputs =
    values && typeof values === 'object' && !Array.isArray(values)
      ? Object.entries(values)
          .map(([field, value]) => {
            const label =
              request.reviewedLine?.fieldLabels?.[field] ??
              labels.get(field) ??
              field.split(':field.').at(-1)!.replaceAll('_', ' ');
            const dateTime = SavedDateTimeSchema.safeParse(
              request.resolvedDateTimes?.[field],
            ).data;
            const display = dateTime
              ? `${dateTime.civil.replace('T', ' ')} ${dateTime.zone} (${dateTime.instant})`
              : typeof value === 'string'
                ? value
                : value === null
                  ? '—'
                  : JSON.stringify(value);
            return row(label, display, ` data-approval-field="${h(field)}"`);
          })
          .join('')
      : request.valuesHidden
        ? row(
            'Proposed values',
            request.readRefused === 'policy'
              ? 'Not shown: you may not read this record.'
              : 'Not shown: this record could not be read just now.',
            ' data-approval-values-hidden',
          )
        : '';
  return (
    row('Requested by', request.requestedByName ?? request.requestedBy) + inputs
  );
}

/** What the request says about who decides or decided it, or nothing. */
export function recordApprovalDecider(request: RecordApprovalRequest): string {
  const sentence = approvalDeciderSentence(request);
  return sentence ? `<p data-approval-decider>${h(sentence)}</p>` : '';
}

/**
 * The decision form. BATCH-250A (review M2): no Approve for a record the
 * person may not read; Decline stays, and the sentence says who approves. The
 * owner is named only where the owner truly can approve this request.
 */
export function recordApprovalForm(
  operations: readonly RegisteredOperationDefinition[],
  request: RecordApprovalRequest,
  attribute = '',
): string {
  type MayDecide = { readonly requesterMayDecide?: boolean };
  const operation = operationOf(operations, request);
  const requesterMayDecide =
    (operation as { readonly changeApproval?: MayDecide } | undefined)
      ?.changeApproval?.requesterMayDecide ??
    (operation?.effect as { readonly approval?: MayDecide } | undefined)
      ?.approval?.requesterMayDecide ??
    false;
  const replacement = request.status === 'APPROVED';
  const buttons = `${
    request.valuesHidden
      ? `<p data-approval-read-required>${h(approvalReadSentence(request, requesterMayDecide))}</p>`
      : `<button name="decision" value="APPROVED">${replacement ? 'Replace approval' : 'Approve'}</button>`
  }${replacement ? '' : '<button name="decision" value="DECLINED">Decline</button>'}`;
  return `<form method="post" action="/?recordApprovals"${attribute}><input type="hidden" name="approvalId" value="${h(request.approvalId)}"><label>Reason <textarea name="reason" required maxlength="1000"></textarea></label>${buttons}</form>`;
}
