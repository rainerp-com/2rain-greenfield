"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-416 (estimate 303 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const search_key_js_1 = require("../../packages/canonical-model/src/search-key.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const ns = 'northstar.app';
const scopeParameter = (local) => `${ns}:parameter.${local}_list_legal_entity_scope`;
const salesView = (local) => `${ns}:list_view.sales_order_list_${local}`;
const ORDERS = 60;
function listUrl(fixture, local, parameters = {}) {
    const url = new URL(fixture.app.baseUrl);
    url.searchParams.set('surface', `${ns}:surface.${local}_list`);
    url.searchParams.set(scopeParameter(local), fixture.scope);
    for (const [name, value] of Object.entries(parameters))
        url.searchParams.set(name, value);
    return url.href;
}
async function page(url) {
    const response = await fetch(url, { redirect: 'manual' });
    const html = await response.text();
    const attribute = (name) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, 'gu'))].map((match) => match[1]);
    const cells = (columnLocal, list = 'sales_order_list') => [
        ...html.matchAll(new RegExp(`data-column-id="${ns}:list_column\\.${list}_${columnLocal}">(?:<span[^>]*>)?(?:<a[^>]*>)?([^<]*)`, 'gu')),
    ].map((match) => match[1].replaceAll('&amp;', '&'));
    return {
        html,
        status: response.status,
        total: Number(attribute('data-list-total')[0] ?? NaN),
        counts: Object.fromEntries([
            ...html.matchAll(/data-view-id="([^"]+)"[^>]*>(?:<span>[^<]*<\/span>)<span class="list-view__count" data-view-count="(\d+)"/gu),
        ].map((match) => [match[1], Number(match[2])])),
        currentView: /data-view-id="([^"]+)" aria-current="page"/u.exec(html)?.[1],
        pageStatus: /data-list-page="(\d+)" data-list-page-count="(\d+)"/u.exec(html),
        cells,
    };
}
/** Independent facts: the stored rows, read from PostgreSQL directly. */
async function storedOrders(fixture) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const order = entity('sales_order');
    const party = entity('party');
    const { rows } = await fixture.pool.query(`SELECT o.${(0, fulfillment_js_1.fulfillmentColumn)(order, `derived_state_field.machine.sales_order_lifecycle`)} AS state,
            o.${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number')} AS number,
            o.${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_currency')} AS currency,
            p.${(0, fulfillment_js_1.fulfillmentColumn)(party, 'party_name')} AS customer
       FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)} AS o
       LEFT JOIN ${(0, fulfillment_js_1.fulfillmentTable)(party)} AS p
         ON p.tenant_id = o.tenant_id AND p.environment_id = o.environment_id
        AND p.record_id::text = o.${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_customer_party_id')}
      WHERE o.tenant_id = $1 AND o.environment_id = $2 AND o.archived_at IS NULL
      ORDER BY o.${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number')}`, [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
    ]);
    return rows;
}
/**
 * LIST-SEARCH-1's matching rule over the stored order number and customer
 * name (the oracle of `list-search-key.test.ts`): separators are removed, so
 * "Red" finds "Chestermere Dental" as well as "Red Deer".
 */
