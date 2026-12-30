"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-sales
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
// SUPPLY-WARNINGS against the composed application on PostgreSQL: the Sales
// orders List's Blocked by supply and Reserved tabs, each order's Short and
// "Post shipment" are stated by the list statement before the count, the page
// and the export, and equal an independent computation over the stored rows
// -- two lines of one order sharing the free stock, stock reserved for
// another order, stock and a reservation in a quarantined location -- and the
// order page's own Short, line by line (owner ruling R1: one formula). A
// principal without stock read keeps the List without the supply.
const ns = 'northstar.app';
const WITHHELD = '<span class="muted">—</span>';
// It stands before the figure, so the column's figures end on one line.
const SHORT_MARK = '<span class="status-pill" data-status-role="blocked" data-short-mark="true"><span aria-hidden="true">!</span><span class="sr-only">Short of stock</span></span> ';
const view = (local) => `${ns}:list_view.sales_order_list_${local}`;
function salesUrl(fixture, parameters = {}) {
    const target = new URL(fixture.app.baseUrl);
    target.searchParams.set('surface', `${ns}:surface.sales_order_list`);
    target.searchParams.set(`${ns}:parameter.sales_order_list_legal_entity_scope`, fixture.scope);
    for (const [name, value] of Object.entries(parameters))
        target.searchParams.set(name, value);
    return target.href;
}
/** The served List, read the way a person reads it: tabs, rows, cells. */
async function page(target) {
    const response = await fetch(target, { redirect: 'manual' });
    const html = await response.text();
    const row = (recordId) => new RegExp(`<tr data-compact-card="true" data-record-id="${recordId}">([\\s\\S]*?)</tr>`, 'u').exec(html)?.[1] ?? '';
    return {
        html,
        status: response.status,
        total: Number(/data-list-total="(\d+)"/u.exec(html)?.[1] ?? Number.NaN),
        counts: Object.fromEntries([
            ...html.matchAll(/data-view-id="([^"]+)"[^>]*>(?:<span>[^<]*<\/span>)(?:<span class="list-view__count" data-view-count="(\d+)")?/gu),
        ].map((match) => [
            match[1],
            match[2] === undefined ? null : Number(match[2]),
        ])),
        rows: [
            ...html.matchAll(/<tr data-compact-card="true" data-record-id="([^"]+)">/gu),
        ]
            .map((match) => match[1])
            .sort(),
        cell: (recordId, local) => new RegExp(`data-column-id="${ns}:list_column\\.sales_order_list_${local}">([\\s\\S]*?)</td>`, 'u').exec(row(recordId))?.[1],
        action: (recordId) => {
            const match = /<a class="secondary-action" href="([^"]+)" data-row-action="[^"]+" aria-label="[^"]+">([^<]+)<\/a>/u.exec(row(recordId));
            return match
                ? { href: match[1].replaceAll('&amp;', '&'), label: match[2] }
                : null;
        },
    };
}
/** Exact decimals as units of 10^-18, the scale every quantity column has. */
function units(value) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(String(value));
    strict_1.default.ok(match, `not an exact decimal: ${String(value)}`);
    const magnitude = BigInt(`${match[2]}${(match[3] ?? '').padEnd(18, '0')}`);
    return match[1] ? -magnitude : magnitude;
}
const text = (value) => {
    const scale = 10n ** 18n;
    const magnitude = value < 0n ? -value : value;
    const fraction = (magnitude % scale)
        .toString()
        .padStart(18, '0')
        .replace(/0+$/u, '');
    return `${value < 0n ? '-' : ''}${String(magnitude / scale)}${fraction ? `.${fraction}` : ''}`;
};
/**
 * The stored truth, computed here in ONE independent statement and never
 * through the list statement or the read model under test: per active line,
 * what it has open (ordered less its active shipped rows) and what its own
 * live reservations' balances still hold; per item, free stock now -- posted
 * stock at usable locations less what reservations hold there; then each
 * line's share of the free stock in line order, by a running total, as the
 * order page allocates it. An order is short in the draft and confirmed
 * states only; covered counts each line at most for what it has open.
 */
