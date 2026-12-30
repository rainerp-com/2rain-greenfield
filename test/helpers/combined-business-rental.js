"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EMPLOYEE = exports.RENTAL_DESK = exports.APPROVE_RIGHT = exports.ORDER = void 0;
exports.publishChange = publishChange;
exports.civil = civil;
exports.rentalOrder = rentalOrder;
exports.assertGapsSeen = assertGapsSeen;
/**
 * COMBINED-BUSINESS-1, rental: what its three operating shards share. Each
 * installs the combined business for itself and raises one rental order:
 * combined-business-rental-approval names the quote's approver, and
 * combined-business-rental books the unit out and back (BATCH-254 split them,
 * because together they ran close to the test's own limit on GitHub);
 * combined-business-rental-role publishes the approver's role (BATCH-260, for
 * the same reason).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const combined_business_gaps_js_1 = require("./combined-business-gaps.js");
const fld = (local) => `${agent_world_js_1.NS}:field.custom_${local}`;
exports.ORDER = 'custom_rental_order';
const APPROVE = `${agent_world_js_1.NS}:operation.${exports.ORDER}_action_approve`;
/** The "Rental desk" role: combined-business-rental-role publishes it, the approval file starts with it. */
exports.APPROVE_RIGHT = `${agent_world_js_1.NS}:permission.${exports.ORDER}_approve_approve`;
exports.RENTAL_DESK = {
    kind: 'saveStaffRole',
    role: {
        roleKey: 'rental-desk',
        label: 'Rental desk',
        applicationPermissions: [exports.APPROVE_RIGHT, `${agent_world_js_1.NS}:permission.${exports.ORDER}_read`],
    },
};
/** The owner's Customize path: draft, an independent approval, go live. */
async function publishChange({ customize }, change) {
    const drafted = await customize.draft(change, 'visualBuilder');
    strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
    const patchId = drafted.patchId;
    await customize.approve(patchId);
    const live = await customize.activate(patchId);
    strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
}
exports.EMPLOYEE = { actor: 'buyer' };
/** Wall-clock minutes in the company's business calendar (America/Edmonton). */
function civil(at) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Edmonton',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    })
        .formatToParts(at)
        .map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
/** One quoted rental order, raised by the employee, and what moves it. */
async function rentalOrder({ world, app }) {
    const revision = async (recordId) => (await world.read(exports.ORDER, recordId)).revision;
    const move = async (action, recordId) => {
        const r = await world.invoke(`${exports.ORDER}_action_${action}`, { recordId, expectedRevision: await revision(recordId) }, exports.EMPLOYEE);
        strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
    };
    const viewAs = (actor, run) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, run);
    const order = (0, node_crypto_1.randomUUID)();
    const now = Date.now();
    const created = await world.invoke(`${exports.ORDER}_create`, {
        recordId: order,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [fld('rental_order_name')]: 'Excavator for a week',
            [fld('rental_order_currency')]: 'CAD',
            [fld('rental_order_start')]: {
                schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
                civil: civil(new Date(now)),
            },
            [fld('rental_order_end')]: {
                schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
                civil: civil(new Date(now + 7 * 86_400_000)),
            },
        },
        relations: {
            [`${agent_world_js_1.NS}:relation.custom_rental_order_customer`]: (0, arrange_js_1.ids)().lethbridge,
        },
    }, exports.EMPLOYEE);
    strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
    /** The employee asks, through the record approvals gateway. */
    const ask = () => viewAs('buyer', async (view) => app.runtime.recordApprovals.submit(view, APPROVE, {
        recordId: order,
        expectedRevision: await revision(order),
    }));
    return { order, revision, move, viewAs, ask };
}
/** The gaps one shard observes, exactly the rows that name it. */
function assertGapsSeen(file, observed) {
    strict_1.default.deepEqual([...observed].sort(), combined_business_gaps_js_1.COMBINED_BUSINESS_GAPS.filter((g) => g.seenIn === file)
        .map((g) => g.id)
        .sort());
}
