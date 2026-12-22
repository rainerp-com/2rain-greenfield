/**
 * One posting behind a record's profitability figures, as
 * `north_star_internal.ledger_record_pl` returns it (0186, 0202). Its own file
 * because the query gateway's text may not name a capability seam.
 */
export interface RecordProfitabilityPosting {
  readonly entryId: string;
  readonly entryNumber: string;
  readonly line: number;
  readonly day: string;
  readonly kind: string;
  /** COST-OBJECT-SOURCES-1: absent before 0202. */
  readonly source?: 'journal' | 'document' | 'stock';
  readonly accountCode: string;
  readonly currency: string;
  readonly side: 'debit' | 'credit';
  readonly amount: string;
}
