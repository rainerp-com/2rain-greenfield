// postgres-suite: postgres-789 (estimate 60 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// BANK-LINES-1: the reconciliations of before get lines of their own in the same
// migration, and every figure stays: numbers, order, days, cents, matches.
test(
  'reconciliations of before keep every figure and point at lines',
  { timeout: 300_000 },
  async () => {
    await withEphemeralPostgres('bank-carried', async ({ pool }) => {
      const all = await loadMigrations('db/migrations');
      const at = all.findIndex(({ name }) => name.endsWith('_bank_lines.sql'));
      const client = await pool.connect();
      try {
        await runMigrations(client, all.slice(0, at));
        const [tenant, environment, company, account, who] = Array.from(
          { length: 5 },
          () => randomUUID(),
        );
        const ids = [tenant, environment, company];
        // Rows as 0199 wrote them; what they hang on is not what is tested here.
        await client.query('SET session_replication_role = replica');
        await client.query(
          "INSERT INTO platform.ledger_accounts (tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES ($1,$2,$3,$4,'1000','northstar.ledger:role.cash','Till')",
          [...ids, account],
        );
        const made: Record<string, string> = {};
        const put = async (
          name: string,
          state: string,
          days: [string, string],
          lines: readonly (readonly [string, number, string])[],
          events: readonly (readonly [string, string | null])[],
        ) => {
          const id = (made[name] = randomUUID());
          await client.query(
            `INSERT INTO platform.bank_reconciliations (tenant_id,environment_id,company_id,reconciliation_id,bank_account_id,currency_code,period_start,period_end,
             opening_balance,closing_balance,statement_digest,state,revision,completed_at)
           VALUES ($1,$2,$3,$4,$5,'CAD',$6,$7,1000,$8,repeat('a',64),$9,$10,CASE WHEN $9='completed' THEN now() END)`,
            [
              ...ids,
              id,
              account,
              ...days,
              1000 + lines.reduce((sum, [, amount]) => sum + amount, 0),
              state,
              events.length,
            ],
          );
          for (const [n, [day, amount, words]] of lines.entries()) {
            await client.query(
              'INSERT INTO platform.bank_statement_lines (tenant_id,environment_id,company_id,reconciliation_id,line_number,statement_date,amount,description) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
              [...ids, id, n + 1, day, amount, words],
            );
            await client.query(
              'INSERT INTO platform.bank_reconciliation_matches (tenant_id,environment_id,company_id,reconciliation_id,statement_line,entry_id,entry_line,live,invocation_id,unmatch_invocation_id) VALUES ($1,$2,$3,$4,$5,gen_random_uuid(),1,$6,gen_random_uuid(),CASE WHEN $6 THEN NULL ELSE gen_random_uuid() END)',
              [...ids, id, n + 1, state !== 'discarded'],
            );
          }
          for (const [n, [action, reason]] of events.entries())
            await client.query(
              'INSERT INTO platform.bank_reconciliation_events (tenant_id,environment_id,company_id,reconciliation_id,event_number,action,reason,principal_id,invocation_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,gen_random_uuid())',
              [...ids, id, n + 1, action, reason, who],
            );
        };
        const equal = [
          ['2026-01-09', -500, 'Coffee'],
          ['2026-01-03', -500, 'Coffee'],
          ['2026-01-03', -500, 'Coffee'],
        ] as const;
        await put('done', 'completed', ['2026-01-01', '2026-01-31'], equal, [
          ['statement', null],
          ['match', null],
          ['complete', null],
        ]);
        // Two months without activity have one digest.
        await put(
          'empty',
          'completed',
          ['2026-02-01', '2026-02-28'],
          [],
          [
            ['statement', null],
            ['complete', null],
          ],
        );
        await put(
          'empty too',
          'completed',
          ['2026-03-01', '2026-03-31'],
          [],
          [
            ['statement', null],
            ['complete', null],
          ],
        );
        await put(
          'reopened',
          'open',
          ['2026-04-01', '2026-04-30'],
          [['2026-04-02', 700, '']],
          [
            ['statement', null],
            ['complete', null],
            ['reopen', 'late fee'],
          ],
        );
        await put(
          'wrong',
          'discarded',
          ['2026-04-01', '2026-04-30'],
          [['2026-04-02', 7000, 'typo']],
          [
            ['statement', null],
            ['discard', 'typed wrong'],
          ],
        );
        await client.query('SET session_replication_role = origin');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
          [tenant, environment],
        );
        const figures = async () =>
          (
            await client.query(
              `SELECT r.reconciliation_id AS id, north_star_internal.bank_figures(r,'[]') AS figures,
               (SELECT jsonb_agg(to_jsonb(s) - 'line_id' - 'held' ORDER BY s.line_number) FROM platform.bank_statement_lines s WHERE s.reconciliation_id = r.reconciliation_id) AS lines,
               (SELECT count(*) FROM platform.bank_reconciliation_matches m WHERE m.reconciliation_id = r.reconciliation_id AND m.live) AS matches
               FROM platform.bank_reconciliations r ORDER BY 1`,
            )
          ).rows as unknown[];
        const before = await figures();
        assert.equal(before.length, 5);
        await runMigrations(client, all.slice(0, at + 1));
        assert.deepEqual(await figures(), before);
        const { rows } = await client.query<{
          id: string;
          state: string;
          came: number;
          live: number;
          held: number;
          reason: string | null;
          whole: boolean;
        }>(
          `SELECT i.reconciliation_id AS id, i.state, i.lines_came AS came, i.whole, i.back_reason AS reason,
            (SELECT count(*)::int FROM platform.bank_lines l WHERE l.import_id = i.import_id AND l.live) AS live,
            (SELECT count(*)::int FROM platform.bank_statement_lines s WHERE s.reconciliation_id = i.reconciliation_id AND s.held) AS held
           FROM platform.bank_imports i`,
        );
        const of = (name: string) => {
          const { id: _, ...rest } = rows.find(({ id }) => id === made[name])!;
          void _;
          return rest;
        };
        const stands = { state: 'stands', reason: null, whole: true };
        assert.deepEqual(of('done'), { ...stands, came: 3, live: 3, held: 3 });
        assert.deepEqual(of('empty'), { ...stands, came: 0, live: 0, held: 0 });
        assert.deepEqual(of('empty too'), {
          ...stands,
          came: 0,
          live: 0,
          held: 0,
        });
        assert.deepEqual(of('reopened'), {
          ...stands,
          came: 1,
          live: 1,
          held: 1,
        });
        assert.deepEqual(of('wrong'), {
          state: 'takenBack',
          reason: 'typed wrong',
          whole: true,
          came: 1,
          live: 0,
          held: 0,
        });
        // The copy of a line can never differ from the line, and nothing is deleted.
        const refuses = (sql: string, why: RegExp) =>
          assert.rejects(client.query(sql), why);
        await refuses(
          'UPDATE platform.bank_statement_lines SET amount = amount + 1',
          /bank\.appendOnly/u,
        );
        await refuses(
          'UPDATE platform.bank_lines SET amount = amount + 1',
          /bank\.appendOnly/u,
        );
        await refuses(
          'UPDATE platform.bank_lines SET live = true, gone_reason = NULL, gone_principal_id = NULL, gone_invocation_id = NULL, gone_at = NULL WHERE NOT live',
          /bank\.appendOnly/u,
        );
        await refuses('DELETE FROM platform.bank_imports', /bank\.appendOnly/u);
        await refuses(
          'UPDATE platform.bank_statement_lines SET line_id = NULL',
          /bank\.appendOnly|null value/u,
        );
      } finally {
        client.release();
      }
    });
  },
);
