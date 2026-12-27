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
              const timedOnce = async (label: string, work: () => Promise<unknown>) => {
                const took: number[] = [];
                for (let n = 0; n < 5; n += 1) { const start = performance.now(); await work(); took.push(performance.now() - start); }
                tt.diagnostic(`PROBE ${label} ${String(Math.round(took.sort((a, b) => a - b)[2]!))} ms`);
              };
              await timedOnce('empty view', () => own.run(async () => null));
              await timedOnce('offered', () => own.run((view) => (w.app as never as { ownResult: { offered(v: unknown): Promise<unknown> } }).ownResult.offered(view)));
              await timedOnce('read', () => own.run((view) => (w.app as never as { ownResult: { read(...v: unknown[]): Promise<unknown> } }).ownResult.read(view, owner, 'shop', { from: TWO_YEARS.from, through: TWO_YEARS.asOf })));
              for (const family of ['query-catalog', 'storage-target'])
                await timedOnce(`parse ${family}`, () => w.pool.query(`WITH s AS MATERIALIZED (SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true))
                  SELECT jsonb_typeof(north_star_internal.ledger_release_projection(p.release_id,$3)) FROM s CROSS JOIN platform.active_release_pointers p WHERE (p.tenant_id::text,p.environment_id::text)=($1,$2)`, [...w.scope, `northstar.compiler:projection-family.${family}`]));
              await timedOnce('page', () => own.page(at));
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
