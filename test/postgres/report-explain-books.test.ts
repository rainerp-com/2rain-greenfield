// postgres-suite: postgres-923 (estimate 120 s)
/**
 * EXPLAIN-1, what changed in the books: a statement a company made on the form,
 * this year beside the last, over 100,000 posted entries with their 200,000
 * lines, and eight columns to try, read as a person through the gateway with
 * the time a report has. Every line over the limit is explained, and its causes
 * make the change to the cent. And the odd entries of the same books: how long
 * the rules a company takes first need of them.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  BOOKS_COLUMNS as C,
  markColumns,
} from '../../packages/canonical-model/src/books-sources.js';
import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import {
  ODD,
  ODD_SOURCE,
} from '../../packages/canonical-model/src/odd-source.js';
import { sourceExact } from '../../packages/canonical-model/src/source-report-read.js';
import { applied } from '../helpers/books-ask-design.js';
import { opened } from '../helpers/books-proof-world.js';
import { UNIT } from '../helpers/ledger-cost-object-fixture.js';
import type { Json } from '../helpers/monthly-books-designs.js';
import { oddList, oddReaders } from '../helpers/odd-entries-world.js';
import { SHOP, withResultMarks } from '../helpers/result-marks-world.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { readReportPage } from '../helpers/source-report-pages.js';

const ENTRIES = 100_000;
const YEAR = { from: '2025-01-01', through: '2025-12-31' };
let report: Json = {};
/** Income and costs, each line taken apart by the first of eight columns. */
const added = (authored: Json): Json => {
  report = sourceReportPatch(
    authored,
    'northstar.app:surface.bookkeeping_draft_list',
    { reads: 'northstar.ledger:source.posted_lines' },
    {
      label: 'How the year changed',
      rows: 'lines',
      'line0.label': 'Income',
      'line0.when0.column': C.group,
      'line0.when0.answers': 'Income',
      'line0.turned': 'on',
      'line1.label': 'Costs',
      'line1.when0.column': C.group,
      'line1.when0.answers': 'Operating expenses',
      'line2.label': 'Result',
      'line2.adds': 'Income, Costs',
      'line2.turned': 'on',
      rest: 'Elsewhere',
      'figure0.column': C.net,
      'figure0.label': 'Amount',
      total: '',
      compare: 'yearBefore',
      explain: 'on',
      'limit0.more': '100 CAD',
      'limit0.percent': '1',
      causesMost: '5',
      ...Object.fromEntries(
        [
          C.how,
          C.from,
          C.paper,
          C.party,
          C.job,
          C.kind,
          markColumns('shop').record,
          C.account,
        ].map((id, i) => [`cause${String(i)}.column`, id]),
      ),
    },
  );
  const reported = applied(authored, [report]);
  const ruled = applied(reported, ODD_RULES);
  return applied(ruled, [oddList(ruled)]);
};
const COSTS = [`${C.group}=operating`];
/** The four kinds a company takes first, and each twice more: twelve, which do
 * not fit in the time of one statement. */
const KINDS: readonly Json[] = [
  { how: 'round', round: ['CAD 10 from 10'], only: COSTS },
  { how: 'twice', by: [C.code, C.party, C.job], days: '0' },
  { how: 'together', first: C.job, second: C.code, least: '3', only: COSTS },
  { how: 'side', by: [C.code], least: '5', only: COSTS },
];
const ODD_RULES: readonly Json[] = [1, 2, 3].flatMap((n) =>
  KINDS.map((kind) => ({
    kind: 'declareOddRule',
    source: 'northstar.ledger:source.posted_lines',
    label: `Rule ${String(kind.how)} ${String(n)}`,
    day: C.day,
    figure: C.net,
    ...kind,
  })),
);

