"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.costedStockWork = costedStockWork;
/**
 * Costed stock work through the runtime's own gateways, shared by the unit
 * stock suites: an item received at two costs, taken out and put back on the
 * fixture's costed documents (`costedUnitStock`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const inventory_valuation_fixture_js_1 = require("./inventory-valuation-fixture.js");
const field = (name) => `${agent_world_js_1.NS}:field.${name}`;
function costedStockWork({ world, admin, supplier, take, back, }) {
    const newItem = async () => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await world.invoke('item_create', {
            recordId,
            values: {
                [field('item_sku')]: `U-${recordId.slice(0, 8)}`,
                [field('item_name')]: 'Costed part',
                [field('item_description')]: null,
                [field('item_base_unit')]: 'EA',
                [field('item_price_cad')]: '25',
            },
            relations: {},
        });
        return recordId;
    };
    /** Ten at 5 and ten at 15: 10.00 each (no bill, so no landed charges). */
    const receive = (item, at) => (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item,
        location: at,
        customer: supplier,
        scope: agent_world_js_1.COMPANY,
        invoke: world.invoke,
        create: (local, values, relations) => world.create(local, values, relations),
    });
    /** Review one stock document, as its Task page does; the answer confirms it. */
    async function reviewed(operationId, record) {
        const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
        const { review, grant } = await world.runtime.entry.run(manager, (view) => world.runtime.operationGateway.prepareIssueConfirmation(view, operationId, record, agent_world_js_1.COMPANY));
        return async () => {
            const posted = await world.runtime.entry.run(manager, (view) => world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input,
                confirmationGrant: grant,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(posted.outcome, 'succeeded');
        };
    }
    async function post(operationId, record) {
        await (await reviewed(operationId, record))();
        const { rows } = await admin.query(`SELECT concat_ws(' ',m.effect,trim_scale(m.quantity_delta),m.disposition,c.currency,c.minor_delta) AS cost
         FROM platform.inventory_movement_facts m
         LEFT JOIN platform.inventory_cost_components c USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.source_record_id=$1`, [record]);
        strict_1.default.equal(rows.length, 1);
        return rows[0].cost;
    }
    const header = (name, effective) => ({
        [field(`${name}_kind`)]: `${agent_world_js_1.NS}:option.${name}_kind_manual`,
        [field(`${name}_currency`)]: 'CAD',
        // The company's day: in its evening the UTC day is already tomorrow.
        [field(`${name}_date`)]: new Intl.DateTimeFormat('sv-SE', {
            timeZone: 'America/Edmonton',
        }).format(new Date()),
        [effective]: new Date().toISOString(),
    });
    async function takeOut(item, at, quantity) {
        const [recordId, line] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        const { roles, lines } = take.block;
        await world.invoke(`${take.name}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            relations: {},
            values: header(take.name, roles.effectiveAt),
        });
        await world.invoke(`${take.name}_line_create`, {
            recordId: line,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [field(`${take.name}_line_number`)]: '1',
                [field(`${take.name}_line_side`)]: `${agent_world_js_1.NS}:option.${take.name}_line_side_debit`,
                [roles.quantity]: quantity,
                [roles.unit]: 'EA',
            },
            relations: {
                [lines.relation]: recordId,
                [roles.item]: item,
                [roles.location]: at,
                [roles.costObject]: recordId,
            },
        });
        await world.invoke(`${take.name}_ready`, { recordId, expectedRevision: 1 });
        return {
            recordId,
            cost: await post(take.operation.operationId, recordId),
        };
    }
    async function putBack(taken) {
        const recordId = (0, node_crypto_1.randomUUID)();
        await world.invoke(`${back.name}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            relations: { [back.block.roles.originalIssue]: taken.recordId },
            values: header(back.name, back.block.roles.effectiveAt),
        });
        await world.invoke(`${back.name}_ready`, { recordId, expectedRevision: 1 });
        return post(back.operation.operationId, recordId);
    }
    return { newItem, receive, reviewed, takeOut, putBack };
}
