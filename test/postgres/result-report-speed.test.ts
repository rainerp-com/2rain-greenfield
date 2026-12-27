// postgres-suite: postgres-555 (estimate 130 s)
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { SHOP, withResultMarks } from '../helpers/result-marks-world.js';
import { UNIT } from '../helpers/ledger-cost-object-fixture.js';
import { reportOf } from '../helpers/result-report-world.js';
import {
  ownResults,
  withManagers,
  words,
} from '../helpers/own-result-world.js';

const ENTRIES = 100_000;
/** An ID of its own shape: a page takes no other for an entry. */
const ENTRY_ID =
  "overlay(overlay(md5(($3::uuid)::text||n) placing '4' from 13) placing '8' from 17)::uuid";
const TWO_YEARS = { from: '2024-01-01', asOf: '2025-12-31' };

// SHOP-RESULT-1B, the gate of the design: 200,000 lines, two years, the real
// tables with their row rules, read as a person through the gateway.
test(
  'the report by shop over 200,000 lines and two years takes less than a second',
  { timeout: 1_200_000 },
  async (t) => {
    await withResultMarks(
      'result-report-speed',
      'bill',
      async (w) => {
        const r = await reportOf(w);
        const own = await ownResults(w);
        /** Books of that size; `marked`: the first of how many days has a shop. */
        const seed = async (shops: number, marked: number) => {
          const owner = await w.company();
          await r.accountOf(owner, '1000', 'cash');
          for (let n = 0; n < 40; n += 1)
            await r.accountOf(
              owner,
              String(7000 + n),
              n % 4 ? 'expense' : 'revenue',
            );
          const ids: string[] = [];
          for (let n = 0; n < shops; n += 1)
            ids.push(await w.shop(owner, `Shop ${String(n + 1)}`));
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            // Rows as the writer leaves them; writing them one by one through
            // it would take an hour. Only the reading is measured.
            await client.query("SET LOCAL session_replication_role='replica'");
            const at = [...w.scope, owner];
            await client.query(
              `INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
               SELECT $1::uuid,$2::uuid,$3::uuid,CASE WHEN j=0 THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object(
                   'dimensionId','costObject','entityId',$4::text,'recordId',md5('job'||j)::uuid)) END
                 || jsonb_build_array(jsonb_build_object('dimensionId','shop','entityId',$5::text,'recordId',s))
                 FROM generate_series(0,$7::int) j CROSS JOIN unnest($6::uuid[]) s`,
              [...at, UNIT, SHOP, ids, Math.floor(20_000 / shops)],
            );
            await client.query(
              `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,recorded_at,
                 entry_kind,operation_receipt_id,entry_ordinal,reason_code,entry_number,inputs_digest)
               SELECT $1::uuid,$2::uuid,${ENTRY_ID},$3::uuid,'CAD',date '2024-01-01'+(n*730/$4::int),now(),'manual',gen_random_uuid(),1,
                 CASE n%50 WHEN 0 THEN 'bank.fee' END,n+1,repeat('0',64) FROM generate_series(0,$4::int-1) n`,
              [...at, ENTRIES],
            );
            await client.query(
              `WITH a AS (SELECT array_agg(account_id ORDER BY account_code) ids,array_agg(kind_role_id ORDER BY account_code) roles
                   FROM platform.ledger_accounts WHERE company_id=$3::uuid AND account_code>='7000'),
                 c AS (SELECT account_id FROM platform.ledger_accounts WHERE company_id=$3::uuid AND account_code='1000'),
                 s AS (SELECT array_agg(set_id) ids,count(*)::int size FROM platform.ledger_dimension_sets WHERE company_id=$3::uuid)
               INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,currency_code,amount,dimension_set_id)
               SELECT $1::uuid,$2::uuid,${ENTRY_ID},k,$3::uuid,
                   CASE k WHEN 1 THEN a.ids[1+n%40] ELSE c.account_id END,
                   CASE k WHEN 1 THEN a.roles[1+n%40] ELSE 'northstar.ledger:role.cash' END,
                   CASE WHEN (k=1)=(n%40%4=0) THEN 'C' ELSE 'D' END,'CAD',100+n%9973,
                   CASE WHEN k=1 AND n%50<>0 AND n%7<>0 AND n>=$5::int THEN s.ids[1+(n*7919::bigint%s.size)::int] END
                 FROM generate_series(0,$4::int-1) n CROSS JOIN (VALUES (1),(2)) v(k) CROSS JOIN a CROSS JOIN c CROSS JOIN s`,
              [...at, ENTRIES, marked],
            );
            await client.query('COMMIT');
            client.release();
          } catch (error) {
            client.release(true);
            throw error;
          }
          await w.pool.query(
            'ANALYZE platform.ledger_entries,platform.ledger_lines,platform.ledger_dimension_sets',
          );
          return { owner, first: ids[0]! };
        };
        for (const [name, shops, marked] of [
          ['four shops, marked from the first day', 4, 0],
          ['sixty shops, marked only in the last tenth', 60, ENTRIES * 0.9],
        ] as const)
          await t.test(name, async (tt) => {
            const { owner, first } = await seed(shops, marked);
            const lines = await w.pool.query<{ n: string }>(
              'SELECT count(*) AS n FROM platform.ledger_lines WHERE company_id=$1',
              [owner],
            );
            assert.equal(lines.rows[0]!.n, String(2 * ENTRIES));
            const { found, names } = await r.byShop(owner, TWO_YEARS);
            assert.equal(names.length, shops > 12 ? 14 : shops + 2);
            await r.agrees(owner, 'over two years', TWO_YEARS);
            const timed = async (work: () => Promise<unknown>) => {
              const took: number[] = [];
              for (let n = 0; n < 5; n += 1) {
                const start = performance.now();
                await work();
                took.push(performance.now() - start);
              }
              return Math.round(took.sort((a, b) => a - b)[2]!);
            };
            const whole = await timed(() => r.report(owner, TWO_YEARS));
            const divided = await timed(() => r.byShop(owner, TWO_YEARS));
            // Marks from before the period are looked for in the whole history.
            const late = await timed(() =>
              r.byShop(owner, { ...TWO_YEARS, from: '2025-12-01' }),
            );
            const { parameters } = found.tables[0]!.rows[0]!.drills![0]!;
            const opened = await timed(() => r.report(owner, parameters));
            // ONE-SHOP-ROLE-1: the page of somebody who reads one shop alone.
            const back = await own.give(owner);
            await own.named(first);
            const at = {
              from: TWO_YEARS.from,
              through: TWO_YEARS.asOf,
              company: owner,
              kind: 'shop',
            };

            {
              const [T, V] = w.scope as [string, string];
              const lit = (sql: string) =>
                sql
                  .replaceAll('$t', `'${T}'::uuid`)
                  .replaceAll('$e', `'${V}'::uuid`)
                  .replaceAll('$c', `'${owner}'::uuid`)
                  .replaceAll('$own', `'${first}'`);
              const SETS = `sets AS MATERIALIZED (SELECT s.set_id FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
                WHERE (s.tenant_id,s.environment_id,s.company_id)=($t,$e,$c) AND m->>'dimensionId'='shop' AND m->>'recordId'=$own)`;
              const ACCOUNTS = `accounts AS MATERIALIZED (SELECT a.account_id,a.account_code AS code,a.label,a.kind_role_id,r.role_class AS class FROM platform.ledger_accounts a
                JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense') WHERE (a.tenant_id,a.environment_id,a.company_id)=($t,$e,$c))`;
              const ENT = `entries AS MATERIALIZED (SELECT y.entry_id,y.currency_code,y.accounting_date AS day,y.entry_kind,y.source_type_id,y.record_id,y.source_header_revision,
                coalesce(y.reason_code LIKE 'stock.%',false) OR coalesce(y.source_type_id LIKE 'northstar.stock:%',false) AS stock
                FROM platform.ledger_entries y WHERE (y.tenant_id,y.environment_id,y.company_id)=($t,$e,$c) AND y.accounting_date BETWEEN '2024-01-01' AND '2025-12-31')`;
              const END = `SELECT l.entry_id,l.line_number,l.day,l.entry_kind,a.account_id,a.code,a.label,a.class,l.currency_code,l.side,l.amount,l.stock,l.source_type_id,l.record_id,l.source_header_revision FROM lines l JOIN accounts a ON a.account_id=l.account_id`;
              const now = `WITH ${SETS},${ACCOUNTS},${ENT},lines AS MATERIALIZED (SELECT n.*,l.line_number,l.account_id,l.side,l.amount FROM entries n
                JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)=($t,$e,n.entry_id,$c,n.currency_code)
                WHERE CASE WHEN l.dimension_set_id IN (SELECT s.set_id FROM sets s) THEN true ELSE false END) ${END}`;
              const linesFirst = `WITH ${SETS},${ACCOUNTS},marked AS MATERIALIZED (SELECT l.entry_id,l.currency_code,l.line_number,l.account_id,l.side,l.amount FROM platform.ledger_lines l
                WHERE (l.tenant_id,l.environment_id,l.company_id)=($t,$e,$c) AND CASE WHEN l.dimension_set_id IN (SELECT s.set_id FROM sets s) THEN true ELSE false END),
                ${ENT},lines AS MATERIALIZED (SELECT n.*,l.line_number,l.account_id,l.side,l.amount FROM entries n FULL JOIN marked l USING (entry_id,currency_code) WHERE n.entry_id IS NOT NULL AND l.entry_id IS NOT NULL) ${END}`;
              const bySet = `WITH ${SETS},${ACCOUNTS},${ENT},lines AS MATERIALIZED (SELECT n.*,l.line_number,l.account_id,l.side,l.amount FROM entries n
                JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)=($t,$e,n.entry_id,$c,n.currency_code)
                WHERE CASE WHEN l.account_id IN (SELECT a.account_id FROM accounts a) AND l.dimension_set_id IN (SELECT s.set_id FROM sets s) THEN true ELSE false END) ${END}`;
              const client = await w.pool.connect();
              try {
                for (const [label, sql] of [['now', now], ['lines first', linesFirst], ['accounts too', bySet]] as const)
                  for (const jit of ['on', 'off']) {
                    await client.query(`SET jit=${jit}`);
                    const took: number[] = [];
                    for (let n = 0; n < 5; n += 1) {
                      const start = performance.now();
                      await client.query(`SELECT count(*),sum(q.amount) FROM (${lit(sql)}) q`);
                      took.push(performance.now() - start);
                    }
                    tt.diagnostic(`PROBE ${label} jit=${jit}: ${String(Math.round(took.sort((a, b) => a - b)[2]!))} ms`);
                    const plan = await client.query<{ 'QUERY PLAN': string }>(`EXPLAIN (ANALYZE, BUFFERS) ${lit(sql)}`);
                    for (const row of plan.rows) tt.diagnostic(`PLAN ${label} ${jit} | ${row['QUERY PLAN']}`);
                  }
                const shown = await client.query(`SELECT name||'='||setting AS s FROM pg_settings WHERE name IN ('jit','jit_above_cost','work_mem','shared_buffers','max_parallel_workers_per_gather','random_page_cost')`);
                tt.diagnostic(`PROBE ${shown.rows.map((row: { s: string }) => row.s).join(' ')}`);
                await client.query('RESET jit');
              } finally {
                client.release();
              }
              for (const at2 of [{}, at] as const) {
                const start = performance.now();
                await own.page(at2);
                tt.diagnostic(`PROBE page ${JSON.stringify(Object.keys(at2))} ${String(Math.round(performance.now() - start))} ms`);
              }
            }
            const mine = await own.page(at);
            assert.match(
              words(mine.html),
              /My result: Shop 1 [\s\S]*Result \|/u,
            );
            const [, link] = /href="([^"]*account=[^"]*)"/u.exec(mine.html)!;
            const itsAt = Object.fromEntries(
              new URL(link!.replaceAll('&amp;', '&'), 'http://app')
                .searchParams,
            );
            // Of four shops each amount has more than one page of entries.
            assert.equal(
              words((await own.page(itsAt)).html).includes('More'),
              shops === 4,
            );
            const one = await timed(() => own.page(at));
            const its = await timed(() => own.page(itsAt));
            tt.diagnostic(
              `one's own shop ${String(one)} ms, the entries of an amount ${String(its)} ms`,
            );
            assert.ok(one < 1_000, `one's own shop took ${String(one)} ms`);
            assert.ok(its < 1_000, `its entries took ${String(its)} ms`);
            await back();
            await own.named(first, null);
            tt.diagnostic(
              `income statement ${String(whole)} ms, by shop ${String(divided)} ms, its last month ${String(late)} ms, the entries of one column ${String(opened)} ms`,
            );
            assert.ok(divided < 1_000, `by shop took ${String(divided)} ms`);
            assert.ok(late < 1_000, `the last month took ${String(late)} ms`);
            assert.ok(opened < 1_000, `the entries took ${String(opened)} ms`);
          });
      },
      false,
      // Twice 200,000 lines with their log filled 1 GB (53100). Room, not a bound.
      { dataSizeMegabytes: 2048 },
      withManagers,
    );
  },
);
