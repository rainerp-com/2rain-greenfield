"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-541 (estimate 250 s)
/**
 * CI-SPEED-1: part 1 of 4 of resource-allocation.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/resource-allocation-suite.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const resource_allocation_suite_js_1 = require("../helpers/resource-allocation-suite.js");
(0, node_test_1.test)('one block allocates an asset, a technician and a vehicle; a second confirmed allocation of a capacity-1 resource is refused', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-overlap');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        // One engine and one set of rows: every pair lands in the same tables.
        const rows = new Set();
        for (const pair of resource_allocation_suite_js_1.PAIRS) {
            const resource = await w.create(`custom_${pair.resource}`, {
                name: `${pair.resource} 1`,
                ...(pair.resource === 'technician' ? { skill: 'Electrical' } : {}),
            });
            const values = (name) => ({
                name,
                ...(pair.owner === 'work_order' ? { skill: 'Electrical' } : {}),
            });
            const first = await w.create(`custom_${pair.owner}`, values('First'));
            const second = await w.create(`custom_${pair.owner}`, values('Second'));
            const a = await (0, resource_allocation_suite_js_1.holdIn)(w, pair.owner, pair.role, first.recordId, resource.recordId, '09:00', '12:00');
            strict_1.default.equal(a.state, 'hold', pair.owner);
            const confirmed = await (0, resource_allocation_suite_js_1.commandIn)(w, pair.owner, pair.role, 'confirm', first.recordId, a);
            strict_1.default.equal(confirmed.outcome, 'succeeded', pair.owner);
            // The overlapping second allocation of the same capacity-1 resource.
            await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdIn)(w, pair.owner, pair.role, second.recordId, resource.recordId, '11:00', '13:00'), { message: 'booking.noLongerAvailable' }, `${pair.owner}: an overlapping allocation of a capacity-1 ${pair.resource} was accepted`);
            // Back to back is not an overlap.
            const next = await (0, resource_allocation_suite_js_1.holdIn)(w, pair.owner, pair.role, second.recordId, resource.recordId, '12:00', '13:00');
            strict_1.default.equal(next.state, 'hold', pair.owner);
            const found = await admin.query(`SELECT DISTINCT d.entity_id FROM platform.booking_commitments c
           JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
          WHERE d.record_id=$1`, [resource.recordId]);
            strict_1.default.deepEqual(found.rows.map((r) => r.entity_id), [(0, resource_allocation_suite_js_1.entity)(pair.resource)]);
            rows.add((0, resource_allocation_suite_js_1.entity)(pair.resource));
        }
        strict_1.default.equal(rows.size, 3);
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)("a technician is matched by skill, and another company's technician is never allocated", async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-company');
    try {
        const plumber = await w.create('custom_technician', {
            name: 'Plumber',
            skill: 'Plumbing',
        });
        const order = await w.create('custom_work_order', {
            name: 'Rewire',
            skill: 'Electrical',
        });
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', order.recordId, plumber.recordId, '09:00', '10:00'), { message: 'booking.resourceIneligible' });
        const otherCompany = (0, node_crypto_1.randomUUID)();
        const company = await w.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
                [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'RA-B',
                [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Second company',
                [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
            },
        });
        strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
        const foreignId = (0, node_crypto_1.randomUUID)();
        const foreign = await w.invoke('custom_technician_create', {
            recordId: foreignId,
            legalEntityId: otherCompany,
            values: {
                [(0, resource_allocation_suite_js_1.field)('technician', 'name')]: 'Electrician B',
                [(0, resource_allocation_suite_js_1.field)('technician', 'skill')]: 'Electrical',
            },
            relations: {},
        });
        strict_1.default.equal(foreign.outcome, 'succeeded', JSON.stringify(foreign));
        strict_1.default.notEqual(otherCompany, agent_world_js_1.COMPANY);
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', order.recordId, foreignId, '09:00', '10:00'), { message: 'booking.endpointUnavailable' }, "another company's technician was allocated");
    }
    finally {
        await w.close();
    }
});
(0, node_test_1.test)('a work order cannot be cancelled while it holds a technician; once given back it cancels', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-release');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const tech = await w.create('custom_technician', {
            name: 'Sam',
            skill: 'Electrical',
        });
        const order = await w.create('custom_work_order', {
            name: 'Rewire',
            skill: 'Electrical',
        });
        const held = await (0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', order.recordId, tech.recordId, '09:00', '12:00');
        const confirmed = await (0, resource_allocation_suite_js_1.commandIn)(w, 'work_order', 'technician', 'confirm', order.recordId, held);
        strict_1.default.equal(confirmed.outcome, 'succeeded');
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.move)(w, order.recordId, 'cancel'), (error) => /Cancel or return the booking/u.test(String(error)) ||
            /MODULE_OPERATION_PRECONDITION_REFUSED/u.test(JSON.stringify(error, Object.getOwnPropertyNames(error))), 'a work order was cancelled while keeping its technician');
        // Nothing moved: still Open, still one live allocation.
        const state = (0, resource_allocation_suite_js_1.id)('derived_state_field.machine.custom_work_order');
        strict_1.default.equal((await w.read('custom_work_order', order.recordId)).values[state], (0, resource_allocation_suite_js_1.id)('state.custom_work_order_open'));
        strict_1.default.equal(await (0, resource_allocation_suite_js_1.live)(admin, order.recordId), 1);
        const cancelled = await (0, resource_allocation_suite_js_1.commandIn)(w, 'work_order', 'technician', 'cancel', order.recordId, { bookingId: held.bookingId, revision: 2 });
        strict_1.default.equal(cancelled.outcome, 'succeeded');
        strict_1.default.equal((await (0, resource_allocation_suite_js_1.move)(w, order.recordId, 'cancel')).outcome, 'succeeded');
        strict_1.default.equal((await w.read('custom_work_order', order.recordId)).values[state], (0, resource_allocation_suite_js_1.id)('state.custom_work_order_cancelled'));
        strict_1.default.equal(await (0, resource_allocation_suite_js_1.live)(admin, order.recordId), 0);
        // Outside Open the technician cannot be held again (the state limit).
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdIn)(w, 'work_order', 'technician', order.recordId, tech.recordId, '13:00', '14:00'), { message: 'booking.ownerStateNotAllowed' });
    }
    finally {
        await admin.end();
        await w.close();
    }
});
