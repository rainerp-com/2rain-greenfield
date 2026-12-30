"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-580 (estimate 78 s)
/**
 * TOTALS-SHOWN-1 with COST-HIDDEN-1: a figure an owner works out from what an
 * item costs, on the Items page and list, read by the demo buyer with every
 * read and then without the right to costs. Both places say in the same words
 * that it is not shown to them.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const add = (value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: `${ns}:entity.item`,
    value: { ...value, showOn: ['page', 'list'] },
});
function release() {
    const result = (0, index_js_1.applyCustomizationPatches)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [
        add({
            kind: 'total',
            label: 'Other names',
            relationId: `${ns}:relation.item_alias_item`,
            operator: 'count',
        }),
        add({
            kind: 'derivedTotal',
            label: 'Names and cost',
            scale: 2,
            expression: {
                kind: 'arithmetic',
                operator: 'add',
                left: { kind: 'value', label: 'Other names' },
                right: { kind: 'field', fieldId: item_cost_people_js_1.costField },
            },
        }),
    ].map((change) => index_js_1.CustomizationPatchSchema.parse(change)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return (0, line_totals_fixture_js_1.rentalApplication)(result.authored, result.permissionBindings);
}
(0, node_test_1.default)('a total over an item’s cost is not shown to a person without the cost right, in the same words on the page and in the list', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async ({ app, invoke, pool, scope }) => {
        const headers = { cookie: 'northstar-demo-actor=buyer' };
        const revision = await app.runtime.entry.run({ headers }, (view) => app.runtime.queryGateway
            .invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${ns}:query.item_get`,
            arguments: { recordId: item_cost_people_js_1.ITEM },
        })
            .then(({ records }) => records[0].revision));
        await invoke('item_update', {
            recordId: item_cost_people_js_1.ITEM,
            expectedRevision: revision,
            patch: { [item_cost_people_js_1.costField]: '7.31' },
        });
        const give = await (0, item_cost_people_js_1.rolesOf)(pool, app.runtime.identity, await app.runtime.entry.run({ headers }, (view) => view.principalId));
        const html = async (parameters) => {
            const response = await fetch(`${app.baseUrl}/?${new URLSearchParams(parameters)}`, { headers });
            const text = await response.text();
            strict_1.default.equal(response.status, 200, text.slice(0, 500));
            return text;
        };
        const pages = async () => ({
            list: await html({ surface: `${ns}:surface.item_list` }),
            page: await html({
                surface: `${ns}:surface.item_detail`,
                record: item_cost_people_js_1.ITEM,
                [`${ns}:parameter.posted_stock_balance_list_legal_entity_scope`]: scope,
            }),
        });
        const names = /<dt>Other names<\/dt><dd>(\d+)<\/dd>/u;
        await give({ company: null });
        const whole = await pages();
        const count = Number(names.exec(whole.page)?.[1]);
        const figure = (count + 7.31).toFixed(2);
        strict_1.default.ok(whole.page.includes(`<dt>Names and cost</dt><dd>${figure}</dd>`));
        strict_1.default.ok(whole.list.includes(figure), 'the figure is not in the list');
        await give({ company: null, without: ['vendor_bill_read'] });
        const less = await pages();
        for (const [where, text] of Object.entries(less))
            strict_1.default.ok(!text.includes(figure) && !text.includes('7.31'), `${where} shows a figure that tells the cost`);
        strict_1.default.match(less.page, /<dt>Names and cost<\/dt><dd>not shown to you<\/dd>/u);
        strict_1.default.match(less.list, /data-list-totals-hidden>Names and cost: not shown to you\.</u);
        strict_1.default.doesNotMatch(less.list, /data-column-label="Names and cost"/u);
        // What tells no cost stays, in both places.
        strict_1.default.equal(Number(names.exec(less.page)?.[1]), count);
        strict_1.default.match(less.list, /data-column-label="Other names"/u);
    }, 'demo', 0, 0, release());
});
