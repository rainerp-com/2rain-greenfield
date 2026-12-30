/**
 * BANK-MATCH-1: what a match with the bank may miss. It is said for every account and for
 * one, changed and taken off again; a company that says nothing keeps its bytes; the form
 * and the scripted AI drafter give the same member. The descriptor parity rows
 * (change-kind-descriptors.test.ts) cover its registries.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { amountMatchingIn } from '../../packages/canonical-model/src/amount-matching.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { matchingOffers } from '../../packages/customization/src/change-kinds/declare-matching.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (...chain: Json[]) =>
  customization.applyCustomizationPatches(
    base,
    chain.map((one) => parse({ kind: 'declareMatching', ...one })),
  );
const authored = (...chain: Json[]) => {
  const applied = apply(...chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};
const ALL = { days: '5', most: '2.50', differenceAccount: '6100' };

test('it is said for every account and for one, changed and taken off again', () => {
  const said = authored(ALL, { account: '1050', days: '3' });
  assert.deepEqual(amountMatchingIn(said), [
    { account: null, after: 5, difference: { most: '2.50', account: '6100' } },
    { account: '1050', after: 3 },
  ]);
  // What is released keeps it.
  assert.deepEqual(
    (normalizeApplicationPackage(said) as unknown as Json).amountMatching,
    said.amountMatching,
  );
  assert.deepEqual(
    matchingOffers(said).map(({ account }) => account),
    [null, '1050'],
  );
  assert.deepEqual(
    authored(ALL, { account: '1050', days: '3' }, { account: '1050' }),
    authored(ALL),
  );
  assert.equal('amountMatching' in authored(ALL, {}), false);
});

test('the approver reads what may be booked, and what it was before', () => {
  const said = authored(ALL);
  assert.match(
    customization.matchingSentences(base, said).join(),
    /up to 5 days after the bank, and a difference of up to 2\.50 is booked with the match on account 6100; before, .* no difference is booked/u,
  );
  assert.match(
    customization
      .matchingSentences(said, authored(ALL, { account: '1050', days: '3' }))
      .join(),
    /account 1050 is matched, .* 3 days .* no difference is booked; before, .* up to 2\.50/u,
  );
  assert.deepEqual(customization.matchingSentences(said, said), []);
});

test('how far back it looks and what may be booked by itself are said, read by the approver, and left out where nobody said them', () => {
  const said = authored({
    ...ALL,
    daysBefore: '10',
    paperDaysBefore: '120',
    byItself: 'exactOrDifference',
    upTo: '1000',
  });
  assert.deepEqual(amountMatchingIn(said), [
    {
      account: null,
      after: 5,
      before: 10,
      papers: { before: 120, after: 5 },
      itself: { upTo: '1000', difference: true },
      difference: { most: '2.50', account: '6100' },
    },
  ]);
  assert.match(
    customization.matchingSentences(authored(ALL), said).join(),
    /open invoice or bill from 120 days before to 5 days after, and what fits exactly, or but for such a difference, may be booked without asking a person, up to 1000, once the owner has opened booking by itself\. Before: .* a person is asked every time/u,
  );
  assert.doesNotMatch(
    customization.matchingSentences(base, authored(ALL)).join(),
    /asked every time/u,
  );
});

test('what says half, says nothing new or names itself is refused', () => {
  for (const chain of [
    [{}],
    [ALL, ALL],
    [{ days: '5', most: '2.50' }],
    [{ days: '5', differenceAccount: '6100' }],
    [{ most: '2.50', differenceAccount: '6100' }],
    [{ days: '61' }],
    [{ days: '5', most: '0.00', differenceAccount: '6100' }],
    [{ ...ALL, account: '6100' }],
    [{ byItself: 'exact' }],
    [{ days: '5', upTo: '100' }],
    [{ days: '5', byItself: 'exact', upTo: '0' }],
    [{ days: '5', byItself: 'exactOrDifference' }],
    [{ days: '5', daysBefore: '61' }],
    [{ days: '5', paperDaysBefore: '401' }],
  ]) {
    const refused = apply(...chain);
    assert.equal(refused.status, 'refused', JSON.stringify(chain));
    assert.equal(
      (refused as { code: string }).code,
      'CUSTOMIZE_MATCHING_INVALID',
    );
  }
  assert.notEqual(
    customization.parseCustomizationPatch({
      kind: 'declareMatching',
      days: '5',
      most: '-1',
      differenceAccount: '6100',
    }).status,
    'parsed',
  );
});
