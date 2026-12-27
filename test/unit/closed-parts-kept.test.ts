/**
 * BATCH-282: each lane that closes a part of a change for a signed-in owner
 * states the whole function again. The last text holds the rows of all of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { functionTexts } from '../helpers/last-function-text.js';

test('the last text of the closed parts holds the rows of every earlier one', () => {
  const rows = (sql: string) =>
    [
      ...sql
        .split(') closed(kind,part)')[0]!
        .matchAll(/\('(\w+)','(\$[^']+)'\)/gu),
    ].map(([, kind, path]) => `${kind!} ${path!}`);
  const texts = functionTexts('north_star_internal.staff_member_closed_part');
  assert.ok(texts.length > 1);
  const last = new Set(rows(texts.at(-1)!.text));
  assert.deepEqual(
    texts.flatMap(({ file, text }) =>
      rows(text)
        .filter((row) => !last.has(row))
        .map((row) => `${file}: ${row}`),
    ),
    [],
    'a part that waits for its review was opened by a later text',
  );
});
