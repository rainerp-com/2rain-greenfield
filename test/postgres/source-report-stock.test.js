"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-242 (estimate 90 s)
/**
 * BOOKS-REPORT-1 on PostgreSQL: reports on stock that a company makes on the
 * form. 12 filters came in for 58.80 and 5 went out: 7 are there, worth 34.30.
 * What stood at the start, what moved and what is there at the end agree, and
 * the end of a day is still the same when it is read later. A lot that ends in
 * ten days is on the list for 14 days and not on the one for 7. The reports of
 * another company hold none of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const stock_sources_js_1 = require("../../packages/canonical-model/src/stock-sources.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const own_stock_world_js_1 = require("../helpers/own-stock-world.js");
const invented_engine_js_1 = require("../helpers/invented-engine.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const NS = 'northstar.app';
const S = 'northstar.stock:source.';
const made = (reads, filled) => (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_designs_js_1.baseAuthored)(), source_report_designs_js_1.STOCK_LIST, { reads: `${S}${reads}` }, filled);
const LOTS = (0, source_report_designs_js_1.lotsReport)();
const MOVED = made('movements', {
    label: 'Stock this month',
    rows: 'lines',
    'line0.label': 'Bought',
    'line0.when0.column': stock_sources_js_1.STOCK_COLUMNS.forWhat,
    'line0.when0.answers': 'Received',
    'line1.label': 'Sold',
    'line1.when0.column': stock_sources_js_1.STOCK_COLUMNS.forWhat,
    'line1.when0.answers': 'Taken or shipped',
    'figure0.column': stock_sources_js_1.STOCK_COLUMNS.quantity,
    'figure0.label': 'Together',
    balance: 'on',
    balanceBy0: stock_sources_js_1.STOCK_COLUMNS.item,
    total: 'Movement',
});
const DAY = made('stock_at_day', {
    label: 'Stock at the end of a day',
    'by0.column': stock_sources_js_1.STOCK_COLUMNS.item,
    'by1.column': stock_sources_js_1.STOCK_COLUMNS.place,
    'figure0.column': stock_sources_js_1.STOCK_COLUMNS.quantity,
    'figure0.label': 'There',
    total: '',
});
const FREE = made('free_now', {
    label: 'What is free',
    'by0.column': stock_sources_js_1.STOCK_COLUMNS.item,
    'figure0.column': stock_sources_js_1.STOCK_COLUMNS.quantity,
    'figure0.label': 'There',
    'figure1.column': stock_sources_js_1.STOCK_COLUMNS.held,
    'figure1.label': 'Held',
    'figure2.column': stock_sources_js_1.STOCK_COLUMNS.free,
    'figure2.label': 'Free',
    total: '',
});
const FIRINGS = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_designs_js_1.baseAuthored)(), source_report_designs_js_1.STOCK_LIST, { reads: invented_engine_js_1.FIRED }, {
    label: 'Pots',
    rows: 'lines',
    'line0.label': 'Blue ware',
    'line0.when0.column': invented_engine_js_1.KILN_COLUMNS.glaze,
    'line0.when0.answers': 'Cobalt blue',
    rest: 'Other ware',
    'figure0.column': invented_engine_js_1.KILN_COLUMNS.pieces,
    'figure0.show': 'in',
    'figure0.label': 'Fired',
    'figure1.column': invented_engine_js_1.KILN_COLUMNS.pieces,
    'figure1.show': 'out',
    'figure1.label': 'Sold',
    balance: 'on',
    balanceBy0: invented_engine_js_1.KILN_COLUMNS.glaze,
    total: 'Together',
    compare: 'before',
});
const TILL = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_designs_js_1.baseAuthored)(), source_report_designs_js_1.STOCK_LIST, { reads: invented_engine_js_1.SOLD }, {
    label: 'Pots sold',
    'by0.column': invented_engine_js_1.KILN_COLUMNS.glaze,
    'figure0.column': source_report_js_1.ROWS_COLUMN,
    'figure0.label': 'Pots',
    'figure1.column': invented_engine_js_1.SOLD_COLUMNS.taken,
    'figure1.label': 'Taken',
});
(0, node_test_1.default)('BOOKS-REPORT-1: reports on stock', { timeout: 600_000 }, async (t) => {
    await (0, own_stock_world_js_1.withOwnStock)('stock-reports', (0, own_stock_world_js_1.ownStockDesign)([LOTS, MOVED, DAY, FREE, FIRINGS, TILL]), async (w) => {
        const scope = {
            tenantId: w.runtime.identity.tenantId,
            environmentId: w.runtime.identity.environmentId,
        };
        await (0, daily_stock_world_js_1.managerIsOwner)({ app: w }, w.pool, scope);
        await (0, daily_stock_world_js_1.openDailyStock)(w.pool, scope, ['lotExpiry']);
        const filter = await w.item('FILTER-1', {
            name: 'Filter',
            tracking: `${NS}:option.item_tracking_batch`,
        });
        const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
        const day = async (after) => (await w.pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`, [scope.tenantId, after])).rows[0].day;
        const open = async (report, asked = {}, company = agent_world_js_1.COMPANY) => {
            const response = await fetch((0, source_report_designs_js_1.sourceReportUrl)(w.origin, report, source_report_designs_js_1.STOCK_LIST, company, asked), manager);
            const html = await response.text();
            return { status: response.status, html, rows: (0, source_report_designs_js_1.reportRows)(html) };
        };
        /** Only the rows of the filter: the demo company has other stock. */
        const ofFilter = (rows) => rows.filter((row) => row.some((cell) => cell.startsWith('Filter')));
        await w.arrives(filter, [['F-1', '12', '4.9']]);
        await w.takes(filter, '5', 'F-1');
        await t.test('what moved ties to where it stood', async () => {
            const [today, tomorrow] = [await day(0), await day(1)];
            const { status, html, rows } = await open(MOVED, {
                from: today,
                through: today,
            });
            strict_1.default.equal(status, 200, (0, tracked_stock_world_js_1.words)(html));
            strict_1.default.deepEqual(rows.filter(([name]) => name === 'Bought' || name === 'Sold'), [
                ['Bought', '12'],
                ['Sold', '-5'],
            ], (0, tracked_stock_world_js_1.words)(html).slice(-1500));
            strict_1.default.match(html, /data-report-ties="yes"/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(html), /Filter[^ ]* \([^)]*\) 0 7 7/u);
            // Read for a later time, the same end is the start: nothing moves back.
            const later = await open(MOVED, { from: tomorrow, through: tomorrow });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(later.html), /Filter[^ ]* \([^)]*\) 7 0 7/u);
            strict_1.default.match(later.html, /data-report-ties="yes"/u);
        });
        await t.test('stock at the end of a day, then and now', async () => {
            const at = async (after) => {
                const through = await day(after);
                return ofFilter((await open(DAY, { from: through, through })).rows).map((row) => row.at(-1));
            };
            strict_1.default.deepEqual(await at(-1), []);
            strict_1.default.deepEqual(await at(0), ['7 EA']);
            strict_1.default.deepEqual(await at(1), ['7 EA']);
        });
        await t.test('there, held and free', async () => {
            const [row] = ofFilter((await open(FREE)).rows);
            strict_1.default.deepEqual(row?.slice(1), ['7 EA', '0 EA', '7 EA']);
        });
        await t.test('a lot that ends in ten days: on 14, not on 7, with what it is worth', async () => {
            // The last day of a lot is kept once the owner turned it on.
            const before = await open(LOTS);
            strict_1.default.deepEqual(ofFilter(before.rows), []);
            strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(before.html), /no last day/u);
            const ends = await day(10);
            await w.runtime.entry.run(manager, async (view) => {
                const { dailyStock } = w.runtime;
                strict_1.default.equal(await dailyStock.setPart(view, {
                    company: agent_world_js_1.COMPANY,
                    part: 'lotExpiry',
                    itemId: filter,
                    on: true,
                }), null);
            });
            const undated = await open(LOTS);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(undated.html), /1 lot that is there has no last day: a list by days does not show it\./u);
            await w.runtime.entry.run(manager, async (view) => strict_1.default.equal(await w.runtime.dailyStock.setDate(view, {
                company: agent_world_js_1.COMPANY,
                itemId: filter,
                lot: 'F-1',
                expires: ends,
            }), null));
            const rows = async (days) => ofFilter((await open(LOTS, days ? { days } : {})).rows);
            const [row] = await rows('14');
            strict_1.default.deepEqual([row?.[0], row?.[1], row?.[3], row?.slice(5)], [ends, 'Good', 'F-1', ['7 EA', '34.30 CAD']]);
            strict_1.default.deepEqual(await rows('7'), []);
            strict_1.default.equal((await rows()).length, 1);
        });
        await t.test('an engine the program was never told of runs the same way', async () => {
            const may = { from: '2027-05-01', through: '2027-05-31' };
            const { status, html, rows } = await open(FIRINGS, may);
            strict_1.default.equal(status, 200, (0, tracked_stock_world_js_1.words)(html));
            // May beside April.
            strict_1.default.deepEqual(rows, [
                ['Blue ware', '12', '9', '40', '0'],
                ['Other ware', '5', '0', '0', '0'],
                ['Together', '17', '9', '40', '0'],
            ]);
            const said = (0, tracked_stock_world_js_1.words)(html);
            strict_1.default.match(said, /Cobalt blue 40 3 43/u);
            strict_1.default.match(said, /Not given 0 5 5/u);
            strict_1.default.match(said, /The kiln was cold on Sunday\./u);
            strict_1.default.doesNotMatch(html, /data-report-ties="no"/u);
            // Its own right is asked before anything is read.
            const { queryGateway } = w.runtime;
            const seen = await w.runtime.entry.run(manager, (view) => queryGateway.askRests(view, agent_world_js_1.COMPANY)({ queryIds: [invented_engine_js_1.KILN_RESTS_ON], fieldIds: [] }));
            strict_1.default.ok(seen);
        });
        await t.test('a file asked for a minute later holds the same report', async () => {
            const page = await open(TILL);
            const [, result] = /[?&;]result=([0-9a-f]+)/u.exec(page.html);
            const made = /Made (\S+ \d\d:\d\d)/u.exec((0, tracked_stock_world_js_1.words)(page.html))[1];
            // The clock of the report goes on to its next minute.
            await new Promise((done) => setTimeout(done, 60_500 - (Date.now() % 60_000)));
            const later = await open(TILL);
            strict_1.default.notEqual(/Made (\S+ \d\d:\d\d)/u.exec((0, tracked_stock_world_js_1.words)(later.html))[1], made);
            const file = await open(TILL, { export: 'csv', result: result });
            strict_1.default.equal(file.status, 200, 'a minute later it had changed');
            strict_1.default.match(file.html, /"Row",[^\n]*"Cobalt blue","2"/u);
        });
        await t.test('two currencies are never added when the currency is kept, and a part is not told as the whole', async () => {
            const whole = await open(TILL);
            strict_1.default.deepEqual(whole.rows, [
                ['Cobalt blue', '2', '100.00 CAD100.00 USD'],
                ['Tin white', '1', '7.00 CAD'],
                ['Total', '3', '107.00 CAD100.00 USD'],
            ]);
            strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(whole.html), /Not everything is shown|Something else can count/u);
            const { rowCount } = await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp()
              WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL`, [scope.tenantId, `${NS}:permission.party_read`]);
            strict_1.default.ok(rowCount);
            await w.pool.query('UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1', [scope.tenantId]);
            const part = await open(TILL);
            strict_1.default.deepEqual(part.rows, [
                ['Cobalt blue', '2', 'Not shown to you'],
                ['Total', '2', 'Not shown to you'],
            ], 'two currencies were added, or an amount told without its own');
            strict_1.default.match((0, tracked_stock_world_js_1.words)(part.html), /Not everything is shown to you\. Something else can count here too/u);
            const [, result] = /[?&;]result=([0-9a-f]+)/u.exec(part.html);
            const file = await open(TILL, { export: 'csv', result: result });
            strict_1.default.match(file.html, /"Note",[^\n]*"Not everything is shown to you\. Something else can count/u);
            strict_1.default.doesNotMatch(file.html, /200/u);
        });
        await t.test('another company sees none of it', async () => {
            const other = (0, node_crypto_1.randomUUID)();
            w.succeeded(await w.world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                    [`${NS}:field.legal_entity_code`]: 'SECOND',
                    [`${NS}:field.legal_entity_name`]: 'Second company',
                    [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                    [`${NS}:field.legal_entity_is_default`]: false,
                },
            }));
            for (const report of [LOTS, DAY, FREE, MOVED]) {
                const { html, rows } = await open(report, {}, other);
                strict_1.default.deepEqual(ofFilter(rows), []);
                strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(html), /Filter/u);
            }
        });
    });
});
