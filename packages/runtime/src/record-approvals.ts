import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';

export interface RecordApprovalRequest {
  readonly approvalId: string;
  readonly kind: 'move' | 'change';
  readonly recordId: string;
  readonly recordType: string;
  readonly companyId: string | null;
  readonly companyName?: string | null;
  readonly operationId: string;
  readonly requestedBy: string;
  readonly input: Readonly<Record<string, ImmutableJsonValue>> | null;
  readonly targetRecordId?: string;
  readonly reviewedLine?: {
    readonly number: string;
    readonly references: readonly {
      readonly label: string;
      readonly value: string;
    }[];
    readonly fieldLabels: Readonly<Record<string, string>>;
  };
  readonly resolvedDateTimes?: Readonly<Record<string, ImmutableJsonValue>>;
  readonly status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'CONSUMED';
  readonly decidedBy: string | null;
  readonly decisionReason: string | null;
  /**
   * LABOUR-COST-1 (owner ruling 5): true when the person reading the list
   * may not read the record itself. The gateway's worklist and history then
   * carry no staged values, no reviewed line and no resolved times; only a
   * decision made through the gateway reads the stored values, server side.
   */
  readonly valuesHidden?: true;
  /**
   * BATCH-250A fix (review M2-c): why the values are hidden. `policy` (current
   * policy refused the read) is "may not read"; `unavailable` is any other
   * failure to read it, said apart and never as "may not read".
   */
  readonly readRefused?: 'policy' | 'unavailable';
}

/** What a list shown to a person carries for a record they may not read. */
export function withoutHiddenValues(
  request: RecordApprovalRequest,
): RecordApprovalRequest {
  if (!request.valuesHidden) return request;
  const { reviewedLine, resolvedDateTimes, ...rest } = request;
  void reviewedLine;
  void resolvedDateTimes;
  return { ...rest, input: null };
}

export interface RecordApprovalGateway {
  submit(
    view: RequestRuntimeView,
    operationId: string,
    input: Readonly<Record<string, ImmutableJsonValue>>,
    companyId?: string | null,
  ): Promise<string>;
  worklist(view: RequestRuntimeView): Promise<readonly RecordApprovalRequest[]>;
  history(
    view: RequestRuntimeView,
    record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    },
  ): Promise<readonly RecordApprovalRequest[]>;
  decide(
    view: RequestRuntimeView,
    approvalId: string,
    decision: 'APPROVED' | 'DECLINED',
    reason: string,
  ): Promise<
    | 'decided'
    | 'notDecidable'
    | 'selfRefused'
    | 'alreadyDecided'
    | 'stale'
    | 'readRequired'
    | 'readUnavailable'
  >;
}

/**
 * BATCH-250A (LABOUR-COST-1 review M2, ruling): whoever may not read a record
 * cannot approve a change to it, staged change or move alike. They may still
 * decline it. The owner, who may read every record, can approve it only when
 * the request lets its requester decide too or the owner did not ask for it;
 * the page names the owner only where that is true for this request (review
 * fix M2-a). This sentence is that case for a waiting request.
 */
export const APPROVAL_READ_REQUIRED_SENTENCE =
  'You may not read this record, so you cannot approve this request. You can decline it; someone who may read the record approves it, and the owner always can.';

/** BATCH-250A fix (review M2-c): any read failure but a policy denial. */
export const APPROVAL_READ_UNAVAILABLE_SENTENCE =
  'This record could not be read just now, so this request cannot be approved. Try again in a moment.';

/**
 * BATCH-250A fix (review M2-a, M2-c): the one sentence a person who cannot
 * approve a request for want of its read is shown, true for this request.
 * - `requesterMayDecide`: the request's own approval lets its requester
 *   decide (then the owner, who may read every record, always can).
 * - A request already approved offers no Decline, so none is mentioned.
 */
export function approvalReadSentence(
  request: Pick<RecordApprovalRequest, 'readRefused' | 'status'>,
  requesterMayDecide: boolean,
): string {
  const waiting = request.status === 'PENDING';
  if (request.readRefused !== 'policy')
    return waiting
      ? `${APPROVAL_READ_UNAVAILABLE_SENTENCE} You can decline it.`
      : 'This record could not be read just now, so this approval cannot be replaced. Try again in a moment.';
  if (waiting)
    return requesterMayDecide
      ? APPROVAL_READ_REQUIRED_SENTENCE
      : 'You may not read this record, so you cannot approve this request. You can decline it; another person who may read the record, and did not ask for it, must approve it. If there is nobody, decline it and have someone who may read the record ask again.';
  return requesterMayDecide
    ? 'You may not read this record, so you cannot replace this approval. Someone who may read the record can, and the owner always can.'
    : 'You may not read this record, so you cannot replace this approval. Another person who may read the record, and did not ask for it, can.';
}
