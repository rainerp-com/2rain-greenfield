/**
 * ACCT-DOC-COVERAGE: the provider reader of the "no journal entry" count. A
 * malformed answer or a malformed cursor is `unavailable`, never a figure and
 * never an error; test/evidence/ACCT-DOC-COVERAGE.expected-red.json names the
 * control that turns each red.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  readPostingCoverage,
  type PostingCoverageAsk,
} from '../../packages/postgres-provider/src/ledger-posting-coverage.js';

const KEY = 'a'.repeat(64);
const ASK: PostingCoverageAsk = {
  company: '00000000-0000-4000-8000-000000000001',
  releaseId: '00000000-0000-4000-8000-000000000002',
  fence: 1,
  epoch: 'northstar.current-policy/0',
  from: '2026-01-01',
  to: '2026-12-31',
};
const answer = (totalCount: number) => ({
  kind: 'coverage',
  meta: {
    company: ASK.company,
    from: ASK.from,
    to: ASK.to,
    booksStart: '2000-01-01',
    closedThrough: null,
    readInstant: '2026-12-11T00:00:00Z',
  },
  totals: [{ currency_code: 'CAD', reason: 'undeclared', count: totalCount }],
  missing: [{ currency_code: 'CAD', count: totalCount }],
  rows: [
    {
      currency_code: 'CAD',
      reason: 'undeclared',
      withheld: true,
      seek: ['CAD', KEY],
    },
  ],
});
const client = (raw: unknown) => {
  const asked: unknown[][] = [];
  return {
    asked,
    client: {
      query: (_sql: string, values: unknown[]) => {
        asked.push(values);
        return Promise.resolve({ rows: [{ answer: raw }] });
      },
    } as unknown as PoolClient,
  };
};

test('a well-formed answer is read', async () => {
  const read = await readPostingCoverage(client(answer(1)).client, ASK);
  assert.equal(read.kind, 'coverage');
});

test('a malformed answer is unavailable, never a figure', async () => {
  assert.deepEqual(
    await readPostingCoverage(client(answer(-1)).client, ASK),
    { kind: 'unavailable' },
    'a malformed answer was not unavailable',
  );
});

test('a malformed cursor is unavailable and never reaches the database', async () => {
  const fake = client(answer(1));
  const after = ['CAD', 'not-a-date', 'x', 'y'] as unknown as NonNullable<
    PostingCoverageAsk['after']
  >;
  const read = await readPostingCoverage(fake.client, { ...ASK, after });
  assert.deepEqual(
    [read, fake.asked.length],
    [{ kind: 'unavailable' }, 0],
    'a malformed cursor reached the database',
  );
});
