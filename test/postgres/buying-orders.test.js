"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-565 (estimate 241 s)
/**
 * BUY-FROM-LIST-1 on PostgreSQL, through the pages: from the ready list "What to
 * order" and its button over the ticked rows (TICK-ACT-1) a person says how many
 * and from whom, reads one draft order for each supplier and confirms. The figures are worked out by hand:
 * to order = minimum (or level) - (usable + on order - promised) - on drafts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const buying_orders_js_1 = require("../helpers/buying-orders.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('BUY-FROM-LIST-1: what must be bought becomes one draft for each supplier, once', { timeout: 900_000 }, async (t) => {
    const base = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withoutOrderingFor)(), buying_orders_js_1.EXPECTED_FIELD);
    const buying = { ...buying_orders_js_1.BUYING, expected: buying_orders_js_1.EXPECTED };
    await (0, postgres_js_1.withEphemeralPostgres)('buying-orders', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)(base, buying), 'buying-orders', connection, pool);
        try {
            const p = (0, buying_orders_pages_js_1.buyingPages)(w, pool);
            const other = await w.made('party', {
                number: 'S-20',
                name: 'Supplier B',
                contact_summary: 'Agreed terms',
            });
            const filter = await w.item('FILTER', { reorder_point: '10' });
            const bolt = await w.item('BOLT', {
                preferred_supplier_id: other,
                lead_time_days: '7',
            });
            const seal = await w.item('SEAL', {
                reorder_point: '4',
                reorder_up_to: '20',
            });
            await w.item('PLENTY');
            // Three on the shelf, bought at 2.00.
            const first = await w.order('Order 1', [
                { item: filter, quantity: '3', rate: '2' },
            ]);
            await w.receive(await w.arrival('Truck 1', first.recordId, [
                {
                    item: filter,
                    quantity: '3',
                    origin: first.lines[0],
                    cost: '2',
                },
            ]));
            const without = await p.open();
            strict_1.default.equal(without.status, 200, without.text.slice(-800));
            const figures = (page, sku) => {
                const row = p.row(page, sku);
                return [
                    'To order',
                    'Will be there',
                    'Usable',
                    'On order',
                    'Promised',
                    'Minimum',
                    'Up to',
                    'On drafts already',
                    'Supplier',
                ].map((label) => row[label]);
            };
            strict_1.default.deepEqual(figures(without, 'FILTER'), [
                ...['7 EA', '3 EA', '3 EA', '0 EA', '0 EA', '10 EA'],
                ...['—', '—', 'Supplier A'],
            ]);
            // Four more on order, at 2.50: only three are missing.
            await w.order('Order 2', [
                { item: filter, quantity: '4', rate: '2.5' },
            ]);
            // Five are promised to a job, and nothing of it is here.
            await w.job('Job 1', [[bolt, '5']]);
            const page = await p.open();
            strict_1.default.deepEqual(figures(page, 'FILTER').slice(0, 5), [
                ...['3 EA', '7 EA', '3 EA', '4 EA', '0 EA'],
            ]);
            strict_1.default.deepEqual(figures(page, 'BOLT'), [
                ...['5 EA', '-5 EA', '0 EA', '0 EA', '5 EA', '—'],
                ...['—', '—', 'Supplier B'],
            ]);
            strict_1.default.equal(p.row(page, 'SEAL')['To order'], '20 EA');
            strict_1.default.doesNotMatch(page.text, /PLENTY/u);
            const ticked = [filter, bolt, seal];
            const asked = await p.ask(page, ticked);
            strict_1.default.equal(asked.status, 200, asked.text.slice(-800));
            // The last supplier, the preferred one, and none.
            strict_1.default.equal(asked.fields[`supplier_${filter}`], w.supplier);
            strict_1.default.equal(asked.fields[`supplier_${bolt}`], other);
            strict_1.default.equal(asked.fields[`supplier_${seal}`], '');
            await t.test('a tick and a supplier are asked for', async () => {
                const none = await p.ask(page, []);
                strict_1.default.equal(none.status, 422);
                strict_1.default.match(none.text, /Tick the rows first/u);
                const nobody = await p.read(await p.ask(page, [seal]));
                strict_1.default.equal(nobody.status, 422);
                strict_1.default.match(nobody.text, /Sample SEAL: choose a supplier/u);
                // What was ticked stays ticked, and is asked again.
                strict_1.default.equal(nobody.fields[`quantity_${seal}`], '20');
            });
            strict_1.default.equal(asked.fields[`quantity_${filter}`], '3');
            strict_1.default.equal(asked.fields[`price_${filter}`], '2.5');
            strict_1.default.match(asked.text, /Last CAD 2\.50 on \d{4}-\d\d-\d\d, Order 2/u);
            strict_1.default.equal(asked.fields[`price_${bolt}`], '');
            strict_1.default.match(asked.text, /No price from this supplier yet/u);
            strict_1.default.equal(asked.fields[`currency_${filter}`], 'CAD');
            // There is a place of the last order and none of the others.
            strict_1.default.equal(asked.fields.place, '');
            const before = await p.count();
            const refused = await p.read(asked, {
                [`supplier_${seal}`]: w.supplier,
            });
            strict_1.default.equal(refused.status, 422);
            strict_1.default.match(refused.text, /Sample BOLT: type its currency/u);
            const priceless = await p.read(asked, {
                [`supplier_${seal}`]: w.supplier,
                [`currency_${bolt}`]: 'CAD',
            });
            strict_1.default.match(priceless.text, /Sample BOLT: type the price of one\. No price from this supplier yet/u);
            strict_1.default.equal(await p.count(), before, 'a refused form made something');
            const typed = {
                [`supplier_${seal}`]: w.supplier,
                [`currency_${bolt}`]: 'CAD',
                [`price_${bolt}`]: '0.335',
                [`price_${seal}`]: '1',
                // The person orders fewer than the level asks for.
                [`quantity_${seal}`]: '12',
            };
            const nowhere = await p.read(asked, typed);
            strict_1.default.match(nowhere.text, /Supplier B: choose where it is to be delivered/u);
            const review = await p.read(asked, { ...typed, place: w.main });
            strict_1.default.equal(review.status, 200, review.text.slice(-1200));
            // 7.50 and 12.00 for one supplier; 5 at 0.335 are 1.675, half to even.
            strict_1.default.match(review.text, /3 rows, CAD 21\.18/u);
            strict_1.default.match(review.text, /Supplier A: CAD 19\.50/u);
            strict_1.default.match(review.text, /Supplier B: CAD 1\.68/u);
            // Seven days for the bolts; of the others no lead time is known.
            strict_1.default.match(review.text, new RegExp(`Supplier B ${(0, part_for_record_designs_js_1.companyDay)()}”, to [^.]*, expected on ${(0, part_for_record_designs_js_1.companyDay)(7)}\\.`, 'u'));
            strict_1.default.doesNotMatch(review.text, new RegExp(`Supplier A ${(0, part_for_record_designs_js_1.companyDay)()}”[^.]*expected on`, 'u'));
            strict_1.default.match(review.text, /They stay drafts: nothing is sent/u);
            strict_1.default.equal(await p.count(), before, 'only looking made something');
            const made = await p.confirm(review);
            strict_1.default.equal(made.status, 200, made.text.slice(-1200));
            strict_1.default.match(made.text, /Done: 3 rows, CAD 21\.18/u);
            const name = (supplier) => `${supplier} ${(0, part_for_record_designs_js_1.companyDay)()}`;
            strict_1.default.deepEqual((await p.stored(filter)).at(-1), {
                name: name('Supplier A'),
                currency: 'CAD',
                quantity: '3',
                price: '2.5',
                amount: '7.50',
                unit: 'EA',
                supplier: w.supplier,
                place: w.main,
                expected: null,
                state: 'draft',
            });
            strict_1.default.deepEqual(await p.stored(bolt), [
                {
                    name: name('Supplier B'),
                    currency: 'CAD',
                    quantity: '5',
                    price: '0.335',
                    // 1.675, half to even.
                    amount: '1.68',
                    unit: 'EA',
                    supplier: other,
                    place: w.main,
                    expected: (0, part_for_record_designs_js_1.companyDay)(7),
                    state: 'draft',
                },
            ]);
            const after = await p.count();
            await t.test('the same form sent again answers the same', async () => {
                const same = await p.confirm(review);
                strict_1.default.equal(same.status, 200, same.text.slice(-800));
                strict_1.default.match(same.text, /Done before.*it was done then\. Nothing was done again\./u);
                for (const supplier of ['Supplier A', 'Supplier B'])
                    strict_1.default.ok(same.text.includes(name(supplier)), same.text);
                strict_1.default.equal(await p.count(), after, 'a second press ordered twice');
            });
            await t.test('what a draft has is not offered again', async () => {
                const now = await p.open();
                strict_1.default.deepEqual(figures(now, 'FILTER').slice(0, 8), [
                    ...['0 EA', '7 EA', '3 EA', '4 EA', '0 EA', '10 EA', '—'],
                    `3 EA on ${name('Supplier A')}`,
                ]);
                strict_1.default.equal(p.box(now, filter), false);
                // Twelve of twenty stand on the draft.
                strict_1.default.equal(p.row(now, 'SEAL')['To order'], '8 EA');
                const stale = await p.read(await p.ask(page, [seal]));
                strict_1.default.equal(stale.status, 422, 'no supplier was chosen');
            });
            await t.test('a page read before somebody else ordered makes nothing', async () => {
                const old = {
                    ...review,
                    sent: { ...review.sent, tickKey: (0, node_crypto_1.randomUUID)() },
                };
                const late = await p.confirm(old);
                strict_1.default.equal(late.status, 422);
                strict_1.default.match(late.text, /Sample FILTER ?: it changed, was done or was taken off/u);
                strict_1.default.equal(await p.count(), after, 'the same need was ordered twice');
                // Without the bought item no currency is known, so it is asked;
                // a page that is asked again drops what is not missing any more.
                strict_1.default.match(late.text, /Sample SEAL: type its currency/u);
                strict_1.default.equal(late.fields[`quantity_${filter}`], undefined);
                // The person asked for twelve, and is told that eight are missing.
                const again = await p.read(late, {
                    [`currency_${seal}`]: 'CAD',
                });
                strict_1.default.match(again.text, /1 row, CAD 12\.00/u);
                strict_1.default.match(again.text, /Sample SEAL: 8 EA has to be ordered now/u);
                strict_1.default.equal(await p.count(), after);
            });
            await t.test('opened, it counts as on order and leaves the list', async () => {
                const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${w.table(buying_orders_js_1.BUYING.entity).name} WHERE ${w.table(buying_orders_js_1.BUYING.entity).column(`northstar.app:field.${part_for_record_designs_js_1.ORDER}_name`)} = $1`, [name('Supplier A')]);
                await w.move(part_for_record_designs_js_1.ORDER, rows[0].id, 'open');
                const now = await p.open();
                strict_1.default.deepEqual(figures(now, 'FILTER').slice(0, 8), [
                    ...['0 EA', '10 EA', '3 EA', '7 EA', '0 EA', '10 EA'],
                    ...['—', '—'],
                ]);
                strict_1.default.equal(p.box(now, filter), false);
                // Twelve of twenty are coming: above its minimum of four, so the
                // tick of a page read before is not taken over.
                const gone = await p.ask(page, [seal]);
                strict_1.default.equal(gone.status, 422);
                strict_1.default.match(gone.text, /Nothing more has to be ordered/u);
            });
            await t.test('what another company drafts or pays is not counted or shown', async () => {
                const belt = await w.item('BELT', { reorder_point: '2' });
                const elsewhere = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('legal_entity_create', {
                    recordId: elsewhere,
                    relations: {},
                    values: {
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_name`]: 'Second company',
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_code`]: 'SECOND',
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_is_default`]: false,
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_status`]: `${part_for_record_designs_js_1.ns}option.legal_entity_status_active`,
                    },
                }));
                const there = async (name) => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    for (const [local, id, values, relations] of [
                        [
                            part_for_record_designs_js_1.ORDER,
                            recordId,
                            { name, currency: 'CAD' },
                            { supplier: w.supplier, location: w.main },
                        ],
                        [
                            `${part_for_record_designs_js_1.ORDER}_lines`,
                            (0, node_crypto_1.randomUUID)(),
                            {
                                line_number: '1',
                                description: 'Entry',
                                requested: '2',
                                unit: 'EA',
                                unit_rate: '99',
                                amount: '198',
                            },
                            { parent: recordId, product: belt },
                        ],
                    ])
                        w.succeeded(await w.world.invoke(`${local}_create`, {
                            recordId: id,
                            legalEntityId: elsewhere,
                            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                                (0, part_for_record_designs_js_1.field)(`${local}_${k}`),
                                v,
                            ])),
                            relations: Object.fromEntries(Object.entries(relations).map(([k, v]) => [
                                (0, part_for_record_designs_js_1.relation)(`${local}_${k}`),
                                v,
                            ])),
                        }));
                    return recordId;
                };
                await there('Draft elsewhere');
                const placed = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER));
                const paid = await there('Order elsewhere');
                // Its stage only: this world presses moves in one company.
                await pool.query(`UPDATE ${placed.name} SET ${(0, buying_orders_pages_js_1.stageColumn)(w)} = $2 WHERE record_id = $1`, [paid, `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.ORDER}_open`]);
                const here = await p.open();
                const row = p.row(here, 'BELT');
                strict_1.default.equal(`${row['On drafts already']}, ${row['To order']}`, '—, 2 EA', 'another company’s draft covers this one’s need');
                const own = await p.read(await p.ask(here, [belt]), {
                    [`supplier_${belt}`]: w.supplier,
                    [`currency_${belt}`]: 'CAD',
                    place: w.main,
                });
                strict_1.default.match(own.text, /Sample BELT: type the price of one/u);
                strict_1.default.doesNotMatch(own.text, /99|elsewhere/u);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
