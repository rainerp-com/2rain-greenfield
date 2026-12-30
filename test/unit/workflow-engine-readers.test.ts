/**
 * BATCH-284: the process that runs a company's workflows loads its own readers.
 * Whatever a workflow may be offered to read has its reader there, and is read
 * on the snapshot of the block, or, for a company's own query, before it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';

import {
  companyQuerySourceId,
  engineCatalogue,
} from '../../packages/canonical-model/src/index.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  catalogueReads,
  offeredReads,
  unreadWords,
} from '../../packages/postgres-provider/src/workflow-engine-reads.js';
import { workflowReadsThen } from '../../packages/postgres-provider/src/workflow-read-then.js';
import type { RestsAsker } from '../../packages/runtime/src/engine-rests.js';
import { QUERIES, trades } from '../helpers/company-query-fixture.js';
import {
  entity,
  field,
  flowRelease,
  flowView,
  query,
} from '../helpers/workflow-flow-world.js';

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

test('what the assistant is not offered to read is said by name, and what is asked for by name is offered', () => {
  const { sources, figures } = catalogueReads(
    engineCatalogue(trades(...QUERIES()).authored),
  );
  const own = companyQuerySourceId('cold-kilns');
  const [one] = [...sources.values()].filter(
    ({ sourceId }) => !sourceId.startsWith('company.query:'),
  );
  const many = new Map([
    ...Array.from(
      { length: 40 },
      (_, at) =>
        [
          `northstar.many:source.${String(at)}`,
          {
            ...one!,
            sourceId: `northstar.many:source.${String(at)}`,
            label: `Many ${String(at)}!`,
          },
        ] as const,
    ),
    [own, sources.get(own)!],
  ]);
  const asked = offeredReads({ sources: many, figures }, 'Tell me of many 39!');
  assert.deepEqual(asked.offered.slice(0, 2), [
    'northstar.many:source.39',
    own,
  ]);
  assert.equal(asked.offered.length, 32);
  assert.equal(asked.left.length, 41 + figures.size - 32);
  assert.match(
    unreadWords(asked.left),
    // The figures of the design come after its lists (CURRENCY-1 has three).
    /Not looked at: “Many 30!”.*“Many 38!”(?:, “[^“”]+”)*\. To use one of them/u,
  );
  assert.match(
    unreadWords(Array.from({ length: 23 }, (_, at) => String(at))),
    /“19” and 3 more\. To use/u,
  );
  assert.deepEqual(offeredReads({ sources, figures }, '').left, []);
});

/** What the database says of the login the application has. */
const RUNTIME_LOGIN = {
  role: 'north_star_runtime',
  session_role: 'north_star_runtime',
  bypass_rls: false,
  can_login: true,
  create_database: false,
  create_role: false,
  inherits_privileges: false,
  replication: false,
  superuser: false,
};
test('a read of an older run whose own query is gone since is told to nobody, though its type and its fields are there', async () => {
  const live = flowRelease();
  const view = await flowView(live.compiled);
  const [there, gone] = [query('outing_get'), query('outing_booking_detail')];
  const design = live.authored as { queries: { queryId: string }[] };
  const itself = design.queries.find(({ queryId }) => queryId === there)!;
  /** The release of the run had one more query, and a workflow that read both. */
  const then = {
    ...design,
    queries: [...design.queries, { ...itself, queryId: gone }],
    workflows: [{ grants: { operations: [], queries: [there, gone] } }],
  };
  const designs = new Map<unknown, unknown>([
    ['then', then],
    [view.release.releaseId, design],
  ]);
  const client = {
    query: (text: string, values?: readonly unknown[]) =>
      Promise.resolve({
        rows: /desired_state/u.test(text)
          ? [...(designs.has(values![2]) ? [values![2]] : [])].map((id) => ({
              design: Buffer.from(JSON.stringify(designs.get(id))),
            }))
          : [RUNTIME_LOGIN],
      }),
    release: () => undefined,
    on: () => undefined,
    off: () => undefined,
  };
  const asked: string[] = [];
  const mayReadThen = workflowReadsThen(
    { connect: () => Promise.resolve(client) } as unknown as Pool,
    () => {
      asked.push('person');
      return Promise.resolve({ gateway: {}, policy: {} } as RestsAsker);
    },
  );
  const company = '00000000-0000-4000-8000-000000000001';
  assert.ok(JSON.stringify(itself).includes(field('outing_hours_used')));
  assert.ok(JSON.stringify(itself).includes(entity('outing')));
  assert.equal(await mayReadThen(view, there, company, 'then'), true);
  assert.equal(asked.length, 1);
  assert.equal(await mayReadThen(view, gone, company, 'then'), false);
  // Nor of a release whose design is not there, or a read it never had.
  assert.equal(await mayReadThen(view, there, company, 'lost'), false);
  assert.equal(await mayReadThen(view, there, company, null), false);
  assert.equal(
    await mayReadThen(view, query('levy_get'), company, 'then'),
    false,
  );
});
