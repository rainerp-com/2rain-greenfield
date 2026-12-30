"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-689 (estimate 240 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: the price of a line that stands on a drafted
 * or an issued invoice does not move with its quantity: the note says what it
 * would be. One on no invoice is asked again. The customer stands on the line
 * itself here.
 *
 * Jobs, their lines and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billed_charge_fixture_js_1 = require("../helpers/billed-charge-fixture.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const line_prices_world_js_1 = require("../helpers/line-prices-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const starting_billed_steps_js_1 = require("../helpers/starting-billed-steps.js");
const PRICE = `${starting_billed_steps_js_1.LINES}_piece_price`;
const link = (label, target) => ({
    kind: 'addLink',
    entity: billed_charge_fixture_js_1.CHARGE.jobLines,
    label,
    target: (0, line_prices_fixture_js_1.entity)(target),
});
const PIECES = [
    {
        name: 'Pieces of an item, for an account',
        draft: () => ({
            kind: 'changeSet',
            patches: [
                link('Article', 'item'),
                link('Account', 'party'),
                ...[
                    { label: 'Pieces', type: 'decimal', scale: 2 },
                    {
                        label: 'Piece price',
                        type: 'money',
                        currency: { kind: 'stored', fieldId: (0, line_prices_fixture_js_1.field)('custom_job_currency') },
                    },
                ].map((one) => ({
                    kind: 'addField',
                    entity: billed_charge_fixture_js_1.CHARGE.jobLines,
                    field: one,
                })),
                {
                    kind: 'declareStartingValue',
                    entity: billed_charge_fixture_js_1.CHARGE.jobLines,
                    fieldId: (0, line_prices_fixture_js_1.field)(PRICE),
                    from: `priceLists ${(0, line_prices_fixture_js_1.relation)(`${starting_billed_steps_js_1.LINES}_article`)}`,
                    quantityField: (0, line_prices_fixture_js_1.field)(`${starting_billed_steps_js_1.LINES}_pieces`),
                    whose: (0, line_prices_fixture_js_1.relation)(`${starting_billed_steps_js_1.LINES}_account`),
                    day: 'today',
                },
            ],
        }),
    },
];
(0, node_test_1.default)('a billed line keeps its price', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('line-prices-billed', [...starting_billed_steps_js_1.SETUP, ...PIECES], async (w) => {
    await w.books();
    const p = (0, line_prices_world_js_1.pricesWorld)(w);
    const [account, bolt] = [await w.party('Plain'), await p.item('Bolt')];
    await p.priceList('A', {
        of: bolt,
        prices: [
            ['1', '10'],
            ['10', '9'],
        ],
        customers: [account],
    });
    const client = await w
        .press('custom_client_create', {
        recordId: '7a000000-0000-4000-8000-000000000001',
        values: { [(0, line_prices_fixture_js_1.field)('custom_client_name')]: 'Acme' },
        relations: {},
    })
        .then(() => '7a000000-0000-4000-8000-000000000001');
    const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const job = await w.create('custom_job', { name: 'Pump', currency: 'CAD' }, { client });
    let lines = 0;
    /** Once the amount is worked out nobody types it. */
    let ruled = false;
    const line = ({ article = bolt, ...more } = {}) => {
        lines += 1;
        return w.create(starting_billed_steps_js_1.LINES, {
            line_number: String(lines),
            item: 'Bolts',
            done_on: today,
            ...(ruled ? {} : { amount: '150' }),
            pieces: '12',
            ...more,
        }, { parent: job, article, account });
    };
    const bill = async () => {
        const done = await w.press('custom_job_invoice_generate', await w.onRecord('custom_job', job));
        return done.capabilityResult.documentId;
    };
    const shown = async (id) => {
        const { values } = await w.world.read(starting_billed_steps_js_1.LINES, id);
        return [
            Number(values[(0, line_prices_fixture_js_1.field)(PRICE)]),
            String(values[(0, line_prices_fixture_js_1.field)(`${PRICE}_comes_from`)]),
        ];
    };
    const issued = await line();
    strict_1.default.equal(await w.issue('custom_invoice', await bill(), today), 'succeeded');
    const drafted = await line();
    await bill();
    const free = await line();
    const before = [9, 'Price list “A”, from 10'];
    await t.test('on no invoice: 12 to 8 asks again', async () => {
        strict_1.default.deepEqual(await shown(free), before);
        await w.edit(starting_billed_steps_js_1.LINES, free, { pieces: '8' });
        strict_1.default.deepEqual(await shown(free), [10, 'Price list “A”']);
    });
    await t.test('on a draft and on an issued one it stays', async () => {
        for (const [id, why] of [
            [drafted, /1\.00 more/u],
            [issued, /on an issued bill, so it stays at 9\.00.*1\.00 more/u],
        ]) {
            strict_1.default.deepEqual(await shown(id), before);
            await w.edit(starting_billed_steps_js_1.LINES, id, { pieces: '8' });
            const [price, note] = await shown(id);
            strict_1.default.equal(price, 9);
            strict_1.default.match(note, why);
        }
    });
    await w.ship([
        {
            name: 'What the pieces come to',
            draft: () => ({
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: billed_charge_fixture_js_1.CHARGE.jobLines,
                value: {
                    kind: 'derived',
                    fieldId: (0, line_prices_fixture_js_1.field)(`${starting_billed_steps_js_1.LINES}_amount`),
                    savedRecords: 'keep',
                    expression: {
                        kind: 'arithmetic',
                        operator: 'multiply',
                        left: { kind: 'field', fieldId: (0, line_prices_fixture_js_1.field)(`${starting_billed_steps_js_1.LINES}_pieces`) },
                        right: { kind: 'field', fieldId: (0, line_prices_fixture_js_1.field)(PRICE) },
                    },
                },
            }),
        },
    ]);
    ruled = true;
    const amount = async (id) => {
        const { values } = await w.world.read(starting_billed_steps_js_1.LINES, id);
        const value = values[(0, line_prices_fixture_js_1.field)(`${starting_billed_steps_js_1.LINES}_amount`)];
        return value === null || value === undefined ? null : Number(value);
    };
    await t.test('an amount left empty is never left off a bill quietly', async () => {
        const id = await line({ article: await p.item('No price') });
        strict_1.default.equal(await amount(id), null);
        const done = await w.press('custom_job_invoice_generate', await w.onRecord('custom_job', job));
        // The bill is drafted for the rest, and names the line it left out.
        strict_1.default.match(JSON.stringify(done.capabilityResult), /is blank and was not billed/u);
        await w.edit(starting_billed_steps_js_1.LINES, id, { piece_price: '5' });
        strict_1.default.equal(await amount(id), 60);
    });
}));
