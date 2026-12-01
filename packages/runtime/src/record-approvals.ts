import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';

export interface RecordApprovalRequest {
  readonly approvalId: string;
  readonly kind: 'move' | 'change';
  readonly recordId: string;
  readonly companyId: string | null;
  readonly operationId: string;
  readonly requestedBy: string;
  readonly input: Readonly<Record<string, ImmutableJsonValue>> | null;
}

export interface RecordApprovalGateway {
  submit(
    view: RequestRuntimeView,
    operationId: string,
    input: Readonly<Record<string, ImmutableJsonValue>>,
  ): Promise<string>;
  worklist(view: RequestRuntimeView): Promise<readonly RecordApprovalRequest[]>;
  decide(
    view: RequestRuntimeView,
    approvalId: string,
    decision: 'APPROVED' | 'DECLINED',
    reason: string,
  ): Promise<
    'decided' | 'notDecidable' | 'selfRefused' | 'alreadyDecided' | 'stale'
  >;
}
