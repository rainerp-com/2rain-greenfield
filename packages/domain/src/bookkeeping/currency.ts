import {
  CURRENCY_CAPABILITY_IDS,
  CURRENCY_STEPS,
  type CurrencyStep,
} from '../../../canonical-model/src/currency-capabilities.js';

/**
 * CURRENCY-1: other currencies in the books. Confirmation-class operations on
 * the company record, each run by its own ledger capability and under its own
 * permission. They have no Task on any page of ours: a company places a button
 * for each (`books-acts.ts`).
 */
const LABELS: Readonly<Record<CurrencyStep, string>> = Object.freeze({
  setup: 'Set up other currencies',
  rate: 'Type an exchange rate',
  account: 'Say the currency of an account',
  exchange: 'Change money into another currency',
  exchange_void: 'Take changed money back',
  month_end: 'Work out open amounts',
});
const RIGHTS: Readonly<Record<CurrencyStep, string>> = Object.freeze({
  setup: 'Set up other currencies and say the currency of the books',
  rate: 'Type exchange rates',
  account: 'Say the currency of an account',
  exchange: 'Change money into another currency',
  exchange_void: 'Take changed money back',
  month_end: 'Work out open amounts',
});

export function bookkeepingCurrencyIds(namespace: string) {
  return {
    operations: CURRENCY_STEPS.map((step) => ({
      step,
      operationId: `${namespace}:operation.bookkeeping_currency_${step}`,
      capabilityId: CURRENCY_CAPABILITY_IDS[step],
      permissionId: `${namespace}:permission.bookkeeping_currency_${step}`,
      label: LABELS[step],
    })),
    permissions: CURRENCY_STEPS.map((step) => ({
      permissionId: `${namespace}:permission.bookkeeping_currency_${step}`,
      label: RIGHTS[step],
    })),
  } as const;
}
