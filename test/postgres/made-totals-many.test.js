"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-434 (estimate 130 s)
/**
 * MADE-PLAN-1, part 3, with many invoices on PostgreSQL: an order that was
 * billed on 5,201 lines, in a company with 50,000 more of other orders. Its
 * page opens, its own lines alone are read, and a total that has no value says
 * why. The rows are copies of one a button made, written past the triggers.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const made_totals_js_1 = require("../../packages/canonical-model/src/made-totals.js");
const made_totals_fixture_js_1 = require("../helpers/made-totals-fixture.js");
const many_makers_world_js_1 = require("../helpers/many-makers-world.js");
const shared = (0, many_makers_world_js_1.sharedManyMakers)('made-totals-many', (0, made_totals_fixture_js_1.madeTotalsDesign)());
let w;
(0, node_test_1.before)(async () => {
    w = await shared.open();
});
(0, node_test_1.after)(() => shared.close());
const past = async (run) => {
    const db = await w.pool.connect();
    try {
        await db.query('BEGIN');
        await db.query('SET LOCAL session_replication_role = replica');
        await run(db);
        await db.query('COMMIT');
    }
    catch (error) {
        await db.query('ROLLBACK');
        throw error;
    }
    finally {
        db.release();
    }
};
/** `many` more links like the one of `order`; each to a line of its own. */
const copies = (db, order, many, own) => db.query(`INSERT INTO platform.open_item_supplied_lines OVERRIDING USER VALUE
     SELECT (jsonb_populate_record(s, jsonb_build_object('line_id', n.id, 'supply_key',
              jsonb_set(jsonb_set(s.supply_key::jsonb, '{4}', to_jsonb(gen_random_uuid()::text)), '{3}',
                CASE WHEN $3 THEN s.supply_key::jsonb->3 ELSE to_jsonb(gen_random_uuid()::text) END)::text))).*
       FROM platform.open_item_supplied_lines s
      CROSS JOIN (SELECT gen_random_uuid() AS id FROM generate_series(1, $2)) n
      WHERE s.line_id = (SELECT line_id FROM platform.open_item_supplied_lines
              WHERE supply_key::jsonb->>3 = $1 LIMIT 1) RETURNING line_id`, [order, many, own]);
(0, node_test_1.default)('5,201 lines of one order among 50,000 of others: read by the order, and quickly', async (t) => {
    const order = await w.order('Many', [['6', '100']], []);
    await w.pressed('hours', order.id);
    const [invoice] = await w.invoices('Many');
    await w.issue(invoice.id, '600.00');
    const timed = async (run) => {
        const from = performance.now();
        const value = await run();
        return { value, ms: Math.round(performance.now() - from) };
    };
    const few = await w.order('Few', [['1', '10']], []);
    // A page of the list reads the total of each of its 25 rows.
    const page25 = () => timed(async () => {
        for (let row = 0; row < 25; row += 1)
            await w.world.read('custom_work_order', few.id);
    });
    await page25();
    const alone = await page25();
    const lines = w.table('invoice_lines');
    await past(async (db) => {
        const { rows } = await copies(db, order.id, 5200, true);
        strict_1.default.equal(rows.length, 5200);
        // Each a line of that invoice, of 0.10.
        const { rows: columns } = await db.query(`SELECT quote_ident(attname) AS name FROM pg_attribute
        WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`, [lines]);
        const names = columns.map((c) => c.name);
        await db.query(`INSERT INTO ${lines} (${names.join(', ')})
       SELECT ${names.map((n) => `c.${n}`).join(', ')}
         FROM ${lines} l CROSS JOIN unnest($2::uuid[]) WITH ORDINALITY i(id, n)
        CROSS JOIN LATERAL jsonb_populate_record(l, jsonb_build_object('record_id', i.id,
                $3::text, '0.10', $4::text, 1 + i.n)) c
        WHERE l.${w.link('invoice_lines_parent')} = $1`, [
            invoice.id,
            rows.map((r) => r.line_id),
            w.col('invoice_lines_amount'),
            w.col('invoice_lines_line_number'),
        ]);
        await copies(db, order.id, 50_000, false);
    });
    await w.pool.query('ANALYZE platform.open_item_supplied_lines');
    const page = await timed(() => w.world.read('custom_work_order', order.id));
    strict_1.default.equal(Number(page.value.values[made_totals_fixture_js_1.BILLED]), 1120);
    strict_1.default.equal(Number(page.value.values[made_totals_fixture_js_1.LEFT]), -520);
    const list = await page25();
    t.diagnostic(`the order with 5,201 lines: ${String(page.ms)} ms; 25 orders of a page: ${String(list.ms)} ms, before there were 55,200 lines ${String(alone.ms)} ms`);
    // By the order: how the database really walks the function the page asks.
    const walked = [];
    const db = await w.pool.connect();
    const heard = (notice) => walked.push(notice.message ?? '');
    db.on('notice', heard);
    try {
        await db.query('BEGIN');
        await db.query("LOAD 'auto_explain'");
        for (const [name, value] of [
            ['auto_explain.log_min_duration', '0'],
            ['auto_explain.log_nested_statements', 'on'],
            ['auto_explain.log_level', 'notice'],
            ['north_star.tenant_id', w.scope[0]],
            ['north_star.environment_id', w.scope[1]],
        ])
            await db.query('SELECT set_config($1, $2, true)', [name, value]);
        const { rows: read } = await db.query(`SELECT * FROM platform.open_item_supplied_by_record('northstar.docgen:capability.generate', $1, $2, $3)`, [w.scope[2], 'northstar.app:entity.custom_work_order', order.id]);
        strict_1.default.equal(read.length, 5201);
    }
    finally {
        await db.query('ROLLBACK');
        db.off('notice', heard);
        db.release();
    }
    const own = walked.filter((plan) => plan.includes('FROM platform.open_item_supplied_lines s'));
    strict_1.default.equal(own.length, 1, walked.join('\n'));
    strict_1.default.match(own[0], /open_item_supplied_lines_record/u, 'the lines of every order are walked through');
    strict_1.default.ok(list.ms < alone.ms * 3 + 1000, `25 rows took ${String(list.ms)} ms, and ${String(alone.ms)} ms before`);
});
(0, node_test_1.default)('an invoice in another currency: the record opens, and both totals say why', async () => {
    const order = await w.order('Dollars', [['6', '100']], []);
    await w.pressed('hours', order.id);
    const [invoice] = await w.invoices('Dollars');
    await w.issue(invoice.id, '600.00');
    await past((db) => db.query(`UPDATE ${w.table('invoice')} SET ${w.col('invoice_currency')} = 'USD' WHERE record_id = $1`, [invoice.id]));
    const record = await w.world.read('custom_work_order', order.id);
    strict_1.default.equal(record.values[made_totals_fixture_js_1.BILLED], null);
    strict_1.default.deepEqual(record.unreadTotals, {
        [made_totals_fixture_js_1.BILLED]: 'otherCurrency',
        [made_totals_fixture_js_1.LEFT]: 'otherCurrency',
    });
    strict_1.default.match(made_totals_js_1.UNREAD_TOTALS.otherCurrency, /another currency/u);
    strict_1.default.equal(Number(record.values[made_totals_fixture_js_1.WHOLE_AMOUNT]), 600);
});
