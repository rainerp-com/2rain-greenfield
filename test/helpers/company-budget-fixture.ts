/**
 * BUDGET-CHARTS-1 test fixture (rule 17: a test case only): a company's own
 * record type with an account code, a month and an amount, named as its
 * budget. Invented figures.
 */
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { asDrafted } from './as-drafted.js';
import { baseAuthored, authoredWith } from './change-history-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';

type Json = Record<string, unknown>;
export const NS = 'northstar.app';
export const BUDGET = `${NS}:entity.custom_budget_row`;
export const budgetField = (name: string) =>
  `${NS}:field.custom_budget_row_${name}`;

export const budgetType = (more: readonly Json[] = []): Json => ({
  kind: 'addRecordType',
  label: 'Budget row',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Account', type: 'text', required: true },
    { label: 'Month', type: 'date', required: true },
    {
      label: 'Amount',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
      required: true,
    },
    ...more,
  ],
});
export const isBudget: Json = {
  kind: 'declareBudget',
  entity: BUDGET,
  account: budgetField('account'),
  month: budgetField('month'),
  amountField: budgetField('amount'),
};
/** The same as it is drafted today: with the page for its rows. */
export const newBudget = asDrafted({}, isBudget);
export const noBudget: Json = {
  kind: 'declareBudget',
  entity: BUDGET,
  remove: 'yes',
};

/** The compiled application, ready to install. */
export function budgetRelease(chain: Json[] = [budgetType(), isBudget]) {
  const authored = authoredWith(chain);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}
