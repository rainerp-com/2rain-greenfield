import assert from 'node:assert/strict';
import test from 'node:test';

import {
  renderedDiffDigest,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  countOf,
  withCount,
} from '../../packages/postgres-provider/src/credit-limit-zero.js';
import {
  ASSISTANT_HELPED_SENTENCE,
  nothingAdded,
  reviewedText,
} from '../../packages/postgres-provider/src/reviewed-text.js';

const limit = (atZero: number, zeroStands = false) =>
  ({
    kind: 'guardMove',
    requires: {
      kind: 'creditLimit',
      limit: 'made.up:field.limit',
      atZero,
      ...(zeroStands && { zeroStands: true }),
    },
  }) as unknown as CustomizationPatch;

// ANSWERS-SIGNED-1: a customer at 0 more or less between the reading and the yes
// stops nothing: the count of the review is kept, and only that one is compared.
test('the verifier makes the words with what was counted for the review, not with what the change says', () => {
  const drafted = limit(2);
  const put = limit(3, true);
  const read = reviewedText('Diff', {
    ...nothingAdded,
    change: { now: put, drafted },
  });
  assert.match(read.renderedText, /: 3 now, and 2 when this was drafted\./u);
  const again = (counted: ReturnType<typeof countOf>) =>
    reviewedText('Diff', {
      ...nothingAdded,
      change: { now: withCount(drafted, counted), drafted },
    });
  const kept = JSON.parse(JSON.stringify(countOf(put))) as ReturnType<
    typeof countOf
  >;
  assert.deepEqual(kept, { atZero: 3, zeroStands: true });
  assert.deepEqual(again(kept), read);
  assert.notDeepEqual(again({ atZero: 4, zeroStands: true }), read);
  assert.equal(again(null).renderedText, 'Diff');
});

test('every addition has its place, and the digest is the one of the whole text', () => {
  const { renderedText, renderedDigest } = reviewedText('Diff', {
    ...nothingAdded,
    returning: ['“Tray count” on Item'],
    workflow: { digest: 'abc', text: 'What it does' } as never,
    assistantHelped: true,
  });
  assert.equal(
    renderedText,
    [
      ASSISTANT_HELPED_SENTENCE,
      'Diff',
      'What was typed before comes back, because this was here and was taken away: “Tray count” on Item.',
      'Workflow review abc',
      'What it does',
    ].join('\n\n'),
  );
  assert.equal(renderedDigest, renderedDiffDigest(renderedText));
  assert.deepEqual(reviewedText('Diff', nothingAdded), {
    renderedText: 'Diff',
    renderedDigest: renderedDiffDigest('Diff'),
  });
});
