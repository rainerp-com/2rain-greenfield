import type { TrustedSemanticOperationInvocation } from './semantic-operation-gateway.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

export interface ImportReviewTerms {
  jobId: string;
  revision: number;
  artifactSha256: string;
  mappingHash: string;
  rowCount: number;
  rehearsalResultDigest: string;
}
export interface ImportRowFinding {
  row: number;
  outcome: string;
  column?: number | null;
  header?: string;
  reason?: string;
  code?: string;
  message?: string;
  fieldAnchors?: readonly string[];
}

export type ImportTaskState =
  | { stage: 'file' }
  | {
      stage: 'map';
      jobId: string;
      revision: number;
      columns: readonly {
        header: string;
        sample: string;
        choice?: string | null;
      }[];
    }
  | {
      stage: 'review';
      jobId: string;
      revision: number;
      rows: readonly ImportRowFinding[];
      terms: ImportReviewTerms | null;
    }
  | {
      stage: 'committed';
      receiptId: string;
      records: readonly { row: number; recordId: string; href?: string }[];
    };

export interface RecordImportGateway {
  read(
    view: RequestRuntimeView,
    declarationId: string,
    company: string,
    jobId: string | null,
    editMapping?: boolean,
  ): Promise<ImportTaskState>;
  submit(
    view: RequestRuntimeView,
    declarationId: string,
    company: string,
    form: Readonly<Record<string, string>>,
    invocation: TrustedSemanticOperationInvocation,
  ): Promise<{ jobId: string }>;
}

export class RecordImportRefusal extends Error {
  constructor(
    readonly code: string,
    readonly receiptId?: string,
    cause?: unknown,
    readonly lastEvaluatedRow?: number,
    readonly findings?: readonly ImportRowFinding[],
  ) {
    super(code, { cause });
  }
}
