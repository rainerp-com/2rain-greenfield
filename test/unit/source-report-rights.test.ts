/**
 * BOOKS-REPORT-1, without a database: whoever is kept to their own records is
 * told nothing by a report over the books, the stock or a company's records.
 * Their readers add up every record of the company, so every list a source or a
 * column rests on has to be the person's whole.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  engineSourceIndex,
  type EngineRests,
} from '../../packages/canonical-model/src/engine-sources.js';
import '../../packages/canonical-model/src/index.js';
import { baseAuthored } from '../helpers/monthly-books-designs.js';

void test('every list a source rests on is asked whole', () => {
  const sources = engineSourceIndex(baseAuthored());
  const seen = new Set<string>();
  for (const { sourceId } of sources.names) {
    const source = sources.of(sourceId);
    if (!source) continue;
    seen.add(source.provider);
    const rests: EngineRests[] = [
      ...source.parts.map((part) => part.rests),
      ...source.columns.flatMap((column) => column.rests ?? []),
    ];
    assert.ok(source.parts.length, sourceId);
    for (const { queryIds, wholeQueryIds = [] } of rests)
      assert.deepEqual(
        [...wholeQueryIds],
        [...queryIds],
        `a part of a list is enough for ${sourceId}`,
      );
  }
  assert.deepEqual([...seen].sort(), [
    'northstar.ledger',
    'northstar.records',
    'northstar.stock',
  ]);
});
