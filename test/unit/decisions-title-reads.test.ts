import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';
import {
  DECISION_TITLE_READS,
  StaffIdentity,
} from '../../apps/api/src/staff-identity.js';

// BATCH-250B (OWNER-JOURNEYS-5 review R9): a Decisions listing titles at most
// DECISION_TITLE_READS pending Customize designs from their terms, however
// many the database lists (up to 64); each read runs in a transaction of its
// own after the listing's transaction committed; the others keep the
// database's own label.
test('a Decisions listing reads the terms of at most DECISION_TITLE_READS designs, each in its own transaction after the listing', async () => {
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
  // The listing commits first; then each read is BEGIN, scope, read, COMMIT.
  const listing = sent.indexOf('SELECT * FROM platform.staff_review_choices');
  assert.equal(sent[listing + 1], 'COMMIT');
  assert.ok(
    sent.indexOf('SELECT terms FROM platform.staff_review_decision') >
      listing + 1,
    'a title was read inside the listing transaction',
  );
  const first = sent.indexOf(
    'SELECT terms FROM platform.staff_review_decision',
  );
  assert.deepEqual(sent.slice(first - 2, first + 2), [
    'BEGIN',
    'SELECT set_config',
    'SELECT terms FROM platform.staff_review_decision',
    'COMMIT',
  ]);
});
