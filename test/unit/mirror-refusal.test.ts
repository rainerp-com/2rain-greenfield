import assert from 'node:assert/strict';
import test from 'node:test';

import { mirrorRefusalSentence } from '../../packages/postgres-provider/src/entry-plan.js';

test('each refusal of an undo of two entries says that nothing was undone, why, and what to do', () => {
  const said = (message: string, code?: string) =>
    mirrorRefusalSentence(
      Object.assign(new Error(message), code ? { code } : {}),
    );
  assert.equal(
    said('ledger.closedBooks: 2026-11-30'),
    'Nothing was undone. The books are closed through 2026-11-30, and both entries of an undo are dated today. Ask your bookkeeper to open the period, then try again.',
  );
  assert.equal(
    said('ledger.mirrorAccountInactive: 5000'),
    'Nothing was undone. The cost of the goods cannot be posted back: account 5000 is not active. Ask your bookkeeper to make it active, then try again.',
  );
  assert.match(
    said('ledger.mirrorDay: 2026-11-30, 2026-12-01')!,
    /^Nothing was undone\. .* same day, today\. Set the date/u,
  );
  for (const busy of [
    said('ledger.planBusy', '55P03'),
    said('canceling statement due to lock timeout', '55P03'),
    said('deadlock detected', '40P01'),
  ])
    assert.equal(
      busy,
      'Nothing was undone. Somebody else is working on the same records; try again.',
    );
  assert.match(said('ledger.planMirrorMissing')!, /one of the two/u);
  assert.match(said('ledger.planOneCompany')!, /different companies/u);
});

test('what the two operations refuse is left to their own words', () => {
  for (const other of ['openItem.applied', 'ledger.oneEntryPerTransaction', ''])
    assert.equal(mirrorRefusalSentence(new Error(other)), null);
  assert.equal(mirrorRefusalSentence('ledger.planBusy'), null);
});
