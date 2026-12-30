// BANK-MATCH-1: when a match may be booked without a person.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findParts } from '../../packages/canonical-model/src/find-parts.js';
import {
  waitsFor,
  waitsWords,
  type MatchRule,
} from '../../packages/canonical-model/src/match-rule.js';

import { readsPapers } from '../../packages/postgres-provider/src/match-papers.js';
import { proofOf } from '../../packages/postgres-provider/src/match-steps.js';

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
    assert.equal(
      waitsWords({ why: 'namesAnother', number: 'INV-1001' }, money),
      'The text names INV-1001, which is open too. What fits is another one.',
    );
    assert.equal(
      waitsWords({ why: 'longerName', name: 'Pier', longer: 'Pier 9' }, money),
      'The text says Pier 9, and what fits is of Pier.',
    );
    assert.equal(
      waitsWords({ why: 'outsideDays', apart: 95 }, money),
      'Another answer fits this amount too, 95 days apart and so outside the days you allow.',
    );
    assert.equal(
      waitsWords({ why: 'namesSomebody', name: 'Birch Ltd' }, money),
      'The text names Birch Ltd, so it may not be money between your own accounts.',
    );
    for (const why of ['mirrorAsks', 'otherSide'] as const)
      assert.match(waitsWords({ why }, money), /person|other account/u);
  });
});

describe('what is kept of a reading beside its match', () => {
  it('is never more than the books take, however many parts the answers have', () => {
    const answer = {
      parts: Array.from({ length: 400 }, (_, n) => ({
        id: `paper_00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        amount: 123_456_789,
        namedBy: 'number' as const,
        apart: -90,
      })),
      how: 'whole' as const,
      parties: 'one' as const,
      difference: -250,
    };
    const { answers, ...proof } = proofOf(
      {
        day: '2026-04-15',
        words: 'é'.repeat(500),
        left: '49382715600',
        rule: {},
        entries: [],
      },
      {
        found: {
          answers: [answer, answer, answer, answer, answer],
          sure: 'ask',
          unsure: { why: 'several', answers: 5 },
        },
        notAll: false,
        papers: [],
      },
      '00000000-0000-4000-8000-000000000000',
    );
    // As the database counts it: with a space after each colon and comma.
    const size = Buffer.byteLength(
      JSON.stringify({ ...proof, answers }, null, 1),
    );
    assert.ok(size < 20_000, String(size));
    assert.equal(answers[0]?.parts?.length, 100);
    assert.deepEqual(answers[4], {
      count: 400,
      sum: 49_382_715_600,
      difference: -250,
    });
  });
});

describe('readsPapers', () => {
  it('offers no papers to whom a role hides their day', async () => {
    const own = (local: string) => `made.up:field.paper_${local}`;
    const item = {
      entityId: 'made.up:entity.paper',
      counterpartyRelationId: 'made.up:relation.paper_whose',
      currencyFieldId: own('currency'),
      numberFieldId: own('number'),
      balanceFieldId: own('balance'),
      stateFieldId: own('state'),
      posting: { documentDateFieldId: own('day') },
    };
    const reads = (hidden: string) =>
      readsPapers(
        {} as never,
        { authorizeWholeTypes: () => Promise.resolve({ scope: {} }) } as never,
        {
          projections: {
            surface: { payload: { surfaces: [] } },
            operation: { payload: { operations: [] } },
            query: {
              payload: {
                roleReads: [
                  {
                    roleKey: 'clerk',
                    entityId: item.entityId,
                    hiddenFieldIds: [hidden],
                    own: null,
                  },
                ],
                queries: [
                  {
                    sourceEntityId: 'made.up:entity.whose',
                    queryType: 'resolve',
                    lifecycle: 'active',
                    resolveMatchKeys: [
                      {
                        authority: 'advisory',
                        fieldId: 'made.up:field.whose_name',
                        orderKey: 1,
                      },
                    ],
                  },
                ],
              },
            },
          },
        } as never,
        'a company',
        [item as never],
        'made.up:entity.whose',
      );
    assert.equal(await reads(own('remark')), true);
    for (const local of ['day', 'balance'])
      assert.equal(await reads(own(local)), false, local);
  });
});
