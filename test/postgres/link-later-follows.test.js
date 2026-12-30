"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-677 (estimate 260 s)
/**
 * LINK-SET-LATER S3: what goes with another customer. His credit limit is
 * asked once, with his own prices; a salesperson who is only suggested goes
 * with the yes or stays; and nobody learns from the page whether something
 * they may not see changes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const link_later_shop_js_1 = require("../helpers/link-later-shop.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
(0, node_test_1.default)('what goes with another customer', async (t) => {
    const s = await (0, link_later_shop_js_1.openLinkLaterShop)('link-later-follows', link_later_shop_js_1.ROUND_STEPS);
    const { prices: p, pages } = s;
    const [ann, bob] = [
        await s.create(link_later_shop_js_1.PEOPLE, { name: 'Ann' }),
        await s.create(link_later_shop_js_1.PEOPLE, { name: 'Bob' }),
    ];
    const cad = `${agent_world_js_1.NS}:option.party_default_currency_cad`;
    const maple = await s.party('Maple Farm', { credit_limit: '105', default_currency: cad }, { custom_party_salesperson: ann });
    const oak = await s.party('Oak Hill', { credit_limit: '1000', default_currency: cad }, { custom_party_salesperson: bob });
    /** Pays what Maple Farm pays, and has nobody of its own. */
    const elm = await s.party('Elm Yard');
    /** Pays what Oak Hill pays, and may owe 105.00. */
    const pine = await s.party('Pine Lodge', {
        credit_limit: '105',
        default_currency: cad,
    });
    const bolt = await p.item('Bolt', { price_cad: '11' });
    await p.priceList('A', {
        of: bolt,
        prices: [['1', '9']],
        customers: [maple, oak, elm, pine],
    });
    await p.priceList('B', {
        of: bolt,
        priority: '20',
        prices: [['1', '8.5']],
        customers: [maple, elm],
    });
    const order = async (customer, salesperson) => {
        const id = await s.create(link_later_shop_js_1.ORDERS, { name: 'Order', currency: 'CAD', order_date: '2026-07-02' }, { customer, salesperson });
        return { id, line: await p.line(id, bolt, '12') };
    };
    const open = async (id) => {
        const done = await s.press(`${link_later_shop_js_1.ORDERS}_action_open`, {
            recordId: id,
            expectedRevision: (await s.read(link_later_shop_js_1.ORDERS, id)).revision,
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const amount = async (line) => (await p.shown(line))[1];
    await t.test('the limit is asked once, with the new prices', async () => {
        const { id, line } = await order(oak, bob);
        strict_1.default.equal(await amount(line), '108.00');
        await open(id);
        // 108.00 of before would be above 105.00; his own 102.00 is not.
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, maple))), 'changed');
        strict_1.default.equal(await amount(line), '102.00');
        // Nor does an order get past a limit at the prices of the one before:
        // 108.00 is above 105.00, though the 102.00 it comes to now is not.
        const past = await pages.look(pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, pine));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(past), 'said', 'it went at the old prices');
        strict_1.default.equal(await amount(line), '102.00');
        // A second one of 102.00 is above it, and stays where it is.
        const second = await order(oak, bob);
        await open(second.id);
        const said = await pages.look(pages.ask(link_later_shop_js_1.ORDERS, 'customer', second.id, maple));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(said), 'said', JSON.stringify(said));
        strict_1.default.match(said.sentence, /limit/u);
        strict_1.default.equal(await s.names(link_later_shop_js_1.ORDERS, second.id, 'customer'), oak);
    });
    await t.test('a suggested salesperson goes with the yes', async () => {
        const { id, line } = await order(maple, ann);
        const before = await s.documents(id);
        const at = pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak);
        const seen = (await pages.look(at));
        strict_1.default.deepEqual((0, link_later_world_js_1.effects)(seen).Salesperson, ['Ann', 'Bob']);
        strict_1.default.deepEqual(seen.suggested.map(({ from, to, taken }) => [
            from?.label,
            to.label,
            taken,
        ]), [['Ann', 'Bob', true]]);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'changed');
        strict_1.default.equal(await s.names(link_later_shop_js_1.ORDERS, id, 'salesperson'), bob);
        strict_1.default.equal(await amount(line), '108.00');
        // Each by its own operation, in the history of the record.
        strict_1.default.deepEqual(await s.documents(id), [
            ...before,
            `${link_later_shop_js_1.ORDERS}_set_customer`,
            `${link_later_shop_js_1.ORDERS}_set_salesperson`,
        ]);
    });
    await t.test('or stays, when the person leaves it', async () => {
        const { id } = await order(maple, ann);
        const at = {
            ...pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak),
            leave: true,
        };
        const seen = (await pages.look(at));
        strict_1.default.equal((0, link_later_world_js_1.effects)(seen).Salesperson, undefined);
        strict_1.default.equal(seen.suggested[0].taken, false);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'changed');
        strict_1.default.equal(await s.names(link_later_shop_js_1.ORDERS, id, 'salesperson'), ann);
        // The yes to one is no yes to the other.
        const other = await order(maple, ann);
        const plain = pages.ask(link_later_shop_js_1.ORDERS, 'customer', other.id, oak);
        const both = (await pages.look(plain));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(plain, {
            ...both,
            confirmation: { ...both.confirmation, takes: [] },
        })), 'moved');
        strict_1.default.equal(await s.names(link_later_shop_js_1.ORDERS, other.id, 'customer'), maple);
    });
    await t.test('B6: hidden, whether it changes or not', async () => {
        const give = await (0, item_cost_people_js_1.rolesOf)(s.w.admin, { tenantId: s.w.tenant, environmentId: s.w.environment }, s.w.ben.principal);
        await give({ company: null, without: [`${link_later_shop_js_1.LINES}_read`] });
        const { id } = await order(maple, ann);
        const told = async (to) => {
            const seen = (await pages.look({ ...pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, to), leave: true }, 'buyer'));
            strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
            // Whom each has as a salesperson this person may read.
            const page = (0, link_later_world_js_1.readIn)({ ...seen, suggested: [] });
            strict_1.default.doesNotMatch(page, /108|102|8\.5/u);
            return {
                digest: seen.confirmation.digest,
                page: page.replaceAll(/(?:Oak Hill|Elm Yard) \(K-\d\)/gu, 'NAME'),
            };
        };
        // Another price for Oak Hill, the same one for Elm Yard.
        const [other, same] = [await told(oak), await told(elm)];
        strict_1.default.match(other.page, /"more":true/u);
        strict_1.default.equal(other.page, same.page, 'the page tells that a price differs');
        // Nor can two looks at the same be told to be the same.
        strict_1.default.notEqual((await told(elm)).digest, same.digest);
    });
    await t.test('a record that follows goes along, and is told', async () => {
        const [north, south] = [
            await s.create(link_later_shop_js_1.SHOPS, { name: 'North', round_on: '2026-08-03' }),
            await s.create(link_later_shop_js_1.SHOPS, { name: 'South', round_on: '2026-08-10' }),
        ];
        const unit = await s.create(link_later_shop_js_1.UNITS, { name: 'P-7' });
        const checks = async () => (await s.w.admin.query(`SELECT c.on::text AS on FROM (
             SELECT to_jsonb(r)->>k AS on FROM north_star_module."${await tableOf('custom_check')}" r
              CROSS JOIN LATERAL (SELECT key FROM jsonb_each_text(to_jsonb(r)) WHERE value ~ '^2026-08-') x(k)
              WHERE r.archived_at IS NULL) c ORDER BY 1`)).rows.map((row) => row.on);
        const tableOf = async (local) => (await s.w.admin.query(`SELECT DISTINCT e->>'physicalTableName' AS name FROM platform.active_release_pointers p,
             jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e
            WHERE e->>'entityId'=$1`, [`${agent_world_js_1.NS}:entity.${local}`])).rows[0].name;
        strict_1.default.deepEqual(await checks(), []);
        for (const [shop, day] of [
            [north, '2026-08-03'],
            [south, '2026-08-10'],
        ]) {
            const at = pages.ask(link_later_shop_js_1.UNITS, 'home_shop', unit, shop);
            const seen = await pages.look(at);
            strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
            strict_1.default.match(seen.followers.join(' '), /Check/u);
            strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'changed');
            strict_1.default.deepEqual(await checks(), [day]);
        }
    });
    await t.test('looked at ten times, nothing is written', async () => {
        const { id } = await order(maple, ann);
        const written = async () => (await s.w.admin.query(`SELECT (SELECT count(*) FROM platform.trust_action_invocations)::text AS invocations,
                  (SELECT count(*) FROM platform.trust_business_change_documents)::text AS documents,
                  (SELECT count(*) FROM platform.trust_outbox)::text AS outbox`)).rows[0];
        const revision = (await s.read(link_later_shop_js_1.ORDERS, id)).revision;
        const before = await written();
        for (let look = 0; look < 10; look++)
            strict_1.default.equal((await pages.look(pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak))).kind, 'preview');
        strict_1.default.deepEqual(await written(), before);
        strict_1.default.equal((await s.read(link_later_shop_js_1.ORDERS, id)).revision, revision);
    });
});
