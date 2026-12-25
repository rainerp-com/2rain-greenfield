import assert from 'node:assert/strict';
import test from 'node:test';

import { checkDiscoveryStep } from '../helpers/discovery-step.js';

const kind = 'declareDocumentGeneration';
const gap = { id: 'probe', drafter: false };

function recorder() {
  const messages: string[] = [];
  return {
    messages,
    t: { diagnostic: (value: string) => void messages.push(value) },
  };
}

test('a newly registered kind is reported, not failed', () => {
  const { messages, t } = recorder();
  checkDiscoveryStep(t, gap, kind, true);
  assert.deepEqual(messages, [
    `probe: newly registered kind ${kind}, verify this variant separately`,
  ]);
  checkDiscoveryStep(t, gap, kind, false);
  checkDiscoveryStep(t, { ...gap, drafter: true }, kind, true);
  assert.equal(messages.length, 1);
});

test('a kind that used to draft and stops drafting still fails', () => {
  const { t } = recorder();
  for (const step of [
    { ...gap, drafter: true },
    { ...gap, registered: true },
  ])
    assert.throws(
      () => checkDiscoveryStep(t, step, kind, false),
      /lost drafter coverage/,
    );
});
