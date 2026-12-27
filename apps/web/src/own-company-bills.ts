import type {
  OwnBillCell,
  OwnBillStop,
  OwnCompanyBills,
} from '../../../packages/postgres-provider/src/own-company-bills.js';

/**
 * INTERCO-BILL-1: the words of a bill between our own companies, and what its
 * forms send. The pages are in surface-runtime.ts, the reads and the press in
 * `postgres-provider/src/own-company-bills.ts`. A page asks for these only with
 * an answer in hand that names the other company: without one it says nothing.
 */
export const OWN_COMPANIES = 'ownCompanies';
export const OWN_NAMES_STEP = 'ownNamesStep';
export const OWN_BILL_STEP = 'ownBillStep';
export const OWN_BILL_KEY = 'ownBillKey';
export const OWN_BILL_DIGEST = 'ownBillDigest';
export type OwnCompanyBillsGateway = OwnCompanyBills;

/** Why an invoice makes no bill, and the way out. */
export const ownBillStopWords = (
  why: OwnBillStop,
  buyer: string,
  most: number,
): string =>
  ({
    billStands: `This invoice has its bill in ${buyer} already. It is made once.`,
    notIssued:
      'Only an issued invoice becomes a bill. Issue it first; one that was voided makes none.',
    taxed: `This invoice was worked out for tax, or one of the two companies is registered for sales tax. How tax between your own companies is treated is for your accountant to say, so no bill is made. Enter the bill in ${buyer} by hand.`,
    otherCurrency: `This invoice is in another currency than the books of the two companies. Nothing is converted, so no bill is made. Enter the bill in ${buyer} by hand.`,
    noLines: `This invoice has no lines to copy. Enter the bill in ${buyer} by hand.`,
    tooManyLines: `This invoice has more than ${String(most)} lines, more than one press copies. Enter the bill in ${buyer} by hand.`,
    supplierMissing: `Nobody has said yet which supplier in ${buyer} stands for this company. Say it in ${buyer}, on “Our own companies” beside the list of its invoices.`,
  })[why];

export interface OwnBillWords {
  readonly invoice: string;
  readonly seller: string;
  readonly buyer: string;
  readonly billLabel: string;
  readonly supplier: string;
  /** What a link names, for this person. */
  readonly named: (cell: OwnBillCell) => string;
  readonly back: string;
}

// ---- Which record is which company ---------------------------------------------

/** One name to give: our company, as what, and which kind of record. */
export interface OwnNameRow {
  readonly company: string;
  readonly companyName: string;
  readonly side: 'customer' | 'supplier';
  readonly entity: string;
  /** The label of that kind of record, where there are several. */
  readonly kind: string | null;
  /** What stands named now. */
  readonly record: string | null;
  readonly name: string;
}
export const ownNameField = (at: number) => `ownName_${String(at)}`;
export const ownRecordField = (at: number) => `ownRecord_${String(at)}`;

export interface OwnNameChange {
  readonly at: number;
  readonly row: OwnNameRow;
  readonly record: string | null;
  readonly name: string;
}
