"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-310 (estimate 358 s)
/**
 * PROOF-1, SCENARIOS-MAKE.md 3 to 9, 14, 15 and 18: hours, sizes, prices of
 * parts, a section priced or typed, extras, and how long a section takes, on
 * PostgreSQL. Every expected figure is the scenario's own. JOB-RIGHT-1 cured 9
 * and 14: the owner says that a labour type can end, and what stays agreed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_make_price_js_1 = require("../helpers/proof-make-price.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('making to order, prices', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof-make-price', proof_make_price_js_1.PRICE_STEPS, async (w) => {
        const { fill, shown, lines } = (0, proof_make_price_js_1.reads)(w);
        const customer = await w.party('Alder');
        const job = (name) => w.create(proof_make_price_js_1.JOB, { name }, { customer });
        const section = async (of, values) => w.create(proof_make_price_js_1.SECTION, { name: 'Section', ...values }, { job: of });
        let next = 0;
        const line = (type, parent, values, links = {}) => w.create(type, { line_number: String((next += 1)), ...values }, { parent, ...links });
        const remove = async (type, id) => w.tried(`${type}_archive`, await w.onRecord(type, id));
        const money = async (type, id, name) => Number(await shown(type, id, name)).toFixed(2);
        const priceOf = (id) => money(proof_make_price_js_1.SECTION, id, 'section_price');
        const jobPrice = (id) => money(proof_make_price_js_1.JOB, id, 'job_price');
        const gate = await job('Gate');
        await t.test('3 hours and labour price', async () => {
            const s = await section(gate, {});
            const weld = await line(proof_make_price_js_1.TASK, s, {
                task: 'Weld',
                quantity: '24',
                hours_each: '0.35',
                rate: '62.5',
            });
            const fit = await line(proof_make_price_js_1.TASK, s, {
                task: 'Fit',
                quantity: '5',
                hours_each: '0.25',
                rate: '47.3',
            });
            const row = async (id) => [
                await shown(proof_make_price_js_1.TASK, id, 'hours'),
                await shown(proof_make_price_js_1.TASK, id, 'price'),
            ];
            strict_1.default.deepEqual(await row(weld), ['8.40', '525.00']);
            strict_1.default.deepEqual(await row(fit), ['1.25', '59.13']);
            await w.edit(proof_make_price_js_1.TASK, weld, { quantity: '0' });
            strict_1.default.deepEqual(await row(weld), ['0.00', '0.00']);
            await w.edit(proof_make_price_js_1.TASK, weld, { quantity: '24' });
            strict_1.default.deepEqual(await row(weld), ['8.40', '525.00']);
        });
        // The library section "Rail", its tasks and its material.
        const lib = await w.create(proof_make_price_js_1.LIBRARY, { name: 'Rail' });
        const list = await w.create(proof_make_price_js_1.STOCK_LIST, { name: 'Rail' });
        const entry = (values) => line(`${proof_make_price_js_1.LIBRARY}_lines`, lib, { rate: '62.5', ...values });
        const weld = await entry({ task: 'Weld', per_metre: '0.35' });
        await entry({ task: 'Set-up', fixed_hours: '2' });
        await entry({ task: 'End caps', per_cap: '0.1' });
        const tube = await line(`${proof_make_price_js_1.STOCK_LIST}_lines`, list, {
            material: 'Tube',
            per_metre: '1.25',
            price_each: '3.2',
        });
        const rail = async () => {
            const s = await w.create(proof_make_price_js_1.SIZED, { name: 'Rail', metres: '24', caps: '6', times: '1' }, { from_the_library: lib, materials_from: list });
            await fill(proof_make_price_js_1.SIZED, s, 'from_the_library');
            await fill(proof_make_price_js_1.SIZED, s, 'materials_from');
            return s;
        };
        const cells = async (type, id, names) => {
            const rows = await lines(type, id);
            return Promise.all(rows.map(async (row) => (await Promise.all(names.map((name) => shown(type, row.recordId, name)))).join(' '))).then((all) => all.sort());
        };
        const sized = async (s) => [
            ...(await cells(`${proof_make_price_js_1.SIZED}_lines`, s, ['task', 'hours'])),
            ...(await cells(`${proof_make_price_js_1.SIZED}_materials`, s, ['quantity', 'price'])),
        ];
        const at24 = ['End caps 0.60', 'Set-up 2.00', 'Weld 8.40'];
        await t.test('4 sizes fill the tasks and materials', async () => {
            const s = await rail();
            strict_1.default.deepEqual(await sized(s), [...at24, '30.0000 96.00']);
            await w.edit(proof_make_price_js_1.SIZED, s, { metres: '26' });
            strict_1.default.deepEqual(await sized(s), [
                'End caps 0.60',
                'Set-up 2.00',
                'Weld 9.10',
                '32.5000 104.00',
            ]);
            // Undo: 24 again, and a price typed on a line stays as typed.
            const [material] = await lines(`${proof_make_price_js_1.SIZED}_materials`, s);
            await w.edit(`${proof_make_price_js_1.SIZED}_materials`, material.recordId, {
                price_each: '4',
            });
            await w.edit(proof_make_price_js_1.SIZED, s, { metres: '24' });
            strict_1.default.deepEqual(await sized(s), [...at24, '30.0000 120.00']);
            // Pressed twice by mistake: nothing is added.
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(fill(proof_make_price_js_1.SIZED, s, 'from_the_library')), /lineFill\.sourceAlreadyFilled/u);
            // Removed line by line, then the section; the library is untouched.
            for (const type of [`${proof_make_price_js_1.SIZED}_lines`, `${proof_make_price_js_1.SIZED}_materials`])
                for (const { recordId } of await lines(type, s))
                    strict_1.default.equal(await remove(type, recordId), 'succeeded');
            strict_1.default.equal(await remove(proof_make_price_js_1.SIZED, s), 'succeeded');
            strict_1.default.equal((await lines(`${proof_make_price_js_1.LIBRARY}_lines`, lib)).length, 3);
        });
        await t.test('5 prices stay as quoted', async () => {
            const amounts = async (s) => [
                ...(await cells(`${proof_make_price_js_1.SIZED}_lines`, s, ['task', 'price'])).filter((one) => one.startsWith('Weld')),
                ...(await cells(`${proof_make_price_js_1.SIZED}_materials`, s, ['price'])),
            ];
            const first = await rail();
            await w.edit(`${proof_make_price_js_1.LIBRARY}_lines`, weld, { rate: '70' });
            await w.edit(`${proof_make_price_js_1.STOCK_LIST}_lines`, tube, { price_each: '4' });
            for (const row of await lines(`${proof_make_price_js_1.SIZED}_lines`, first))
                await w.edit(`${proof_make_price_js_1.SIZED}_lines`, row.recordId, { note: 'By hand' });
            strict_1.default.deepEqual(await amounts(first), ['Weld 525.00', '96.00']);
            const second = await rail();
            strict_1.default.deepEqual(await amounts(second), ['Weld 588.00', '120.00']);
            // Undo: the old prices again; the second quote keeps its own.
            await w.edit(`${proof_make_price_js_1.LIBRARY}_lines`, weld, { rate: '62.5' });
            await w.edit(`${proof_make_price_js_1.STOCK_LIST}_lines`, tube, { price_each: '3.2' });
            strict_1.default.deepEqual(await amounts(await rail()), ['Weld 525.00', '96.00']);
            strict_1.default.deepEqual(await amounts(second), ['Weld 588.00', '120.00']);
        });
        await t.test('6 which price a part gets', async () => {
            const part = (cost, listed, own) => w.create(proof_make_price_js_1.PART, {
                name: 'Part',
                cost,
                ...(listed && { list_price: listed }),
                ...(own && { customer_price: own }),
            });
            const latch = await part('10', '16', '18');
            for (const [id, price] of [
                [latch, '18.00'],
                [await part('10', '12'), '15.00'],
                [await part('40', '55'), '55.00'],
                [await part('150'), '150.00'],
                [await part('20'), '30.00'],
                [await part('20.01'), '26.01'],
            ])
                strict_1.default.equal(await money(proof_make_price_js_1.PART, id, 'price'), price);
            await w.edit(proof_make_price_js_1.PART, latch, { customer_price: null });
            strict_1.default.equal(await money(proof_make_price_js_1.PART, latch, 'price'), '16.00');
        });
        await t.test('7 outside work has its own cost and price', async () => {
            const s = await section(gate, {});
            const both = async () => [
                await priceOf(s),
                await money(proof_make_price_js_1.SECTION, s, 'outside_cost'),
            ];
            const work = await line(proof_make_price_js_1.OUTSIDE, s, {
                work: 'Coating',
                cost: '102',
                price: '140',
            });
            strict_1.default.deepEqual(await both(), ['140.00', '102.00']);
            await w.edit(proof_make_price_js_1.OUTSIDE, work, { cost: '110' });
            strict_1.default.deepEqual(await both(), ['140.00', '110.00']);
            await w.edit(proof_make_price_js_1.OUTSIDE, work, { cost: '102', price: '150' });
            strict_1.default.deepEqual(await both(), ['150.00', '102.00']);
            strict_1.default.equal(await remove(proof_make_price_js_1.OUTSIDE, work), 'succeeded');
            strict_1.default.deepEqual(await both(), ['0.00', '0.00']);
        });
        await t.test('8 a section price, worked out or typed', async () => {
            const two = await job('Two sections');
            const s = await section(two, {});
            await line(proof_make_price_js_1.TASK, s, {
                task: 'Weld',
                quantity: '24',
                hours_each: '0.35',
                rate: '62.5',
            });
            await line(proof_make_price_js_1.MATERIAL, s, {
                material: 'Hinge',
                quantity: '2',
                price_each: '45',
            });
            await line(proof_make_price_js_1.MATERIAL, s, {
                material: 'Tube',
                quantity: '30',
                price_each: '3.2',
            });
            await line(proof_make_price_js_1.OUTSIDE, s, { work: 'Coating', cost: '102', price: '140' });
            for (const [typed, price] of [
                [undefined, '851.00'],
                ['800', '800.00'],
                ['0', '0.00'],
                [null, '851.00'],
            ]) {
                if (typed !== undefined)
                    await w.edit(proof_make_price_js_1.SECTION, s, { typed_price: typed });
                strict_1.default.equal(await priceOf(s), price);
            }
            await w.move(proof_make_price_js_1.SECTION, s, 'include');
            const second = await section(two, { typed_price: '400' });
            await w.move(proof_make_price_js_1.SECTION, second, 'include');
            strict_1.default.equal(await jobPrice(two), '1251.00');
            const said = await remove(proof_make_price_js_1.SECTION, second);
            t.diagnostic(`8, archiving an included section: ${said}`);
            strict_1.default.equal(said, 'succeeded');
            strict_1.default.equal(await jobPrice(two), '851.00');
        });
        await t.test('9 a labour type ends without changing old work', async () => {
            const bench = await w.create(proof_make_price_js_1.LABOUR, { name: 'Bench', rate: '62.5' });
            t.diagnostic(`9, a second Bench: ${await (0, proof_hire_stock_js_1.refusal)(w.create(proof_make_price_js_1.LABOUR, { name: 'Bench', rate: '70' }))}`);
            strict_1.default.notEqual(await (0, proof_hire_stock_js_1.refusal)(w.create(proof_make_price_js_1.LABOUR, { name: 'Bench', rate: '70' })), 'done');
            const s = await section(gate, {});
            const use = (task) => line(proof_make_price_js_1.TASK, s, { task, quantity: '24', hours_each: '0.35', rate: '62.5' }, { labour_type: bench });
            const quoted = await use('Weld');
            const { revision } = await w.world.read(proof_make_price_js_1.LABOUR, bench);
            const archived = await remove(proof_make_price_js_1.LABOUR, bench);
            t.diagnostic(`9, archiving a labour type in use: ${archived}`);
            strict_1.default.equal(await shown(proof_make_price_js_1.TASK, quoted, 'price'), '525.00');
            strict_1.default.equal(archived, 'succeeded');
            // Nobody can choose it for a new line; the old one is still worked with.
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(use('Grind')), /MODULE_RELATION_VIOLATION/u);
            await w.edit(proof_make_price_js_1.TASK, quoted, { quantity: '48' });
            strict_1.default.equal(await shown(proof_make_price_js_1.TASK, quoted, 'price'), '1050.00');
            strict_1.default.match(await w.page(proof_make_price_js_1.SECTION, s), /Bench/u);
            await w.edit(proof_make_price_js_1.TASK, quoted, { quantity: '24' });
            // A line taken off by mistake comes back with it.
            const stood = await w.revision(proof_make_price_js_1.TASK, quoted);
            strict_1.default.equal(await remove(proof_make_price_js_1.TASK, quoted), 'succeeded');
            strict_1.default.equal(await w.tried(`${proof_make_price_js_1.TASK}_restore`, {
                recordId: quoted,
                expectedRevision: stood + 1,
            }), 'succeeded');
            strict_1.default.equal(await shown(proof_make_price_js_1.TASK, quoted, 'price'), '525.00');
            strict_1.default.equal(await w.tried(`${proof_make_price_js_1.LABOUR}_restore`, {
                recordId: bench,
                expectedRevision: revision + 1,
            }), 'succeeded');
            await use('Grind');
        });
        const agreed = async () => {
            const id = await job('Agreed');
            const north = await section(id, { typed_price: '10000' });
            await w.move(proof_make_price_js_1.SECTION, north, 'include');
            await w.move(proof_make_price_js_1.JOB, id, 'agree');
            return { id, north };
        };
        await t.test('15 an extra is asked, approved or declined', async () => {
            const { id } = await agreed();
            const extra = await section(id, { typed_price: '700' });
            for (const [move, price] of [
                ['ask', '10000.00'],
                ['approve', '10700.00'],
                ['back_to_waiting', '10000.00'],
                ['decline', '10000.00'],
                ['ask_again', '10000.00'],
                ['approve', '10700.00'],
            ]) {
                await w.move(proof_make_price_js_1.SECTION, extra, move);
                strict_1.default.equal(await jobPrice(id), price, move);
            }
        });
        await t.test('14 what was agreed is locked', async () => {
            const { id, north } = await agreed();
            const said = {
                price: await (0, proof_hire_stock_js_1.refusal)(w.edit(proof_make_price_js_1.SECTION, north, { typed_price: '9000' })),
                ordinary: await (0, proof_hire_stock_js_1.refusal)((async () => w.move(proof_make_price_js_1.SECTION, await section(id, { typed_price: '1' }), 'include'))()),
            };
            t.diagnostic(`14: ${JSON.stringify(said)}`);
            strict_1.default.notEqual(said.price, 'done');
            strict_1.default.match(said.ordinary, /MODULE_/u);
            strict_1.default.equal(await jobPrice(id), '10000.00');
            // Undo: back to a quote.
            await w.move(proof_make_price_js_1.JOB, id, 'back_to_quote');
            await w.move(proof_make_price_js_1.SECTION, await section(id, { typed_price: '1' }), 'include');
            strict_1.default.equal(await jobPrice(id), '10001.00');
        });
        await t.test('14 an agreed section cannot be removed', async () => {
            const { id, north } = await agreed();
            const task = await (0, proof_hire_stock_js_1.refusal)(line(proof_make_price_js_1.TASK, north, {
                task: 'Weld',
                quantity: '1',
                hours_each: '1',
                rate: '1',
            }));
            const said = await remove(proof_make_price_js_1.SECTION, north);
            t.diagnostic(`14, archiving an agreed section: ${said}`);
            for (const one of [said, task])
                strict_1.default.match(one, /MODULE_RECORD_KEPT.*stays as it was agreed/su);
            strict_1.default.equal(await jobPrice(id), '10000.00');
            // Undo: a quote again, and it can be taken off.
            await w.move(proof_make_price_js_1.JOB, id, 'back_to_quote');
            strict_1.default.equal(await remove(proof_make_price_js_1.SECTION, north), 'succeeded');
            strict_1.default.equal(await jobPrice(id), '0.00');
        });
        await t.test('18 how long a section takes', async () => {
            const days = async (s) => Number(await shown(proof_make_price_js_1.SECTION, s, 'days'));
            for (const [hours, people, aDay, typed, expected] of [
                ['26', '2', '8', null, 2],
                ['3', '1', '8', null, 1],
                ['30', '2', '7.5', null, 2],
                ['26', '2', '8', '5', 5],
            ]) {
                const s = await section(gate, {
                    people,
                    hours_a_day: aDay,
                    ...(typed && { typed_days: typed }),
                });
                await line(proof_make_price_js_1.TASK, s, {
                    task: 'Work',
                    quantity: '1',
                    hours_each: hours,
                    rate: '1',
                });
                strict_1.default.equal(await days(s), expected);
                if (!typed)
                    continue;
                await w.edit(proof_make_price_js_1.SECTION, s, { typed_days: null });
                strict_1.default.equal(await days(s), 2);
            }
        });
    });
});
