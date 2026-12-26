/**
 * REPAIR-EDGES-1: what was invoiced from a record, and which records a bill
 * or invoice was raised from. Only for the person who asked: every figure is
 * read through their own queries, and `withheld` carries no number.
 */
export type RecordInvoiced =
  | { readonly status: 'withheld' }
  | {
      readonly status: 'ready';
      /** Before tax. Voided invoices are in neither figure. */
      readonly totals: readonly {
        readonly currency: string;
        readonly invoiced: string;
        readonly draft: string;
        /** SECTIONS-ONE-BILL-1: what issued credit notes took back of the
         * issued lines; null when the person may not read them. */
        readonly credited: string | null;
        /** What of the issued lines, less their credits, names this record as
         * the one it is for: the books hold that much of it already. */
        readonly booked: string;
      }[];
      readonly invoices: readonly {
        readonly entityId: string;
        readonly recordId: string;
        /** Null until it is issued. */
        readonly number: string | null;
        readonly currency: string;
        readonly amount: string;
        readonly issued: boolean;
      }[];
    };
