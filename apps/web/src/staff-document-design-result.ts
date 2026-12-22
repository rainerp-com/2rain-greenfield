import type { DocumentTemplateTarget } from '../../../packages/customization/src/targets.js';
import type { DocumentDesignPreview } from '../../../packages/runtime/src/document-gateway.js';

/**
 * OWNER-PRINT-1: what the design provider answers one signed-in request with
 * (`packages/postgres-provider/src/staff-document-design.ts`). The web host
 * carries only the person's choices and these tokens.
 */
export interface StaffDocumentDesignResult {
  readonly target: DocumentTemplateTarget;
  readonly refusal?: string;
  readonly shown?: DocumentDesignPreview | { readonly unavailable: string };
  readonly draft?: {
    readonly token: string;
    save(
      token: string,
    ): Promise<'stale' | Exclude<DesignOutcome, { status: 'submitted' }>>;
    submit(
      token: string,
    ): Promise<
      | 'submitted'
      | 'stale'
      | 'refused'
      | { readonly status: 'notSent'; readonly message: string }
    >;
  };
}

export type DesignOutcome =
  | { readonly status: 'saved' | 'reused'; readonly reviewToken: string }
  | { readonly status: 'saved' | 'reused'; readonly withheld: string }
  | { readonly status: 'submitted' }
  | { readonly status: 'refused' | 'notSent'; readonly message: string };
