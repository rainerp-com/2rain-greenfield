import { z } from 'zod';

/**
 * ACCT-TAX-RETURN-1: the typed shape of platform.ledger_tax_return (migration
 * 0138) and the GST/HST return line labels. Read only: nothing here files a
 * return or posts. Amounts stay exact decimal strings from SQL; this module
 * never converts them to floating point.
 */
const decimal = z.string().regex(/^-?\d+(\.\d+)?$/u);
const day = z.iso.date();

const gst = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/u),
  registrationId: z.uuid().nullable(),
  registrationNumber: z.string().nullable(),
  line101: decimal,
  line103: decimal,
  line104: decimal,
  line105: decimal,
  line106: decimal,
  line107: decimal,
  line108: decimal,
  line109: decimal,
  taxableBase: decimal,
  exemptBase: decimal,
  nonRecoverable: decimal,
});
const pst = z.object({
  currency: z.string(),
  jurisdictionId: z.string(),
  jurisdiction: z.string(),
  componentId: z.string(),
  registrationId: z.uuid().nullable(),
  registrationNumber: z.string().nullable(),
  taxableSales: decimal,
  exemptSales: decimal,
  collected: decimal,
  paidOnPurchases: decimal,
  selfAssessed: z.null(),
});
const tie = z.object({
  currency: z.string(),
  componentId: z.string(),
  roleId: z.enum([
    'northstar.ledger:role.tax_payable',
    'northstar.ledger:role.tax_recoverable',
  ]),
  evidence: decimal,
  ledger: decimal,
  difference: decimal,
  /** The part of the difference explained by documents listed in `timing`. */
  timing: decimal,
  /** difference minus timing: what no listed document explains. */
  unexplained: decimal,
});
const timing = z.object({
  /** 'return': counted in this period, posted in another; 'ledger': the reverse. */
  inPeriod: z.enum(['return', 'ledger']),
  event: z.enum(['issue', 'withdrawal']),
  day,
  entryDay: day,
  entryNumber: z.string(),
  direction: z.enum(['output', 'input']),
  effect: z.enum(['charge', 'credit']),
  currency: z.string(),
  tax: decimal,
  sourceTypeId: z.string().nullable(),
  recordId: z.uuid().nullable(),
  withheld: z.boolean(),
});
const document = z.object({
  event: z.enum(['issue', 'withdrawal']),
  day,
  taxPoint: day,
  /** The accounting date of the event's journal entry, when it has one. */
  entryDay: day.nullable(),
  direction: z.enum(['output', 'input']),
  effect: z.enum(['charge', 'credit']),
  currency: z.string(),
  subtotal: decimal,
  tax: decimal,
  entryNumber: z.string().nullable(),
  sourceTypeId: z.string().nullable(),
  recordId: z.uuid().nullable(),
  withheld: z.boolean(),
  components: z
    .array(
      z.object({
        componentId: z.string(),
        tax: decimal,
        recoverable: decimal,
        registrationId: z.uuid().nullable(),
      }),
    )
    .nullable(),
});
const page = z.object({
  kind: z.literal('page'),
  meta: z.object({
    company: z.uuid(),
    from: day,
    to: day,
    booksStart: day.nullable(),
    closedThrough: day.nullable(),
    entryCounter: z.string(),
    readInstant: z.string(),
  }),
  coverage: z.object({
    documentsWithoutEntry: z.int().min(0),
    withdrawalsWithoutEntry: z.int().min(0),
  }),
  gst: z.array(gst),
  pst: z.array(pst),
  tieOut: z.array(tie),
  timing: z.array(timing).max(500),
  timingOmitted: z.int().min(0),
  unattributed: z.array(
    z.object({
      currency: z.string(),
      accountId: z.uuid(),
      code: z.string(),
      label: z.string(),
      debitNet: decimal,
    }),
  ),
  documents: z.array(document).max(500),
  documentsOmitted: z.int().min(0),
});
export type TaxReturnPage = z.infer<typeof page>;

/**
 * What the read answered: `refused` (no access, a bad period or an unknown
 * company: the SQL returns NULL), `narrow` (more than the read will carry; a
 * shorter period helps) or the page. A shape this module does not know throws:
 * it is a defect, never an empty return.
 */
export type TaxReturnAnswer =
  | { readonly kind: 'refused' }
  | { readonly kind: 'narrow' }
  | { readonly kind: 'page'; readonly page: TaxReturnPage };

export function taxReturnAnswer(raw: unknown): TaxReturnAnswer {
  if (raw === null || raw === undefined) return { kind: 'refused' };
  if (
    typeof raw === 'object' &&
    (raw as { kind?: unknown }).kind === 'narrow' &&
    Object.keys(raw).length === 1
  )
    return { kind: 'narrow' };
  return { kind: 'page', page: page.parse(raw) };
}

/** The page, or null when the read refused or asked for a narrower period. */
export function taxReturnFigures(raw: unknown): TaxReturnPage | null {
  const answer = taxReturnAnswer(raw);
  return answer.kind === 'page' ? answer.page : null;
}

/**
 * The GST/HST return (CRA GST34) lines this summary fills, by their line
 * numbers. A label map only: 104 and 107 (adjustments) are not recorded in the
 * tax evidence and are always zero here.
 */
export const GST_RETURN_LINES = Object.freeze([
  ['line101', '101', 'Sales and other revenue'],
  ['line103', '103', 'GST/HST collected or collectible'],
  ['line104', '104', 'Adjustments'],
  ['line105', '105', 'Total GST/HST and adjustments for period'],
  ['line106', '106', 'Input tax credits (ITCs) for the current period'],
  ['line107', '107', 'Adjustments'],
  ['line108', '108', 'Total ITCs and adjustments'],
  ['line109', '109', 'Net tax'],
] as const);

/** One registration bucket as labelled return lines. */
export function gstReturnLines(row: TaxReturnPage['gst'][number]) {
  return GST_RETURN_LINES.map(([key, line, label]) => ({
    line,
    label,
    amount: row[key],
  }));
}

/**
 * True when nothing is unexplained: no document without an entry, no
 * component-less tax line, and every tie-out row's unexplained part is zero.
 * Timing (listed per document) is explained and does not make a return unclean.
 */
export function taxReturnTies(p: TaxReturnPage): boolean {
  return (
    p.coverage.documentsWithoutEntry === 0 &&
    p.coverage.withdrawalsWithoutEntry === 0 &&
    p.unattributed.length === 0 &&
    p.tieOut.every((r) => /^-?0(\.0+)?$/u.test(r.unexplained))
  );
}
