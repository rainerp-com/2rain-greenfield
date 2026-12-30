"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.unitsSteps = unitsSteps;
exports.unitsWorld = unitsWorld;
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("./finish-world.js");
const made_unit_designs_js_1 = require("./made-unit-designs.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
__exportStar(require("./made-unit-designs.js"), exports);
/** The steps of a finish, with units and numbers. */
async function unitsSteps(w, pool) {
    const [tenantId, environmentId] = w.scope;
    const scope = { tenantId, environmentId };
    await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
    const set = await w.item('SET');
    const out = await w.place('OUT');
    const byUnit = (sku) => w.item(sku, { tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_unit` });
    await w.shelf([[set, '40', '80']]);
    /** A job for `count` of `item`, its parts taken: 80.00 for each. */
    const job = async (name, item, count) => {
        const { recordId } = await w.making(name, item, count, [[set, count]], {
            values: {
                colour: 'Red',
                // The last minute of a day: in another zone it is the next one.
                promised_at: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: '2027-03-04T23:59',
                },
            },
            links: { rents_out_at: out },
        });
        await w.take(recordId);
        return recordId;
    };
    const u = w.table((0, part_for_record_designs_js_1.entity)(made_unit_designs_js_1.UNIT));
    /** Every unit, archived ones too, by its number. */
    const units = async () => (await pool.query(`SELECT record_id::text AS id,${u.column((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_name`))} AS name,
                ${u.link((0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_stock_item`))}::text AS item,
                ${u.link((0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_available_at`))}::text AS place,
                ${u.link((0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_job`))}::text AS job,
                ${u.link((0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_finish`))}::text AS finish,
                ${u.column((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_made_on`))}::text AS made,
                ${u.column((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_promised`))}::text AS promised,
                ${u.column((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_colour`))} AS colour,
                archived_at IS NULL AS live, legal_entity_id::text AS company,revision::int AS revision
           FROM ${u.name}
          WHERE ${u.link((0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_finish`))} IS NOT NULL
            -- What the check of a release made and archived.
            AND ${u.column((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_name`))} NOT LIKE 'V-%'
          ORDER BY 2,1`)).rows;
    const names = async () => (await units()).filter((one) => one.live).map((one) => one.name);
    /** A finish of one piece, ready; not yet in stock. */
    const piece = (of, item, serial) => w.finished(of, item, '1', serial === undefined ? {} : { serial });
    const archive = async (type, id) => w.succeeded(await w.world.invoke(`${type}_archive`, {
        recordId: id,
        expectedRevision: (await w.world.read(type, id)).revision,
    }));
    return {
        ...w,
        tenantScope: scope,
        set,
        out,
        byUnit,
        job,
        units,
        names,
        piece,
        archive,
    };
}
async function unitsWorld(slug, connection, pool, authored = (0, made_unit_designs_js_1.unitsDesign)()) {
    return unitsSteps(await (0, finish_world_js_1.finishWorld)(slug, connection, pool, authored), pool);
}
