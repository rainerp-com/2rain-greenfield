/**
 * ANSWERS-SIGNED-1: the text that is approved is made in one place, for whoever
 * prepares a review and for the verifier. A second place that adds words, or a
 * verifier that leaves some out, ends in a yes that is never recorded.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const SOURCES = [
  ...globSync('packages/*/src/**/*.ts'),
  ...globSync('apps/*/src/**/*.ts'),
];
const read = (file: string) => readFileSync(file, 'utf8');
const naming = (word: RegExp) =>
  SOURCES.filter((file) => word.test(read(file))).sort();

test('only one place puts words beside the comparison that is approved', () => {
  assert.deepEqual(
    naming(/\brenderedDiffDigest\(/u),
    [
      'packages/customization/src/render.ts',
      // The way back after a failed go-live: one sentence, no comparison.
      'packages/postgres-provider/src/customization-service.ts',
      'packages/postgres-provider/src/reviewed-text.ts',
    ],
    'say it through reviewedText (packages/postgres-provider/src/reviewed-text.ts)',
  );
  assert.equal(
    read('packages/postgres-provider/src/customization-service.ts').match(
      /\brenderedDiffDigest\(/gu,
    )?.length,
    1,
    'say it through reviewedText (packages/postgres-provider/src/reviewed-text.ts)',
  );
});

test('the verifier fills in everything that can be said, and takes no text for true', () => {
  const additions = read(
    'packages/postgres-provider/src/reviewed-additions.ts',
  );
  assert.doesNotMatch(
    additions,
    /nothingAdded/u,
    'what is new in ReviewedAdditions must not compile until the verifier reads it',
  );
  assert.doesNotMatch(additions, /reviewed_diff|renderedText/u);
  const approval = read(
    'packages/postgres-provider/src/release-approval-service.ts',
  );
  // Whether there is a text at all, and the one comparison.
  assert.equal(approval.match(/preparation\.reviewed_diff/gu)?.length, 2);
  assert.match(
    approval,
    /diff\.renderedText !== preparation\.reviewed_diff \|\|/u,
  );
});
