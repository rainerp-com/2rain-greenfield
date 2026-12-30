"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.besideOf = besideOf;
exports.differences = differences;
exports.orderDifferences = orderDifferences;
exports.accountsInCompany = accountsInCompany;
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/platform-runtime/src/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const line_account_js_1 = require("../../packages/canonical-model/src/line-account.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const line_account_read_js_1 = require("../../packages/postgres-provider/src/line-account-read.js");
const line_stock_guard_js_1 = require("../../packages/postgres-provider/src/line-stock-guard.js");
const line_stock_hold_js_1 = require("../../packages/postgres-provider/src/line-stock-hold.js");
const stock_numbers_read_js_1 = require("../../packages/postgres-provider/src/stock-numbers-read.js");
const request_context_js_2 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
async function besideOf(view, reader, positions, company, record) {
    const catalog = view.projections.operation.payload;
    const bound = (0, line_stock_guard_js_1.frozenLineStockBindings)(catalog).filter(({ binding }) => binding.host.entity === record.entityId);
    if (bound.length !== 1)
        throw new Error('expected one stock line table');
    const [page] = await positions(view, company, record);
    if (page?.status !== 'ready')
        throw new Error('the page shows no figures');
    const target = await (0, charge_so_far_js_1.storageOf)(reader, view);
    const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
    const accounts = await (0, request_context_js_2.withTrustedRequestRead)(reader, context, (client) => (0, line_account_read_js_1.readLineAccounts)(client, { view, target, catalog, ...bound[0], scope: context, company }, record.recordId, true));
    return { page: page.lines, accounts };
}
const less = (a, b) => a === null || b === null
    ? null
    : (0, line_stock_js_1.unitsDecimal)((0, line_stock_js_1.decimalUnits)(a) - (0, line_stock_js_1.decimalUnits)(b));
/** "figure: page 7, account 0", for every line and figure both have. */
function differences({ page, accounts }) {
    return page.flatMap((old) => {
        const now = accounts.find((a) => a.lineId === old.lineId);
        if (!now)
            return [`line ${String(old.lineNumber)}: no account`];
        const pairs = [
            ['ordered', old.ordered, now.asked.quantity],
            ['taken', old.taken, now.taken.quantity],
            ['putBack', old.putBack, now.putBack.quantity],
            ['out', less(old.taken, old.putBack), now.out.quantity],
            ['notAgain', old.notAgain ?? '0', now.closed.quantity],
            ['owed', old.owed, now.toTake.quantity],
            // The page has taken off what credits took back already.
            ...(old.billed === undefined
                ? []
                : [
                    [
                        'billed',
                        old.billed,
                        less(now.billed.quantity, now.credited.quantity),
                    ],
                    ['toBill', old.toBill ?? null, now.toBill.quantity],
                    ['kept', old.credit?.stillOut ?? '0', now.kept.quantity ?? '0'],
                ]),
        ];
        return pairs.flatMap(([name, was, is]) => was === is ? [] : [`${name}: page ${String(was)}, account ${String(is)}`]);
    });
}
/** "Ordered for this record" beside the account: what each line still needs,
 * what is held for it and what is still to order. No bookings are asked. */
async function orderDifferences(view, reader, company, record, supply) {
    const catalog = view.projections.operation.payload;
    const bound = (0, line_stock_guard_js_1.frozenLineStockBindings)(catalog).find(({ binding }) => binding.host.entity === record.entityId);
    const target = await (0, charge_so_far_js_1.storageOf)(reader, view);
    const scope = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
    const { stock, free } = await (0, stock_numbers_read_js_1.moduleRead)(reader, view, async (client) => {
        const stock = await (0, line_account_read_js_1.readAccountStock)(client, { view, target, catalog, ...bound, scope, company }, { hostIds: [record.recordId] }, true);
        const free = await (0, line_stock_hold_js_1.freeOnShelves)(client, target, scope, company, stock.lines.flatMap(({ item, location }) => item && location ? [{ item, location }] : []));
        return { stock, free };
    });
    const shelf = new Map(stock.lines.map((l) => [
        l.id,
        l.item && l.location
            ? (0, line_stock_hold_js_1.lineStockHoldIdentityKey)(l.item, l.location)
            : null,
    ]));
    // Lines share a shelf in the order the page shows them.
    const all = (0, line_account_js_1.lineAccounts)(stock.facts);
    const accounts = supply.lines.map((line) => all.find((a) => a.lineId === line.lineId));
    const toOrder = (0, line_account_js_1.accountsToOrder)(accounts, new Map(supply.lines.map((line) => [
        line.lineId,
        {
            fromStock: line.fromStock,
            toCome: line.owed,
            orders: line.orders,
            shelf: shelf.get(line.lineId) ?? null,
        },
    ])), free);
    return supply.lines.flatMap((line, k) => {
        const { toTake, booked } = accounts[k];
        const need = toTake.quantity?.startsWith('-') ? '0' : toTake.quantity;
        return [
            ['owed', line.owed, line.fromStock ? need : line.owed],
            ['held', line.held, booked.quantity],
            ['toOrder', line.toOrder, toOrder[k].quantity],
        ].flatMap(([name, was, is]) => was === is ? [] : [`${name}: page ${String(was)}, account ${String(is)}`]);
    });
}
/** The account of a record's lines in a company that people run on the staff
 * pages: read from its database as the application's own login. */
async function accountsInCompany(f, entityId, recordId) {
    const pool = f.review.runtime;
    const service = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        tenantId: f.realm.tenantId,
        environmentId: f.realm.environmentId,
        principalId: index_js_2.SYSTEM_EXECUTION_PRINCIPAL.principalId,
    })).enter({});
    const pointer = await (0, serving_gateways_js_1.readVerifiedServing)(pool, service);
    const serving = await (0, serving_gateways_js_1.loadServingRelease)(pool, service, pointer.releaseId);
    const payload = (family) => serving.projection(family).payload;
    const catalog = payload(index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    const bound = (0, line_stock_guard_js_1.frozenLineStockBindings)(catalog).find(({ binding }) => binding.host.entity === entityId);
    // Every family of the serving release a request's view has.
    const of = (family) => serving.projection(family);
    const view = {
        projections: {
            agent: of(index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery),
            catalog: of(index_js_1.PROJECTION_FAMILY_IDS.semanticModel),
            operation: of(index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
            query: of(index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
            surface: of(index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest),
        },
    };
    return (0, request_context_js_2.withTrustedRequestRead)(pool, service, (client) => (0, line_account_read_js_1.readLineAccounts)(client, {
        view,
        target: payload(index_js_1.PROJECTION_FAMILY_IDS.storageTarget),
        catalog,
        ...bound,
        scope: service,
        company: f.company,
    }, recordId, true));
}
