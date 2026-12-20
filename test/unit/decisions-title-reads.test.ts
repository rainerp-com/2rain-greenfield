import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';
import {
  DECISION_TITLE_READS,
  StaffIdentity,
} from '../../apps/api/src/staff-identity.js';

// BATCH-250B (OWNER-JOURNEYS-5 review R9): a Decisions listing titles at most
// DECISION_TITLE_READS pending Customize designs from their terms (one review
// read each, each in a savepoint that is rolled back), however many the
// database lists (up to 64); the others keep the database's own label.
test('a Decisions listing reads the terms of at most DECISION_TITLE_READS designs, each in a rolled-back savepoint', async () => {
  const listed = Array.from({ length: 64 }, (_, i) => ({
    kind: 'customize',
    target: randomUUID(),
    company: null,
    label: `Entries of design ${String(i)} count toward …`,
  }));
  const sent: string[] = [];
  const client = {
    query: async (sql: string) => {
      sent.push(sql.split('(')[0]!.trim());
      if (sql.includes('staff_review_choices'))
        return { rows: listed.map((row) => ({ ...row })) };
      if (sql.includes('staff_review_decision'))
        return {
          rows: [
            {
              terms: {
                targets: [
                  {
                    patches: [
                      { change: { kind: 'addRecordType', label: 'Design' } },
                    ],
                  },
                ],
              },
            },
          ],
        };
      return { rows: [] };
    },
    release: () => undefined,
  };
  const pool = { connect: async () => client } as unknown as pg.Pool;
  const identity = new StaffIdentity(
    pool,
    {
      tenantId: randomUUID(),
      environmentId: randomUUID(),
    } as ConstructorParameters<typeof StaffIdentity>[1],
    randomBytes(32),
  );
  const rows = await identity.choices(randomBytes(32).toString('base64url'));
  assert.equal(DECISION_TITLE_READS, 16);
  assert.equal(rows.length, 64);
  assert.equal(
    rows.filter((row) => row.label === 'Design: new record type').length,
    DECISION_TITLE_READS,
  );
  assert.equal(
    rows.filter((row) => row.label.startsWith('Entries of design')).length,
    64 - DECISION_TITLE_READS,
  );
  const reads = sent.filter((sql) => sql.includes('staff_review_decision'));
  assert.equal(reads.length, DECISION_TITLE_READS);
  // Each read: a savepoint, the read, rolled back, released.
  const first = sent.indexOf('SAVEPOINT change_title');
  assert.deepEqual(sent.slice(first, first + 4), [
    'SAVEPOINT change_title',
    'SELECT terms FROM platform.staff_review_decision',
    'ROLLBACK TO SAVEPOINT change_title',
    'RELEASE SAVEPOINT change_title',
  ]);
});
