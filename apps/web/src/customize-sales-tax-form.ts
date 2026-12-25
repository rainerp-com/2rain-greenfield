import type {
  SalesTaxChoice,
  SalesTaxTarget,
} from '../../../packages/customization/src/document-tax-draft.js';
import { escapeHtml } from './html.js';

/**
 * SALES-TAX-T3A: sales tax on an invoice and its credits, one form for each
 * invoice type. It asks for tax codes and never for a rate: which codes exist
 * and what they charge is entered with the company's accounts.
 */
export function salesTaxForms(targets: readonly SalesTaxTarget[]): string {
  return targets
    .map((t) => {
      const id = escapeHtml(t.invoice);
      const paper = t.supplier ? 'bill' : 'invoice';
      const explained = t.on
        ? `<fieldset class="panel"><legend>${t.supplier && !t.makers.length ? 'Tax as printed' : 'Tax codes'} on ${escapeHtml(t.label)}</legend><p>${t.supplier && !t.makers.length ? 'Sales tax is on for this bill.</p>' : `Sales tax is on for this ${paper}, and these draft its lines without a tax code. ${t.supplier ? 'A bill' : 'An invoice'} with such a line cannot be issued until somebody types one.</p>`}`
        : '';
      return `<form method="post" data-sales-tax-form>${explained || `<fieldset class="panel"><legend>Sales tax on ${escapeHtml(t.label)}</legend><p>${t.supplier ? 'Each line of the bill gets a tax code. When a person issues the bill, the tax is worked out from the list of tax codes. What your company claims back goes to the account of each tax, the rest into the cost.' : 'Each line of the invoice gets a tax code. When a person issues the invoice, the tax is worked out from the list of tax codes and booked to the account of each tax.'} What is issued already does not change.</p>`}${
        t.lineCredits.length
          ? `<p>Turned on in the same change: ${escapeHtml(t.lineCredits.map((c) => c.label).join(', '))}. A credit gives back the tax its ${paper} was issued with.</p>`
          : ''
      }<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentTax"><input type="hidden" name="taxInvoice" value="${id}">${t.otherCredits
        .map(
          (c) =>
            `<label><input type="checkbox" name="taxCredit:${escapeHtml(c.entity)}"> ${escapeHtml(c.label)} too. It names no ${t.supplier ? 'goods of a bill' : 'line of an invoice'}, so its tax code and the day of the original ${paper} are typed by hand.</label>`,
        )
        .join('')}${
        t.supplier
          ? '<label>The tax printed on the bill may be typed, and may differ from ours by at most this many cents <input name="taxPrintedLimit" inputmode="numeric" maxlength="4" autocomplete="off"></label><p>' +
            (t.printedLimit === undefined
              ? 'Leave it blank and only our own figure counts. You can add it here later. Ask your accountant which limit to use.'
              : `Now ${String(t.printedLimit)}. Ask your accountant which limit to use.`) +
            '</p>'
          : ''
      }${
        t.makers.length
          ? `<p>These draft lines of this ${paper} by themselves. Type the tax code each one gives its lines, or leave it blank and type the code on the draft.</p>${t.makers
              .map(
                (m, k) =>
                  `<input type="hidden" name="taxMaker${String(k)}" value="${escapeHtml(m.maker)}"><label>${escapeHtml(m.label)} <input name="taxCode${String(k)}" maxlength="32" autocomplete="off"></label>`,
              )
              .join('')}`
          : ''
      }<button type="submit">Preview change</button></fieldset></form>`;
    })
    .join('');
}

export function salesTaxSubmission(
  form: Readonly<Record<string, string | undefined>>,
): SalesTaxChoice {
  const value = (name: string) => String(form[name] ?? '');
  const credit = 'taxCredit:';
  return {
    invoice: value('taxInvoice'),
    otherCredits: Object.keys(form)
      .filter((name) => name.startsWith(credit) && form[name])
      .map((name) => name.slice(credit.length)),
    printedLimit: value('taxPrintedLimit'),
    codes: Object.fromEntries(
      Object.keys(form)
        .filter((name) => /^taxMaker\d+$/u.test(name))
        .map((name) => [
          value(name),
          value('taxCode' + name.slice('taxMaker'.length)),
        ]),
    ),
  };
}
