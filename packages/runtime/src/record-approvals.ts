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
  >;
}

/**
 * BATCH-250A (LABOUR-COST-1 review M2, ruling): whoever may not read a record
 * cannot approve a change to it, staged change or move alike. They may still
 * decline it. Someone who may read it approves; the owner always can.
 */
export const APPROVAL_READ_REQUIRED_SENTENCE =
  'You may not read this record, so you cannot approve this request. You can decline it; someone who may read the record approves it, and the owner always can.';
