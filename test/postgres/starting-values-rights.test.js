"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-477 (estimate 201 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL: two companies keep mark-ups of their own; and a
 * price made of what an item costs, or of a customer's agreed price, is shown
 * to nobody who may not see those: not by a read, a save or a page.
 *
 * Jobs, customers and parts are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_shop_js_1 = require("../helpers/starting-values-shop.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let shared;
const shop = () => (shared ??= (0, starting_values_shop_js_1.openStartingShop)('starting-rights', false));
(0, node_test_1.default)('the mark-ups of one company never price a part of another', async () => {
    const s = await shop();
    const { companyB } = s.w;
    const priced = async (company) => {
        const [job, material] = [
            await s.create(starting_values_fixture_js_1.JOBS, { name: 'Job' }, {}, company),
            await s.create(starting_values_fixture_js_1.MATERIALS, { name: 'Seal', cost: '20.00' }, {}, company),
        ];
        const part = await s.create(starting_values_fixture_js_1.PARTS, { line_number: '1', task: 'Fit', quantity: '1' }, { parent: job.recordId, material: material.recordId }, company);
        return Number((await s.read(s.w.ana, starting_values_fixture_js_1.PARTS, part.recordId, company)).values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_selling_price`)]);
    };
    strict_1.default.equal(await priced(agent_world_js_1.COMPANY), 32);
    strict_1.default.equal(await priced(companyB), 22);
    // Nor does a material of the other company answer.
    const mine = await s.create(starting_values_fixture_js_1.JOBS, { name: 'Job' });
    const theirs = await s.create(starting_values_fixture_js_1.MATERIALS, { name: 'Seal', cost: '20.00' }, {}, companyB);
    await strict_1.default.rejects(s.create(starting_values_fixture_js_1.PARTS, { line_number: '1', task: 'Fit', quantity: '1' }, { parent: mine.recordId, material: theirs.recordId }), (error) => !/20|32|22/u.test(error.message));
});
(0, node_test_1.default)('a price made of a cost, or of an agreed price, is shown to nobody who may not see those', async () => {
    const s = await shop();
    const { ana, ben } = s.w;
    const [customer, item] = [
        (await s.customer('85.00')).recordId,
        (await s.create('item', {
            sku: 'BRG-7',
            name: 'Bearing 7',
            standard_cost_cad: '20.00',
            base_unit: 'EA',
            description: 'Test bearing',
        })).recordId,
    ];
    const job = await s.create(starting_values_fixture_js_1.JOBS, { name: 'Job', hours: '2' }, { customer });
    const part = await s.create(starting_values_fixture_js_1.PARTS, { line_number: '1', task: 'Fit', quantity: '1' }, { parent: job.recordId, item });
    const seen = async (who) => {
        const [j, p] = [
            await s.read(who, starting_values_fixture_js_1.JOBS, job.recordId),
            await s.read(who, starting_values_fixture_js_1.PARTS, part.recordId),
        ];
        const number = (value) => value === undefined || value === null ? null : Number(value);
        return {
            price: number(p.values[starting_values_fixture_js_1.ITEM_PRICE]),
            total: number(j.values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_items_total`)]),
            dear: number(j.values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_dear_items`)]),
            hourly: number(j.values[starting_values_fixture_js_1.HOURLY]),
            labour: number(j.values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_labour`)]),
            text: JSON.stringify([j, p]),
            withheld: [...(j.withheldFieldIds ?? []), ...(p.withheldFieldIds ?? [])],
        };
    };
    const all = await seen(ana);
    strict_1.default.deepEqual([all.price, all.total, all.dear, all.hourly, all.labour], [32, 32, 1, 85, 170]);
    const give = await (0, item_cost_people_js_1.rolesOf)(s.w.admin, { tenantId: s.w.tenant, environmentId: s.w.environment }, ben.principal);
    await give({ company: null, without: ['vendor_bill_read'] });
    const noCost = await seen(ben);
    strict_1.default.deepEqual([noCost.price, noCost.total, noCost.hourly], [null, null, 85], 'the price tells what the item costs');
    strict_1.default.doesNotMatch(noCost.text, /plus 60|"32(?:\.0+)?"|20\.00/u);
    for (const id of [
        starting_values_fixture_js_1.ITEM_PRICE,
        `${starting_values_fixture_js_1.ITEM_PRICE}_looked_up`,
        `${starting_values_fixture_js_1.ITEM_PRICE}_comes_from`,
        (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_items_total`),
        (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_dear_items`),
    ])
        strict_1.default.ok(noCost.withheld.includes(id), `${id} is not named as withheld`);
    // The person still saves: the price is filled in, and not told.
    const own = await s.create(starting_values_fixture_js_1.PARTS, { line_number: '2', task: 'Fit', quantity: '1' }, { parent: job.recordId, item }, agent_world_js_1.COMPANY, ben);
    strict_1.default.ok(!(starting_values_fixture_js_1.ITEM_PRICE in own.readBack.values));
    // Whole amounts only: a record ID may begin with 32.
    strict_1.default.doesNotMatch(JSON.stringify(own.readBack), /plus 60|"32(?:\.0+)?"|32\.00/u);
    strict_1.default.equal(Number((await s.read(ana, starting_values_fixture_js_1.PARTS, own.recordId)).values[starting_values_fixture_js_1.ITEM_PRICE]), 32);
    // The pages, with the history of what was written, say no more.
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: s.release,
        databaseUrl: s.w.world.databaseUrl,
        port: 0,
        tenantSlug: 'agent-world',
    });
    try {
        // Starting the demo gives its people their first roles again.
        await give({ company: null, without: ['vendor_bill_read'] });
        const page = async (type, id, actor) => (0, proof_world_js_1.words)(await (await fetch(`${app.baseUrl}/?${new URLSearchParams({
            surface: `${starting_values_shop_js_1.N}surface.${type}_detail`,
            record: id,
            [(0, time_clock_world_js_1.SCOPE)(type)]: agent_world_js_1.COMPANY,
        })}`, { headers: { cookie: `northstar-demo-actor=${actor}` } })).text());
        const tells = /32\.00|plus 60|(?<!\d)20\.00/u;
        // The job's page shows its lines, their prices and the total.
        strict_1.default.match(await page(starting_values_fixture_js_1.JOBS, job.recordId, ana.actor), tells);
        const clerk = await page(starting_values_fixture_js_1.JOBS, job.recordId, ben.actor);
        strict_1.default.match(clerk, /Item price/u);
        strict_1.default.doesNotMatch(clerk, tells);
    }
    finally {
        await app.close();
    }
    await give({ company: null, without: ['price_list_read'] });
    const noPrice = await seen(ben);
    strict_1.default.deepEqual([noPrice.hourly, noPrice.labour, noPrice.price], [null, null, 32], 'the job tells the price agreed with its customer');
    strict_1.default.doesNotMatch(noPrice.text, /"(?:85|170)(?:\.0+)?"/u);
    await give({ company: null });
    strict_1.default.equal((await seen(ben)).price, 32);
});
