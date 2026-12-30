"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-617 (estimate 200 s)
/**
 * BATCH-275: a cost that arrives later, on parts of two sections (PARTS-BY-SECTION-1)
 * whose goods come from two shops (SHOP-RESULT-2). Both read the same entry: the
 * shops by its lines, the sections by its movements. Shops and sections are
 * examples; both are built in Customize.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const goods_marks_world_js_1 = require("../helpers/goods-marks-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const parts_by_section_choice_js_1 = require("../helpers/parts-by-section-choice.js");
const SECTION = 'custom_section';
const LINES = `${part_for_record_designs_js_1.JOB}_lines`;
function sectionsDesign() {
    const linked = [
        {
            kind: 'addRecordType',
            label: 'Section',
            companyOwnership: 'entityOwned',
            fields: [{ type: 'text', label: 'Name' }],
        },
        {
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(SECTION),
            label: 'Job',
            target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        },
        {
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(LINES),
            label: 'For section',
            target: (0, part_for_record_designs_js_1.entity)(SECTION),
        },
    ].reduce((design, patch) => (0, part_for_record_designs_js_1.changed)(design, patch), (0, goods_marks_world_js_1.goodsMarksDesign)());
    return (0, part_for_record_designs_js_1.changed)(linked, (0, parts_by_section_choice_js_1.declareCostPlanChoice)(linked, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)));
}
(0, node_test_1.default)('a later cost of 1.00 over two sections and two shops, to the cent', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('batch-275-sections', async ({ connection, pool }) => {
        const w = await (0, goods_marks_world_js_1.goodsMarksWorld)('batch-275-sections', connection, pool, sectionsDesign());
        try {
            const north = await w.shelfOf('NORTH', w.names.North);
            const south = await w.shelfOf('SOUTH', w.names.South);
            const bolt = await w.item('BOLT');
            // Six at 10.00, bought by one truck: both shelves hold the same goods.
            const order = await w.order('Shelf', [
                { item: bolt, quantity: '6', rate: '10' },
            ]);
            const truck = await w.arrival('Truck', order.recordId, [
                {
                    item: bolt,
                    quantity: '6',
                    cost: '10',
                    origin: order.lines[0],
                    at: north,
                },
            ]);
            await w.receive(truck);
            await w.shelfAt(south, [[bolt, '3', '10']]);
            const { recordId: job } = await w.job('Gate and frame', [], true);
            const section = async (name) => (await w.world.create(SECTION, { name }, { job })).recordId;
            const frame = await section('Frame');
            const gate = await section('Gate');
            // The frame takes from both shops, the gate from North.
            for (const [k, of] of [frame, frame, gate].entries())
                await w.world.create(LINES, { line_number: String(k + 1), description: 'Part', needed: '1' }, { parent: job, product: bolt, for_section: of });
            await w.move(part_for_record_designs_js_1.JOB, job, 'open');
            await w.takeFrom(job, [north, south, north]);
            /** The parts of a record in cents, by what the lines name. */
            const parts = async (type, id) => {
                const { partsFor } = await w.world.read(type, id);
                strict_1.default.ok(partsFor?.status === 'available', JSON.stringify(partsFor));
                return partsFor.parts.map((one) => Math.round(Number(one.amount) * 100));
            };
            const own = async (id) => {
                const { partsFor } = await w.world.read(SECTION, id);
                strict_1.default.ok(partsFor?.status === 'available', JSON.stringify(partsFor));
                return Math.round(partsFor.totals.reduce((sum, one) => sum + Number(one.amount), 0) * 100);
            };
            strict_1.default.deepEqual(await w.jobByShop(job), {
                North: 2000,
                South: 1000,
            });
            strict_1.default.deepEqual([await own(frame), await own(gate)], [2000, 1000]);
            // 1.00 on the six of the truck. Nine lie in the pool; three are gone.
            const bill = await w.drafted('custom_outside_bill', { item: 'Freight' }, {}, '1');
            await w.posted('northstar.app:operation.custom_outside_bill_action_issue', bill);
            await w.addToStock(bill, '1', truck);
            const shops = await w.jobByShop(job);
            const added = shops.North + shops.South - 3000;
            strict_1.default.equal(added, 33, 'three of nine carry a third of 1.00');
            strict_1.default.deepEqual(shops, { North: 2022, South: 1011 });
            const sections = [await own(frame), await own(gate)];
            strict_1.default.deepEqual(sections, [2022, 1011]);
            strict_1.default.deepEqual((await parts(part_for_record_designs_js_1.JOB, job)).sort((a, b) => b - a), sections, 'the job says something else than its sections');
            // Taken out again: every figure is what it was.
            await w.offStock(bill);
            strict_1.default.deepEqual(await w.jobByShop(job), {
                North: 2000,
                South: 1000,
            });
            strict_1.default.deepEqual([await own(frame), await own(gate)], [2000, 1000]);
            strict_1.default.deepEqual((await parts(part_for_record_designs_js_1.JOB, job)).sort((a, b) => b - a), [2000, 1000]);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
