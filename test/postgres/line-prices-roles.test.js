"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-694 (estimate 460 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: a role that may not see what a supplier asks
 * learns it neither from the line, nor from its note, its amount or a refusal;
 * and a design that was live goes back, with the prices and amounts kept.
 *
 * Orders and buying are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const line_prices_world_js_1 = require("../helpers/line-prices-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const shown_prices_world_js_1 = require("../helpers/shown-prices-world.js");
(0, node_test_1.default)('who may not see a supplier’s price learns none; a live design goes back', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('line-prices-roles', line_prices_fixture_js_1.PRICE_SETUP, async (w) => {
    const p = (0, line_prices_world_js_1.pricesWorld)(w);
    const bolt = await p.item('Bolt', { price_cad: '11.00' });
    const customer = await w.party('Plain');
    const order = await p.order(customer, '2026-07-02');
    const old = await p.line(order, bolt, '12', { price: '7', amount: '85' });
    await w.ship([
        {
            name: 'Bought lines, technicians, and what they do not see',
            draft: () => line_prices_fixture_js_1.buyPrice,
        },
    ]);
    await w.ship([
        {
            name: 'Technicians',
            // Who may add a supplier's price has to see it: they may not.
            draft: (authored) => {
                const { kind, role } = (0, role_reads_fixture_js_1.technicianRole)(authored, [
                    (0, role_reads_fixture_js_1.permission)('party_read'),
                    (0, role_reads_fixture_js_1.permission)('item_read'),
                    // They read orders, so they read what customers pay.
                    (0, role_reads_fixture_js_1.permission)('price_list_read'),
                    (0, role_reads_fixture_js_1.permission)('price_list_entry_read'),
                    (0, role_reads_fixture_js_1.permission)('price_list_assignment_read'),
                ]);
                return {
                    kind,
                    role: {
                        ...role,
                        applicationPermissions: role.applicationPermissions.filter((id) => !id.startsWith((0, role_reads_fixture_js_1.permission)(line_prices_fixture_js_1.SUPPLIER_PRICES)) ||
                            id.endsWith('_read')),
                    },
                };
            },
        },
    ]);
    const { read, ship, technician } = await (0, shown_prices_world_js_1.technicianOf)(w);
    await ship('Technicians do not see what suppliers ask', (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.SUPPLIER_PRICES, (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.SUPPLIER_PRICES}_price`)));
    const supplier = await w.party('X');
    const offer = await p.supplierPrice(bolt, supplier, '1', '2.37', {
        supplier_item_number: 'X-77',
    });
    const buy = await p.order(supplier, '2026-07-02', 'CAD', line_prices_fixture_js_1.BUYS);
    const line = await p.line(buy, bolt, '10', {}, line_prices_fixture_js_1.BUY_LINES);
    await t.test('the owner reads 2.37, 23.70 and where from', async () => {
        strict_1.default.deepEqual(await p.shown(line, line_prices_fixture_js_1.BUY_LINES), [
            '2.37',
            '23.70',
            'Price of this supplier, their number X-77',
        ]);
    });
    await t.test('a technician reads none of it', async () => {
        const seen = await read(line_prices_fixture_js_1.BUY_LINES, line);
        for (const name of ['price', 'amount', 'price_comes_from'])
            strict_1.default.ok((seen.withheldFieldIds ?? []).includes((0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.BUY_LINES}_${name}`)), name);
        const listed = await read(line_prices_fixture_js_1.SUPPLIER_PRICES, offer);
        for (const one of [seen, listed])
            strict_1.default.doesNotMatch(JSON.stringify(one.values), /2\.37|23\.7/u);
        strict_1.default.doesNotMatch(JSON.stringify(seen.values), /X-77/u);
    });
    await t.test('nor how many and since when, hidden by themselves', async () => {
        await w.ship([
            {
                name: 'They see the price, not from how many or since when',
                draft: () => (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.SUPPLIER_PRICES, (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.SUPPLIER_PRICES}_from_quantity`), (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.SUPPLIER_PRICES}_valid_from`)),
            },
        ], 'instead');
        await technician();
        await p.supplierPrice(bolt, supplier, '100', '2.11', {
            valid_from: '2026-07-01',
        });
        const many = await p.line(buy, bolt, '120', {}, line_prices_fixture_js_1.BUY_LINES);
        strict_1.default.match(String((await p.shown(many, line_prices_fixture_js_1.BUY_LINES))[2]), /from 100, since 2026-07-01/u);
        const seen = await read(line_prices_fixture_js_1.BUY_LINES, many);
        strict_1.default.doesNotMatch(JSON.stringify(seen.values), /from 100|since 2026-07-01/u);
    });
    await w.ship([
        {
            name: 'Order lines start from the lists; what they come to',
            draft: () => (0, line_prices_fixture_js_1.changeSet)([
                line_prices_fixture_js_1.orderPrice,
                (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', { savedRecords: 'keep' }),
            ]),
        },
    ]);
    const priced = await p.line(order, bolt, '2');
    strict_1.default.deepEqual((await p.shown(priced)).slice(0, 2), ['11.00', '22.00']);
    strict_1.default.deepEqual((await p.shown(old)).slice(0, 2), ['7.00', '85.00']);
    await t.test('the amount is typed again, and what is there stays', async () => {
        await w.ship([], 'instead');
        strict_1.default.deepEqual((await p.shown(priced)).slice(0, 2), [
            '11.00',
            '22.00',
        ]);
        await p.edit(priced, { quantity: '3', amount: '30' });
        strict_1.default.deepEqual((await p.shown(priced)).slice(0, 2), [
            '11.00',
            '30.00',
        ]);
        strict_1.default.deepEqual((await p.shown(old)).slice(0, 2), ['7.00', '85.00']);
    });
    await t.test('without the rule no price is looked up', async () => {
        await p.edit(priced, { quantity: '4' });
        strict_1.default.equal((await p.shown(priced))[0], '11.00');
        const typed = await p.line(order, bolt, '1', {
            price: '8',
            amount: '8',
        });
        strict_1.default.deepEqual((await p.shown(typed)).slice(0, 2), ['8.00', '8.00']);
    });
}));
