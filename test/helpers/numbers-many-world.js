"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pieces = void 0;
exports.numbersManySteps = numbersManySteps;
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("./finish-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const pieces = (...numbers) => numbers.map((number) => [number, '1']);
exports.pieces = pieces;
/** NUMBERS-MANY-1: finishes of several lines, on the ordinary finish world. */
async function numbersManySteps(w, pool) {
    const [tenantId, environmentId] = w.scope;
    const scope = { tenantId, environmentId };
    await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
    const followed = (sku, by) => w.item(sku, { tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_${by}` });
    /** One document that finishes all of `lines`, ready to go into stock. */
    const several = async (job, item, lines, usedFor) => {
        const { recordId } = await w.world.create(finish_world_js_1.FINISHED, {
            name: 'Finish',
            finished_at: w.instant(),
            ...(usedFor && { cost_so_far_was_for_how_many: usedFor }),
        }, { made_on: job });
        for (const [at, [number, quantity]] of lines.entries())
            await w.world.create(`${finish_world_js_1.FINISHED}_lines`, {
                line_number: String(at + 1),
                quantity,
                unit: 'EA',
                ...(number && { lot_or_serial_number: number }),
            }, { parent: recordId, item, stock_location: w.main });
        await w.move(finish_world_js_1.FINISHED, recordId, 'mark_ready');
        return recordId;
    };
    /** The document that takes these lines of `finish` out again, ready. */
    const backOut = async (finish, lines) => {
        const from = await w.linesOf(finish_world_js_1.FINISHED, finish);
        const { recordId } = await w.world.create(finish_world_js_1.UNDONE, { name: 'Undo', taken_out_at: w.instant() }, { finish });
        for (const [at, [line, quantity]] of lines.entries())
            await w.world.create(`${finish_world_js_1.UNDONE}_lines`, { line_number: String(at + 1), quantity, unit: 'EA' }, { parent: recordId, finished_line: from[line] });
        await w.move(finish_world_js_1.UNDONE, recordId, 'mark_ready');
        return recordId;
    };
    /** What stands on each received line of one document, by its number. */
    const costs = async (finish) => Object.fromEntries((await pool.query(`SELECT coalesce(l->>'trackingNumber','') AS number,
                  (SELECT coalesce(sum(s.share_minor),0)::text FROM platform.stock_cost_shares s WHERE s.movement_id=m.movement_id) AS minor
             FROM platform.inventory_document_grants a CROSS JOIN LATERAL jsonb_array_elements(a.reviewed->'lines') l
             JOIN platform.inventory_movement_facts m ON (m.transaction_id,m.source_line_id::text)=(a.transaction_id,l->>'id')
            WHERE a.source_record_id=$1 AND a.consumed_at IS NOT NULL ORDER BY 1`, [finish])).rows.map(({ number, minor }) => [number, minor]));
    /** How many entries the press of this document wrote. */
    const entries = async (document) => Number((await pool.query('SELECT count(DISTINCT entry_id)::text AS n FROM platform.stock_cost_additions WHERE source_record_id=$1', [document])).rows[0].n);
    return { ...w, followed, several, backOut, costs, entries };
}
