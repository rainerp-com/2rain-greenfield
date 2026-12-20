import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertDebts,
  DebtLedger,
  type FromBlankDebt,
} from '../helpers/from-blank-debts.js';

// OWNER-JOURNEYS-4 (OWNER-JOURNEYS-3 review B1): the scoreboard is exact in
// both directions, including a name that is no longer on the debt list.
test('assertDebts refuses an expected name that is not on the debt list', () => {
  const ledger = new DebtLedger();
  ledger.record('operatorInstallsTenantWithCompany');
  assertDebts(ledger, ['operatorInstallsTenantWithCompany']);
  assert.throws(
    () =>
      assertDebts(ledger, [
        'operatorInstallsTenantWithCompany',
        // A retired debt, as a journey run without type-checking could list it.
        'serviceSendsOwnerCommand' as FromBlankDebt,
      ]),
    /expected a debt that is not on the list/u,
  );
  assert.throws(
    () =>
      assertDebts(ledger, [
        'operatorInstallsTenantWithCompany',
        'operatorInvitesFirstOwner',
      ]),
    /a different set of operator or service steps/u,
  );
  assert.throws(
    () => ledger.record('serviceSendsOwnerCommand'),
    /a retired from-blank shortcut was used: serviceSendsOwnerCommand/u,
  );
});
