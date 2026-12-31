// postgres-suite: postgres-198 (estimate 30 s)
/**
 * OUTSIDE-1, piece E1: the list of tables and columns, only read. Every table and
 * every column that could carry a word has an answer, on the migrated database
 * itself, and what has none is named.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

/** What the second read asked to look at before it is called "no words". */
const LOOKED_AT: Readonly<Record<string, string>> = {
  'schedule_actions.previous_outcome': 'whole',
  'schedule_occurrences.outcome': 'whole',
  'staff_ceremonies.intent': 'goes',
  'task_journal_dismissals.task_label': 'goes',
  'task_journal_dismissals.steps_done': 'goes',
  'record_move_approval_decisions.departures': 'goes',
  'billing_service_coverage.term_pins': 'held',
  'bank_reconciliation_events.reason': 'held',
  'bank_reconciliation_events.detail': 'held',
  'document_match_evaluations.lines': 'held',
  'document_match_evaluations.document_held': 'held',
  'stock_lot_dates.reason': 'held',
  'workflow_runs.reason': 'goes',
  'connection_runs.cursor': 'whole',
  'record_import_jobs.mapping': 'whole',
  'file_imports.file_sha256': 'whole',
  // Where an address lies is as good as the address.
  'address_geocodes.latitude': 'goes',
  'address_geocodes.longitude': 'goes',
  'address_geocodes.precision': 'goes',
  // Another system's name for a person can be an email address.
  'connection_items.external_id': 'goes',
  'connection_items.idempotency_key': 'goes',
  'connection_links.external_id': 'goes',
  'booking_commitments.import_source_key': 'goes',
};

test('every table and column has an answer; what has none is named', async () => {
  await withEphemeralPostgres('erasing-columns', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const missing = async () =>
        (
          await client.query<{ place: string }>(
            'SELECT north_star_internal.erasing_unanswered() AS place',
          )
        ).rows.map(({ place }) => place);
      assert.deepEqual(
        await missing(),
        [],
        'answer for each with erasing_answer(...) in the migration that makes it',
      );

      // A table, a column, and a kind of value nobody thought of.
      await client.query('BEGIN');
      await client.query(
        `CREATE TABLE platform.kennel_visits (tenant_id uuid, dog text, seen timestamptz, at_place point, north numeric(11,8));
         ALTER TABLE platform.time_entry_words ADD COLUMN whispered jsonb`,
      );
      assert.deepEqual(
        await missing(),
        [
          'platform.kennel_visits',
          'platform.kennel_visits.at_place',
          'platform.kennel_visits.dog',
          'platform.kennel_visits.north',
          'platform.time_entry_words.whispered',
        ],
        'a table, three columns of it and a new column',
      );
      await client.query(
        `SELECT north_star_internal.erasing_answer('kennel_visits', NULL, false, 'a test', 'dog', '', '', 'at_place north')`,
      );
      assert.deepEqual(await missing(), [
        'platform.time_entry_words.whispered',
      ]);
      await client.query('ROLLBACK');

      // An answer for a name that is not there is no answer.
      await client.query('BEGIN');
      await client.query(
        'ALTER TABLE platform.time_entry_words RENAME COLUMN value TO said',
      );
      assert.deepEqual(await missing(), [
        'platform.time_entry_words.said',
        'platform.time_entry_words.value is not there',
      ]);
      await client.query('ROLLBACK');

      const { rows } = await client.query<{ at: string; answer: string }>(
        `SELECT table_name || '.' || column_name AS at, answer FROM north_star_internal.erasing_columns
          WHERE table_name || '.' || column_name = ANY($1)`,
        [Object.keys(LOOKED_AT)],
      );
      assert.deepEqual(
        Object.fromEntries(rows.map(({ at, answer }) => [at, answer])),
        LOOKED_AT,
      );

      // No login reads the list by itself, writes it, or runs what fills it.
      const { rows: reach } = await client.query(
        `SELECT r.rolname, x FROM pg_roles r,
            unnest(ARRAY['north_star_internal.erasing_tables','north_star_internal.erasing_columns']) x
          WHERE r.rolcanlogin AND NOT r.rolsuper
            AND has_table_privilege(r.oid, x, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
         UNION ALL
         SELECT r.rolname, f.oid::regprocedure::text FROM pg_roles r, pg_proc f
          WHERE r.rolcanlogin AND NOT r.rolsuper AND f.pronamespace = 'north_star_internal'::regnamespace
            AND f.proname LIKE 'erasing%' AND has_function_privilege(r.oid, f.oid, 'EXECUTE')`,
      );
      // The list of what is due, for the person it asks for, as lists are read.
      assert.deepEqual(
        reach,
        [
          {
            rolname: 'north_star_module_runtime',
            x: 'north_star_internal.erasing_due_rows(uuid)',
          },
        ],
        'what a login reaches',
      );
    } finally {
      client.release();
    }
  });
});
