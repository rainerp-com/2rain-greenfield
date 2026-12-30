"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-818 (estimate 120 s)
/**
 * ROLE-LINE-1 on PostgreSQL: a rule that compares a line with a field of the
 * shared record it links to is decided for a person whose role counts in one
 * company and sees that list by a tick. What the person may not see refuses
 * the save in words that say so and tell no value.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const validation_refusal_js_1 = require("../../apps/web/src/validation-refusal.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const role_line_world_js_1 = require("../helpers/role-line-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const NOT_SEEN = 'MODULE_VALIDATION_OPERAND_UNREADABLE';
const notSeen = (what, of) => `${NOT_SEEN} This needs “${what}” of the linked “${of}”, which you may not see. Nothing was saved. Ask somebody who may see it.`;
const refused = (words) => `MODULE_VALIDATION_REFUSED ${words}`;
let shared;
const world = () => (shared ??= opened());
async function opened() {
    const w = await (0, role_line_world_js_1.lineWorld)('role-line');
    const customer = await w.sharedOne('party', {
        party_name: 'Ruben Oak',
        party_number: 'C-41',
    });
    const shelf = await w.sharedOne('location', {
        location_code: 'S-9',
        location_name: 'Shelf nine',
        location_type: `${agent_world_js_1.NS}:option.warehouse`,
    });
    const book = await w.sharedOne(role_line_world_js_1.BOOK, {
        [`${role_line_world_js_1.BOOK}_name`]: 'Winter',
        [`${role_line_world_js_1.BOOK}_code`]: 'W-3',
    });
    const arrivals = new Map();
    for (const company of [role_line_world_js_1.COMPANY, w.companyB])
        arrivals.set(company, await w.made(role_line_world_js_1.ARRIVAL, { name: 'Pumps' }, {}, w.ana, company));
    let number = 0;
    /** The line of F1: so many of the pump, in this unit. */
    const goods = (received, unit, company = role_line_world_js_1.COMPANY) => w.benSaves(role_line_world_js_1.GOODS, { line_number: String(++number), received, unit }, { parent: arrivals.get(company), product: w.pump }, company);
    return { ...w, customer, shelf, book, arrivals, goods };
}
(0, node_test_1.default)('F1: the line of 2 EA is saved with or without the tick “Items”, and a wrong unit is refused with the words of the rule', async () => {
    const w = await world();
    for (const ticks of [['items'], []]) {
        await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks });
        strict_1.default.equal(await w.goods('2', 'EA'), 'succeeded', ticks.join());
        strict_1.default.equal(await w.goods('3', 'BOX'), refused(role_line_world_js_1.BASE_UNIT));
        strict_1.default.equal(await w.goods('0', 'EA'), refused(role_line_world_js_1.BASE_UNIT));
    }
});
(0, node_test_1.default)('each list the ticks know: its own tick lets its rule read, and no other tick does', async () => {
    const w = await world();
    const named = (said) => w.benSaves(role_line_world_js_1.OFFER, { name: 'Offer', item_said: said }, { product: w.pump });
    const rows = [
        {
            tick: 'items',
            save: (said) => named(said),
            right: 'Fuel pump',
            wrong: refused('That is not the name of this product.'),
            sees: notSeen('Item name', 'Product'),
        },
        {
            tick: 'customers',
            save: (said) => w.benSaves(role_line_world_js_1.CALL, { name: 'Call', name_said: said }, { customer: w.customer }),
            right: 'Ruben Oak',
            wrong: refused('That is not the name of this customer.'),
            sees: notSeen('Party name', 'Customer'),
        },
        {
            tick: 'locations',
            save: (said) => w.benSaves(role_line_world_js_1.PLACING, { name: 'Placing', name_said: said }, { place: w.shelf }),
            right: 'Shelf nine',
            wrong: refused('That is not the name of this place.'),
            sees: notSeen('Location name', 'Place'),
        },
    ];
    for (const { tick } of rows) {
        await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: [tick] });
        for (const row of rows) {
            const own = row.tick === tick;
            strict_1.default.equal(await row.save(row.right), own ? 'succeeded' : row.sees, `${row.tick} with the tick ${tick}`);
            strict_1.default.equal(await row.save('no such'), own ? row.wrong : row.sees);
        }
    }
});
(0, node_test_1.default)('a tick in one company reads nothing for a record of the other', async () => {
    const w = await world();
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['items'] }, { company: w.companyB });
    const offer = (company) => w.benSaves(role_line_world_js_1.OFFER, { name: 'Offer', item_said: 'Fuel pump' }, { product: w.pump }, company);
    const kept = notSeen('Item name', 'Product');
    strict_1.default.equal(await offer(role_line_world_js_1.COMPANY), 'succeeded');
    strict_1.default.equal(await offer(w.companyB), kept);
    // A role there that names the read of items holds it in one company, which
    // opens no shared list, so it stands in for no tick either.
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['items'] }, { company: w.companyB, names: ['item'] });
    strict_1.default.equal(await offer(w.companyB), kept);
    await w.benHolds({ company: w.companyB, ticks: ['items'], names: ['item'] });
    strict_1.default.equal(await offer(w.companyB), 'succeeded');
});
(0, node_test_1.default)('the tick reads no field it does not show: a rule on a field the company added to items is refused in words', async () => {
    const w = await world();
    const offer = (grade) => w.benSaves(role_line_world_js_1.GRADING, { name: 'Grading', grade_said: grade }, { product: w.pump });
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['items'] });
    const right = await offer('A2');
    strict_1.default.equal(right, notSeen('Grade', 'Product'));
    strict_1.default.equal(await offer('B1'), right);
    // Who may read items whole, in every company, is judged by the rule.
    await w.benHolds({ company: null, names: ['item'] });
    strict_1.default.equal(await offer('A2'), 'succeeded');
    strict_1.default.equal(await offer('B1'), refused('That is not the grade of this product.'));
});
(0, node_test_1.default)('a field that is withheld from the role is not read for its rule', async () => {
    const w = await world();
    // The offer starts at what the pump costs: 52.00.
    const offer = await w.made(role_line_world_js_1.OFFER, { name: 'Offer' }, { product: w.pump });
    const plan = (atLeast) => w.benSaves(role_line_world_js_1.QUOTE, { name: 'Quote', at_least: atLeast }, { offer });
    const both = [{ company: null, names: ['item', role_line_world_js_1.BOOK] }];
    await w.benHolds(...both);
    strict_1.default.equal(await plan('50'), 'succeeded');
    strict_1.default.equal(await plan('60'), refused('The offer is lower than that.'));
    // The same role without the right to read what things cost.
    await w.benHolds(...both.map((one) => ({ ...one, costs: false })));
    const right = await plan('50');
    strict_1.default.equal(right, notSeen('Price', 'Offer'));
    strict_1.default.equal(await plan('60'), right);
});
(0, node_test_1.default)('a rule that reads a hidden field, or a record type kept to one’s own, goes live beside neither', () => {
    for (const [rule, kept] of [
        [role_line_world_js_1.hiddenPriceRule, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE)],
        [role_line_world_js_1.ownJobRule, role_reads_fixture_js_1.ownJobs],
    ])
        for (const order of [
            [rule, kept],
            [kept, rule],
        ])
            strict_1.default.match(String((0, role_reads_fixture_js_1.shop)(role_line_world_js_1.lineChanges[0], ...order).said), /a check made when a record is saved/u);
});
(0, node_test_1.default)('a shared list no tick knows is refused in words', async () => {
    const w = await world();
    await w.benHolds({
        company: role_line_world_js_1.COMPANY,
        ticks: ['items', 'customers', 'locations'],
    });
    strict_1.default.equal(await w.benSaves(role_line_world_js_1.PLAN, { name: 'Plan', code_said: 'W-3' }, { price_book: w.book }), notSeen('Code', 'Price book'));
});
(0, node_test_1.default)('an edit is decided the same way, in the company of the record', async () => {
    const w = await world();
    const made = (company) => w.made(role_line_world_js_1.OFFER, { name: 'Offer', item_said: 'Fuel pump' }, { product: w.pump }, w.ana, company);
    const home = await made(role_line_world_js_1.COMPANY);
    const away = await made(w.companyB);
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['items'] }, { company: w.companyB });
    const edit = (recordId, revision, said) => (0, role_line_world_js_1.saidOf)(w.invokeAs(w.ben, `${role_line_world_js_1.OFFER}_update`, {
        recordId,
        expectedRevision: revision,
        patch: { [(0, role_reads_fixture_js_1.field)(`${role_line_world_js_1.OFFER}_item_said`)]: said },
    }));
    strict_1.default.equal(await edit(home, 1, 'no such'), refused('That is not the name of this product.'));
    strict_1.default.equal(await edit(home, 1, 'Fuel pump'), 'succeeded');
    // What the rule does not read may be changed by anybody who may edit.
    strict_1.default.equal(await (0, role_line_world_js_1.saidOf)(w.invokeAs(w.ben, `${role_line_world_js_1.OFFER}_update`, {
        recordId: away,
        expectedRevision: 1,
        patch: { [(0, role_reads_fixture_js_1.field)(`${role_line_world_js_1.OFFER}_name`)]: 'Offer 2' },
    })), 'succeeded');
    strict_1.default.equal(await edit(away, 2, 'no such'), notSeen('Item name', 'Product'));
});
(0, node_test_1.default)('the lines a button makes are judged as if the person had typed them', async () => {
    const w = await world();
    const shipment = async (said) => {
        const id = await w.made(role_line_world_js_1.SHIPMENT, { name: `Shipment of ${said}` });
        await w.made(role_line_world_js_1.PARCEL, { line_number: '1', item_said: said }, { parent: id, product: w.pump });
        return id;
    };
    const right = await shipment('Fuel pump');
    const wrong = await shipment('Oil pump');
    const pack = (recordId, who = w.ben) => (0, role_line_world_js_1.saidOf)(w.invokeAs(who, 'custom_shipments_packings_generate', {
        recordId,
        expectedRevision: 1,
    }));
    strict_1.default.equal(await pack(right, w.ana), 'succeeded', 'who may see everything');
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['items'] });
    strict_1.default.equal(await pack(right), 'succeeded');
    strict_1.default.match(await pack(wrong), /That is not the name of this product\./u);
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['customers'] });
    const kept = await pack(right);
    strict_1.default.match(kept, /This needs “Item name” of the linked “Product”, which you may not see\. Nothing was saved\./u);
    strict_1.default.equal(await pack(wrong), kept);
});
(0, node_test_1.default)('the page says the sentence beside the field, and an assistant is decided as the person is', async () => {
    const w = await world();
    await w.benHolds({ company: role_line_world_js_1.COMPANY });
    const error = await w
        .made(role_line_world_js_1.OFFER, { name: 'Offer', item_said: 'Fuel pump' }, { product: w.pump }, w.ben)
        .then(() => null, (caught) => caught);
    const words = notSeen('Item name', 'Product').slice(NOT_SEEN.length + 1);
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(error), words);
    await w.run('buyer', async (view) => strict_1.default.deepEqual((0, validation_refusal_js_1.validationRefusalForOperation)(view, `${agent_world_js_1.NS}:operation.${role_line_world_js_1.OFFER}_create`, error), { fieldAnchors: [(0, role_reads_fixture_js_1.field)(`${role_line_world_js_1.OFFER}_item_said`)], message: words }));
    const byAssistant = async (looked, create, values, relations) => {
        const session = new index_js_1.OperationsAgentSession({
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            runtime: w.world.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=buyer' },
            companyId: role_line_world_js_1.COMPANY,
            businessCalendar: {
                timeZone: 'America/New_York',
                businessDayBoundary: '00:00',
            },
            autoApproveReversible: true,
            approve: async () => true,
        });
        await session.call('erp_query', {
            queryId: `${agent_world_js_1.NS}:query.${looked}_get`,
            arguments: { recordId: Object.values(relations)[0] },
        });
        const planned = (await session.call('erp_plan', {
            intents: [{ operationId: `${create}_create`, values, relations }],
        })).content;
        strict_1.default.ok(planned.planId, JSON.stringify(planned));
        return JSON.stringify((await session.call('erp_execute', {
            planId: planned.planId,
            executionIdempotencyKey: (0, node_crypto_1.randomUUID)(),
        })).content);
    };
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['items'] });
    const offer = (said) => byAssistant('item', role_line_world_js_1.OFFER, { name: 'Offer', item_said: said }, { product: w.pump });
    strict_1.default.match(await offer('Fuel pump'), /"outcome":"succeeded"/u);
    strict_1.default.match(await offer('no such'), /That is not the name of this product\./u);
    const priced = await w.made(role_line_world_js_1.OFFER, { name: 'Priced' }, { product: w.pump });
    await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks: ['items'], costs: false });
    strict_1.default.ok((await byAssistant(role_line_world_js_1.OFFER, role_line_world_js_1.QUOTE, { name: 'Quote', at_least: '50' }, { offer: priced })).includes('This needs “Price” of the linked “Offer”, which you may not see.'));
});
