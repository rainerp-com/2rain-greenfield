/**
 * OUTSIDE-1-A7: which amount was asked on the form "Rule on an action: only when
 * it is paid" (customize-screen.ts).
 */
import type { PaidAmountRequirement } from '../../../packages/customization/src/paid-amount-draft.js';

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
  // An amount or a currency beside a field, or a currency alone, is no amount
  // to be guessed: the field has a currency of its own.
  if (value || currency)
    return {
      value: field ? 'two amounts' : value || 'nothing',
      currency: currency || '?',
    };
  return field ? { field } : undefined;
}
