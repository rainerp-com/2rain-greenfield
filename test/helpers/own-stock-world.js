"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ownStockDesign = void 0;
exports.ownStockSteps = ownStockSteps;
exports.withOwnStock = withOwnStock;
/**
 * BUILT-IN-OUT-1: the shipped application of a company that made its own
 * orders, arrivals (goods come in at a cost) and jobs (goods go out), with lots
 * and serial numbers followed. For tests of engines that need stock and must
 * not stand on the retired orders. Served over HTTP too (`origin`).
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const part_for_record_world_js_1 = require("./part-for-record-world.js");
var own_stock_design_js_1 = require("./own-stock-design.js");
Object.defineProperty(exports, "ownStockDesign", { enumerable: true, get: function () { return own_stock_design_js_1.ownStockDesign; } });
const postgres_js_1 = require("./postgres.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
/** What a person of that company does with its goods. */
function ownStockSteps(w) {
    /** Ordered, and an arrival of it made ready, not yet received: [number or
     * null, quantity, unit cost]. */
    const arriving = async (item, lines, at = w.now()) => {
        const order = await w.order('Order', lines.map(([, quantity]) => ({ item, quantity })));
        const { recordId } = await w.world.create(part_for_record_designs_js_1.ARRIVAL, { name: 'Arrival', currency: 'CAD', received_at: at }, { source: order.recordId, location: w.main });
        for (const [k, [number, quantity, cost]] of lines.entries())
            await w.world.create(`${part_for_record_designs_js_1.ARRIVAL}_lines`, {
                line_number: String(k + 1),
                description: 'Entry',
                arrived: quantity,
                unit: 'EA',
                unit_cost: cost,
                ...(number !== null && { lot_or_serial: number }),
            }, {
                parent: recordId,
                product: item,
                origin: order.lines[k],
                stock_location: w.main,
            });
        await w.move(part_for_record_designs_js_1.ARRIVAL, recordId, 'mark_ready');
        return recordId;
    };
    /** The same, received. */
    const arrives = async (...asked) => {
        const recordId = await arriving(...asked);
        await w.receive(recordId);
        return recordId;
    };
    /** Taken from stock on a job of its own, by number. */
    const takes = async (item, quantity, trackingNumber) => {
        const job = await w.job('Job', [[item, quantity]]);
        const slip = w.succeeded(await w.press(STOCK.takeOperationId, {
            recordId: job.recordId,
            quantities: [
                {
                    lineId: job.lines[0],
                    quantity,
                    ...(trackingNumber !== undefined && { trackingNumber }),
                },
            ],
        })).recordId;
        await w.confirmTake(slip);
        return job;
    };
    return { arriving, arrives, takes };
}
async function withOwnStock(slug, design, run) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(design, undefined, slug, connection, pool);
        try {
            const scope = {
                tenantId: w.runtime.identity.tenantId,
                environmentId: w.runtime.identity.environmentId,
            };
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
            await run({ ...w, ...ownStockSteps(w), pool });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
