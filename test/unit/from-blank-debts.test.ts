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

// OWNER-JOURNEYS-4 (review H3, ruling 3): a debt used more or fewer times
// than the journey states fails; four designs posted is four, not "some".
test('assertDebts with counts refuses a debt used a different number of times', () => {
  const ledger = new DebtLedger();
  for (let design = 0; design < 4; design++)
    ledger.record('designsPostedNotClicked');
  ledger.record('reviewerIdReadFromStorage');
  assertDebts(ledger, {
    designsPostedNotClicked: 4,
    reviewerIdReadFromStorage: 1,
  });
  assert.throws(
    () =>
      assertDebts(ledger, {
        designsPostedNotClicked: 3,
        reviewerIdReadFromStorage: 1,
      }),
    /a debt a different number of times/u,
  );
  assert.throws(
    () => assertDebts(ledger, { designsPostedNotClicked: 4 }),
    /a different set of operator or service steps/u,
  );
  assert.throws(
    () =>
      assertDebts(ledger, {
        designsPostedNotClicked: 4,
        reviewerIdReadFromStorage: 1,
        serviceSendsOwnerCommand: 1,
      } as Partial<Record<FromBlankDebt, number>>),
    /expected a debt that is not on the list/u,
  );
});
