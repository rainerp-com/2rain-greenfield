"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.yes = exports.read = exports.SAYS = exports.RAISE = exports.NEEDS_SERVICE = exports.levyOver250 = exports.J = exports.DAY = void 0;
exports.trade = trade;
/** CODE-FLOW-1: what the trade and the people of the brief's example do: the
 * PostgreSQL files share it. */
const strict_1 = __importDefault(require("node:assert/strict"));
const workflow_flow_text_js_1 = require("./workflow-flow-text.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
var workflow_flow_text_js_2 = require("./workflow-flow-text.js");
Object.defineProperty(exports, "DAY", { enumerable: true, get: function () { return workflow_flow_text_js_2.DAY; } });
Object.defineProperty(exports, "J", { enumerable: true, get: function () { return workflow_flow_text_js_2.J; } });
Object.defineProperty(exports, "levyOver250", { enumerable: true, get: function () { return workflow_flow_text_js_2.levyOver250; } });
Object.defineProperty(exports, "NEEDS_SERVICE", { enumerable: true, get: function () { return workflow_flow_text_js_2.NEEDS_SERVICE; } });
Object.defineProperty(exports, "RAISE", { enumerable: true, get: function () { return workflow_flow_text_js_2.RAISE; } });
Object.defineProperty(exports, "SAYS", { enumerable: true, get: function () { return workflow_flow_text_js_2.SAYS; } });
function trade(desk) {
    const { world, pool, tenantId } = desk;
    const zibbet = async (name) => (await world.create('custom_zibbet', { name })).recordId;
    return {
        zibbet,
        /** An outing that came back with these hours, and the runs it started. */
        async back(name, hours) {
            const unit = await zibbet(`Zibbet of ${name}`);
            const { recordId } = await world.create('custom_outing', {
                name,
                hours_used: hours,
                levy_quantity: '1',
                levy_price: '150',
                back_on: '2026-12-23',
            }, { zibbet: unit });
            await world.invoke('custom_outing_action_came_back', {
                recordId,
                expectedRevision: 1,
            });
            await desk.work();
            return { outing: recordId, zibbet: unit };
        },
        stage: async (recordId) => String((await world.read('custom_zibbet', recordId)).values['northstar.app:derived_state_field.machine.custom_zibbet'])
            .split('.state.')[0]
            .replace(/^.*custom_zibbet_/u, ''),
        levies: async (outing) => (await pool.query(`SELECT c.record_id AS amount FROM platform.trust_business_change_documents c
            WHERE c.tenant_id=$1 AND c.record_type=$2 AND c.revision=1 AND EXISTS (
              SELECT FROM jsonb_array_elements(c.changes) x WHERE x::text LIKE '%'||$3||'%')`, [tenantId, (0, workflow_flow_world_js_1.entity)('levy'), outing])).rows.length,
        /** How often the move was really made. */
        moves: async (recordId) => (await pool.query(`SELECT 1 FROM platform.trust_business_change_documents
            WHERE tenant_id=$1 AND record_id=$2 AND action_id=$3`, [tenantId, recordId, workflow_flow_text_js_1.NEEDS_SERVICE])).rows.length,
        /** The open proposals about one record, by act. */
        open: async (record, actor = 'manager') => (await desk.as(actor, (answers, view) => answers.open(view, { record })))
            .rows,
    };
}
const read = (desk, id, actor = 'manager') => desk.as(actor, (answers, view) => answers.read(view, id));
exports.read = read;
const yes = async (desk, id) => {
    const review = await (0, exports.read)(desk, id);
    strict_1.default.equal(review?.status, 'review', (0, workflow_flow_text_js_1.J)(review, Object.getOwnPropertyNames(review?.error ?? {})));
    return desk.as('manager', (answers, view) => answers.yes(view, id, review.digest));
};
exports.yes = yes;
