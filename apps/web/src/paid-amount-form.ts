/**
 * OUTSIDE-1-A7: how much has to be paid, on the form "Rule on an action: only
 * when it is paid": a share of the bills, an amount, or an amount of the record.
 */
import type { BillsPaidOffer } from '../../../packages/canonical-model/src/bills-paid.js';
import type { PaidAmountRequirement } from '../../../packages/customization/src/paid-amount-draft.js';
import { escapeHtml } from './html.js';

const SHARE =
  '<label>How much has to be paid, in percent (leave empty for all of it) <input name="share" inputmode="decimal" maxlength="8"></label>';
/** The fields of the form; `type` is escaped already. */
export const howMuchPaid = (offer: BillsPaidOffer, type: string): string =>
  `${offer.unbilled ? '' : SHARE}<fieldset><legend>${offer.unbilled ? 'So much has to be paid' : 'Or so much has to be paid, also before there is a bill'}</legend><label>An amount <input name="paidAmount" inputmode="decimal" maxlength="20" placeholder="500.00"></label> <label>Its currency, by three letters <input name="paidCurrency" maxlength="3" placeholder="CAD"></label>${
    offer.amounts?.length
      ? `<label>Or the amount this ${type} has in <select name="paidField"><option value="">None</option>${offer.amounts.map((one) => `<option value="${escapeHtml(one.fieldId)}">${escapeHtml(one.label)}</option>`).join('')}</select></label>`
      : ''
  }<p class="hint">Only money in the same currency counts. Fill in ${offer.unbilled ? 'one of these' : 'a share, an amount or an amount of the record, never two of them'}.</p></fieldset>`;

/** What was chosen; undefined where nothing was. Two at once are kept as they
 * are, and the change itself refuses them in words. */
export function paidAmountSubmission(
  form: Readonly<Record<string, unknown>>,
): PaidAmountRequirement | undefined {
  const said = (name: string) => {
    const value = form[name];
    return typeof value === 'string' ? value.trim() : '';
  };
  const [value, currency, field] = [
    said('paidAmount'),
    said('paidCurrency'),
    said('paidField'),
  ];
  // An amount beside a field, or a currency alone, is no amount to be guessed.
  if (value || (currency && !field))
    return {
      value: field ? 'two amounts' : value || 'nothing',
      currency: currency || '?',
    };
  return field ? { field } : undefined;
}
