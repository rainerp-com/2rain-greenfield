"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.freshBuildWorld = freshBuildWorld;
exports.scoreBookingRule = scoreBookingRule;
const strict_1 = __importDefault(require("node:assert/strict"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const agent_world_js_1 = require("./agent-world.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
function freshBuildWorld(worlds, c, name) {
    if (c.issueFixture)
        return worlds.fresh(name, (0, open_item_fixture_js_1.openItemApplication)({
            posting: c.issueFixture === 'posted' ? ['fee_note'] : [],
            ...(c.issueFixture === 'payable' ? { tax: 'payable' } : {}),
        }), { freshInstall: true });
    return worlds.fresh(name, c.expect.outcome === 'resourceBlock' ||
        c.expect.outcome === 'resourceEligibility'
        ? (0, booking_rule_fixture_js_1.bookingRuleRelease)()
        : undefined);
}
async function scoreBookingRule(world, expect) {
    const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const equipment = (status) => world.create('custom_equipment', {
        name: 'Unit',
        status: (0, booking_rule_fixture_js_1.statusValue)(status),
        zone: 'East',
    });
    const visit = (fields) => world.create('custom_visit', { name: 'Visit', ...fields });
    const hold = async (unit, work) => {
        const result = await world.invoke('custom_visit_equipment_hold', {
            recordId: work.recordId,
            expectedRevision: work.revision,
            arguments: {
                resourceId: unit,
                quantity: '1',
                interval: { kind: 'time', start: day + 'T09:00', end: day + 'T10:00' },
            },
        });
        strict_1.default.equal(result.capabilityResult?.state, 'hold');
    };
    if (expect.outcome === 'resourceBlock') {
        for (const status of ['down', 'held', 'ready']) {
            const unit = await equipment(status), work = await visit({});
            if (expect.blocked.includes(status))
                await strict_1.default.rejects(hold(unit.recordId, work), {
                    message: 'booking.resourceBlocked',
                });
            else
                await hold(unit.recordId, work);
        }
        return;
    }
    if (expect.source === 'candidate') {
        for (const [fields, allowed] of [
            [{}, false],
            [{ zone: 'West' }, false],
            [{ zone: 'East' }, true],
            [{ zone: 'West', alternate: 'East' }, true],
        ]) {
            const unit = await equipment('ready'), work = await visit(fields);
            if (allowed)
                await hold(unit.recordId, work);
            else
                await strict_1.default.rejects(hold(unit.recordId, work), {
                    message: 'booking.resourceIneligible',
                });
        }
        return;
    }
    const unit = await equipment('ready'), work = await visit({ zone: 'West' });
    const offered = () => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const rows = await world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: agent_world_js_1.NS + ':query.custom_equipment_availability',
            arguments: {
                recordId: unit.recordId,
                [agent_world_js_1.NS + ':parameter.custom_equipment_get_legal_entity_scope']: agent_world_js_1.COMPANY,
                availability: {
                    from: day + 'T09:00:00Z',
                    until: day + 'T10:00:00Z',
                    work: {
                        operationId: booking_rule_fixture_js_1.holdId,
                        recordId: work.recordId,
                        companyId: agent_world_js_1.COMPANY,
                    },
                },
            },
        });
        strict_1.default.equal(rows.outcome, 'exact');
        const answer = rows.records[0].values[agent_world_js_1.NS + ':metric.custom_equipment_availability'];
        return answer.resources.some((r) => r.recordId === unit.recordId && r.fits);
    });
    strict_1.default.equal(await offered(), false);
    await world.create('custom_equipment_lines', { line_number: '1', zone: 'West' }, { parent: unit.recordId });
    strict_1.default.equal(await offered(), true);
    await hold(unit.recordId, await visit({ zone: 'North' }));
}
