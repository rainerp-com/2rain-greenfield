"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.returningJob = returningJob;
/**
 * DELIVER-UNIT-1: pressing Done on a record that returns the unit of each
 * rental it links to, as the person's page does.
 */
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
const collected_unit_fixture_js_1 = require("./collected-unit-fixture.js");
/** A record whose Done returns the unit of each rental it links to. */
async function returningJob({ world }, type, links) {
    const { recordId } = await world.create(type, { name: type }, links);
    return {
        recordId,
        review: () => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), (0, collected_unit_fixture_js_1.doneOf)(type), recordId, agent_world_js_1.COMPANY)),
        confirm: (prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: (0, collected_unit_fixture_js_1.doneOf)(type),
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
        }, world.runtime.operationMediation.issueInvocation(view, 'UI'))),
    };
}
