import assert from 'node:assert/strict';
import test from 'node:test';

import { staffReviewRequestSentence } from '../../packages/postgres-provider/src/customization-service.js';

// SOLE-OWNER-APPROVAL-1: the author's status line, in each case the rule names.
const base = {
  refusalCode: null,
  reviewerAvailable: false,
} as const;

test('the waiting line says the sole owner can approve it themself (rule 7)', () => {
  assert.equal(
    staffReviewRequestSentence({
      ...base,
      status: 'PREPARED',
      selfApprovable: true,
    }),
    'Ready on Decisions. You are the only person who can approve changes, so you can approve this yourself; to have a second person check changes, name a reviewer.',
  );
  assert.equal(
    staffReviewRequestSentence({ ...base, status: 'PREPARED' }),
    'Ready for a reviewer, but nobody else can approve changes yet: the owner names a reviewer first.',
  );
});

test('a person re-enrolling a lost passkey: the line says to wait or remove them (ruling 3)', () => {
  const sentence =
    'Sam is re-enrolling a lost passkey and still counts as a person who can approve changes, so you cannot approve your own change. Wait until they have enrolled again and they can approve it, or remove them as an approver on Decisions.';
  assert.equal(
    staffReviewRequestSentence({
      ...base,
      status: 'PREPARED',
      reviewerAvailable: true,
      recoverySentence: sentence,
    }),
    'Ready for a reviewer on Decisions. ' + sentence,
  );
  assert.equal(
    staffReviewRequestSentence({
      ...base,
      status: 'PREPARED',
      reviewerAvailable: true,
      recoverySentence: null,
    }),
    'Ready for a reviewer on Decisions.',
  );
});

test('the history line says an own approval for ever (rule 6)', () => {
  assert.match(
    staffReviewRequestSentence({
      ...base,
      status: 'APPROVED',
      ownApproved: true,
    }),
    /^Approved by you, its author: .*nobody else checked it\./u,
  );
});

test('a review refused because stocked units are out says so, and what to press', () => {
  assert.match(
    staffReviewRequestSentence({
      ...base,
      status: 'REFUSED',
      refusalCode: 'INTERNAL',
      refusalDetail: 'CUSTOMIZE_STOCK_UNITS_OUT',
    }),
    /handed over now, and this change removes or changes the stock they move when returned; press Return on each booking/u,
  );
});
