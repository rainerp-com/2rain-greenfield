import assert from 'node:assert/strict';
import test from 'node:test';

import {
  choiceRefusal,
  confirmedChoiceToken,
  parseConfirmedChoice,
  resolveAccountChoice,
  roleWords,
  type AccountChoices,
} from '../../packages/postgres-provider/src/account-choice-review.js';

// ACCOUNT-MAP-1: the review step of "Choose account", without a database.

const L = 'northstar.ledger:role.';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const choices: AccountChoices = {
  version: '3',
  accounts: [
    [1, 'cash', '1000', 'Cash on hand', true],
    [2, 'cash', '1010', 'Bank', false],
    [3, 'accrued_liability', '2100', 'Goods received', false],
  ].map(([n, role, code, name, chosen]) => ({
    accountId: id(n as number),
    roleId: L + String(role),
    code: String(code),
    name: String(name),
    chosen: chosen as boolean,
  })),
};

test('a use and an account resolve to the exact account the review shows', () => {
  assert.equal(roleWords(L + 'accrued_liability'), 'Accrued liability');
  for (const typed of ['1010', '1010 · Bank · Cash']) {
    const found = resolveAccountChoice(choices, 'cash', typed);
    assert.ok(!('refusal' in found));
    assert.equal(found.roleId, L + 'cash');
    assert.equal(found.shownUse, 'Cash (now: 1000 · Cash on hand)');
    assert.equal(found.shownAccount, '1010 · Bank');
    assert.deepEqual(parseConfirmedChoice(found.token), {
      accountId: id(2),
      code: '1010',
      name: 'Bank',
      version: '3',
    });
  }
});

test('anything else is refused in words, without an identifier', () => {
  const said = (use: string, typed: string, from = choices) => {
    const found = resolveAccountChoice(from, use, typed);
    assert.ok('refusal' in found, 'a choice was accepted');
    assert.doesNotMatch(found.refusal, /northstar|0000-/u);
    return found.refusal;
  };
  assert.match(said('Tax payable', '2200'), /Cash, Accrued liability/u);
  assert.match(said('Cash', '2100'), /1000 Cash on hand, 1010 Bank/u);
  assert.match(said('Cash', '1000'), /already the account Cash uses/u);
  assert.match(
    said('Cash', '1010', { version: null, accounts: [] }),
    /books start/u,
  );
  assert.match(
    said('Cash', '1010', { version: '0', accounts: [] }),
    /no active account/u,
  );
});

test('a confirmed choice holds only while every reviewed fact does', () => {
  const token = { accountId: id(2), code: '1010', name: 'Bank', version: '3' };
  assert.equal(choiceRefusal(choices, L + 'cash', token), null);
  assert.equal(
    choiceRefusal(choices, L + 'revenue', token),
    'ledger.accountUnavailable',
  );
  for (const changed of [{ code: '1011' }, { name: 'Till' }, { version: '2' }])
    assert.equal(
      choiceRefusal(choices, L + 'cash', { ...token, ...changed }),
      'ledger.priorChanged',
    );
  for (const bad of [
    id(2),
    '{',
    '[]',
    confirmedChoiceToken({ ...token, version: '01' }),
    JSON.stringify({ ...token, extra: 1 }),
    JSON.stringify({ ...token, accountId: 'x' }),
  ])
    assert.equal(parseConfirmedChoice(bad), null);
});
