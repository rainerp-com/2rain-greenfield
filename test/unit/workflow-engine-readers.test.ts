/**
 * BATCH-284: the process that runs a company's workflows loads its own readers.
 * Whatever a workflow may be offered to read has its reader there, and is read
 * on the snapshot of the block, or, for a company's own query, before it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  companyQuerySourceId,
  engineCatalogue,
} from '../../packages/canonical-model/src/index.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { catalogueReads } from '../../packages/postgres-provider/src/workflow-engine-reads.js';
import { QUERIES, trades } from '../helpers/company-query-fixture.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';

test('every source and figure a workflow may read has its reader in the process that runs it', () => {
  const read = new Set<string>();
  for (const design of [
    trades(...QUERIES()).authored,
    flowRelease().authored,
  ]) {
    const catalogue = engineCatalogue(design);
    const { sources, figures } = catalogueReads(catalogue);
    for (const { sourceId, provider, judged, speaksOf } of sources.values()) {
      const { source, prepare } = engineSourceReader(provider);
      assert.ok(source ?? prepare, sourceId);
      assert.deepEqual([judged, speaksOf], [undefined, 'now'], sourceId);
      read.add(sourceId);
    }
    for (const { figureId, provider } of figures.values()) {
      assert.ok(engineSourceReader(provider).figure, figureId);
      read.add(figureId);
    }
    // What is worked out for a person or a page is not offered at all.
    assert.ok(catalogue.sources.size > sources.size);
  }
  for (const known of [
    companyQuerySourceId('cold-kilns'),
    'northstar.steps:source.due',
    'northstar.stock:source.free_now',
  ])
    assert.ok(read.has(known), `${known} is not offered: ${[...read].join()}`);
});
