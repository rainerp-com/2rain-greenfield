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
    'decided' | 'notDecidable' | 'selfRefused' | 'alreadyDecided' | 'stale'
  >;
}
