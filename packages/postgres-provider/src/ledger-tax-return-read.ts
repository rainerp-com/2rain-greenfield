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
});
const document = z.object({
  event: z.enum(['issue', 'withdrawal']),
  day,
  taxPoint: day,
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

/** The parsed page, or null for a refusal, a narrow answer or a bad shape. */
export function taxReturnFigures(raw: unknown): TaxReturnPage | null {
  const parsed = page.safeParse(raw);
  return parsed.success ? parsed.data : null;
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

/** True when every tie-out row and the coverage count are clean. */
export function taxReturnTies(p: TaxReturnPage): boolean {
  return (
    p.coverage.documentsWithoutEntry === 0 &&
    p.coverage.withdrawalsWithoutEntry === 0 &&
    p.unattributed.length === 0 &&
    p.tieOut.every((r) => /^-?0(\.0+)?$/u.test(r.difference))
  );
}
