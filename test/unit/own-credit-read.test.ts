/** PRICES-HOME-1: which design bills a customer with invoices of its own. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { billsWithOwn } from '../../packages/postgres-provider/src/own-credit-read.js';

const PARTY = 'northstar.app:entity.party';
const design = (direction: string, targetId = PARTY) => ({
  openItems: [{ direction, counterpartyRelationId: 'r' }],
  relations: [{ relationId: 'r', targetEntity: { targetId } }],
});

test('PRICES-HOME-1: only an open amount that this customer type owes counts as an own invoice', () => {
  assert.equal(billsWithOwn(design('receivable'), PARTY), true);
  assert.equal(billsWithOwn(design('payable'), PARTY), false);
  assert.equal(
    billsWithOwn(design('receivable', 'northstar.app:entity.x'), PARTY),
    false,
  );
  assert.equal(billsWithOwn({}, PARTY), false);
});
