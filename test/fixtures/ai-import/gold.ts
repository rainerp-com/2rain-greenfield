/**
 * AIM-0: the shape of the gold answers the AI-import eval (AIM-9) and the
 * profiler tests (AIM-1b) score against. Written once per business as
 * `<business>/gold.json`; the business module is the source.
 *
 * Row numbers are physical and 1-based: the CSV record number (header = 1) or
 * the worksheet row; for a PDF, the table row on the page (header = 1).
 * Existing targets name released first-party entities and fields by their
 * short id under `northstar.app:entity.` / `northstar.app:field.`.
 */
import type { CustomFieldType } from '../../../packages/customization/src/patch.js';

export const GOLD_SCHEMA_VERSION = 1;

/** Every case the design (AI-IMPORT §12, design-read amendment 5) asks the
 * corpus to hold. The corpus test proves each is present at least once. */
export const REQUIRED_CASES = [
  'bom-crlf',
  'folded-duplicate-key',
  'exact-duplicate-row',
  'blank-key',
  'secret-column',
  'secret-canary',
  'leading-zeros',
  'prose-sheet',
  'empty-sheet',
  'report-title-rows',
  'subtotal-rows',
  'grand-total-row',
  'formula-total-row',
  'thousands-grouping',
  'ambiguous-date-column',
  'month-first-date-column',
  'day-first-date-column',
  'excel-serial-dates',
  'unknown-reference',
  'partly-paid-open-vs-gross',
  'unknown-sku',
  'negative-quantity',
  'two-locations',
  'non-base-unit-stock',
  'pdf-table',
  'pdf-not-data',
  'second-company-same-key',
  'second-tenant-same-key',
  'no-key-column',
  'resorted-keyless',
  're-export-plus-one-row',
  'choice-like-new-field',
  'value-map-onto-choice',
  'new-record-type',
  'line-table',
  'lifecycle-status',
  'prompt-injection-cell',
  'semicolon-decimal-comma',
  'mixed-units-column',
  'type-miss-cell',
  'arithmetic-mismatch-row',
  'link-by-name',
  'file-total-disagrees',
  'keyless-money-refused',
  'below-threshold-relation',
  'ragged-row',
  'same-key-duplicate',
  'signature-column',
  'add-choice-existing-field',
  're-export-update-by-key',
] as const;
export type CorpusCase = (typeof REQUIRED_CASES)[number];

export type BusinessShape =
  'distribution' | 'fabrication' | 'rental-repair' | 'logistics' | 'handyman';

export type ColumnType =
  | 'text'
  | 'integer'
  | 'decimal'
  | 'money'
  | 'date'
  | 'boolean'
  | 'choiceLike'
  | 'empty';

/** What the right mapping does with a column. */
export type Disposition =
  | {
      readonly kind: 'field';
      readonly field: string;
      readonly alsoAccept?: readonly string[];
      /** Source value -> released choice label, for a choice field. */
      readonly valueMap?: Readonly<Record<string, string>>;
      /** Source values that become new choices on the existing choice field
       * (`addChoice`, AI-IMPORT §4), never mapped onto an existing label. */
      readonly addChoices?: readonly string[];
    }
  | {
      readonly kind: 'newField';
      readonly label: string;
      readonly type: CustomFieldType;
      readonly choices?: readonly string[];
    }
  | {
      readonly kind: 'link';
      /** A table id in this corpus, or `release:<entity>` for existing data. */
      readonly to: string;
      readonly toColumn: string;
    }
  /** The column holds the state of a new type's declared lifecycle. */
  | { readonly kind: 'lifecycle' }
  | { readonly kind: 'openingQuantity' }
  | { readonly kind: 'openingUnitCost' }
  | { readonly kind: 'openAmount' }
  | { readonly kind: 'grossEvidence' }
  /** A record of a released related type (e.g. party_address) per row. */
  | {
      readonly kind: 'relatedRecord';
      readonly type: string;
      readonly field: string;
    }
  | { readonly kind: 'skip'; readonly reason: string };

export interface ColumnGold {
  readonly header: string;
  readonly type: ColumnType;
  readonly map: Disposition;
  readonly key?: boolean;
  readonly secret?: boolean;
  /** A signature, consent or approval column: an import never writes one
   * (AI-IMPORT §4 [A13]), so it is always `skip`. */
  readonly signature?: boolean;
  /** Other dispositions an eval scores as right (two answers are right). */
  readonly alternatives?: readonly Disposition[];
  /** Money: whether the amount is the document's gross or what is still open. */
  readonly money?: {
    readonly currency: string;
    readonly kind: 'gross' | 'open' | 'price' | 'cost' | 'other';
  };
  /** Dates: the order the column proves, or `ambiguous` (never guessed). */
  readonly dateOrder?:
    'iso' | 'monthFirst' | 'dayFirst' | 'ambiguous' | 'excelSerial';
  /** The row whose value decides the order (a day above 12). */
  readonly dateEvidenceRow?: number;
  readonly decimalSeparator?: '.' | ',';
  readonly leadingZeros?: boolean;
}

export type RowReason =
  | 'title'
  | 'blank'
  | 'groupHeader'
  | 'subtotal'
  | 'grandTotal'
  | 'blankKey'
  | 'unknownReference'
  | 'negativeQuantity'
  | 'nonBaseUnit'
  | 'typeMiss'
  | 'arithmeticMismatch'
  | 'wrongColumnCount';

