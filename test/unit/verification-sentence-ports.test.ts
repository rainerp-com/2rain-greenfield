/**
 * PUBLISH-RETRY-1 review round 2, the ports onto batch 248B (the staff
 * worker): the two misses the review named as silent.
 *
 * 1. The staff worker reports a verification integrity error as "not
 *    reproducible", except the leftover and cleanup refusals of this family:
 *    every code with a sentence keeps its own code and sentence (the set is
 *    built from the sentence map, so a code added there is never reported
 *    otherwise).
 * 2. Every admission call in the Customize service (the approval and its
 *    staged form, the staff worker's pass, the upgrade staging) puts the sentence first in a refusal
 *    of this family: each call's error path ends in
 *    `leadWithVerificationSentence`, never in a bare `throw error`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  staffReviewNotReproducible,
  VERIFICATION_PROBE_LEFTOVER_CODES,
} from '../../packages/postgres-provider/src/customization-service.js';
import { ReleaseVerificationIntegrityError } from '../../packages/postgres-provider/src/release-verification-service.js';
import { VERIFICATION_REFUSAL_SENTENCES } from '../../packages/postgres-provider/src/verification-leftovers.js';

test('every leftover and cleanup refusal keeps its own code at the staff worker, never "not reproducible"', () => {
  const codes = Object.keys(VERIFICATION_REFUSAL_SENTENCES);
  for (const code of [
    'VERIFICATION_PROBE_RECORDS_TOUCHED',
    'VERIFICATION_LEFTOVER_CLEANUP_FAILED',
    'VERIFICATION_CLEANUP_INCOMPLETE',
    'VERIFICATION_CLEANUP_CONNECTION_WAIT',
  ])
    assert.ok(codes.includes(code), `${code} has no sentence`);
  for (const code of codes) {
    assert.ok(
      VERIFICATION_PROBE_LEFTOVER_CODES.has(code),
      `the staff worker's leftover codes leave out ${code}`,
    );
    assert.equal(
      staffReviewNotReproducible(
        new ReleaseVerificationIntegrityError(code, code),
      ),
      false,
      `the staff worker reports ${code} as not reproducible`,
    );
  }
  assert.equal(
    staffReviewNotReproducible(
      new ReleaseVerificationIntegrityError(
        'VERIFICATION_EVIDENCE_NOT_REPRODUCED',
        'x',
      ),
    ),
    true,
  );
});

test('every admission call in the Customize service leads a refusal of this family with its sentence', () => {
  const source = readFileSync(
    'packages/postgres-provider/src/customization-service.ts',
    'utf8',
  );
  const lines = source.split('\n');
  const calls = lines
    .map((line, index) => ({ line, index }))
    .filter(
      ({ line }) =>
        /\b(ensureReleaseAdmitted|admitReleaseVerifiedHere)\b/u.test(line) &&
        !/^\s*(import|\*|\/\/|ensureReleaseAdmitted,|admitReleaseVerifiedHere,)/u.test(
          line,
        ),
    );
  assert.ok(
    calls.length >= 3,
    `expected the approval's, the staff worker's and the upgrade staging's admission calls: ${calls.length}`,
  );
  for (const { index } of calls) {
    // The call's error path: the lines up to its first `throw` of the error, or
    // to `sayNoRoom`, which always throws what it is given (CODE-ROOM-1).
    const after = lines.slice(index, index + 45);
    const thrown = after.findIndex((line) =>
      /(?:throw |return sayNoRoom\()(?:leadWithVerificationSentence\(error\)|error)\)?;/u.test(
        line,
      ),
    );
    assert.ok(
      thrown >= 0 &&
        /leadWithVerificationSentence\(error\)/u.test(after[thrown]!),
      `the admission call at customization-service.ts:${String(index + 1)} rethrows a refusal without its sentence`,
    );
  }
});
