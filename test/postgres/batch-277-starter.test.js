"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-728 (estimate 700 s)
/**
 * BATCH-277: the ready-made company with every step taken at its start, and
 * the new choices of the batch saved on it through Customize. An order
 * takes its site from the customer and its price from the list, its page opens,
 * and the last choice goes back while the orders stay. Test data only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_277_starter_steps_js_1 = require("../helpers/batch-277-starter-steps.js");
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const keyed = (type, of, id) => Object.fromEntries(Object.entries(of).map(([name, value]) => [
    name.startsWith('custom_') ? id(name) : id(`${type}_${name}`),
    value,
]));
(0, node_test_1.default)('BATCH-277: the whole starter with every new choice opens, saves and goes back', { timeout: 1_500_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-277-starter', batch_277_starter_steps_js_1.NEW_CHOICES.slice(0, -1), async (w) => {
    // The last one is a change of its own, so that it can go back alone.
    await w.ship(batch_277_starter_steps_js_1.NEW_CHOICES.slice(-1));
    /** A record that every company shares. */
    const shared = async (type, values, links = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await w.press(`${type}_create`, {
            recordId,
            values: keyed(type, (0, starting_values_world_js_1.typed)(values), proof_world_js_1.field),
            relations: keyed(type, links, proof_world_js_1.relation),
        });
        return recordId;
    };
    const seen = async (type, id, name) => (await w.world.read(type, id)).values[(0, proof_world_js_1.field)(`${type}_${name}`)] ??
        null;
    const site = await shared(batch_277_starter_steps_js_1.SITES, { name: 'North gate' });
    const customer = await shared('party', { number: 'C-1', name: 'Maple Farm' }, { custom_party_usual_site: site });
    const depot = await w.create('location', {
        code: 'DEPOT',
        name: 'Depot',
        type: `${proof_world_js_1.N}option.warehouse`,
    });
    const item = await w.create('item', {
        sku: 'BOLT',
        name: 'Bolt',
        base_unit: 'EA',
    });
    const list = await shared('price_list', {
        code: 'A',
        name: 'A',
        currency: 'CAD',
        priority: '10',
        status: `${proof_world_js_1.N}option.price_list_status_active`,
    });
    await shared('price_list_entry', { item_id: item, minimum_quantity: '1', unit_price: '5' }, { price_list: list });
    await shared('price_list_assignment', { party_id: customer }, { price_list: list });
    const order = async (name) => {
        const id = await w.create(batch_277_starter_steps_js_1.SALES, { name, currency: 'CAD' }, { location: depot, customer });
        const line = await w.create(`${batch_277_starter_steps_js_1.SALES}_lines`, {
            line_number: '1',
            description: 'Bolts',
            ...(0, starting_values_world_js_1.typed)({ ordered: '3', amount: '15' }),
        }, { parent: id, product: item });
        return { id, line };
    };
    await t.test('an order starts from its customer and the list', async () => {
        const { id, line } = await order('Sale 1');
        strict_1.default.equal(await seen(batch_277_starter_steps_js_1.SALES, id, 'site_comes_from'), 'Usual site of Customer');
        strict_1.default.equal(Number(await seen(`${batch_277_starter_steps_js_1.SALES}_lines`, line, 'unit_price')), 5);
        const page = await w.page(batch_277_starter_steps_js_1.SALES, id);
        strict_1.default.match(page, /Sale 1/u);
        strict_1.default.match(page, /North gate/u);
    });
    await t.test('a supplier’s price stays required on an order', async () => {
        const supplier = await shared('party', {
            number: 'S-1',
            name: 'Oak',
        });
        const buy = await w.create(batch_277_starter_steps_js_1.BUYING, { name: 'Purchase 1', currency: 'CAD' }, { location: depot, supplier });
        const said = await w.tried(`${batch_277_starter_steps_js_1.BUYING}_lines_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: keyed(`${batch_277_starter_steps_js_1.BUYING}_lines`, {
                line_number: '1',
                description: 'Bolts',
                unit: 'EA',
                ...(0, starting_values_world_js_1.typed)({ ordered: '3', amount: '0' }),
            }, proof_world_js_1.field),
            relations: keyed(`${batch_277_starter_steps_js_1.BUYING}_lines`, { parent: buy, product: item }, proof_world_js_1.relation),
        });
        strict_1.default.match(said, /Type the value yourself\./u);
    });
    await t.test('a job asks for one of a kind; then no more', async () => {
        const kind = await w.create(kind_count_steps_js_1.JIG_KIND, { name: 'Frame jig' });
        const jig = await w.create(kind_count_steps_js_1.JIG, { name: 'J-1' });
        const verb = `${kind_count_steps_js_1.JOB}_jig_kind`;
        await w.press(`${verb}_add`, {
            ...(await w.onRecord(kind_count_steps_js_1.JIG_KIND, kind)),
            arguments: { resourceId: jig, reason: 'Ours', asNow: true },
        });
        const job = await w.create(kind_count_steps_js_1.JOB, { name: 'Gate' });
        await w.press(`${verb}_hold`, {
            ...(await w.onRecord(kind_count_steps_js_1.JOB, job)),
            arguments: {
                resourceId: kind,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: '2030-06-10T09:00',
                    end: '2030-06-12T09:00',
                },
            },
        });
        strict_1.default.match(await w.page(kind_count_steps_js_1.JOB, job), /Frame jig/u);
    });
    await t.test('the last choice goes back, and the rest works', async () => {
        await w.ship([], 'instead');
        const { id, line } = await order('Sale 2');
        strict_1.default.equal(Number(await seen(`${batch_277_starter_steps_js_1.SALES}_lines`, line, 'unit_price')), 5);
        strict_1.default.match(await w.page(batch_277_starter_steps_js_1.SALES, id), /North gate/u);
        strict_1.default.match(await w.page(batch_277_starter_steps_js_1.SITES, site), /North gate/u);
    });
}, (0, batch_277_starter_steps_js_1.wholeStarter)()));
