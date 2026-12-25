/**
 * SALES-TAX-T3A: why an invoice or credit with sales tax was not issued, in
 * words. Fixed sentences: the database's text and its IDs never reach a page.
 */
const NOTHING = 'Nothing was issued.';
const SETUP = 'Ask the person who sets up your accounts';

const SENTENCES: Readonly<Record<string, string>> = Object.freeze({
  'tax.lineCodeMissing': `A line has no tax code, or one that is not written as on the list of tax codes. Correct it, then issue again. ${NOTHING}`,
  'tax.codeUnavailable': `A line names a tax code that is not on the list of tax codes. Correct it on the line, or ${SETUP.toLowerCase()} to enter that code. ${NOTHING}`,
  'tax.codeInactive': `A line names a tax code that is no longer used. Choose another one on the line. ${NOTHING}`,
  'tax.noVersionInForce': `A tax code on this document has no rate yet on the day the tax counts from. Check the date, or ${SETUP.toLowerCase()} to enter the rate from that day. ${NOTHING}`,
  'tax.companyNotRegistered': `This company has no tax number for a tax on this document on that day, so it cannot charge it. ${SETUP} to enter the tax number. ${NOTHING}`,
  'tax.registrationChanged': `A tax number of this company was changed at this moment. Issue it again. ${NOTHING}`,
  'tax.taxPointMissing': `The document has no date for its tax. Fill in the date, then issue again. ${NOTHING}`,
  'tax.ruleChanged': `A tax rule or the place of a line was changed at this moment. Look at the invoice again, then issue it. ${NOTHING}`,
  'tax.exemptionInvalid': `A line says it is not taxed but not why, or for which tax. Fill in both, or neither. ${NOTHING}`,
  'tax.exemptionUnmatched': `A line is marked as not taxed for a tax its code does not have. Correct the line. ${NOTHING}`,
  'tax.creditedDocumentUnavailable': `This credit names a line of another invoice, or one in another currency. Choose lines of the invoice it is for. ${NOTHING}`,
  'tax.creditOverDocument': `This credit would give back more tax than its invoice has left. Look at the other credits of that invoice. ${NOTHING}`,
});

export function documentTaxRefusal(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const key = /^tax\.[A-Za-z]+$/u.exec(error.message)?.[0];
  if (key) return SENTENCES[key] ?? null;
  // The database adds the ID of the tax; the sentence does not repeat it.
  return /^ledger\.unmappedRole: northstar\.ledger:role\.tax_payable \S+$/u.test(
    error.message,
  )
    ? `No account is set up for a tax on this document. ${SETUP} to choose the account of each tax. ${NOTHING}`
    : null;
}
