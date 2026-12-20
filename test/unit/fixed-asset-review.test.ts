import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fixedAssetRefusal,
  shownRegister,
  shownRun,
} from '../../packages/postgres-provider/src/fixed-asset-review.js';

// FIXED-ASSETS-WIRING-1: what the review step of the fixed-asset Tasks shows.

test('a run review names every asset and what the month does to it', () => {
  assert.equal(
    shownRun('2026-10', [
      {
        assetNumber: 1,
        description: 'Machine',
        currency: 'CAD',
        periodIndex: 2,
        status: 'due',
        shown: '75.00',
      },
      {
        assetNumber: 2,
        description: 'Lathe',
        currency: 'CAD',
        periodIndex: 0,
        status: 'notInService',
        shown: null,
      },
      {
        assetNumber: 3,
        description: 'Van',
        currency: 'CAD',
        periodIndex: 4,
        status: 'posted',
        shown: '50.00',
      },
    ]),
    'Depreciation for 2026-10: #1 Machine: 75.00 CAD posts; #2 Lathe: not in service yet; #3 Van: 50.00 CAD already posted',
  );
  assert.equal(shownRun('2026-10', []), 'Depreciation for 2026-10: no assets.');
});

test('the register shows cost, depreciation to date, net value and status', () => {
  assert.equal(
    shownRegister([
      {
        assetNumber: 1,
        description: 'Machine',
        currency: 'CAD',
        costShown: '1000.00',
        accumulatedShown: '225.00',
        netShown: '0.00',
        status: 'disposed',
        inService: '2026-09-01',
        lifeMonths: 12,
      },
    ]),
    'Register: #1 Machine (in service 2026-09-01, 12 months): cost 1000.00 CAD, depreciation to date 225.00, net 0.00, disposed',
  );
  assert.equal(shownRegister([]), 'Register: no assets yet.');
  assert.match(shownRegister(null), /no permission/u);
});

test('ledger refusals are said in plain words', () => {
  assert.equal(
    fixedAssetRefusal('fixedAsset.assetUnknown: 7'),
    'There is no asset number 7 in this company.',
  );
  assert.equal(
    fixedAssetRefusal('fixedAsset.accountUnknown: 1595'),
    'There is no account with code 1595 in this company.',
  );
  assert.equal(
    fixedAssetRefusal('fixedAsset.accountsNotSet'),
    'Set the fixed asset accounts first.',
  );
  assert.equal(
    fixedAssetRefusal('fixedAsset.somethingNew'),
    'This step cannot be reviewed (fixedAsset.somethingNew).',
  );
  assert.equal(
    fixedAssetRefusal('boom'),
    'The review could not be read. Try again.',
  );
});
