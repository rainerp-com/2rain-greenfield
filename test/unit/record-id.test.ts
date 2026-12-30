/**
 * ONE-COPY-3: what a record ID looks like is written once. Every spelling that
 * stood in a file of its own is held here beside the shared one, so that nothing
 * is accepted or refused that was not before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WHOLE_ID,
  WHOLE_ID_ANY_CASE,
  VERSIONED_ID,
  VERSIONED_ID_ANY_CASE,
} from '../../packages/canonical-model/src/record-id.js';

const ID = '0190a0b0-1234-7abc-8def-0123456789ab';
/** [shared, the spellings that stood in the files]. */
const WAS: readonly (readonly [RegExp, readonly RegExp[]])[] = [
  [
    WHOLE_ID,
    [
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u,
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u,
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u,
      /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u,
    ],
  ],
  [
    WHOLE_ID_ANY_CASE,
    [
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu,
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu,
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu,
      /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu,
      /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu,
    ],
  ],
  [
    VERSIONED_ID,
    [
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    ],
  ],
  [
    VERSIONED_ID_ANY_CASE,
    [
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    ],
  ],
];

/** [text, which of the four accept it, in the order above]. */
const AWKWARD: Readonly<Record<string, readonly [string, string]>> = {
  'small letters': [ID, 'yes yes yes yes'],
  capitals: [ID.toUpperCase(), 'no yes no yes'],
  'mixed letters': [ID.replace('a0b0', 'A0b0'), 'no yes no yes'],
  zeros: ['00000000-0000-0000-0000-000000000000', 'yes yes no no'],
  'all f': ['ffffffff-ffff-ffff-ffff-ffffffffffff', 'yes yes no no'],
  'version 0': [ID.replace('-7', '-0'), 'yes yes no no'],
  'version 9': [ID.replace('-7', '-9'), 'yes yes no no'],
  'another variant': [ID.replace('-8d', '-cd'), 'yes yes no no'],
  empty: ['', 'no no no no'],
  blank: [' ', 'no no no no'],
  'a blank before': [' ' + ID, 'no no no no'],
  'a blank after': [ID + ' ', 'no no no no'],
  'a new line after': [ID + '\n', 'no no no no'],
  'a return after': [ID + '\r', 'no no no no'],
  'two lines': [ID + '\n' + ID, 'no no no no'],
  'one too many': [ID + '0', 'no no no no'],
  'one too few': [ID.slice(0, -1), 'no no no no'],
  'twice the length': [ID + ID, 'no no no no'],
  'no dashes': [ID.replaceAll('-', ''), 'no no no no'],
  braces: [`{${ID}}`, 'no no no no'],
  'the letter g': [ID.replace('a', 'g'), 'no no no no'],
  'a digit of another script': [ID.replace('0', '٠'), 'no no no no'],
};

test('each awkward ID is accepted or refused as each spelling did', () => {
  for (const [name, [text, expected]] of Object.entries(AWKWARD)) {
    assert.equal(
      WAS.map(([shared]) => (shared.test(text) ? 'yes' : 'no')).join(' '),
      expected,
      name,
    );
    for (const [shared, spellings] of WAS)
      for (const was of spellings)
        assert.equal(was.test(text), shared.test(text), `${name}: ${was}`);
  }
});

test('at every place of an ID the same characters are accepted as before', () => {
  // All of them are one class of characters after another, so this and the
  // lengths above decide it for every text.
  for (const [shared, spellings] of WAS)
    for (let place = 0; place < ID.length; place += 1)
      for (let unit = 0; unit < 0x250; unit += 1) {
        const text =
          ID.slice(0, place) + String.fromCharCode(unit) + ID.slice(place + 1);
        const now = shared.test(text);
        for (const was of spellings)
          if (was.test(text) !== now)
            assert.fail(`${was} at ${String(place)}: ${JSON.stringify(text)}`);
      }
});
