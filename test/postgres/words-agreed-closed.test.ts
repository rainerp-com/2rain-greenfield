// postgres-suite: postgres-920 (estimate 20 s)
/**
 * OUTSIDE-1-A4, the database alone: a rule that asks a person to agree to words
 * waits in the real sign-in for a review of its own, alone and inside a set of
 * changes, whatever kinds are opened there. Its neighbours stay as they were.
 * And a yes that was kept counts for its own record, type and words alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { agreedEntry } from '../../packages/canonical-model/src/words-agreed.js';
import { agreedBefore } from '../../packages/postgres-provider/src/words-agreed.js';
import {
  asks,
  field,
  QUILLON,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const WORDS = asks({
  kind: 'wordsAgreed',
  title: 'Terms',
  text: 'You bring the Zibbet back clean.',
});
const SIGNED = asks({ kind: 'signed', field: field('x') });
const PLAIN = asks({ kind: 'linkedIn', link: 'x', states: ['Agreed'] });
const set = (...patches: readonly unknown[]) => ({
  kind: 'changeSet',
  patches: [...patches, ZIBBET_DESIGN[0]],
});

test('words to agree to, in SQL alone', async (t) => {
  await withEphemeralPostgres('words-agreed-closed', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(
        client,
        await loadMigrations(resolve('db/migrations')),
      );
      const said = async (sql: string, values: readonly unknown[]) =>
        (await client.query<{ said: boolean }>(sql, [...values])).rows[0]!.said;
      const closed = (member: unknown) =>
        said(
          'SELECT north_star_internal.staff_member_closed_part($1) AS said',
          [JSON.stringify(member)],
        );
      // Every kind open: a tenant's own list is not looked at for these.
      const waits = (change: unknown) =>
        said('SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said', [
          randomUUID(),
          randomUUID(),
          JSON.stringify(change),
        ]);

      await t.test('alone', async () => {
        assert.equal(await closed(WORDS), true, 'OUTSIDE-1-A4 closed: alone');
        assert.equal(await closed(PLAIN), false);
      });
      await t.test('inside a set', async () => {
        assert.equal(
          await waits(set(WORDS)),
          true,
          'OUTSIDE-1-A4 closed: in a set',
        );
        assert.equal(await waits(set(SIGNED)), false);
        assert.equal(await waits(set(PLAIN)), false);
      });
      await t.test('a yes counts for its own record alone', async () => {
        const [tenant, environment, mine, other, company, free] = Array.from(
          { length: 6 },
          () => randomUUID(),
        ) as [string, string, string, string, string, string];
        const digest = 'a'.repeat(64);
        // The document of an action, as the platform writes it.
        await client.query("SET session_replication_role = 'replica'");
        for (const [recordId, of] of [
          [mine, company],
          // Of a type without a company: that there is none is kept.
          [free, null],
        ] as const)
          await client.query(
            `INSERT INTO platform.trust_business_change_documents
             (tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,
              correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,
              execution_principal_kind,execution_principal_id,initiating_human_id,domain_event_id,outbox_id)
           VALUES ($1,$2,$3,'northstar.business-change-document/v1',$3,$3,'a:operation.b',$3,$3,repeat('b',64),
              $4,$5,1,$6,'HUMAN',$3,$3,$3,$3)`,
            [
              tenant,
              environment,
              randomUUID(),
              ZIBBET,
              recordId,
              JSON.stringify([{ fieldId: agreedEntry(digest, of) }]),
            ],
          );
        await client.query('SET session_replication_role = DEFAULT');
        const agreed = async (
          recordId: string,
          entityId = ZIBBET,
          at = environment,
          of = digest,
          within: string | null = company,
        ) => {
          await client.query('BEGIN');
          try {
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)`,
              [tenant, at],
            );
            return await agreedBefore(
              client,
              { entityId, recordId, company: within },
              of,
            );
          } finally {
            await client.query('ROLLBACK');
          }
        };
        assert.equal(await agreed(mine), true);
        assert.equal(
          await agreed(other),
          false,
          'OUTSIDE-1-A4 a yes for one record counts for another',
        );
        assert.equal(await agreed(mine, QUILLON), false);
        assert.equal(await agreed(mine, ZIBBET, other), false);
        assert.equal(
          await agreed(mine, ZIBBET, environment, 'b'.repeat(64)),
          false,
        );
        for (const [recordId, within] of [
          [mine, other],
          [mine, null],
          [free, company],
        ] as const)
          assert.equal(
            await agreed(recordId, ZIBBET, environment, digest, within),
            false,
            'OUTSIDE-1-A4 a yes of one company counts in another',
          );
        assert.equal(
          await agreed(free, ZIBBET, environment, digest, null),
          true,
        );
      });
    } finally {
      client.release();
    }
  });
});
