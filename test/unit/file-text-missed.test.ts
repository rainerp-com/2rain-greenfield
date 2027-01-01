/** FILE-SEARCH-3: the words for a file that a search did not look into. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fileMissedWords,
  filesMissedWords,
  type FileMissed,
} from '../../packages/runtime/src/file-text-missed.js';

const file = (change: Partial<FileMissed>): FileMissed => ({
  ...{ missed: 'unread', photo: false, why: null, pages: [], pictures: null },
  ...{ hidden: false, cut: false },
  ...change,
});

test('beside a file stands why it is not searched, in plain words', () => {
  const said: readonly [Partial<FileMissed>, string][] = [
    [
      { missed: 'waiting' },
      'Not searched yet: its words are still to be read.',
    ],
    [{ why: 'encrypted' }, 'Not searched: it is locked with a password.'],
    [{ why: 'failed' }, 'Not searched: it could not be read.'],
    [{ why: 'something new' }, 'Not searched: it could not be read.'],
    [
      { photo: true, pages: [1], pictures: 'unsupported' },
      'Not searched: pictures of this kind cannot be read.',
    ],
    [
      { missed: 'waiting', photo: true, pages: [1], pictures: 'waiting' },
      'Not searched yet: the words in the picture are still to be read.',
    ],
    [
      { missed: 'noProgram', pages: [3], pictures: 'noProgram' },
      'Not all of it is searched: page 3 is a picture, and words in pictures cannot be read here (whoever runs this system can add that).',
    ],
    [
      { pages: [9, 2, 3, 4], pictures: 'damaged', cut: true },
      'Not all of it is searched: no words could be read on pages 2 to 4 and 9; it is very long, and its end was left out.',
    ],
    [
      { pages: [1, 2, 5, 9, 11, 13], pictures: 'failed' },
      'Not all of it is searched: no words could be read on pages 1, 2, 5, 9 and 2 more.',
    ],
    // Pages without words are no fault; what is hidden is said.
    [
      { pages: [1], pictures: 'noWords', hidden: true },
      'Not all of it is searched: what is hidden in it was left out.',
    ],
  ];
  for (const [change, words] of said)
    assert.equal(fileMissedWords(file(change)), words);
});

test('under a search each kind is one sentence, and a large number is no number', () => {
  assert.deepEqual(
    filesMissedWords({ unread: 0, waiting: 0, noProgram: 0 }),
    [],
  );
  assert.deepEqual(
    filesMissedWords({ unread: 3, waiting: 1, noProgram: 101 }),
    [
      '3 files on records you may open could not be read, or not all of them.',
      '1 file on a record you may open is not read yet: search again later.',
      'More than 100 files on records you may open have pictures whose words cannot be read here. Whoever runs this system can add that.',
    ],
  );
});
