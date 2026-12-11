/**
 * ACCT-AP-AGING-1: the open-item fixture as a supplier's books. Every item
 * is payable (TAX-2's `tax: 'payable'`): the fee note is the supplier BILL
 * (debit side, relative to the supplier), the credit note the SUPPLIER
 * CREDIT and the receipt the SUPPLIER PAYMENT (credit side). The bill gains
 * a due date. The balances page is turned on by the Customize member
 * `declareAccountBalances`, exactly as a business would from Customize.
 *
 * Bills and payments are a test case only: every block is general (rule 17).
 */
import assert from 'node:assert/strict';
import * as customization from '../../packages/customization/src/index.js';
import { accountBalancesSurfaceId } from '../../packages/customization/src/account-balances.js';
import {
  ACCOUNT,
  NOTE,
  openItemAuthored,
  type Authored,
  type OpenItemOptions,
} from './open-item-fixture.js';

export const SUPPLIER = ACCOUNT;
export const payableSurface = accountBalancesSurfaceId(ACCOUNT, 'payable');
export const receivableSurface = accountBalancesSurfaceId(
  ACCOUNT,
  'receivable',
);

export const balancesMember = (
  direction: 'receivable' | 'payable',
  counterparty = ACCOUNT,
) => ({
  kind: 'declareAccountBalances',
  counterparty,
  direction,
  label: direction === 'payable' ? 'Supplier balances' : 'Customer balances',
});

/** Apply Customize patches to an authored package, merging their bindings. */
export function customized(
  fixture: { authored: Authored; bindings: readonly unknown[] },
  patches: readonly unknown[],
) {
  const result = customization.applyCustomizationPatches(
    fixture.authored,
    patches.map((p) => customization.CustomizationPatchSchema.parse(p)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return {
    authored: result.authored as Authored,
    bindings: [
      ...fixture.bindings,
      ...result.permissionBindings.filter(
        (entry) =>
          !fixture.bindings.some(
            (known) => JSON.stringify(known) === JSON.stringify(entry),
          ),
      ),
    ],
  };
}

/** Supplier bills, credits and payments, before any balances page. */
export function payableItems(options: OpenItemOptions = {}) {
  const fixture = openItemAuthored({
    tax: 'payable',
    ...options,
    extraPatches: [
      ...(options.extraPatches ?? []),
      {
        kind: 'addField',
        entity: NOTE,
        field: { label: 'Due date', type: 'date' },
      },
    ],
  });
  const bill = fixture.authored.openItems.find(
    (i: Authored) => i.entityId === NOTE,
  );
  bill.dueDateFieldId = fixture.authored.fields.find(
    (f: Authored) => f.entity.targetId === NOTE && f.label === 'Due date',
  ).fieldId;
  return fixture;
}

/** The supplier books with the payable balances page turned on. */
export function payableAccountFixture(options: OpenItemOptions = {}) {
  return customized(payableItems(options), [balancesMember('payable')]);
}