function searchOracle(rows, text) {
    const { compact, tokens } = (0, search_key_js_1.parseSearchText)(text);
    return rows.filter((row) => {
        const segments = [row.number, row.customer].map((value) => (0, search_key_js_1.normalizeSearchText)(value ?? ''));
        return (segments.some((segment) => segment.includes(compact)) ||
            (tokens.length > 1 &&
                tokens.every((token) => segments.some((segment) => segment.includes(token)))));
    }).length;
}
/** Stored active sales order lines of the fixture's company. */
async function storedLineCount(fixture) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const line = target.entities.find((value) => value.entityId === `${ns}:entity.sales_order_line`);
    const { rows } = await fixture.pool.query(`SELECT count(*)::text AS count FROM ${(0, fulfillment_js_1.fulfillmentTable)(line)}
      WHERE tenant_id = $1 AND environment_id = $2 AND archived_at IS NULL`, [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
    ]);
    return Number(rows[0].count);
}
(0, node_test_1.default)('a declared List pages, counts, searches by label, sorts, filters and exports through the query gateway', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const stored = await storedOrders(fixture);
        strict_1.default.equal(stored.length, ORDERS);
        const byState = (local) => stored.filter((row) => row.state === `${ns}:state.sales_order_${local}`).length;
        // Tabs: one server count per view, equal to the stored rows by state.
        // The List orders carry no lines, so nothing is left to ship: the
        // stored lines say so (order-lists.test.ts counts shipped work).
        strict_1.default.equal(await storedLineCount(fixture), 0);
        const first = await page(listUrl(fixture, 'sales_order'));
        strict_1.default.equal(first.status, 200);
        strict_1.default.equal(first.currentView, salesView('all'));
        strict_1.default.deepEqual(first.counts, {
            [salesView('all')]: ORDERS,
            [salesView('to_ship')]: 0,
            // Nothing ordered is short or reserved (SUPPLY-WARNINGS).
            [salesView('blocked')]: 0,
            [salesView('reserved')]: 0,
            [salesView('draft')]: byState('draft'),
            [salesView('released')]: byState('released'),
            [salesView('closed')]: byState('closed'),
            [salesView('cancelled')]: byState('cancelled'),
        });
        strict_1.default.ok(byState('draft') > 0 && byState('released') > 0);
        // Customers are named through the party list, never shown as ids.
        const shownCustomers = first.cells('counterparty');
        strict_1.default.equal(shownCustomers.length, 50);
        strict_1.default.ok(shownCustomers.every((name) => !/^[0-9a-f-]{36}$/u.test(name)));
        strict_1.default.equal(first.pageStatus?.[1], '1');
        strict_1.default.equal(first.pageStatus?.[2], '2');
        // A view is a server filter: every row and the count agree with storage.
        const drafts = await page(listUrl(fixture, 'sales_order', { view: salesView('draft') }));
        strict_1.default.equal(drafts.total, byState('draft'));
        strict_1.default.ok(drafts.cells('status').every((value) => value === 'Draft'));
        // Search by the customer's NAME matches the label join, counted server-side.
        const name = stored.find((row) => row.customer).customer;
        const term = name.split(' ')[0];
        const searched = await page(listUrl(fixture, 'sales_order', { q: term }));
        const expected = searchOracle(stored, term);
        strict_1.default.ok(expected > 0 && expected < ORDERS);
        strict_1.default.equal(searched.total, expected);
        // Control: a term where LIST-SEARCH-1's rule and a plain substring of
        // the spaced name differ ("red" is in "Red Deer", and in
        // "chestermeREDental" only once the space is removed). The List must
        // count the key's rule, not the narrower one.
        const crossing = await page(listUrl(fixture, 'sales_order', { q: 'Red' }));
        const spacedSubstring = stored.filter((row) => row.customer?.toLowerCase().includes('red')).length;
        strict_1.default.ok(searchOracle(stored, 'Red') > spacedSubstring);
        strict_1.default.equal(crossing.total, searchOracle(stored, 'Red'));
        // Each tab under the same search counts its share of the same set.
        strict_1.default.equal(searched.counts[salesView('draft')] +
            searched.counts[salesView('released')] +
            searched.counts[salesView('closed')] +
            searched.counts[salesView('cancelled')], searched.counts[salesView('all')]);
        // Sort by the label, descending, across the page.
        const sorted = await page(listUrl(fixture, 'sales_order', {
            sort: `${ns}:list_column.sales_order_list_counterparty`,
            dir: 'desc',
        }));
        const names = sorted.cells('counterparty');
        strict_1.default.deepEqual(names, [...names].sort((left, right) => left < right ? 1 : left > right ? -1 : 0));
        strict_1.default.match(sorted.html, /aria-sort="descending"/u);
        // A declared filter narrows with the gateway's exact filter.
        const usd = await page(listUrl(fixture, 'sales_order', {
            [`${ns}:list_filter.sales_order_list_currency`]: 'USD',
        }));
        strict_1.default.equal(usd.total, stored.filter((row) => row.currency === 'USD').length);
        strict_1.default.ok(usd.cells('currency').every((value) => value === 'USD'));
        // Paging: page 2 holds the remainder; a page past the end is the last page.
        const second = await page(listUrl(fixture, 'sales_order', { page: '2' }));
        strict_1.default.equal(second.cells('number').length, ORDERS - 50);
        const beyond = await page(listUrl(fixture, 'sales_order', { page: '9' }));
        strict_1.default.equal(beyond.pageStatus?.[1], '2');
        strict_1.default.equal(beyond.cells('number').length, ORDERS - 50);
        // Export: one CSV of the whole view, labels presented, no page limit.
        const exported = await fetch(`${listUrl(fixture, 'sales_order', { view: salesView('draft') })}&export=csv`);
        strict_1.default.equal(exported.status, 200);
        strict_1.default.match(exported.headers.get('content-type') ?? '', /^text\/csv/u);
        strict_1.default.match(exported.headers.get('content-disposition') ?? '', /^attachment; filename="sales-orders-\d{4}-\d{2}-\d{2}\.csv"$/u);
        const csv = (await exported.text())
            .replace(/^\uFEFF/u, '')
            .trimEnd()
            .split('\r\n');
        // Ruling E adds the salesperson, named like the customer; ORDER-PARITY
        // the units each order's lines order, ship and leave open.
        strict_1.default.equal(csv[0], 'Number,Customer,Salesperson,Order date,Requested,Status,Ordered,Shipped,Open,Short,Currency');
        strict_1.default.equal(csv.length - 1, byState('draft'));
        strict_1.default.ok(csv.slice(1).every((row) => row.includes(',Draft,')));
        strict_1.default.ok(csv
            .slice(1)
            .some((row) => stored.some((value) => value.customer && row.includes(value.customer))));
        // The agent path: the published presets are ordinary query arguments,
        // answered by the same gateway with the same counts as the screen.
        const counted = await fixture.app.runtime.entry.run({ headers: {} }, async (view) => {
            const agent = view.projections.agent.payload;
            const preset = agent.listPresets.find((value) => value.surfaceId === `${ns}:surface.sales_order_list`);
            const draftPreset = preset.views.find((value) => value.viewId === salesView('draft'));
            const result = await fixture.app.runtime.queryGateway.invoke(view, {
                arguments: {
                    includeArchived: false,
                    list: {
                        cursor: null,
                        fieldFilters: draftPreset.fieldFilters,
                        matchMode: 'substring',
                        pageSize: 1,
                        relationLabels: [],
                        schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                    },
                    [scopeParameter('sales_order')]: fixture.scope,
                },
                queryId: preset.queryId,
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            });
            return result.listCoverage?.totalCount;
        });
        strict_1.default.equal(counted, byState('draft'));
        // Current authority: without party read, no customer name is disclosed.
        await fixture.measure('deny', undefined, undefined, 'party_read');
        const denied = await page(listUrl(fixture, 'sales_order'));
        strict_1.default.ok(!stored.some((row) => row.customer && denied.html.includes(row.customer)));
        await fixture.measure('allow', undefined, undefined, 'party_read');
        const allowed = await page(listUrl(fixture, 'sales_order'));
        strict_1.default.equal(allowed.total, ORDERS);
        // A genuinely different List reuses the same runtime: posted stock names
        // its item and location through their own lists and exports them.
        const stock = await page(listUrl(fixture, 'posted_stock_balance'));
        strict_1.default.equal(stock.status, 200);
        const sku = stock.cells('sku', 'posted_stock_balance_list');
        strict_1.default.ok(sku.length > 0 &&
            sku.every((value) => !/^[0-9a-f-]{36}$/u.test(value)));
        strict_1.default.ok(stock
            .cells('location', 'posted_stock_balance_list')
            .every((value) => !/^[0-9a-f-]{36}$/u.test(value)));
        const stockCsv = await (await fetch(`${listUrl(fixture, 'posted_stock_balance')}&export=csv`)).text();
        strict_1.default.ok(stockCsv.includes(sku[0]));
    }, 'distributor', 0, ORDERS);
});
(0, node_test_1.default)('a metadata-only List variation changes views, order, page size and export limit with no runtime change', { timeout: 300_000 }, async () => {
    const release = (0, node_path_1.resolve)('apps/web/release');
    const authored = JSON.parse(await (0, promises_1.readFile)((0, node_path_1.resolve)(release, 'app.authored.json'), 'utf8'));
    authored.package.version = '1.0.1';
    const sales = authored.surfaces.find((surface) => surface.surfaceId === `${ns}:surface.sales_order_list`);
    const list = sales.list;
    list.pageSize = 10;
    list.views = list.views
        .filter((view) => [salesView('released'), salesView('draft')].includes(view.viewId))
        .map((view) => ({
        ...view,
        orderKey: view.viewId === salesView('released') ? 1 : 2,
    }));
    list.defaultSort = [
        {
            columnId: `${ns}:list_column.sales_order_list_counterparty`,
            direction: 'ascending',
        },
    ];
    // WAREHOUSE-MODE: the Warehouse's Pick and ship tile opens the To ship
    // view this variant drops, and the compiler refuses a tile whose view its
    // List no longer declares; the variation stays metadata-only by pointing
    // that tile at a view the List keeps.
    // LOOP-1's Today launcher has a To ship tile too.
    for (const launcher of authored.surfaces.filter((surface) => [
        `${ns}:surface.inventory_warehouse`,
        `${ns}:surface.inventory_today`,
    ].includes(String(surface.surfaceId))))
        for (const tile of launcher.launcher.tiles)
            if (tile.surface === `${ns}:surface.sales_order_list`)
                tile.view = salesView('released');
    authored.queries.find((query) => query.queryId === `${ns}:query.sales_order_list`).exportMaximumResultCount = 5;
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.resolve)((0, node_os_1.tmpdir)(), 'northstar-list-variant-'));
    let compiled;
    try {
        await (0, promises_1.writeFile)((0, node_path_1.resolve)(directory, 'app.authored.json'), JSON.stringify(authored));
        for (const file of [
            'app.compiled',
            'current-policy-bindings.json',
            'unbound-permission-acknowledgement.json',
        ])
            // A copy goes past the reads that the frozen design answers.
            await (0, promises_1.cp)((0, node_path_1.resolve)('test/fixtures/orders-design', file), (0, node_path_1.resolve)(directory, file), { recursive: true });
        await execFileAsync(process.execPath, ['--import', 'tsx', (0, node_path_1.resolve)('apps/web/scripts/compile-app-release.ts')], {
            encoding: 'utf8',
            env: {
                ...process.env,
                NORTH_STAR_APP_AUTHORED_PATH: (0, node_path_1.resolve)(directory, 'app.authored.json'),
                NORTH_STAR_APP_COMPILED_PATH: (0, node_path_1.resolve)(directory, 'app.compiled'),
            },
            maxBuffer: 4 * 1024 * 1024,
            timeout: 120_000,
        });
        compiled = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)(directory, 'app.compiled'));
    }
    finally {
        await (0, promises_1.rm)(directory, { force: true, recursive: true });
    }
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const served = await page(listUrl(fixture, 'sales_order'));
        strict_1.default.equal(served.status, 200);
        // The first declared view is now Released, and only two views exist.
        strict_1.default.equal(served.currentView, salesView('released'));
        strict_1.default.deepEqual(Object.keys(served.counts), [
            salesView('released'),
            salesView('draft'),
        ]);
        // Page size 10 and customer-name order come from the declaration.
        const numbers = served.cells('number');
        strict_1.default.equal(numbers.length, 10);
        const names = served.cells('counterparty');
        strict_1.default.deepEqual(names, [...names].sort());
        // An export larger than the declared limit is refused, never cut short.
        const refused = await fetch(`${listUrl(fixture, 'sales_order')}&export=csv`);
        strict_1.default.equal(refused.status, 422);
        strict_1.default.match(refused.headers.get('content-type') ?? '', /^text\/html/u);
        strict_1.default.match(await refused.text(), /Export limit exceeded/u);
        // The agent projection publishes the variant's own presets and limit.
        const agent = await fixture.app.runtime.entry.run({ headers: {} }, (view) => Promise.resolve(view.projections.agent.payload));
        const payload = agent;
        strict_1.default.deepEqual(payload.listPresets
            .find((preset) => preset.surfaceId === `${ns}:surface.sales_order_list`)
            .views.map((view) => view.viewId)
            .sort(), [salesView('draft'), salesView('released')]);
        strict_1.default.equal(payload.queries.find((query) => query.queryId === `${ns}:query.sales_order_list`)?.exportMaximumResultCount, 5);
    }, 'distributor', 0, 30, compiled);
});
