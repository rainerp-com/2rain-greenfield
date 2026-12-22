import type {
  ColumnProposal,
  ImportField,
  ImportNewFieldType,
} from './import-profile/plan.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

/**
 * AI-IMPORT-S1: one CSV into one record type through its ordinary create, in
 * the person's own name and rights. Stateless: every request carries the file
 * again, nothing is stored before Confirm, and Confirm repeats the whole check.
 */
export const FILE_IMPORT_LIMITS = Object.freeze({
  bytes: 256 * 1024,
  /** What one whole-or-nothing write fits with room to spare (measured). */
  records: 100,
  columns: 64,
  /** The longest text a field holds is 4,000 characters. */
  cellBytes: 8 * 1024,
});

export interface FileImportTarget {
  readonly company: string;
  readonly entityId: string;
  readonly entityLabel: string;
  /** The record type's list, as the page offers it (never an authority). */
  readonly listQueryId: string;
  /** Labels, choices and currencies of the ordinary form's fields. */
  readonly fields: readonly ImportField[];
}

export interface FileImportColumn {
  readonly header: string;
  readonly sample: string;
  readonly proposal: ColumnProposal;
}

export interface FileImportTotal {
  readonly header: string;
  readonly label: string;
  readonly currency: string | null;
  readonly file: string;
  readonly records: string;
  readonly agrees: boolean;
}

export type FileImportState = {
  /** The company the records go into, by its name. */
  readonly company?: string;
} & (
  | { readonly stage: 'file'; readonly problem?: string }
  | {
      readonly stage: 'match';
      /** The fields a column may go to, by the names their owner gave them. */
      readonly fields: readonly {
        readonly fieldId: string;
        readonly label: string;
      }[];
      readonly columns: readonly FileImportColumn[];
      /** The person's own choices when they come back to change them. */
      readonly choices?: readonly (string | null)[];
      readonly rows: number;
      readonly missing: readonly string[];
      readonly problem?: string;
    }
  | {
      readonly stage: 'check';
      readonly toAdd: number;
      readonly already: readonly number[];
      readonly leftOut: readonly {
        readonly row: number;
        readonly kind: string;
      }[];
      readonly refused: readonly {
        readonly row: number;
        readonly header: string | null;
        readonly reason: string;
      }[];
      readonly ignored: readonly string[];
      readonly totals: readonly FileImportTotal[];
      /** Rows that are the same in every cell and not all added before. */
      readonly repeated: readonly (readonly number[])[];
      /** What the person said they are; unanswered, nothing can be added. */
      readonly repeats?: 'each' | 'one';
      /** Amounts written with "$" alone, for the person to confirm once. */
      readonly dollars: readonly {
        readonly header: string;
        readonly label: string;
        /** Null: the field, or each record, does not have one currency. */
        readonly currency: string | null;
      }[];
      /** Confirm was pressed without that confirmation. */
      readonly dollarsUnconfirmed?: true;
      /** Present only when everything shown may be confirmed. */
      readonly token?: string;
      /** The confirmed check no longer matches: this is a fresh one. */
      readonly changed?: true;
    }
  | {
      readonly stage: 'done';
      /** Counted by reading the stored records back after the commit. */
      readonly added: number;
      readonly already: number;
      readonly leftOut: readonly {
        readonly row: number;
        readonly kind: string;
      }[];
      readonly totals: readonly FileImportTotal[];
      /** An earlier press added them; this one added nothing. */
      readonly before?: true;
      /** They are saved, and could not be read back to be counted. */
      readonly uncounted?: true;
    }
);

export interface FileImportFile {
  readonly bytes: Uint8Array;
  /** One per column: a field's id, or null to leave the column out. */
  readonly choices?: readonly (string | null)[];
  /** Rows repeated in the file: each its own record, or one of each. */
  readonly repeats?: 'each' | 'one';
  /** The person confirmed what "$" means in this file. */
  readonly dollars?: boolean;
}

/** One proposed field, drafted and reviewed exactly as the Builder does it. */
export interface FileImportFieldChoice {
  readonly label: string;
  readonly type: ImportNewFieldType;
}
export type FileImportFieldResult =
  | { readonly status: 'invalid'; readonly entityLabel: string }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly field: FileImportFieldChoice;
      readonly token: string;
      save(token: string): Promise<
        | 'saved'
        | 'reused'
        | 'stale'
        | 'refused'
        | { readonly status: 'notSent'; readonly message: string }
        | {
            readonly status: 'saved' | 'reused';
            readonly reviewToken: string;
          }
        | { readonly status: 'saved' | 'reused'; readonly withheld: string }
      >;
      submit(
        token: string,
      ): Promise<
        | 'submitted'
        | 'stale'
        | 'refused'
        | { readonly status: 'notSent'; readonly message: string }
      >;
    };

export interface RecordFileImportGateway {
  /**
   * Whether this record type has a create a file can fill (the List's link).
   * It reads nothing: the List already offers New only to who may create, and
   * every step below asks for the live right again.
   */
  supports(
    view: RequestRuntimeView,
    target: Omit<FileImportTarget, 'company'>,
  ): boolean;
  /** Refuses unless this person may create this record type here now. */
  open(
    view: RequestRuntimeView,
    target: FileImportTarget,
  ): Promise<{ readonly company?: string }>;
  match(
    view: RequestRuntimeView,
    target: FileImportTarget,
    file: FileImportFile,
  ): Promise<FileImportState>;
  check(
    view: RequestRuntimeView,
    target: FileImportTarget,
    file: FileImportFile,
  ): Promise<FileImportState>;
  confirm(
    view: RequestRuntimeView,
    target: FileImportTarget,
    file: FileImportFile,
    token: string,
  ): Promise<FileImportState>;
  /** Null when this person may not propose changes to the application. */
  field?(
    view: RequestRuntimeView,
    entityId: string,
    field: FileImportFieldChoice,
  ): Promise<FileImportFieldResult | null>;
}

/** This person, company or record type offers no import. Says nothing more. */
export class FileImportUnavailable extends Error {}
