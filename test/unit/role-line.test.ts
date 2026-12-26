/** ROLE-LINE-1: the words of a save that needs what a person may not see. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  isUnitOfItem,
  sharedNameFieldIds,
} from '../../packages/canonical-model/src/shared-names.js';
import { partRefusal } from '../../packages/runtime/src/opened-record-run.js';
import {
  RULE_READ_REFUSED,
  ruleReadNotSeen,
  ruleReadSentence,
} from '../../packages/runtime/src/refusal-sentences.js';

const words = ruleReadNotSeen('Item name', 'Product');
const refusal = (
  code: string,
  message: string,
  details: Record<string, string> = {},
) => Object.assign(new Error(message), { code, details });
const UNREADABLE = 'MODULE_VALIDATION_OPERAND_UNREADABLE';
const kept = refusal(UNREADABLE, words, { [RULE_READ_REFUSED]: 'true' });
const other = refusal(UNREADABLE, 'Enter a positive quantity.');

test('the page and a button say what is not shown, and only when it is that', () => {
  assert.equal(
    words,
    'This needs “Item name” of the linked “Product”, which you may not see. Nothing was saved. Ask somebody who may see it.',
  );
  assert.equal(plainRefusalSentence(kept), words);
  // A record that is not there keeps today's answer: no words of its own.
  assert.equal(ruleReadSentence(other), null);
  assert.equal(plainRefusalSentence(other), null);
  assert.ok(
    partRefusal('The step', 'Visit', 'add', kept)!.message.includes(words),
  );
  assert.equal(partRefusal('The step', 'Visit', 'add', other), null);
});

test('the one field read for everybody who writes a line is the unit of an item', () => {
  const item = 'northstar.app:entity.item';
  assert.ok(isUnitOfItem(item, 'northstar.app:field.item_base_unit'));
  for (const field of sharedNameFieldIds(item))
    assert.equal(isUnitOfItem(item, field), field.endsWith('item_base_unit'));
  assert.ok(!isUnitOfItem(item, 'other.app:field.item_base_unit'));
  assert.ok(
    !isUnitOfItem(
      'northstar.app:entity.custom_item',
      'northstar.app:field.item_base_unit',
    ),
  );
});