async function storedTruth(fixture) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const table = (local) => (0, fulfillment_js_1.fulfillmentTable)(entity(local));
    const column = (local, name) => `"${(0, fulfillment_js_1.fulfillmentColumn)(entity(local), name)}"`;
    const relation = (local) => `"${target.relations.find((value) => value.relationId === `${ns}:relation.${local}`).relationColumn.physicalName}"`;
    const live = (alias) => `${alias}.tenant_id = $1 AND ${alias}.environment_id = $2 AND ${alias}.archived_at IS NULL`;
    const owned = (alias) => `${live(alias)} AND ${alias}.legal_entity_id = $3`;
    const { rows } = await fixture.pool.query(`WITH orders AS (
       SELECT o.record_id, o.${column('sales_order', 'derived_state_field.machine.sales_order_lifecycle')}::text AS state
         FROM ${table('sales_order')} o WHERE ${owned('o')}
     ), lines AS (
       SELECT l.record_id, l.${relation('sales_order_line_order')} AS order_id,
              l.${column('sales_order_line', 'sales_order_line_item_id')}::text AS item,
              l.${column('sales_order_line', 'sales_order_line_line_number')} AS line_number,
              l.${column('sales_order_line', 'sales_order_line_ordered_quantity')}
                - coalesce((SELECT sum(s.${column('sales_order_shipped', 'sales_order_shipped_shipped_quantity')})
                              FROM ${table('sales_order_shipped')} s
                             WHERE ${owned('s')} AND s.${relation('sales_order_shipped_order_line')} = l.record_id), 0) AS open,
              coalesce((SELECT sum(b.${column('reservation_balance', 'reservation_balance_remaining_quantity')})
                          FROM ${table('reservation')} r
                          JOIN ${table('reservation_balance')} b
                            ON ${owned('b')} AND b.${relation('reservation_balance_reservation')} = r.record_id
                         WHERE ${owned('r')} AND r.${relation('reservation_order_line')} = l.record_id), 0) AS covered
         FROM ${table('sales_order_line')} l WHERE ${owned('l')}
     ), usable AS (
       SELECT p.record_id::text AS id FROM ${table('location')} p
        WHERE ${live('p')} AND p.${column('location', 'location_status')}::text = $4
     ), free AS (
       SELECT item, sum(quantity) AS free FROM (
         SELECT q.${column('posted_stock_balance', 'posted_stock_balance_item_id')}::text AS item,
                q.${column('posted_stock_balance', 'posted_stock_balance_posted_quantity')} AS quantity
           FROM ${table('posted_stock_balance')} q
          WHERE ${owned('q')} AND q.${column('posted_stock_balance', 'posted_stock_balance_location_id')}::text IN (SELECT id FROM usable)
         UNION ALL
         SELECT r.${column('reservation', 'reservation_item_id')}::text,
                -b.${column('reservation_balance', 'reservation_balance_remaining_quantity')}
           FROM ${table('reservation')} r
           JOIN ${table('reservation_balance')} b
             ON ${owned('b')} AND b.${relation('reservation_balance_reservation')} = r.record_id
          WHERE ${owned('r')} AND r.${column('reservation', 'reservation_location_id')}::text IN (SELECT id FROM usable)
       ) AS parts GROUP BY item
     ), allocated AS (
       SELECT lines.*, greatest(lines.open - lines.covered, 0) AS uncovered,
              greatest(coalesce(free.free, 0), 0) AS pool,
              coalesce(sum(greatest(lines.open - lines.covered, 0)) OVER (
                PARTITION BY lines.order_id, lines.item
                ORDER BY lines.line_number, lines.record_id
                ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS before
         FROM lines LEFT JOIN free ON free.item = lines.item
     ), judged AS (
       SELECT allocated.*, orders.state,
              CASE WHEN orders.state = ANY($5::text[])
                   THEN greatest(allocated.uncovered - greatest(allocated.pool - allocated.before, 0), 0)
                   ELSE 0 END AS short
         FROM allocated JOIN orders ON orders.record_id = allocated.order_id
     )
     SELECT o.record_id::text, o.state,
            coalesce(sum(j.open), 0)::text AS open,
            coalesce(sum(least(j.covered, greatest(j.open, 0))), 0)::text AS covered,
            coalesce(sum(j.short), 0)::text AS short,
            json_agg(json_build_object('record_id', j.record_id::text, 'short', j.short::text)) FILTER (WHERE j.record_id IS NOT NULL) AS lines
       FROM orders o LEFT JOIN judged j ON j.order_id = o.record_id
      GROUP BY o.record_id, o.state`, [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
        fixture.scope,
        `${ns}:option.location_status_usable`,
        [`${ns}:state.sales_order_draft`, `${ns}:state.sales_order_released`],
    ]);
    return rows.map((row) => ({
        recordId: row.record_id,
        state: row.state.split(':state.sales_order_')[1],
        open: units(row.open),
        covered: units(row.covered),
        short: units(row.short),
        lines: new Map((row.lines ?? []).map((line) => [line.record_id, units(line.short)])),
    }));
}
/** An order page's Fulfillment row's cell, by its column label. */
function pageCell(html, recordId, label) {
    const section = new RegExp(`<section id="${ns}:dataset\\.fulfillment_lines"[\\s\\S]*?</section>`, 'u').exec(html)?.[0] ?? '';
    const row = new RegExp(`<tr data-compact-card="true" data-presented-row="true" data-record-id="${recordId}"[^>]*>([\\s\\S]*?)</tr>`, 'u').exec(section)?.[1] ?? '';
    return new RegExp(`<td data-column-label="${label}"[^>]*>([^<]*)</td>`, 'u').exec(row)?.[1];
}
(0, node_test_1.default)('SUPPLY-WARNINGS: the Sales orders List counts Blocked by supply and Reserved, states each order Short and links reserved work as the stored truth and the order page say, and serves without the supply current policy withholds', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const scenario = (await fixture.measure('supply'));
        const { elsewhere, held, part, short, fine, draft } = scenario.orders;
        const truth = await storedTruth(fixture);
        const of = (seeded) => truth.find((row) => row.recordId === seeded.recordId);
        // The scenario as designed: two lines share 17 free and are 9 short;
        // the draft is 13 short; reservations elsewhere, in quarantine and
        // part-shipped cover their own lines.
        strict_1.default.equal(of(short).short, units('9'));
        strict_1.default.equal(of(draft).short, units('13'));
        for (const seeded of [elsewhere, held, part, fine])
            strict_1.default.equal(of(seeded).short, 0n, seeded.number);
        strict_1.default.deepEqual([elsewhere, held, part, short, fine].map((seeded) => text(of(seeded).covered)), ['2', '3', '1', '4', '0']);
        // Every tab count equals the stored truth.
        const released = truth.filter((row) => row.state === 'released');
        const expected = {
            [view('all')]: truth.length,
            [view('to_ship')]: released.filter((row) => row.open > 0n).length,
            [view('blocked')]: released.filter((row) => row.short > 0n).length,
            [view('reserved')]: released.filter((row) => row.covered > 0n).length,
            [view('draft')]: truth.filter((row) => row.state === 'draft').length,
            [view('released')]: released.length,
            [view('closed')]: truth.filter((row) => row.state === 'closed').length,
            [view('cancelled')]: truth.filter((row) => row.state === 'cancelled')
                .length,
        };
        strict_1.default.deepEqual([expected[view('blocked')], expected[view('reserved')]], [1, 4]);
        const list = await page(salesUrl(fixture));
        strict_1.default.equal(list.status, 200);
        strict_1.default.doesNotMatch(list.html, /data-diagnostic-code=|supply-withheld/u);
        strict_1.default.deepEqual(list.counts, expected);
        // Each row's Short is the stored truth, marked where anything is short;
        // its action is "Post shipment" exactly while reserved stock is still
        // to ship on a confirmed order.
        for (const row of truth) {
            const shown = text(row.short);
            strict_1.default.equal(list.cell(row.recordId, 'short'), row.short > 0n ? `${SHORT_MARK}${shown}` : shown, row.recordId);
            strict_1.default.equal(list.action(row.recordId)?.label ?? null, row.state === 'released' && row.covered > 0n
                ? 'Post shipment'
                : row.state === 'released' && row.open > 0n
                    ? 'Fulfill'
                    : // UI-POLISH-1: a View repeating the title link is dropped.
                        null, row.recordId);
        }
        // Each supply tab lists exactly its set, and exports as many.
        for (const [local, keep] of [
            ['blocked', (row) => row.short > 0n],
            ['reserved', (row) => row.covered > 0n],
        ]) {
            const tab = await page(salesUrl(fixture, { view: view(local) }));
            const kept = released.filter(keep).map((row) => row.recordId);
            strict_1.default.equal(tab.total, kept.length, local);
            strict_1.default.deepEqual(tab.rows, [...kept].sort(), local);
            const exported = await fetch(`${salesUrl(fixture, { view: view(local) })}&export=csv`);
            strict_1.default.equal(exported.status, 200);
            const csv = (await exported.text())
                .replace(/^\uFEFF/u, '')
                .trimEnd()
                .split('\r\n');
            strict_1.default.equal(csv[0], 'Number,Customer,Salesperson,Order date,Requested,Status,Ordered,Shipped,Open,Short,Currency');
            strict_1.default.equal(csv.length - 1, kept.length, local);
        }
        // One formula: "Post shipment" opens the order at its fulfillment
        // section, whose Short states each line exactly as the stored truth
        // allocates it, adding up to the List's figure.
        const post = list.action(short.recordId);
        strict_1.default.equal(post.label, 'Post shipment');
        const target = new URL(post.href, fixture.app.baseUrl);
        strict_1.default.equal(target.hash, `#${ns}:dataset.fulfillment_lines`);
        const opened = await fetch(target.href, { redirect: 'manual' });
        strict_1.default.equal(opened.status, 200);
        const orderPage = await opened.text();
        let total = 0n;
        for (const line of short.lines) {
            const stated = pageCell(orderPage, line, 'Short');
            strict_1.default.equal(stated, text(of(short).lines.get(line)), line);
            total += units(stated);
        }
        strict_1.default.deepEqual(short.lines.map((line) => text(of(short).lines.get(line))), ['0', '9']);
        strict_1.default.equal(total, of(short).short);
        // The banner names exactly the short line.
        const banner = /<section class="composition-alert"[^>]*>([\s\S]*?)<\/section>/u.exec(orderPage)?.[1] ?? '';
        strict_1.default.deepEqual([...banner.matchAll(/<li data-record-id="([^"]+)">/gu)].map((match) => match[1]), [short.lines[1]]);
        // Without stock read the supply is supplementary: the List serves with
        // its progress, Short reads "—", the supply tabs are refused by name
        // and uncounted, and no row promises a shipment.
        await fixture.measure('deny', undefined, undefined, 'posted_stock_balance_read');
        const withheld = await page(salesUrl(fixture));
        strict_1.default.equal(withheld.status, 200);
        strict_1.default.doesNotMatch(withheld.html, /data-diagnostic-code=/u);
        strict_1.default.equal(withheld.total, truth.length);
        strict_1.default.equal(withheld.cell(short.recordId, 'short'), WITHHELD);
        strict_1.default.equal(withheld.cell(short.recordId, 'open'), '30');
        strict_1.default.match(withheld.html, new RegExp(`data-list-supply-withheld="${ns}:query\\.workspace_stock"`, 'u'));
        strict_1.default.deepEqual(withheld.counts, {
            ...expected,
            [view('blocked')]: null,
            [view('reserved')]: null,
        });
        strict_1.default.equal(withheld.action(short.recordId)?.label, 'Fulfill');
        const refused = await page(salesUrl(fixture, { view: view('blocked') }));
        strict_1.default.match(refused.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
        strict_1.default.equal(refused.rows.length, 0);
        strict_1.default.equal(refused.counts[view('all')], truth.length);
        await fixture.measure('allow', undefined, undefined, 'posted_stock_balance_read');
        strict_1.default.equal((await page(salesUrl(fixture))).cell(short.recordId, 'short'), `${SHORT_MARK}9`);
    });
});
