// BANK-MATCH-1: when a match may be booked without a person.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findParts } from '../../packages/domain/src/matching/find-parts.js';
import {
  waitsFor,
  waitsWords,
  type MatchRule,
} from '../../packages/domain/src/matching/match-rule.js';

const found = (amount: number, text = 'ALDER WORKS') =>
  findParts(
    { amount, day: '2026-04-15', text },
    [
      {
        id: 'a',
        amount: 50000,
        day: '2026-04-15',
        days: { before: 5, after: 5 },
        names: ['Alder Works'],
      },
    ],
    { allowedDifference: 250 },
  );
const rule: MatchRule = { byItself: true, withDifference: false, upTo: null };

describe('waitsFor', () => {
  it('books nothing for a company that said nothing', () => {
    assert.deepEqual(waitsFor(found(50000), 50000), { why: 'asksAlways' });
  });

  it('books what is exact, up to the limit and not a cent above it', () => {
    assert.equal(waitsFor(found(50000), 50000, rule), null);
    assert.equal(waitsFor(found(50000), 50000, { ...rule, upTo: 50000 }), null);
    assert.deepEqual(waitsFor(found(50000), 50000, { ...rule, upTo: 49999 }), {
      why: 'aboveLimit',
      upTo: 49999,
    });
  });

  it('holds money out to the same limit', () => {
    assert.deepEqual(waitsFor(found(50000), -50000, { ...rule, upTo: 100 }), {
      why: 'aboveLimit',
      upTo: 100,
    });
  });

  it('books a difference only where the company said that too', () => {
    assert.deepEqual(waitsFor(found(49750), 49750, rule), {
      why: 'difference',
    });
    assert.equal(
      waitsFor(found(49750), 49750, { ...rule, withDifference: true }),
      null,
    );
  });

  it('never books what is not exact, and says why in one sentence', () => {
    const open: MatchRule = {
      byItself: true,
      withDifference: true,
      upTo: null,
    };
    const waits = waitsFor(found(50000, 'PAYMENT'), 50000, open);
    assert.deepEqual(waits, { why: 'notNamed' });
    const money = (cents: number) => (cents / 100).toFixed(2);
    assert.equal(
      waitsWords(waits!, money),
      'The amount fits, but no name or number in the text says so.',
    );
    assert.equal(
      waitsWords({ why: 'days', apart: 12, allowed: 5 }, money),
      '12 days apart, you allow 5.',
    );
    assert.equal(
      waitsWords({ why: 'aboveLimit', upTo: 50000 }, money),
      'It fits. Above 500.00 your company asks a person.',
    );
  });
});
