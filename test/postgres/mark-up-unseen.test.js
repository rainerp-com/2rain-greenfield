"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-512 (estimate 260 s)
/**
 * MARKUP-UNSEEN-1 on PostgreSQL: a price was once made with the mark-up table
 * of last year. The tick that shows it to technicians hides this year's table
 * alone. Where no role of the person reads the old one, the price is shown;
 * where one does, it stays hidden until that table is hidden as well.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const shown_prices_fixture_js_1 = require("../helpers/shown-prices-fixture.js");
const shown_prices_world_js_1 = require("../helpers/shown-prices-world.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const OLD = 'custom_old_markups';
const [UP_TO, PERCENT] = [(0, starting_values_fixture_js_1.field)(`${OLD}_cost_up_to`), (0, starting_values_fixture_js_1.field)(`${OLD}_percent`)];
const OLD_TABLE = {
    kind: 'addRecordType',
    label: 'Old markups',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        {
            label: 'Cost up to',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Percent', type: 'decimal', scale: 2 },
    ],
};
(0, node_test_1.default)('a mark-up table of an older rule hides the price only from who may read it', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('mark-up-unseen', [
    ...starting_values_fixture_js_1.STARTING_SETUP,
    starting_values_fixture_js_1.ITEM_STEPS[0],
    { name: 'Last year’s mark-ups', draft: () => OLD_TABLE },
    {
        name: 'The price is made with them',
        draft: () => ({
            ...starting_values_fixture_js_1.itemRule,
            markUp: [(0, starting_values_fixture_js_1.entity)(OLD), UP_TO, PERCENT].join(' '),
        }),
    },
], async (w) => {
    const s = (0, starting_values_world_js_1.startingWorld)(w);
    // A release of its own, so that the older rule was live before it.
    await w.ship([
        { name: 'With this year’s from now on', draft: () => starting_values_fixture_js_1.itemRule },
    ]);
    await w.ship([{ name: 'Technicians', draft: shown_prices_fixture_js_1.readsJobs }]);
    await s.band('60');
    const { technician, ship, read } = await (0, shown_prices_world_js_1.technicianOf)(w);
    const item = await w.create('item', {
        sku: 'BRG-7',
        name: 'Bearing 7',
        standard_cost_cad: '20',
        price_cad: '25',
        base_unit: 'EA',
        description: 'Test bearing',
    });
    const job = await s.job({ hours: '3' }, await s.customer('Agreed', '85.00'));
    const line = await w.create(starting_values_fixture_js_1.PARTS, { line_number: '1', task: 'Fit', quantity: '2' }, { parent: job, item });
    /** The price as Ben reads it, and never the cost or the mark-up. */
    const price = async () => {
        const { values } = await read(starting_values_fixture_js_1.PARTS, line);
        strict_1.default.doesNotMatch(JSON.stringify([values, (await read(starting_values_fixture_js_1.JOBS, job)).values]), /(?<![\d.])(?:20|60)(?:\.0+)?(?![\d.])|plus/u);
        const said = values[starting_values_fixture_js_1.ITEM_PRICE];
        return said === undefined ? 'hidden' : Number(said);
    };
    await ship('Technicians see the price', shown_prices_fixture_js_1.showItemPrice);
    await t.test('no role of his reads the old table: 32.00', async () => {
        await technician(null, undefined, [`${OLD}_read`]);
        strict_1.default.equal(await price(), 32, 'hidden from everybody');
    });
    await t.test('his role reads it: hidden', async () => {
        await technician();
        strict_1.default.equal(await price(), 'hidden', 'the mark-up can be read');
    });
    await t.test('a second role alone reads it: hidden', async () => {
        await technician(null, `${OLD}_read`, [`${OLD}_read`]);
        strict_1.default.equal(await price(), 'hidden', 'the mark-up can be read');
    });
    await ship('The old table hidden too', (0, role_reads_fixture_js_1.hide)(OLD, UP_TO, PERCENT));
    await t.test('hidden from the role as well: 32.00', async () => {
        await technician();
        strict_1.default.equal(await price(), 32);
    });
}));
