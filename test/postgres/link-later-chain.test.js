"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-679 (estimate 220 s)
/**
 * LINK-SET-LATER S3, C1 and C4: a repair whose parts are priced for "Prices
 * as", the chain of its customer. Another customer brings another chain, and
 * with it other prices; and another chain by itself is asked against the
 * customer's limit as any other write that makes the repair count for more.
 * 12 pieces at 8.50 are 102.00, at 9.00 108.00, at 8.00 96.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const link_later_shop_js_1 = require("../helpers/link-later-shop.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
(0, node_test_1.default)('prices by a link that follows the customer', async (t) => {
    const s = await (0, link_later_shop_js_1.openLinkLaterShop)('link-later-chain', link_later_shop_js_1.CHAIN_STEPS);
    const { prices: p, pages } = s;
    const [low, middle, high] = [
        await s.party('Chain at 8.00'),
        await s.party('Chain at 8.50'),
        await s.party('Chain at 9.00'),
    ];
    const cad = `${agent_world_js_1.NS}:option.party_default_currency_cad`;
    const customer = async (name, limit, as) => s.party(name, { credit_limit: limit, default_currency: cad }, {
        custom_party_chain: await s.create(link_later_shop_js_1.CHAINS, { name }, { prices_of: as }),
    });
    const maple = await customer('Maple Farm', '105', middle);
    const oak = await customer('Oak Hill', '1000', high);
    const belt = await p.item('Belt', { price_cad: '11' });
    for (const [name, price, of] of [
        ['L', '8', low],
        ['M', '8.5', middle],
        ['H', '9', high],
    ])
        await p.priceList(name, {
            of: belt,
            prices: [['1', price]],
            customers: [of],
        });
    const repair = async (of) => {
        const id = await s.create(link_later_shop_js_1.REPAIRS, { name: 'Baler' }, { customer: of });
        return {
            id,
            part: await p.line(id, belt, '12', {}, link_later_shop_js_1.PARTS),
            typed: await p.line(id, belt, '2', { price: '9.75' }, link_later_shop_js_1.PARTS),
        };
    };
    const amounts = async (one) => [
        (await p.shown(one.part, link_later_shop_js_1.PARTS))[1],
        (await p.shown(one.typed, link_later_shop_js_1.PARTS))[1],
    ];
    const chainOf = (id) => s.names(link_later_shop_js_1.REPAIRS, id, 'prices_as');
    await t.test('C4: the chain follows, and the parts with it', async () => {
        const one = await repair(maple);
        strict_1.default.equal(await chainOf(one.id), middle);
        strict_1.default.deepEqual(await amounts(one), ['102.00', '19.50']);
        const at = pages.ask(link_later_shop_js_1.REPAIRS, 'customer', one.id, oak);
        const seen = await pages.look(at);
        const told = (0, link_later_world_js_1.effects)(seen);
        strict_1.default.deepEqual(told['Prices as'], [
            'Chain at 8.50 (K-2)',
            'Chain at 9.00 (K-3)',
        ]);
        strict_1.default.match(JSON.stringify(told), /102.*108/u, 'the review does not tell the new amount');
        strict_1.default.ok(seen.kind === 'preview');
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'changed');
        strict_1.default.equal(await chainOf(one.id), high);
        strict_1.default.deepEqual(await amounts(one), ['108.00', '19.50'], 'the parts stayed at the prices of the old chain');
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(link_later_shop_js_1.REPAIRS, 'customer', one.id, maple))), 'changed');
        strict_1.default.deepEqual(await amounts(one), ['102.00', '19.50']);
    });
    await t.test('two equal prices refuse; the old one never stays', async () => {
        const [first, other, twice] = [
            await s.party('Supplier at 5.00'),
            await s.party('Supplier at 5.50'),
            await s.party('Supplier with two offers'),
        ];
        for (const [of, price] of [
            [first, '5'],
            [other, '5.5'],
            [twice, '5.11'],
            [twice, '6.22'],
        ])
            await p.supplierPrice(belt, of, '1', price);
        const bought = await p.order(first, '2026-07-02', 'CAD', link_later_shop_js_1.BUYS);
        const line = await p.line(bought, belt, '12', {}, link_later_shop_js_1.BUY_LINES);
        const comes = async () => (await p.shown(line, link_later_shop_js_1.BUY_LINES))[1];
        strict_1.default.equal(await comes(), '60.00');
        const said = await pages.look(pages.ask(link_later_shop_js_1.BUYS, 'supplier', bought, twice));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(said), 'said', JSON.stringify(said));
        strict_1.default.doesNotMatch((0, link_later_world_js_1.readIn)(said), /5\.11|6\.22/u);
        strict_1.default.equal(await comes(), '60.00');
        strict_1.default.equal(await s.names(link_later_shop_js_1.BUYS, bought, 'supplier'), first);
        // An order has no starting rule of its own: its lines are priced again.
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(link_later_shop_js_1.BUYS, 'supplier', bought, other))), 'changed');
        strict_1.default.equal(await comes(), '66.00');
    });
    await t.test('C1: another chain is asked against the limit', async () => {
        const id = await s.create(link_later_shop_js_1.REPAIRS, { name: 'Pump' }, { customer: maple });
        const part = await p.line(id, belt, '12', {}, link_later_shop_js_1.PARTS);
        const opened = await s.press(`${link_later_shop_js_1.REPAIRS}_action_open`, {
            recordId: id,
            expectedRevision: (await s.read(link_later_shop_js_1.REPAIRS, id)).revision,
        });
        strict_1.default.equal(opened.outcome, 'succeeded', JSON.stringify(opened));
        const past = await pages.look(pages.ask(link_later_shop_js_1.REPAIRS, 'prices_as', id, high));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(past), 'said', '108.00 went past a limit of 105.00');
        strict_1.default.match(past.sentence, /limit/u);
        strict_1.default.equal((await p.shown(part, link_later_shop_js_1.PARTS))[1], '102.00');
        // Less than before asks nobody.
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(link_later_shop_js_1.REPAIRS, 'prices_as', id, low))), 'changed');
        strict_1.default.equal((await p.shown(part, link_later_shop_js_1.PARTS))[1], '96.00');
    });
});
