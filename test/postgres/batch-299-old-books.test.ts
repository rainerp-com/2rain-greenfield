// postgres-suite: postgres-950 (estimate 120 s)
/**
 * BATCH-299: the old books beside other currencies and beside the bank. A list of
 * balances or of old months in another currency than that of the books is refused
 * when it is looked at, in words, and nothing of it is made; and no month of old
 * books is offered to a line of the bank, on whatever statement that line stands.
 * Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import {
  JOURNAL,
  listOf,
  OLD_BOOKS,
  withMovingOver,
} from '../helpers/moving-over-world.js';

const HEAD = ['Month', 'Account', 'Debit', 'Credit'];
const JANUARY = [
  ['2026-01', '1010', '1,200.00', ''],
  ['2026-01', '3000', '', '1,200.00'],
];
const FEBRUARY = [
  ['2026-02', '1010', '1,150.00', ''],
  ['2026-02', '3000', '', '1,200.00'],
  ['2026-02', '6000', '50.00', ''],
];
const BALANCES = [
  HEAD.slice(1),
  ...FEBRUARY.map((row) => row.slice(1)),
] as string[][];

test(
  'old books, other currencies and the bank',
  { timeout: 600_000 },
  async (t) =>
    withMovingOver('batch-299-old-books', async (w) => {
      await w.books(COMPANY, '2026-03-01');
      for (const [code, kind, label] of [
        ['1010', 'cash', 'Bank'],
        ['3000', 'owner_equity', 'Owner'],
        ['6000', 'expense', 'Rent'],
      ] as const)
        await w.put(code, kind, label);
      const made = async () =>
        (
          await w.asOwner<{ entries: number; journals: number }>(
            `SELECT (SELECT count(*)::integer FROM platform.ledger_entries WHERE company_id=$1) AS entries,
                    (SELECT count(*)::integer FROM platform.record_creation_occurrences WHERE entity_id='northstar.app:entity.bookkeeping_draft') AS journals`,
            [COMPANY],
          )
        )[0]!;
      const home = (currency: string) =>
        w.asOwner(
          'UPDATE platform.ledger_companies SET home_currency=$2 WHERE company_id=$1',
          [COMPANY, currency],
        );
      /** The same list, with its amounts said to be in this currency. */
      const lookedAt = async (
        list: string,
        rows: readonly (readonly string[])[],
        currency: string,
        more: Record<string, string> = {},
      ) => {
        const columns = await w.jobs.upload(
          list,
          listOf(rows),
          'old.xlsx',
        );
        return w.says(list, columns, {
          ...Object.fromEntries(
            [...columns.html.matchAll(/name="(currency-\d+)"/gu)].map(
              ([, name]) => [name!, currency],
            ),
          ),
          ...more,
        });
      };
      const refused = (currency: string, books: string) =>
        new RegExp(
          `This list is in ${currency}\\. For now, balances and old months can be brought in only in ${books}, the currency of your books\\.`,
          'u',
        );

      await t.test(
        'balances in another currency are refused when they are looked at',
        async () => {
          const before = await made();
          const page = await lookedAt(JOURNAL, BALANCES, 'USD');
          assert.match(page.text, refused('USD', 'CAD'), page.text);
          assert.match(page.text, /Nothing to save/u, page.text);
          assert.deepEqual(await made(), before, 'something was made');
          // The words name the currencies there are, not two of ours.
          await home('EUR');
          const other = await lookedAt(JOURNAL, BALANCES, 'CAD');
          assert.match(other.text, refused('CAD', 'EUR'), other.text);
          assert.deepEqual(await made(), before, 'something was made');
          await home('CAD');
        },
      );

      const balances = await w.brought(JOURNAL, BALANCES);
      assert.match((await w.begun(JOURNAL, balances)).text, /Saved: 1\./u);

      await t.test(
        'and so are old months, not for want of balances in that currency',
        async () => {
          const before = await made();
          const page = await lookedAt(
            OLD_BOOKS,
            [HEAD, ...JANUARY, ...FEBRUARY],
            'USD',
            { way: 'stood' },
          );
          assert.match(page.text, refused('USD', 'CAD'), page.text);
          assert.doesNotMatch(page.text, /are not in yet/u);
          assert.match(page.text, /Nothing to save/u, page.text);
          assert.deepEqual(await made(), before, 'something was made');
        },
      );

      const months = await w.brought(
        OLD_BOOKS,
        [HEAD, ...JANUARY, ...FEBRUARY],
        { way: 'stood' },
      );
      assert.match((await w.begun(OLD_BOOKS, months)).text, /Saved: 1\./u);

      await t.test(
        'no month of old books is offered to a line of the bank',
        async () => {
          const line = randomUUID();
          const reconciliation = randomUUID();
          const scoped =
            'tenant_id,environment_id,company_id,account_id,currency_code';
          const came = (id: string, day: string, cents: number) =>
            setClosedThroughAsOwner(
              w.pool,
              `WITH a AS (SELECT tenant_id,environment_id,company_id,account_id,'CAD'::text AS currency_code FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='1010'),
                i AS (INSERT INTO platform.bank_imports (${scoped},import_id,way,file_name,file_sha256,first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
                  SELECT ${scoped},gen_random_uuid(),'file','bank.csv',repeat(replace($2::text,'-',''),2),$3::date,$3::date,false,1,0,gen_random_uuid(),gen_random_uuid() FROM a RETURNING *),
                b AS (INSERT INTO platform.bank_lines (${scoped},import_id,line_id,place,day,amount,words)
                  SELECT ${scoped},import_id,$2::uuid,1,$3::date,$4::bigint,'Old line' FROM i RETURNING *)
              INSERT INTO platform.bank_statement_lines (tenant_id,environment_id,company_id,reconciliation_id,line_number,statement_date,amount,description,line_id,held)
                SELECT tenant_id,environment_id,company_id,$5::uuid,(SELECT count(*)+1 FROM platform.bank_statement_lines WHERE reconciliation_id=$5::uuid),day,amount,words,line_id,true FROM b`,
              [COMPANY, id, day, cents, reconciliation],
            );
          // The statement of January, which ends before the books start.
          await setClosedThroughAsOwner(
            w.pool,
            `INSERT INTO platform.bank_reconciliations SELECT tenant_id,environment_id,company_id,$2,account_id,'CAD','2026-01-01','2026-01-31',0,120000,repeat('a',64),'open',0,now()
               FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='1010'`,
            [COMPANY, reconciliation],
          );
          await came(line, '2026-01-30', 120000);
          const ask = <T>(sql: string, values: readonly unknown[]) =>
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const { tenantId, environmentId, principalId } =
                  trustedContextForRequestRuntimeView(view);
                const client = await w.pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                    [tenantId, environmentId, principalId],
                  );
                  return (
                    await client.query<{ told: T }>(sql, [
                      COMPANY,
                      view.release.releaseId,
                      view.pointer.fence,
                      ...values,
                    ])
                  ).rows[0]!.told;
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              },
            );
          const offered = async () => {
            const look = await ask<{ open: number; entries: unknown[] }>(
              'SELECT platform.bank_match_lookup($1,$2,$3,$4) AS told',
              [JSON.stringify({ lineId: line })],
            );
            const review = await ask<{
              refused?: string;
              lines: { candidateCount: number }[];
            }>('SELECT platform.bank_match_review($1,$2,$3,$4) AS told', [
              JSON.stringify({ bankAccountId: '1010', currency: 'CAD' }),
            ]);
            assert.equal(review.refused, undefined);
            const proposed = await ask<{ lines: { proposals: unknown[] }[] }>(
              'SELECT platform.bank_reconciliation_review($1,$2,$3,$4,31) AS told',
              [reconciliation],
            );
            return {
              look: look.entries,
              match: review.lines.map(({ candidateCount }) => candidateCount),
              proposed: proposed.lines.flatMap(({ proposals }) => proposals),
            };
          };
          assert.deepEqual(await offered(), {
            look: [],
            match: [0],
            proposed: [],
          });
          // Nor beside its opposite, where the statement holds both amounts.
          await setClosedThroughAsOwner(
            w.pool,
            "UPDATE platform.bank_reconciliations SET period_end='2026-02-28' WHERE reconciliation_id=$1",
            [reconciliation],
          );
          await came(randomUUID(), '2026-02-27', -120000);
          const { match } = await offered();
          assert.deepEqual(match, [0, 0]);
        },
      );
    }),
);
