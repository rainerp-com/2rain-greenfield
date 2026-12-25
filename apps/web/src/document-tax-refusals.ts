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
  'tax.exemptionInvalid': `A line says it is not taxed but not why, or for which tax. Fill in both, or neither. ${NOTHING}`,
  'tax.exemptionUnmatched': `A line is marked as not taxed for a tax its code does not have. Correct the line. ${NOTHING}`,
  'tax.creditedDocumentUnavailable': `This credit names a line of another invoice, or one in another currency. Choose lines of the invoice it is for. ${NOTHING}`,
  'tax.printedUnreadable': `“Tax as printed” cannot be read. Write each tax by its name and its amount with a point, for example “Tax A 5.01; Tax B 2.00”. ${NOTHING}`,
  'tax.printedUnavailable': `This document does not take the tax as printed. ${NOTHING}`,
  'tax.creditOverDocument': `This credit would give back more tax than its invoice has left. Look at the other credits of that invoice. ${NOTHING}`,
});

/** SALES-TAX-T7A: refusals that name a tax or what a person typed. Only these
 * parts of the database's text are used, and the page escapes them. */
const NAMED: Readonly<Record<string, (detail: string) => string>> =
  Object.freeze({
    'tax.printedUnknown': (name) =>
      `“${name}” in “Tax as printed” is no tax on this document. Write each tax by its name on the list of taxes. ${NOTHING}`,
    'tax.printedTwice': (name) =>
      `“Tax as printed” names “${name}” twice. Write each tax once. ${NOTHING}`,
    'tax.printedAmbiguous': (name) =>
      `Two taxes on this document are called “${name}”, so a printed figure cannot be told apart. Leave that tax out of “Tax as printed”. ${NOTHING}`,
    'tax.printedNotBorne': (name) =>
      `No line of this document bears “${name}”, but “Tax as printed” has an amount for it. Correct the tax code of a line, or the figure. ${NOTHING}`,
    'billClaim.taxNotClaimed': (name) =>
      `“${name}” is not claimed back in full, and this bill is for goods that were received. What such tax does to the cost of the goods is a question for your accountant, so this bill waits. ${NOTHING}`,
    'supplierCredit.taxNotClaimed': (name) =>
      `“${name}” on the bill of these goods was not claimed back in full, so it cannot be given back here. ${NOTHING}`,
    'supplierCredit.taxOverBill': (name) =>
      `This credit would give back more “${name}” than the bill of these goods has left. Lower the amounts, or look at the other credits for them. ${NOTHING}`,
  });

const overLimit = (detail: string) => {
  const [printed, ours, limit, ...name] = detail.split(' ');
  return `“${name.join(' ')}”: ${printed!} is typed as printed and our own figure is ${ours!}. They may differ by at most ${limit!}. Check the figure, the amounts and the tax codes of the lines. ${NOTHING}`;
};

export function documentTaxRefusal(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const [, named, detail] =
    /^([a-zA-Z]+\.[a-zA-Z]+): (\S.*)$/su.exec(error.message) ?? [];
  if (named === 'tax.printedOverLimit') return overLimit(detail!);
  if (named && NAMED[named]) return NAMED[named](detail!);
  const key = /^tax\.[A-Za-z]+$/u.exec(error.message)?.[0];
  if (key) return SENTENCES[key] ?? null;
  // The database adds the ID of the tax; the sentence does not repeat it.
  return /^ledger\.unmappedRole: northstar\.ledger:role\.tax_(?:payable|recoverable) \S+$/u.test(
    error.message,
  )
    ? `No account is set up for a tax on this document. ${SETUP} to choose the account of each tax. ${NOTHING}`
    : null;
}
