"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-555 (estimate 130 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const result_marks_world_js_1 = require("../helpers/result-marks-world.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const result_report_world_js_1 = require("../helpers/result-report-world.js");
const own_result_world_js_1 = require("../helpers/own-result-world.js");
const ENTRIES = 100_000;
/** An ID of its own shape: a page takes no other for an entry. */
const ENTRY_ID = "overlay(overlay(md5(($3::uuid)::text||n) placing '4' from 13) placing '8' from 17)::uuid";
const TWO_YEARS = { from: '2024-01-01', asOf: '2025-12-31' };
// SHOP-RESULT-1B, the gate of the design: 200,000 lines, two years, the real
// tables with their row rules, read as a person through the gateway.
(0, node_test_1.default)('the report by shop over 200,000 lines and two years takes less than a second', { timeout: 1_200_000 }, async (t) => {
    await (0, result_marks_world_js_1.withResultMarks)('result-report-speed', 'bill', async (w) => {
        const r = await (0, result_report_world_js_1.reportOf)(w);
        const own = await (0, own_result_world_js_1.ownResults)(w);
        /** Books of that size; `marked`: the first of how many days has a shop. */
        const seed = async (shops, marked) => {
            const owner = await w.company();
            await r.accountOf(owner, '1000', 'cash');
            for (let n = 0; n < 40; n += 1)
                await r.accountOf(owner, String(7000 + n), n % 4 ? 'expense' : 'revenue');
            const ids = [];
            for (let n = 0; n < shops; n += 1)
                ids.push(await w.shop(owner, `Shop ${String(n + 1)}`));
            const client = await w.pool.connect();
            try {
                await client.query('BEGIN');
                // Rows as the writer leaves them; writing them one by one through
                // it would take an hour. Only the reading is measured.
                await client.query("SET LOCAL session_replication_role='replica'");
                const at = [...w.scope, owner];
                await client.query(`INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
               SELECT $1::uuid,$2::uuid,$3::uuid,CASE WHEN j=0 THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object(
                   'dimensionId','costObject','entityId',$4::text,'recordId',md5('job'||j)::uuid)) END
                 || jsonb_build_array(jsonb_build_object('dimensionId','shop','entityId',$5::text,'recordId',s))
                 FROM generate_series(0,$7::int) j CROSS JOIN unnest($6::uuid[]) s`, [...at, ledger_cost_object_fixture_js_1.UNIT, result_marks_world_js_1.SHOP, ids, Math.floor(20_000 / shops)]);
                await client.query(`INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,recorded_at,
                 entry_kind,operation_receipt_id,entry_ordinal,reason_code,entry_number,inputs_digest)
               SELECT $1::uuid,$2::uuid,${ENTRY_ID},$3::uuid,'CAD',date '2024-01-01'+(n*730/$4::int),now(),'manual',gen_random_uuid(),1,
                 CASE n%50 WHEN 0 THEN 'bank.fee' END,n+1,repeat('0',64) FROM generate_series(0,$4::int-1) n`, [...at, ENTRIES]);
                await client.query(`WITH a AS (SELECT array_agg(account_id ORDER BY account_code) ids,array_agg(kind_role_id ORDER BY account_code) roles
                   FROM platform.ledger_accounts WHERE company_id=$3::uuid AND account_code>='7000'),
                 c AS (SELECT account_id FROM platform.ledger_accounts WHERE company_id=$3::uuid AND account_code='1000'),
                 s AS (SELECT array_agg(set_id) ids,count(*)::int size FROM platform.ledger_dimension_sets WHERE company_id=$3::uuid)
               INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,currency_code,amount,dimension_set_id)
               SELECT $1::uuid,$2::uuid,${ENTRY_ID},k,$3::uuid,
                   CASE k WHEN 1 THEN a.ids[1+n%40] ELSE c.account_id END,
                   CASE k WHEN 1 THEN a.roles[1+n%40] ELSE 'northstar.ledger:role.cash' END,
                   CASE WHEN (k=1)=(n%40%4=0) THEN 'C' ELSE 'D' END,'CAD',100+n%9973,
                   CASE WHEN k=1 AND n%50<>0 AND n%7<>0 AND n>=$5::int THEN s.ids[1+(n*7919::bigint%s.size)::int] END
                 FROM generate_series(0,$4::int-1) n CROSS JOIN (VALUES (1),(2)) v(k) CROSS JOIN a CROSS JOIN c CROSS JOIN s`, [...at, ENTRIES, marked]);
                await client.query('COMMIT');
                client.release();
            }
            catch (error) {
                client.release(true);
                throw error;
            }
            await w.pool.query('ANALYZE platform.ledger_entries,platform.ledger_lines,platform.ledger_dimension_sets');
            return { owner, first: ids[0] };
        };
        for (const [name, shops, marked] of [
            ['four shops, marked from the first day', 4, 0],
            ['sixty shops, marked only in the last tenth', 60, ENTRIES * 0.9],
        ])
            await t.test(name, async (tt) => {
                const { owner, first } = await seed(shops, marked);
                const lines = await w.pool.query('SELECT count(*) AS n FROM platform.ledger_lines WHERE company_id=$1', [owner]);
                strict_1.default.equal(lines.rows[0].n, String(2 * ENTRIES));
                const { found, names } = await r.byShop(owner, TWO_YEARS);
                strict_1.default.equal(names.length, shops > 12 ? 14 : shops + 2);
                await r.agrees(owner, 'over two years', TWO_YEARS);
                const timed = async (work) => {
                    const took = [];
                    for (let n = 0; n < 5; n += 1) {
                        const start = node_perf_hooks_1.performance.now();
                        await work();
                        took.push(node_perf_hooks_1.performance.now() - start);
                    }
                    return Math.round(took.sort((a, b) => a - b)[2]);
                };
                const whole = await timed(() => r.report(owner, TWO_YEARS));
                const divided = await timed(() => r.byShop(owner, TWO_YEARS));
                // Marks from before the period are looked for in the whole history.
                const late = await timed(() => r.byShop(owner, { ...TWO_YEARS, from: '2025-12-01' }));
                const { parameters } = found.tables[0].rows[0].drills[0];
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
                const mine = await own.page(at);
                strict_1.default.match((0, own_result_world_js_1.words)(mine.html), /My result: Shop 1 [\s\S]*Result \|/u);
                const [, link] = /href="([^"]*account=[^"]*)"/u.exec(mine.html);
                const itsAt = Object.fromEntries(new URL(link.replaceAll('&amp;', '&'), 'http://app')
                    .searchParams);
                // Of four shops each amount has more than one page of entries.
                strict_1.default.equal((0, own_result_world_js_1.words)((await own.page(itsAt)).html).includes('More'), shops === 4);
                const one = await timed(() => own.page(at));
                const its = await timed(() => own.page(itsAt));
                tt.diagnostic(`one's own shop ${String(one)} ms, the entries of an amount ${String(its)} ms`);
                strict_1.default.ok(one < 1_000, `one's own shop took ${String(one)} ms`);
                strict_1.default.ok(its < 1_000, `its entries took ${String(its)} ms`);
                await back();
                await own.named(first, null);
                tt.diagnostic(`income statement ${String(whole)} ms, by shop ${String(divided)} ms, its last month ${String(late)} ms, the entries of one column ${String(opened)} ms`);
                strict_1.default.ok(divided < 1_000, `by shop took ${String(divided)} ms`);
                strict_1.default.ok(late < 1_000, `the last month took ${String(late)} ms`);
                strict_1.default.ok(opened < 1_000, `the entries took ${String(opened)} ms`);
            });
    }, false, 
    // Twice 200,000 lines with their log filled 1 GB (53100). Room, not a bound.
    { dataSizeMegabytes: 2048 }, own_result_world_js_1.withManagers);
});
