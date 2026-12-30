"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-125 (estimate 511 s)
/**
 * READ-SCOPE-1, part 3, on PostgreSQL: the company shows a price made of a
 * cost to technicians, who may not see the cost. They read and change the
 * price and its totals, and are never told the cost, the mark-up or where the
 * price came from: while the rule is on, after it is taken off, and by no
 * filter, sort or save.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const shown_prices_fixture_js_1 = require("../helpers/shown-prices-fixture.js");
const shown_prices_world_js_1 = require("../helpers/shown-prices-world.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const AMOUNT = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_item_amount`);
const TOTAL = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_items_total`);
const COST = (0, starting_values_fixture_js_1.field)('item_standard_cost_cad');
const number = (value) => value === undefined || value === null ? value : Number(value);
/** The cost, the mark-up, and the sentence that holds both. */
const TELLS = /"(?:20|60)(?:\.0+)?"|plus 60/u;
(0, node_test_1.default)('a price made of a cost is shown to a role, and nothing it was made of', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('role-shown-prices', [...starting_values_fixture_js_1.STARTING_SETUP, ...starting_values_fixture_js_1.ITEM_STEPS], async (w) => {
    const s = (0, starting_values_world_js_1.startingWorld)(w);
    await w.ship([{ name: 'Technicians', draft: shown_prices_fixture_js_1.readsJobs }]);
    const mark = await s.band('60');
    const { give, technician, ship, read, list } = await (0, shown_prices_world_js_1.technicianOf)(w);
    const item = await w.create('item', {
        sku: 'BRG-7',
        name: 'Bearing 7',
        standard_cost_cad: '20',
        price_cad: '25',
        base_unit: 'EA',
        description: 'Test bearing',
    });
    const customer = await s.customer('Agreed', '85.00');
    const job = await s.job({ hours: '3' }, customer);
    const line = await w.create(starting_values_fixture_js_1.PARTS, { line_number: '1', task: 'Fit', quantity: '2' }, { parent: job, item });
    const page = async () => (0, proof_world_js_1.words)(await (await fetch(w.urlOf(starting_values_fixture_js_1.JOBS, job), {
        headers: { cookie: `northstar-demo-actor=${shown_prices_world_js_1.BEN}` },
    })).text());
    /** What Ben reads: price, amount, total of the job. */
    const prices = async (withItem = true) => {
        const [l, j] = [await read(starting_values_fixture_js_1.PARTS, line), await read(starting_values_fixture_js_1.JOBS, job)];
        const { values, withheldFieldIds = [] } = l;
        strict_1.default.ok(withheldFieldIds.includes(shown_prices_fixture_js_1.COMES_FROM), 'the evidence');
        strict_1.default.ok(withheldFieldIds.includes(shown_prices_fixture_js_1.LOOKED_UP), 'what was looked up');
        strict_1.default.doesNotMatch(JSON.stringify([values, j.values]), TELLS, 'the cost or the mark-up is told');
        // Items are every company's: a role of one company reads none.
        if (withItem)
            strict_1.default.ok((await read('item', item)).withheldFieldIds?.includes(COST), 'the cost');
        return [
            number(values[starting_values_fixture_js_1.ITEM_PRICE]),
            number(values[AMOUNT]),
            number(j.values[TOTAL]),
        ];
    };
    const HIDDEN = [undefined, undefined, undefined];
    await technician();
    await t.test('without the tick it is hidden', async () => {
        strict_1.default.deepEqual(await prices(), HIDDEN);
    });
    await ship('Technicians see the price', shown_prices_fixture_js_1.showItemPrice);
    await t.test('with it, the price and what is made of it', async () => {
        strict_1.default.deepEqual(await prices(), [32, 64, 64]);
        const seen = await page();
        strict_1.default.match(seen, /(?<!\d)32\.00/u);
        strict_1.default.doesNotMatch(seen, /plus 60|(?<!\d)20\.00/u);
        // The mark-up is gone from its own record.
        const band = await read(starting_values_fixture_js_1.BANDS, mark);
        strict_1.default.ok(!(shown_prices_fixture_js_1.PERCENT in band.values));
        strict_1.default.ok(band.withheldFieldIds?.includes(shown_prices_fixture_js_1.PERCENT));
    });
    await t.test('no filter or sort tells more than the price', async () => {
        strict_1.default.equal((await list({ search: '' })).records.length, 1);
        for (const id of [shown_prices_fixture_js_1.LOOKED_UP, shown_prices_fixture_js_1.COMES_FROM]) {
            const said = [];
            for (const direction of ['ascending', 'descending'])
                said.push(await list({ sort: [{ fieldId: id, direction }] }).then(() => 'answered', (error) => error.message));
            strict_1.default.notEqual(said[0], 'answered', id);
            strict_1.default.equal(said[0], said[1]);
        }
        for (const search of ['plus 60', 'Standard cost'])
            strict_1.default.equal((await list({ search })).records.length, 0, search);
    });
    await t.test('who sees the price may change it, and empty it', async () => {
        const patch = async (price) => {
            const done = await w.world.invoke(`${starting_values_fixture_js_1.PARTS}_update`, {
                recordId: line,
                expectedRevision: await w.revision(starting_values_fixture_js_1.PARTS, line),
                patch: { [starting_values_fixture_js_1.ITEM_PRICE]: price },
            }, { actor: shown_prices_world_js_1.BEN });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            strict_1.default.doesNotMatch(JSON.stringify(done.readBack), TELLS);
            return number(done.readBack.values[starting_values_fixture_js_1.ITEM_PRICE]);
        };
        strict_1.default.equal(await patch('41'), 41);
        strict_1.default.deepEqual(await prices(), [41, 82, 82]);
        // Emptied by somebody who sees it, it is looked up again.
        strict_1.default.equal(await patch(null), 32);
        strict_1.default.deepEqual(await prices(), [32, 64, 64]);
    });
    await t.test('who also sees the mark-up is not shown the price', async () => {
        await technician(null, `${starting_values_fixture_js_1.BANDS}_read`);
        const band = await read(starting_values_fixture_js_1.BANDS, mark);
        strict_1.default.equal(number(band.values[shown_prices_fixture_js_1.PERCENT]), 60);
        const line32 = await read(starting_values_fixture_js_1.PARTS, line);
        strict_1.default.equal(line32.values[starting_values_fixture_js_1.ITEM_PRICE], undefined);
        strict_1.default.ok(line32.withheldFieldIds?.includes(starting_values_fixture_js_1.ITEM_PRICE));
        const seen = await page();
        strict_1.default.doesNotMatch(seen, /(?<!\d)32\.00/u);
        await technician();
        strict_1.default.deepEqual(await prices(), [32, 64, 64]);
    });
    await t.test('another role is not shown it by this tick', async () => {
        await give({ company: null, without: ['vendor_bill_read'] });
        strict_1.default.deepEqual(await prices(), HIDDEN);
        await technician(agent_world_js_1.COMPANY);
        strict_1.default.deepEqual(await prices(false), [32, 64, 64]);
        await technician();
    });
    await ship('No rule', {
        kind: 'declareStartingValue',
        entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
        fieldId: starting_values_fixture_js_1.ITEM_PRICE,
        remove: 'yes',
    });
    await t.test('the rule is taken off: the same is shown', async () => {
        strict_1.default.deepEqual(await prices(), [32, 64, 64]);
        strict_1.default.doesNotMatch(await page(), /plus 60|(?<!\d)20\.00/u);
    });
    await ship('No tick', (0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.PARTS));
    await t.test('the tick is taken off: hidden again', async () => {
        strict_1.default.deepEqual(await prices(), HIDDEN);
    });
}));
