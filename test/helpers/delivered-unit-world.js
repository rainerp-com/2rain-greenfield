"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refusedBy = void 0;
exports.jobsWorld = jobsWorld;
/**
 * DELIVER-UNIT-1: pressing Complete on a Delivery or a Pickup, as the person's
 * page does (review, then the confirmation it minted). `admin` only reads.
 */
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
const delivered_unit_fixture_js_1 = require("./delivered-unit-fixture.js");
function jobsWorld(world, admin) {
    const operations = {
        delivery: delivered_unit_fixture_js_1.completeOp,
        pickup: delivered_unit_fixture_js_1.pickupCompleteOp,
        dispatch: delivered_unit_fixture_js_1.dispatchCompleteOp,
        round: delivered_unit_fixture_js_1.roundCompleteOp,
    };
    const job = async (type, 
    /** The Visit it is about; a Round names two. */
    visit) => {
        const entity = `custom_${type}`;
        const operationId = operations[type];
        const { recordId } = await world.create(entity, { name: `${type} ${(0, node_crypto_1.randomUUID)().slice(0, 6)}` }, typeof visit === 'string' ? { visit } : visit);
        const review = (stated, as = booking_slot_ui_world_js_1.manager) => world.runtime.entry.run(as, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY, undefined, undefined, stated));
        const confirm = (prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
        }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
        return {
            recordId,
            operationId,
            review,
            confirm,
            press: async (key) => confirm(await review(), key),
            revision: async () => (await world.read(entity, recordId)).revision,
        };
    };
    /** Every count a refused press must leave as it was. */
    const written = async () => (await admin.query(`SELECT (SELECT count(*) FROM platform.inventory_movement_facts)::text AS movements,
                (SELECT count(*) FROM platform.booking_history)::text AS bookings,
                (SELECT count(*) FROM platform.linked_step_runs)::text AS runs,
                (SELECT count(*) FROM platform.record_creation_occurrences WHERE kind='transitioned')::text AS moves,
                (SELECT count(*) FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL)::text AS stock_grants,
                (SELECT count(*) FROM platform.booking_approval_grants WHERE consumed)::text AS booking_grants`)).rows[0];
    const runs = async (visit) => (await admin.query('SELECT outcome,a_record::text FROM platform.linked_step_runs WHERE b_record=$1 ORDER BY created_at', [visit])).rows;
    const deadlocks = async () => (await admin.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()')).rows[0].n;
    return { job, written, runs, deadlocks };
}
/** The refusal a list raises: its reason and, when it has one, the booking's
 * own code. */
const refusedBy = (reason, engineCode) => (error) => {
    const { code, details } = error;
    if (code !== 'MODULE_LINKED_STEP_REFUSED' ||
        details?.reason !== reason ||
        (engineCode !== undefined && details.engineCode !== engineCode))
        throw error;
    return true;
};
exports.refusedBy = refusedBy;