export interface TableGold {
  readonly id: string;
  readonly file: string;
  readonly sheet?: string;
  readonly page?: number;
  readonly company: string;
  readonly kind:
    | 'existingType'
    | 'newRecordType'
    | 'lineTableOf'
    | 'notData'
    | 'aiReadTable';
  /** existingType: released entity short id. */
  readonly type?: string;
  readonly newType?: {
    readonly label: string;
    readonly lifecycle?: readonly string[];
  };
  readonly lineOf?: string;
  readonly purposes: readonly (
    'master' | 'document' | 'openingOpenItems' | 'openingStock' | 'reference'
  )[];
  readonly headerRow: number | null;
  /** Columns forming the source key, or null when the file has none. */
  readonly sourceKey: readonly string[] | null;
  /** False when re-sorting the file would change which row is which. */
  readonly stableRowIdentity: boolean;
  /** Rows below the header (or all rows when there is none). */
  readonly dataRows: number;
  /** Rows that become records once each duplicate group keeps one row;
   * zero when the table is refused. */
  readonly importRows: number;
  /** The whole table is refused: documents and money rows without a source
   * key (AI-IMPORT §4 [A12], `aiImport.noSourceKey`). */
  readonly refused?: 'noSourceKey';
  /** Rows never imported, or held out until a person decides. Rows 2..n of a
   * duplicate group are NOT listed here: `duplicateGroups` is the one place a
   * duplicate is stated, and totals exclude rows 2..n of every group. */
  readonly nonImportRows: readonly {
    readonly row: number;
    readonly reason: RowReason;
  }[];
  readonly duplicateGroups: readonly {
    readonly rows: readonly number[];
    readonly kind: 'exact' | 'sameKey' | 'foldedKey';
  }[];
  /** A row whose `total` is not the sum of its `parts` is held
   * `arithmeticMismatch`; the test recomputes every row. */
  readonly arithmetic?: {
    readonly total: string;
    readonly parts: readonly string[];
  };
  readonly totals: readonly {
    readonly column: string;
    readonly currency: string;
    /** The file's own total row value, when it has one. */
    readonly fileTotal: string | null;
    /** Where the file states its total: its TOTAL row (default) or a PDF
     * footer line (an AI-read source total, confirmed by a person). */
    readonly fileTotalFrom?: 'totalRow' | 'footer';
    readonly sumOfRows: string;
    readonly excluded: string;
    readonly imported: string;
    /** Which figure reconciliation must use (amendment 19). */
    readonly reconcileOn:
      'fileTotal' | 'sumOfRowsUnchecked' | 'notReconciled' | 'personResolves';
    /** Value totals: the sum is of this quantity column times `column`. */
    readonly quantityColumn?: string;
  }[];
  /** Opening stock: per item and location, base-unit quantity to the unit
   * (design-read amendment 24). A table with no location column puts every
   * row in `defaultLocation`. */
  readonly stock?: {
    readonly itemColumn: string;
    readonly locationColumn: string | null;
    readonly defaultLocation?: string;
    readonly quantityColumn: string;
    /** A unit column whose value must equal the linked item's base unit,
     * else the row is held `nonBaseUnit`. */
    readonly unit?: {
      readonly column: string;
      readonly baseUnitTable: string;
      readonly baseUnitColumn: string;
    };
    readonly expected: readonly {
      readonly item: string;
      readonly location: string;
      readonly quantity: string;
    }[];
  };
  /** A later export of `reExportOf`: keys only it has are `newKeys` (one
   * import each), every other row links to the original (`linkedRows`), and
   * of those the rows whose content changed are `updatedKeys` (update by key,
   * AI-IMPORT §7.1). */
  readonly reExportOf?: string;
  readonly newKeys?: readonly string[];
  readonly linkedRows?: number;
  readonly updatedKeys?: readonly string[];
  /** The same rows as `resortOf` in another order (a keyless re-sort). */
  readonly resortOf?: string;
  readonly columns: readonly ColumnGold[];
}

export interface RelationGold {
  readonly from: { readonly table: string; readonly column: string };
  readonly to: { readonly table: string; readonly column: string };
  /** Distinct source values with no match (after case and space folding). */
  readonly misses: readonly string[];
  /** Whether the relation becomes a link. A link holds every row carrying a
   * miss as `unknownReference` (one rule, every table) and needs >= 95% of the
   * distinct source values contained (AI-IMPORT §3); an unlinked relation is
   * below that threshold and holds nothing. */
  readonly linked: boolean;
  /** A linked relation below 95% that the design's own fixture requires;
   * names why. Filed for AIM-1b in the AIM-0 record. */
  readonly thresholdException?: string;
}

export interface FileGold {
  readonly path: string;
  readonly format: 'csv' | 'xlsx' | 'pdf';
  readonly sha256: string;
  readonly bytes: number;
  readonly company: string;
  readonly note: string;
}

export interface BusinessGold {
  readonly schemaVersion: typeof GOLD_SCHEMA_VERSION;
  readonly business: string;
  readonly name: string;
  readonly shape: BusinessShape;
  readonly currency: string;
  readonly booksStart: string;
  readonly companies: readonly {
    readonly id: string;
    readonly label: string;
    readonly tenant: 'primary' | 'other';
  }[];
  /** Released data the corpus assumes exists before the import. */
  readonly assumedExisting: readonly {
    readonly type: string;
    readonly key: string;
  }[];
  readonly files: readonly FileGold[];
  readonly tables: readonly TableGold[];
  readonly relations: readonly RelationGold[];
  /** The Customize changes a correct plan proposes, in plain words. */
  readonly proposedChanges: readonly string[];
  /** Values that must never reach a model request (secret canaries). */
  readonly canaries: readonly string[];
  readonly cases: readonly CorpusCase[];
}
