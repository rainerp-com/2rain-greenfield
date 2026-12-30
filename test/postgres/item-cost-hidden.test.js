"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-252 (estimate 85 s)
/**
 * COST-HIDDEN-1: an item's standard cost, and what is worked out from it, is
 * shown to a person who holds every read "Inventory value" is worked out
 * from, in one same company, and to nobody else. Real grants, an ordinary
 * staff login (the demo buyer with a smaller role, never the owner) and real
 * pages.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const field = (local) => `${ns}:field.${local}`;
const COST = '7.31';
/** Price 12.5 less the cost. */
const MARGIN = '5.19';
const FIGURES = /7\.31|5\.19/u;
const COSTS = ['cad', 'usd', 'eur'].map((code) => field(`item_standard_cost_${code}`));
const READS = [
    'item_read',
    'inventory_movement_read',
    'goods_receipt_read',
    'goods_receipt_line_read',
    'vendor_bill_read',
    'vendor_bill_line_read',
    'purchase_order_read',
    'purchase_order_line_read',
];
(0, node_test_1.default)('an item’s standard cost is shown only to a person who may read what items cost', async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { app, pool, scope } = fixture;
        const headers = { cookie: 'northstar-demo-actor=buyer' };
        const other = await fixture.create('legal_entity', {
            code: 'OTHER',
            name: 'Other company',
            status: `${ns}:option.legal_entity_status_active`,
            is_default: false,
        }, {}, false);
        const invoke = (queryId, args, context = {}) => app.runtime.entry.run({ headers }, (view) => app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${ns}:query.${queryId}`,
            arguments: args,
        }, context));
        const list = (queryId, more = {}, company = {}) => invoke(queryId, {
            ...company,
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 50,
                relationLabels: [],
                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
                ...more,
            },
        });
        const inCompany = (queryId) => list(queryId, {}, {
            [`${ns}:parameter.${queryId}_legal_entity_scope`]: scope,
        });
        const item = async (context = {}) => (await invoke('item_get', { recordId: item_cost_people_js_1.ITEM }, context)).records[0];
        const page = async (parameters) => {
            const response = await fetch(`${app.baseUrl}/?${new URLSearchParams(parameters)}`, { headers });
            return { html: await response.text(), status: response.status };
        };
        const items = (more = {}) => page({ surface: `${ns}:surface.item_list`, ...more });
        const detail = () => page({
            surface: `${ns}:surface.item_detail`,
            record: item_cost_people_js_1.ITEM,
            [`${ns}:parameter.posted_stock_balance_list_legal_entity_scope`]: scope,
        });
        const update = async (patch, key = (0, node_crypto_1.randomUUID)(), revision) => fixture.invoke('item_update', {
            recordId: item_cost_people_js_1.ITEM,
            expectedRevision: revision ?? (await item()).revision,
            patch,
        }, key);
        const byCost = {
            sort: [{ fieldId: item_cost_people_js_1.costField, direction: 'ascending' }],
        };
        /** Reads an item every way there is, and says who sees the figure. */
        const everyWay = async () => [
            await item(),
            ...(await Promise.all([
                list('item_list'),
                inCompany('item_stock_list'),
                inCompany('item_buying_list'),
                invoke('item_search', { text: 'OFF-100', matchMode: 'substring' }),
                invoke('item_resolve', { text: 'OFF-100' }),
            ]).then((answers) => answers.flatMap(({ records }) => {
                const row = records.find(({ recordId }) => recordId === item_cost_people_js_1.ITEM);
                return row ? [row] : [];
            }))),
        ];
        const put = await update({ [item_cost_people_js_1.costField]: COST });
        strict_1.default.equal(Number(put.readBack.values[item_cost_people_js_1.costField]), Number(COST));
        const principalId = await app.runtime.entry.run({ headers }, (view) => view.principalId);
        const give = await (0, item_cost_people_js_1.rolesOf)(pool, app.runtime.identity, principalId);
        await t.test('who holds the reads keeps every figure', async () => {
            await give({ company: null });
            const seen = await everyWay();
            strict_1.default.ok(seen.length >= 5, 'the item is not on the lists');
            for (const record of seen) {
                strict_1.default.equal(Number(record.values[item_cost_people_js_1.costField]), Number(COST));
                strict_1.default.ok(!('withheldFieldIds' in record));
            }
            strict_1.default.equal(Number((await item()).values[item_cost_people_js_1.marginField]), 5.19);
            strict_1.default.ok((await list('item_list', byCost)).records.length > 1);
            const shown = await items();
            strict_1.default.match(shown.html, /7\.31/u);
            strict_1.default.match(shown.html, /5\.19/u);
            strict_1.default.doesNotMatch(shown.html, /data-withheld-fields/u);
            strict_1.default.match((await detail()).html, /7\.31/u);
        });
        for (const missing of READS.slice(1))
            await t.test(`without ${missing} no read holds it`, async () => {
                await give({ company: null, without: [missing] });
                const record = await item();
                for (const fieldId of [...COSTS, item_cost_people_js_1.marginField]) {
                    strict_1.default.ok(!(fieldId in record.values), fieldId);
                    strict_1.default.ok(record.withheldFieldIds?.includes(fieldId), fieldId);
                }
                strict_1.default.equal(record.values[field('item_sku')], 'OFF-100');
            });
        await give({ company: null, without: ['vendor_bill_read'] });
        await t.test('every list, search and pick leaves it out', async () => {
            for (const record of await everyWay()) {
                strict_1.default.ok(!(item_cost_people_js_1.costField in record.values));
                strict_1.default.ok(record.withheldFieldIds?.includes(item_cost_people_js_1.costField));
                strict_1.default.doesNotMatch(JSON.stringify(record), FIGURES);
            }
        });
        await t.test('no sort, filter, search or label tells it', async () => {
            const refused = (error) => error instanceof index_js_1.SharedListContractError &&
                error.code === 'LIST_FIELD_NOT_AUTHORIZED';
            await strict_1.default.rejects(list('item_list', byCost), refused, 'sorted');
            await strict_1.default.rejects(list('item_list', {
                fieldFilters: [{ fieldId: item_cost_people_js_1.costField, value: COST }],
            }), { code: 'MODULE_LIST_FIELD_INVALID' }, 'filtered');
            await strict_1.default.rejects(list('item_alias_list', {
                relationLabels: [
                    {
                        relationId: `${ns}:relation.item_alias_item`,
                        queryId: `${ns}:query.item_list`,
                        fieldId: item_cost_people_js_1.costField,
                    },
                ],
            }), refused, 'named by a link');
            const found = await list('item_list', { search: COST });
            strict_1.default.equal(found.records.length, 0, 'searched');
        });
        await t.test('the pages leave it out and say so once', async () => {
            for (const { html, status } of [await items(), await detail()]) {
                strict_1.default.equal(status, 200);
                strict_1.default.doesNotMatch(html, FIGURES);
                strict_1.default.match(html, /OFF-100/u);
                strict_1.default.equal(html.split('data-withheld-fields').length, 2);
                strict_1.default.equal(html.match(/not shown to you/gu)?.length, 1);
                strict_1.default.match(html, /Standard cost \(CAD\)[^<]*: not shown to you\./u);
            }
            const csv = await items({ export: 'csv' });
            strict_1.default.doesNotMatch(csv.html, FIGURES);
        });
        await t.test('a write returns no figure, nor does its retry', async () => {
            const key = (0, node_crypto_1.randomUUID)();
            const { revision } = await item();
            for (const attempt of ['first', 'retry']) {
                const { readBack } = await update({ [field('item_description')]: 'Ruled pages' }, key, revision);
                strict_1.default.ok(readBack, attempt);
                strict_1.default.ok(!(item_cost_people_js_1.costField in readBack.values), attempt);
                strict_1.default.ok(readBack.withheldFieldIds?.includes(item_cost_people_js_1.costField), attempt);
                strict_1.default.doesNotMatch(JSON.stringify(readBack), FIGURES);
            }
        });
        await t.test('saving the form never clears it', async () => {
            const address = `${app.baseUrl}/?${new URLSearchParams({
                surface: `${ns}:surface.item_form`,
                record: item_cost_people_js_1.ITEM,
            })}`;
            const html = await (await fetch(address, { headers })).text();
            strict_1.default.doesNotMatch(html, FIGURES);
            strict_1.default.doesNotMatch(html, /name="value:[^"]*item_standard_cost/u);
            strict_1.default.match(html, /data-withheld-fields/u);
            const form = new URLSearchParams();
            const main = html.slice(html.indexOf('data-surface-id'));
            for (const [tag] of main.matchAll(/<input\b[^>]*>/gu)) {
                const read = (name) => new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
                const name = read('name');
                if (name && read('type') !== 'checkbox')
                    form.set(name, read('value') ?? '');
            }
            for (const [, name, body] of main.matchAll(/<select\b[^>]* name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/gu))
                form.set(name, /<option value="([^"]*)" selected/u.exec(body)?.[1] ?? '');
            for (const [, name, body] of main.matchAll(/<textarea\b[^>]* name="([^"]*)"[^>]*>([\s\S]*?)<\/textarea>/gu))
                form.set(name, body);
            form.set(`value:${field('item_name')}`, 'Field notebook, ruled');
            const saved = await fetch(address, {
                method: 'POST',
                headers: { ...headers, origin: app.baseUrl },
                body: form,
            });
            const answer = await saved.text();
            strict_1.default.ok(saved.status < 400, answer.slice(0, 2000));
            strict_1.default.doesNotMatch(answer, FIGURES);
            const now = await item();
            strict_1.default.equal(now.values[field('item_name')], 'Field notebook, ruled', 'the form was not saved');
        });
        await t.test('it starts a purchase line’s price only for who may write the line', async () => {
            const context = {
                itemCostStartsPriceOf: `${ns}:operation.purchase_order_line_create`,
            };
            strict_1.default.equal(Number((await item(context)).values[item_cost_people_js_1.costField]), Number(COST));
            await give({
                company: null,
                without: ['vendor_bill_read', 'purchase_order_line_create'],
            });
            strict_1.default.ok(!(item_cost_people_js_1.costField in (await item(context)).values));
            await give({ company: null, without: ['vendor_bill_read'] });
            strict_1.default.ok(!(item_cost_people_js_1.costField in
                (await item({
                    itemCostStartsPriceOf: `${ns}:operation.no_such_operation`,
                })).values));
        });
        await t.test('the reads count only together, in one company', async () => {
            const bills = ['vendor_bill_read', 'vendor_bill_line_read'];
            // All of them in one company: there "Inventory value" is shown.
            await give({ company: null, without: bills }, { company: scope, only: READS });
            strict_1.default.equal(Number((await item()).values[item_cost_people_js_1.costField]), Number(COST));
            // Half in one company and half in another: shown nowhere.
            await give({ company: null, without: [...bills, 'goods_receipt_read'] }, { company: scope, only: bills }, { company: other.recordId, only: ['goods_receipt_read'] });
            strict_1.default.ok(!(item_cost_people_js_1.costField in (await item()).values));
            // A role of one company alone, as an owner gives it.
            const lists = ['item_stock_list', 'item_buying_list'];
            await give({ company: scope });
            for (const id of lists)
                for (const record of (await inCompany(id)).records)
                    strict_1.default.ok(item_cost_people_js_1.costField in record.values, id);
            await give({ company: scope, without: bills });
            for (const id of lists) {
                const { records } = await inCompany(id);
                strict_1.default.ok(id !== 'item_stock_list' || records.length > 0);
                for (const record of records)
                    strict_1.default.ok(!(item_cost_people_js_1.costField in record.values), id);
            }
        });
        // The owner of the figure still has it: nothing above changed it.
        await give({ company: null });
        strict_1.default.equal(Number((await item()).values[item_cost_people_js_1.costField]), Number(COST));
        strict_1.default.equal(Number((await item()).values[item_cost_people_js_1.marginField]), Number(MARGIN));
    }, 'demo', 0, 0, (0, item_cost_people_js_1.applicationShowingCosts)());
});
