"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.waitingSteps = waitingSteps;
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
/** WAITING-STOCK-1: what a person does with goods that name no record. */
function waitingSteps(w) {
    let trucks = 0;
    /** An order and its arrival made ready: `quantity` for nobody. */
    const truck = async (item, quantity) => {
        trucks += 1;
        const order = await w.order(`Shelf order ${String(trucks)}`, [
            { item, quantity },
        ]);
        return w.arrival(`Shelf truck ${String(trucks)}`, order.recordId, [
            { item, quantity, origin: order.lines[0], cost: '3' },
        ]);
    };
    const line = async (id) => (await w.world.read(`${part_for_record_designs_js_1.JOB}_lines`, id)).revision;
    /** A count of one item that finds `physical`, up to its Post. */
    const counted = async (item, physical) => {
        const id = (0, node_crypto_1.randomUUID)();
        const option = (name) => `${part_for_record_designs_js_1.ns}option.stock_count_${name}`;
        await w.world.create('stock_count', {
            kind: option('kind_initial'),
            state: option('state_draft'),
            location_id: w.main,
            counted_at: new Date().toISOString(),
            reason_code: 'PHYSICAL_COUNT',
            reason_narrative: 'Monthly count',
            count_type: option('count_type_opening'),
            counting_mode: option('counting_mode_open'),
        }, {}, id);
        await w.world.create('stock_count_line', {
            line_number: '1',
            item_id: item,
            unit_id: 'EA',
            physical_quantity: physical,
            expected_quantity: '0',
            counted_quantity: '0',
            variance_quantity: '0',
        }, { session: id });
        const press = async (action, revision) => w.succeeded(await w.world.invoke(`stock_count_${action}`, {
            recordId: id,
            expectedRevision: revision,
        })).revision;
        const revision = await press('review', await press('start', 1));
        return {
            recordId: id,
            preview: () => w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.previewTaskStep(view, `${part_for_record_designs_js_1.ns}operation.stock_count_post`, {
                recordId: id,
                expectedRevision: revision,
                company: agent_world_js_1.COMPANY,
            })),
            post: () => press('post', revision),
        };
    };
    return {
        truck,
        counted,
        bring: async (item, quantity) => {
            const arrived = await truck(item, quantity);
            await w.receive(arrived);
            return arrived;
        },
        /** What is held for the first line of each job. */
        held: async (...jobs) => {
            const holds = await w.holds();
            return jobs.map(({ lines }) => holds
                .filter((h) => h.line === lines[0])
                .reduce((sum, h) => sum + Number(h.quantity), 0));
        },
        take: async (recordId) => {
            const slip = await w.takeSlip(recordId);
            await w.confirmTake(slip);
            return slip;
        },
        /** All a slip took, put back; its return. */
        putBack: async (slip) => {
            const { recordId } = w.succeeded(await w.press(STOCK.putBackOperationId, { recordId: slip }));
            await w.posted(STOCK.returnOperationId, recordId);
            return recordId;
        },
        remove: async (id) => w.succeeded(await w.world.invoke(`${part_for_record_designs_js_1.JOB}_lines_archive`, {
            recordId: id,
            expectedRevision: await line(id),
        })),
    };
}