test('what changed in the books', { timeout: 900_000 }, async (t) => {
  await withResultMarks(
    'report-explain-books',
    'bill',
    async (w) => {
      const company = await w.company();
      const app = await opened(w, 'report-explain-books');
      const { as } = oddReaders(app.runtime);
      const at = [...w.scope, company];
      const account = (code: string, role: string) =>
        w.pool.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6)',
          [...at, code, `northstar.ledger:role.${role}`, `Account ${code}`],
        );
      await account('1010', 'cash');
      for (let n = 0; n < 40; n += 1)
        await account(String(7000 + n), n % 4 ? 'expense' : 'revenue');
      const shops: string[] = [];
      for (const name of ['North', 'South', 'Quay'])
        shops.push(await w.shop(company, name));
      const id =
        "overlay(overlay(md5(($3::uuid)::text||n) placing '4' from 13) placing '8' from 17)::uuid";
      /** The entries from this one up to that one, as the writer leaves them. */
      const fill = async (first: number, end: number) => {
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          // Rows as the writer leaves them; only the reading is measured.
          await client.query("SET LOCAL session_replication_role='replica'");
          await client.query(
            `INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
             SELECT $1::uuid,$2::uuid,$3::uuid,jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',$4::text,'recordId',md5('job'||j)::uuid),
                 jsonb_build_object('dimensionId','shop','entityId',$5::text,'recordId',s))
               FROM generate_series(1,2000) j CROSS JOIN unnest($6::uuid[]) s ON CONFLICT DO NOTHING`,
            [...at, UNIT, SHOP, shops],
          );
          await client.query(
            `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,recorded_at,
               entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest)
             SELECT $1::uuid,$2::uuid,${id},$3::uuid,'CAD',date '2024-01-01'+(n*730/$4::int),now(),'manual',gen_random_uuid(),1,n+1,repeat('0',64)
               FROM generate_series($5::int,$6::int-1) n`,
            [...at, ENTRIES, first, end],
          );
          await client.query(
            `WITH a AS (SELECT array_agg(account_id ORDER BY account_code) ids,array_agg(kind_role_id ORDER BY account_code) roles
                 FROM platform.ledger_accounts WHERE company_id=$3::uuid AND account_code>='7000'),
               c AS (SELECT account_id FROM platform.ledger_accounts WHERE company_id=$3::uuid AND account_code='1010'),
               s AS (SELECT array_agg(set_id) ids,count(*)::int size FROM platform.ledger_dimension_sets WHERE company_id=$3::uuid)
             INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,currency_code,amount,dimension_set_id)
             SELECT $1::uuid,$2::uuid,${id},k,$3::uuid,CASE k WHEN 1 THEN a.ids[1+n%40] ELSE c.account_id END,
                 CASE k WHEN 1 THEN a.roles[1+n%40] ELSE 'northstar.ledger:role.cash' END,
                 CASE WHEN (k=1)=(n%40%4=0) THEN 'C' ELSE 'D' END,'CAD',100+n%9973+CASE WHEN n>=$4::int/2 THEN (n%40)*50 ELSE 0 END,
                 CASE WHEN k=1 AND n%7<>0 THEN s.ids[1+(n*7919::bigint%s.size)::int] END
               FROM generate_series($5::int,$6::int-1) n CROSS JOIN (VALUES (1),(2)) v(k) CROSS JOIN a CROSS JOIN c CROSS JOIN s`,
            [...at, ENTRIES, first, end],
          );
          await client.query('COMMIT');
          client.release();
        } catch (error) {
          client.release(true);
          throw error;
        }
      };
      await t.test('of books without statistics, in time', async () => {
        // As they stand until the database looks at them by itself.
        const tables = ['entries', 'lines', 'accounts'].map(
          (one) => `platform.ledger_${one}`,
        );
        const looks = async (on: boolean) => {
          for (const table of tables)
            await w.pool.query(
              `ALTER TABLE ${table} SET (autovacuum_enabled=${String(on)})`,
            );
        };
        await looks(false);
        const ask = (call: string) =>
          w.trusted<{ n: number }>([
            [
              "SELECT set_config('north_star.principal_id',$1,true),set_config('plan_cache_mode','force_custom_plan',true),set_config('jit','off',true),set_config('statement_timeout','2000',true)",
              [w.principal],
            ],
            [
              `SELECT count(*)::int AS n FROM platform.active_release_pointers p
                 CROSS JOIN LATERAL north_star_internal.${call}
                WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
              at,
            ],
          ]);
        const gate =
          "$3,p.release_id,p.fence,'northstar.current-policy/'||coalesce((SELECT policy_version::text FROM platform.current_policy_epochs e WHERE (e.tenant_id,e.environment_id)=($1,$2)),'0')";
        let there = 0;
        try {
          for (const entries of [400, 1_600, 6_400]) {
            await fill(there, entries);
            there = entries;
            const [lines] = await ask(
              `ledger_source_lines(${gate},'2024-01-01','2026-01-01') l`,
            );
            assert.equal(lines!.n, entries * 2);
            const [held] = await ask(
              `ledger_source_balances(${gate},'2026-01-01') l`,
            );
            assert.ok(held!.n > 0);
          }
          const { rows: known } = await w.pool.query(
            "SELECT FROM pg_stats WHERE schemaname='platform' AND tablename IN ('ledger_entries','ledger_lines','ledger_accounts')",
          );
          assert.equal(known.length, 0, 'the database had its statistics');
        } finally {
          // What comes next asks the same books, whatever this case found.
          if (there < 6_400) await fill(there, 6_400);
          await looks(true);
        }
      });
      await fill(6_400, ENTRIES);
      await w.pool.query(
        'ANALYZE platform.ledger_entries,platform.ledger_lines,platform.ledger_dimension_sets',
      );
      const read = (more: Record<string, string> = {}) =>
        as('manager', (view) =>
          readReportPage(app.runtime.queryGateway, view, report, company, {
            ...YEAR,
            ...more,
          }),
        );
      await t.test('it never costs the report', async () => {
        const took: number[] = [];
        for (let n = 0; n < 8; n += 1) {
          const start = performance.now();
          const page = await read();
          took.push(Math.round(performance.now() - start));
          assert.equal(page.kind, 'source');
          assert.equal(page.rows.length, 4);
          const lines = [...page.html.matchAll(/data-changed="(\w+)"/gu)];
          assert.equal(lines.length, 3);
          // Either they are there, or the page leads to where they are.
          if (lines.some(([, kind]) => kind === 'tooMuch'))
            assert.match(
              page.html,
              /<a href="[^"]*changed=alone">Take these changes apart/u,
            );
        }
        t.diagnostic(`the report: ${took.join(', ')} ms`);
      });
      await t.test('by themselves, in the time a report has', async () => {
        const took: number[] = [];
        for (let n = 0; n < 8; n += 1) {
          const start = performance.now();
          const page = await read({ changed: 'alone' });
          took.push(Math.round(performance.now() - start));
          assert.equal(page.kind, 'source', page.text);
          assert.deepEqual(
            [...page.html.matchAll(/data-changed="(\w+)"/gu)].map(
              ([, kind]) => kind,
            ),
            // The money itself lies on one account, by hand: nothing says more.
            ['causes', 'causes', 'nothingSaysWhy'],
          );
        }
        t.diagnostic(
          `100,000 entries, 200,000 lines, 8 columns to try: ${took.join(', ')} ms`,
        );
      });
      await t.test('its causes make the change to the cent', async () => {
        const answer = await as('manager', (view) =>
          app.runtime.queryGateway.invokeGrouped(view, {
            company,
            queryId: reportQueryId(String(report.reportId)),
            parameters: { ...YEAR, changed: 'alone' },
            pageSize: 50,
          }),
        );
        assert.ok(
          answer.kind === 'source' && answer.explained,
          `it is ${answer.kind}`,
        );
        const { rows: sums } = await w.pool.query<{ role: string; d: string }>(
          `SELECT split_part(l.role_id,':role.',2) AS role,
               (sum(CASE WHEN l.side='D' THEN l.amount ELSE -l.amount END*CASE WHEN x.accounting_date>='2025-01-01' THEN 1 ELSE -1 END)/100.0)::numeric(20,2)::text AS d
             FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
            WHERE l.company_id=$1 GROUP BY 1`,
          [company],
        );
        const by = new Map(
          sums.map(({ role, d }) => [role, sourceExact(d).units]),
        );
        const { lines } = answer.explained;
        assert.equal(lines.length, 3);
        for (const { row, change, why } of lines) {
          const name: unknown = answer.parts[0]!.rows[row]!.keys[0];
          const whole = sourceExact(change).units;
          assert.equal(
            whole,
            name === 'Income'
              ? -by.get('revenue')!
              : by.get(name === 'Costs' ? 'expense' : 'cash')!,
            'the change is another one than the books say',
          );
          if (name === 'Elsewhere') continue;
          assert.ok(why.kind === 'causes');
          assert.equal(
            why.parts.reduce(
              (sum, one) => sum + sourceExact(one.change).units,
              sourceExact(why.rest.change).units,
            ),
            whole,
          );
        }
      });
      await t.test('the odd entries of the same books', async () => {
        // Two months of the books and the year before them, as the list opens
        // with: some 58,000 entries are read for each statement.
        for (let n = 0; n < 3; n += 1) {
          const start = performance.now();
          const found = await as('manager', (view) =>
            app.runtime.rowsOfRecord(view, {
              sourceId: ODD_SOURCE,
              company,
              days: 425,
              most: 5_000,
            }),
          );
          const took = Math.round(performance.now() - start);
          assert.ok(found, 'the odd entries are not told');
          const told = new Set(
            found.rows.map(({ values }) => values[ODD.rule]),
          );
          t.diagnostic(
            `odd entries, 12 rules: ${String(took)} ms, ${String(told.size)} rules with rows${found.leftOut ? ', others named' : ''}`,
          );
          assert.ok(told.size > 0, 'not one of twelve rules is told');
          // Each kind is there three times: one that is told once and not again
          // did not fit, and then the list says that something is missing.
          const kinds = new Set(
            [...told].map((id) => id!.replace(/_\d$/u, '')),
          );
          assert.ok(
            found.leftOut || told.size === kinds.size * 3,
            'a rule is missing without a word',
          );
        }
      });
      await app.close();
    },
    false,
    { dataSizeMegabytes: 2048 },
    added,
  );
});
