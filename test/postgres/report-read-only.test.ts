// postgres-suite: postgres-1 (estimate 10 s)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

import pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { withReportReadSnapshot } from '../../packages/postgres-provider/src/report-read-snapshot.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// RB-3a I0: no report, export, card, schedule or AI read writes a ledger,
// stock or booking row. Every report fact read (`executeGrouped`) runs inside
// `withReportReadSnapshot`; a write sent through it fails at the database even
// where the role may write. The probe table stands in for any business row:
// the runtime role may insert into it, so only the transaction refuses.

const tenantId = 'e1000000-0000-4000-8000-000000000001';
const environmentId = 'e2000000-0000-4000-8000-000000000002';
const principalId = 'e3000000-0000-4000-8000-000000000003';

test('RB-3a I0: the report read is a read-only snapshot; a write inside it fails, the same write outside it commits', async () => {
  await withEphemeralPostgres(
    'report-read-only',
    async ({ connection, pool }) => {
      const client = await pool.connect();
      try {
        await runMigrations(
          client,
          await loadMigrations(resolve('db/migrations')),
        );
      } finally {
        client.release();
      }
      await pool.query(
        `INSERT INTO platform.tenants (id, slug) VALUES ($1, 'report-read-only')`,
        [tenantId],
      );
      await pool.query(
        `INSERT INTO platform.environments (tenant_id, id, slug) VALUES ($1, $2, 'production')`,
        [tenantId, environmentId],
      );
      await pool.query(
        `CREATE TABLE public.business_row_probe (note text NOT NULL);
       GRANT SELECT, INSERT ON public.business_row_probe TO north_star_runtime`,
      );
      const runtime = new pg.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
      });
      runtime.on('error', () => undefined);
      try {
        const context = await new AuthenticatedRequestEntryAdapter(
          async () => ({
            tenantId,
            environmentId,
            principalId,
          }),
        ).enter({});
        const settings = await withReportReadSnapshot(
          runtime,
          context,
          async (c) =>
            (
              await c.query<{ read_only: string; isolation: string }>(
                `SELECT current_setting('transaction_read_only') AS read_only,
                      current_setting('transaction_isolation') AS isolation`,
              )
            ).rows[0],
        );
        assert.deepEqual(settings, {
          read_only: 'on',
          isolation: 'repeatable read',
        });
        let refused: unknown;
        try {
          await withReportReadSnapshot(runtime, context, (c) =>
            c.query(`INSERT INTO public.business_row_probe VALUES ('report')`),
          );
        } catch (error) {
          refused = (error as { code?: unknown }).code;
        }
        assert.equal(
          refused,
          '25006',
          'a write inside the report read was not refused by the database',
        );
        // The same write in an ordinary transaction commits: the refusal is the
        // report read's, not a missing privilege.
        await withTrustedRequestTransaction(runtime, context, (c) =>
          c.query(`INSERT INTO public.business_row_probe VALUES ('outside')`),
        );
        const rows = await pool.query<{ note: string }>(
          `SELECT note FROM public.business_row_probe ORDER BY note`,
        );
        assert.deepEqual(
          rows.rows.map((r) => r.note),
          ['outside'],
        );
      } finally {
        await runtime.end();
      }
    },
  );
});

// Fix round (review finding 3): the claim is about the report paths, not the
// helper. Both report fact reads -- the grouped report (`executeGrouped`) and
// the aging report (`executeOpenItemDetail`) -- must make their read inside the
// argument of a `withReportReadSnapshot(` call, and the grouped readers must
// have no caller anywhere else. Read from source: no PostgreSQL needed.

const INTERPRETER =
  'packages/postgres-provider/src/module-runtime-interpreter.ts';

function method(source: string, name: string): string {
  const start = source.indexOf('\n  async ' + name + '(');
  assert.ok(start >= 0, 'no method ' + name);
  const end = source.indexOf('\n  }\n', start);
  return source.slice(start, end);
}

/** The text of every `withReportReadSnapshot(...)` argument list in `body`. */
function reportSnapshotSpans(body: string): string[] {
  const spans: string[] = [];
  for (
    let at = body.indexOf('withReportReadSnapshot(');
    at >= 0;
    at = body.indexOf('withReportReadSnapshot(', at + 1)
  ) {
    let depth = 0;
    let i = at + 'withReportReadSnapshot'.length;
    for (; i < body.length; i += 1) {
      if (body[i] === '(') depth += 1;
      else if (body[i] === ')' && --depth === 0) break;
    }
    spans.push(body.slice(at, i + 1));
  }
  return spans;
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === 'node_modules'
      ? []
      : e.isDirectory()
        ? sources(join(dir, e.name))
        : e.name.endsWith('.ts')
          ? [join(dir, e.name)]
          : [],
  );
}

test('RB-3a I0 reach: the grouped and the aging report read only inside the report snapshot', () => {
  const source = readFileSync(resolve(INTERPRETER), 'utf8');
  for (const [name, reads] of [
    ['executeGrouped', ['readGroupedSnapshot(', 'readGroupedSnapshotV2(']],
    ['executeOpenItemDetail', ['readOpenItemDetail(']],
  ] as const) {
    const spans = reportSnapshotSpans(method(source, name)).join('\n');
    for (const read of reads)
      assert.ok(
        spans.includes(read),
        name + ' reads ' + read + ' outside the READ ONLY report snapshot',
      );
  }
  // The grouped readers have no caller but the interpreter. The open-item
  // reader's one other caller is the customer statement (a document, read in
  // its own read-only snapshot), not a report.
  const allowed: Record<string, readonly string[]> = {
    'readGroupedSnapshot(': [
      INTERPRETER,
      'packages/postgres-provider/src/grouped-report.ts',
    ],
    'readGroupedSnapshotV2(': [
      INTERPRETER,
      'packages/postgres-provider/src/grouped-report-v2.ts',
    ],
    'readOpenItemDetail(': [
      INTERPRETER,
      'packages/postgres-provider/src/open-item-detail.ts',
      'packages/postgres-provider/src/customer-statements.ts',
    ],
  };
  const files = [...sources('packages'), ...sources('apps')];
  for (const [read, callers] of Object.entries(allowed))
    for (const file of files)
      if (readFileSync(file, 'utf8').includes(read))
        assert.ok(
          callers.includes(file.replaceAll('\\', '/')),
          file + ' calls ' + read + ' outside the report snapshot',
        );
});
