"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-695 (estimate 300 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: the lines of record types that are there,
 * live and with records, start from the price lists; bought lines from what the
 * supplier asks. Set up by the drafts of Customize. Exact amounts throughout.
 *
 * Orders, repairs and buying are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const line_prices_world_js_1 = require("../helpers/line-prices-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('lines that are there start from a price', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('line-prices', line_prices_fixture_js_1.PRICE_SETUP, async (w) => {
    const p = (0, line_prices_world_js_1.pricesWorld)(w);
    const [plain, special] = [await w.party('Plain'), await w.party('Special')];
    const bolt = await p.item('Bolt', { price_cad: '11.00' });
    const listA = await p.priceList('A', {
        of: bolt,
        prices: [
            ['1', '10'],
            ['10', '9'],
        ],
        customers: [plain, special],
    });
    await p.priceList('B', {
        of: bolt,
        priority: '20',
        prices: [['1', '8.5']],
        customers: [special],
        from: '2026-07-01',
    });
    const before = await p.order(plain, '2026-07-02');
    const old = await p.line(before, bolt, '12', { price: '7', amount: '85' });
    // A lump sum, on a line whose price was left empty.
    const lumpOrder = await w.create(line_prices_fixture_js_1.REPAIRS, { name: 'Lump' }, { customer: plain });
    const lump = await p.line(lumpOrder, bolt, '12', { amount: '85' }, line_prices_fixture_js_1.PARTS);
    for (const rule of line_prices_fixture_js_1.PRICE_RULES)
        await w.ship([rule]);
    await t.test('a saved line keeps its price and its amount', async () => {
        strict_1.default.deepEqual(await p.shown(old), ['7.00', '85.00', null]);
        await p.edit(old, { what: 'Looked at' });
        strict_1.default.deepEqual((await p.shown(old)).slice(0, 2), ['7.00', '85.00']);
    });
    await t.test('a lump sum stays when a remark is edited', async () => {
        await p.edit(lump, { what: 'Looked at' }, line_prices_fixture_js_1.PARTS);
        strict_1.default.deepEqual(await p.shown(lump, line_prices_fixture_js_1.PARTS), [null, '85.00', null]);
        await p.edit(lump, { quantity: '8' }, line_prices_fixture_js_1.PARTS);
        strict_1.default.deepEqual(await p.shown(lump, line_prices_fixture_js_1.PARTS), [
            '10.00',
            '80.00',
            'Price list “A”',
        ]);
    });
    await t.test('goods that come back: -2 at the price of 2', async () => {
        const order = await p.order(special, '2026-07-02');
        strict_1.default.deepEqual((await p.shown(await p.line(order, bolt, '-2'))).slice(0, 2), ['8.50', '-17.00']);
    });
    await t.test('a price with more places is never rounded in silence', async () => {
        const washer = await p.item('Washer');
        await p.priceList('W', {
            of: washer,
            prices: [['1', '0.125']],
            customers: [plain],
        });
        const line = await p.line(await p.order(plain, '2026-07-02'), washer, '1000');
        strict_1.default.deepEqual(await p.shown(line), [
            null,
            null,
            'The price is 0.125, more decimal places than this field keeps, so type it: Price list “W”',
        ]);
        const [found] = [await w.party('Fine')];
        await p.supplierPrice(washer, found, '1', '0.125');
        const buy = await p.order(found, '2026-07-02', 'CAD', line_prices_fixture_js_1.BUYS);
        strict_1.default.equal((await p.shown(await p.line(buy, washer, '1000', {}, line_prices_fixture_js_1.BUY_LINES), line_prices_fixture_js_1.BUY_LINES))[1], null);
    });
    await t.test('the last day counts, then the next list', async () => {
        const pin = await p.item('Pin');
        await p.priceList('Until', {
            of: pin,
            priority: '20',
            prices: [['1', '3']],
            customers: [plain],
            to: '2026-06-30',
        });
        await p.priceList('After', {
            of: pin,
            prices: [['1', '4']],
            customers: [plain],
        });
        const at = async (day) => (await p.shown(await p.line(await p.order(plain, day), pin, '1')))[0];
        strict_1.default.deepEqual([await at('2026-06-30'), await at('2026-07-01')], ['3.00', '4.00']);
    });
    await t.test('a box on a customer’s line gets no price', async () => {
        const order = await p.order(plain, '2026-07-02');
        strict_1.default.deepEqual(await p.shown(await p.line(order, bolt, '1', { unit: 'BOX' })), [null, null, 'Counted in another unit than the item, so no price']);
        strict_1.default.equal((await p.shown(await p.line(order, bolt, '1', { unit: 'ea' })))[0], '10.00');
    });
    await t.test('12 pieces: 108.00, 108.00 and 102.00', async () => {
        const at = async (customer, day) => p.shown(await p.line(await p.order(customer, day), bolt, '12'));
        const list = 'Price list “A”, from 10';
        strict_1.default.deepEqual(await at(plain, '2026-07-02'), ['9.00', '108.00', list]);
        strict_1.default.deepEqual(await at(special, '2026-06-30'), [
            '9.00',
            '108.00',
            list,
        ]);
        strict_1.default.deepEqual(await at(special, '2026-07-02'), [
            '8.50',
            '102.00',
            'Price list “B”, since 2026-07-01',
        ]);
    });
    await t.test('12 to 8 on an open line gives 80.00', async () => {
        const line = await p.line(await p.order(plain, '2026-07-02'), bolt, '12');
        await p.edit(line, { quantity: '8' });
        strict_1.default.deepEqual(await p.shown(line), [
            '10.00',
            '80.00',
            'Price list “A”',
        ]);
        // A form sends the price it showed along: nobody typed it.
        await p.edit(line, { quantity: '20', price: '10' });
        strict_1.default.deepEqual((await p.shown(line)).slice(0, 2), ['9.00', '180.00']);
    });
    await t.test('a typed 9.75 stays until it is emptied', async () => {
        const order = await p.order(plain, '2026-07-02');
        const line = await p.line(order, bolt, '12', { price: '9.75' });
        strict_1.default.deepEqual(await p.shown(line), [
            '9.75',
            '117.00',
            'Typed over: Price list “A”, from 10',
        ]);
        await p.edit(line, { quantity: '8' });
        strict_1.default.deepEqual(await p.shown(line), [
            '9.75',
            '78.00',
            'Typed over: Price list “A”',
        ]);
        await p.edit(line, { price: null });
        strict_1.default.deepEqual((await p.shown(line)).slice(0, 2), ['10.00', '80.00']);
    });
    await t.test('a later price changes no saved line', async () => {
        const line = await p.line(await p.order(plain, '2026-07-02'), bolt, '2');
        await w.edit('price_list_entry', listA.entries[0], { unit_price: '12' });
        await p.edit(line, { what: 'Looked at' });
        strict_1.default.equal((await p.shown(line))[0], '10.00');
        const next = await p.line(await p.order(plain, '2026-07-02'), bolt, '2');
        strict_1.default.equal((await p.shown(next))[0], '12.00');
        await w.edit('price_list_entry', listA.entries[0], { unit_price: '10' });
    });
    await t.test('no list: the item’s own price; another currency: none', async () => {
        const nobody = await w.party('Nobody');
        strict_1.default.deepEqual(await p.shown(await p.line(await p.order(nobody, '2026-07-02'), bolt, '2')), ['11.00', '22.00', 'The item’s own price in CAD']);
        const usd = await p.order(plain, '2026-07-02', 'USD');
        strict_1.default.deepEqual(await p.shown(await p.line(usd, bolt, '12')), [
            null,
            null,
            'No price in USD',
        ]);
        const undated = await p.order(plain, undefined);
        strict_1.default.deepEqual(await p.shown(await p.line(undated, bolt, '12')), [
            null,
            null,
            'No day yet, so no price',
        ]);
    });
    await t.test('a repair shop: today, in its one currency', async () => {
        const job = await w.create(line_prices_fixture_js_1.REPAIRS, { name: 'Pump' }, { customer: plain });
        strict_1.default.deepEqual(await p.shown(await p.line(job, bolt, '10', {}, line_prices_fixture_js_1.PARTS), line_prices_fixture_js_1.PARTS), ['9.00', '90.00', 'Price list “A”, from 10']);
    });
    await t.test('supplier X 264.00, supplier Y 120.00', async () => {
        const [x, y] = [await w.party('X'), await w.party('Y')];
        await p.supplierPrice(bolt, x, '1', '2.5');
        await p.supplierPrice(bolt, x, '100', '2.2', {
            supplier_item_number: 'X-77',
            days_to_deliver: '5',
        });
        await p.supplierPrice(bolt, y, '1', '2.4');
        const buy = async (from, count, currency = 'CAD') => p.shown(await p.line(await p.order(from, '2026-07-02', currency, line_prices_fixture_js_1.BUYS), bolt, count, {}, line_prices_fixture_js_1.BUY_LINES), line_prices_fixture_js_1.BUY_LINES);
        strict_1.default.deepEqual(await buy(x, '120'), [
            '2.20',
            '264.00',
            'Price of this supplier, from 100, their number X-77, 5 days to deliver',
        ]);
        strict_1.default.deepEqual(await buy(y, '50'), [
            '2.40',
            '120.00',
            'Price of this supplier',
        ]);
        strict_1.default.deepEqual(await buy(x, '99'), [
            '2.50',
            '247.50',
            'Price of this supplier',
        ]);
        strict_1.default.deepEqual(await buy(x, '120', 'USD'), [
            null,
            null,
            'No price of this supplier in USD',
        ]);
    });
    await t.test('two equal prices are refused in words, no amount told', async () => {
        const z = await w.party('Z');
        await p.supplierPrice(bolt, z, '1', '5.11');
        await p.supplierPrice(bolt, z, '1', '6.22');
        const order = await p.order(z, '2026-07-02', 'CAD', line_prices_fixture_js_1.BUYS);
        const said = await w.tried(`${line_prices_fixture_js_1.BUY_LINES}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.BUY_LINES}_line_number`)]: '900',
                [(0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.BUY_LINES}_quantity`)]: '2',
            },
            relations: {
                [(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.BUY_LINES}_parent`)]: order,
                [(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.BUY_LINES}_item`)]: bolt,
            },
        });
        strict_1.default.match(JSON.stringify(said), /equally close/u);
        strict_1.default.doesNotMatch(JSON.stringify(said), /5\.11|6\.22/u);
    });
    await t.test('a check refuses the new price: the old one stays and says so', async () => {
        const [price, highest] = ['price', 'highest_price'].map((name) => ({
            schemaVersion: 'v6',
            kind: 'field',
            fieldId: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.PARTS}_${name}`),
            select: 'value',
        }));
        await w.ship([
            {
                name: 'The highest price of a part',
                draft: () => ({
                    kind: 'addField',
                    entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.PARTS),
                    field: { ...(0, line_prices_fixture_js_1.cad)('Highest price'), required: false },
                }),
            },
            {
                name: 'No part above it',
                draft: () => ({
                    kind: 'addValidation',
                    rule: {
                        kind: 'validationRule',
                        schemaVersion: 'v6',
                        ruleId: 'northstar.app:rule.custom_highest_price',
                        targetId: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.PARTS),
                        boundOperationIds: ['create', 'update'].map((one) => `northstar.app:operation.${line_prices_fixture_js_1.PARTS}_${one}`),
                        trigger: {
                            kind: 'afterDefaultsOrChangedFields',
                            schemaVersion: 'v6',
                        },
                        absence: {
                            kind: 'validationThreeValued',
                            schemaVersion: 'v6',
                        },
                        effect: 'refuse',
                        existingRecords: 'grandfather',
                        message: 'The price is above the highest price.',
                        fieldAnchors: [price.fieldId],
                        predicate: {
                            kind: 'comparison',
                            schemaVersion: 'v6',
                            operator: 'lessThanOrEqual',
                            left: price,
                            right: highest,
                        },
                    },
                }),
            },
        ]);
        const job = await w.create(line_prices_fixture_js_1.REPAIRS, { name: 'Pump' }, { customer: plain });
        const part = await p.line(job, bolt, '12', { highest_price: '9.5' }, line_prices_fixture_js_1.PARTS);
        // 8 at 10.00 is above the highest price; 8 at 9.00 are 72.00.
        await p.edit(part, { quantity: '8' }, line_prices_fixture_js_1.PARTS);
        const [now, amount, note] = await p.shown(part, line_prices_fixture_js_1.PARTS);
        strict_1.default.deepEqual([now, amount], ['9.00', '72.00']);
        strict_1.default.match(String(note), /Since then: Price list “A”, which makes 10\.00, 1\.00 more than here/u);
    });
    await t.test('the page of an order with 100 lines', async () => {
        const order = await p.order(plain, '2026-07-02');
        for (let at = 0; at < 100; at += 1)
            await p.line(order, bolt, '2');
        const started = performance.now();
        const page = await w.page(line_prices_fixture_js_1.ORDERS, order);
        const took = performance.now() - started;
        strict_1.default.match(page, /20\.00/u);
        strict_1.default.ok(took < 10_000, `the page took ${took.toFixed(0)} ms`);
        console.log(`# the page of an order with 100 lines: ${took.toFixed(0)} ms`);
    });
}));
