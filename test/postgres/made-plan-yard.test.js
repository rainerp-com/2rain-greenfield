"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-542 (estimate 230 s)
/**
 * MADE-PLAN-1, parts 1 and 2, in a second trade: a rental yard puts kits for
 * its own fleet together. By hand: 5 kits wanted, 1 on the shelf, 1 being laid
 * out by a draft: 3 to make, of 2 lamps and 4 cables each. A stage nobody gave
 * a meaning, or only a colour, counts for nothing; a shortcut opens a build
 * like the long way does, and each keeps its plan.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const made_plan_yard_js_1 = require("../helpers/made-plan-yard.js");
const made_plan_world_js_1 = require("../helpers/made-plan-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-PLAN-1 in a rental yard: kits for its own fleet, planned and costed', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-plan-yard', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)((0, made_plan_yard_js_1.yardDesign)(), undefined, 'plan'), 'made-plan-yard', connection, pool);
        try {
            const { books } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
            const [kits, repairs] = [made_plan_yard_js_1.KIT, made_plan_yard_js_1.REPAIR].map((type) => (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${type}_lines`)));
            await books.enable(repairs.issueOperationId);
            const p = (0, buying_orders_pages_js_1.buyingPages)(w, pool, 'plan');
            const m = (0, made_plan_world_js_1.madeSteps)(w);
            const figures = (page, sku) => {
                const row = p.row(page, sku);
                return [
                    'Needed for made parts',
                    'On hand',
                    'Promised',
                    'On the way',
                    'On drafts',
                    'Missing',
                ].map((label) => row[label].split(' EA')[0]);
            };
            const build = async (name, sets, contents) => {
                const { recordId } = await w.world.create(made_plan_yard_js_1.KIT, { name, sets, ready_on: (0, part_for_record_designs_js_1.companyDay)(20) }, { location: w.main, kit });
                for (const [k, [product, count, unit]] of contents.entries())
                    await w.world.create(`${made_plan_yard_js_1.KIT}_lines`, {
                        line_number: String(k + 1),
                        description: 'Content',
                        count,
                        unit: unit ?? 'EA',
                    }, { parent: recordId, product });
                return recordId;
            };
            const kit = await w.item('SITE-LIGHT', { lead_time_days: '1' });
            const lamp = await w.item('LAMP', {
                lead_time_days: '3',
                standard_cost_cad: '20',
            });
            const cable = await w.item('CABLE', { standard_cost_cad: '1.5' });
            await m.partsList('Site light kit', kit, [
                [lamp, '2'],
                [cable, '4'],
            ], { usual_one: true });
            await m.stock(kit, '1', '50');
            await m.stock(cable, '10', '1.5');
            await m.sale('Fair', [[kit, '5']], (0, part_for_record_designs_js_1.companyDay)(20));
            const first = await build('Kits, first', '1', [
                [lamp, '2'],
                [cable, '4'],
            ]);
            await t.test('only the stages the design names count', async () => {
                const drafted = await p.open();
                strict_1.default.deepEqual(figures(drafted, 'SITE-LIGHT'), [
                    '0',
                    '1',
                    '5',
                    '1',
                    '0',
                    '3',
                ]);
                // 4 kits' worth: the draft's own lines, and 3 more kits.
                strict_1.default.deepEqual(figures(drafted, 'LAMP'), [
                    '8',
                    '0',
                    '0',
                    '0',
                    '0',
                    '8',
                ]);
                strict_1.default.deepEqual(figures(drafted, 'CABLE'), [
                    '16',
                    '10',
                    '0',
                    '0',
                    '0',
                    '6',
                ]);
                strict_1.default.equal(p.row(drafted, 'LAMP')['Order or start by'], (0, part_for_record_designs_js_1.companyDay)(16));
                for (const move of ['lay_out', 'wait']) {
                    await w.move(made_plan_yard_js_1.KIT, first, move);
                    const page = await p.open();
                    strict_1.default.deepEqual(figures(page, 'SITE-LIGHT').slice(3), ['0', '0', '4'], `after ${move} a stage nobody named counts`);
                    strict_1.default.match(page.text, /“Kit builds” count there in the stage a new one starts in and in the stages whose lines are promised, in no other/u);
                }
                await w.move(made_plan_yard_js_1.KIT, first, 'go_on');
                strict_1.default.deepEqual(figures(await p.open(), 'SITE-LIGHT').slice(3), [
                    '1',
                    '0',
                    '3',
                ]);
                strict_1.default.deepEqual(figures(await p.open(), 'LAMP').slice(0, 3), [
                    '6',
                    '0',
                    '2',
                ]);
            });
            const standing = async (id) => (await w.world.read(made_plan_yard_js_1.KIT, id)).costPlan;
            await t.test('opened the long way or by the shortcut, a build keeps its plan', async () => {
                const { plan } = await standing(first);
                // 2 lamps at 20.00 and 4 cables at 1.50.
                strict_1.default.deepEqual(plan.lines.map((l) => l.minor).sort(), [
                    '4000',
                    '600',
                ]);
                const short = await build('Kits, second', '1', [
                    [lamp, '2'],
                    [cable, '2', 'BOX'],
                ]);
                await w.move(made_plan_yard_js_1.KIT, short, 'lay_out');
                strict_1.default.equal((await standing(short)).plan, null);
                await w.move(made_plan_yard_js_1.KIT, short, 'start');
                strict_1.default.deepEqual((await standing(short)).plan.lines.find((l) => l.item === cable), { item: cable, quantity: '2', left: 'unit', measure: 'BOX' }, 'boxes are planned as if they were cables');
                // The design names the unit of these lines, so Take refuses.
                await strict_1.default.rejects(w.press(kits.takeOperationId, { recordId: short }));
                // Nor does the plan for made parts count them; it names the line.
                strict_1.default.match((await p.open()).text, /2 BOX on Kits, second cannot be counted in EA/u);
                await w.move(made_plan_yard_js_1.KIT, short, 'cancel');
                // Another way to write the same unit is the same unit.
                const typed = await build('Kits, third', '1', [
                    [cable, '4', ' ea'],
                ]);
                await w.move(made_plan_yard_js_1.KIT, typed, 'lay_out');
                await w.move(made_plan_yard_js_1.KIT, typed, 'start');
                strict_1.default.deepEqual((await standing(typed)).plan.lines.map((l) => l.minor), ['600']);
            });
            await t.test('where the design names no unit, a field called Unit means nothing', async () => {
                const bolt = await w.item('BOLT', { standard_cost_cad: '2' });
                const filter = await w.item('FILTER', { standard_cost_cad: '4' });
                await m.stock(bolt, '10', '2');
                await m.stock(filter, '3', '4');
                const { recordId: repair } = await w.world.create(made_plan_yard_js_1.REPAIR, { name: 'Flat 7' }, { location: w.main });
                for (const [k, [product, count, unit]] of [
                    [bolt, '10', 'ea'],
                    [filter, '3', 'Unit 7'],
                ].entries())
                    await w.world.create(`${made_plan_yard_js_1.REPAIR}_lines`, {
                        line_number: String(k + 1),
                        description: 'Material',
                        count,
                        unit,
                    }, { parent: repair, product });
                await w.move(made_plan_yard_js_1.REPAIR, repair, 'open');
                const slip = w.succeeded(await w.press(repairs.takeOperationId, { recordId: repair }));
                await w.posted(repairs.issueOperationId, slip.recordId);
                const { plan, parts } = (await w.world.read(made_plan_yard_js_1.REPAIR, repair))
                    .costPlan;
                const minor = (of) => [bolt, filter].map((i) => of.find((l) => l.item === i)?.minor);
                strict_1.default.deepEqual(minor(plan.lines), ['2000', '1200']);
                strict_1.default.deepEqual(minor(parts), ['2000', '1200']);
            });
            await t.test('drafted from the plan, once', async () => {
                const page = await p.open();
                const review = await p.read(await p.ask(page, [kit]), {
                    madeAt: w.main,
                });
                strict_1.default.equal(review.status, 200, review.text.slice(-600));
                const made = await p.confirm(review);
                strict_1.default.match(made.text, /Done: 1 row/u);
                const after = await p.open();
                strict_1.default.equal(p.row(after, 'SITE-LIGHT').Missing, '0 EA');
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
