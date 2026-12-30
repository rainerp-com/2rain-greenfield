"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §8, E2): the operating
 * assistant on a release whose Visit -> Equipment role is built by the
 * Customize members. Q6 holds more strictly than the design assumed: on main
 * the assistant cannot plan a unit Hold (its interval is a nested argument)
 * nor Confirm or Cancel (no child-read coverage for tenant booking
 * operations), so nothing is planned, asked or run; without a person's
 * server-issued grant the gateway refuses Confirm and Cancel; with it, the
 * person confirms.
 * Guards: the planner (`operations-agent/src/session.ts` #planStep and
 * #children), `risk.ts` (every o1 step needs a yes once planning exists) and
 * the operation gateway (no server-issued confirmation grant, no command).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const agent_world_js_1 = require("./agent-world.js");
const op = (verb) => `${agent_world_js_1.NS}:operation.custom_visit_equipment_${verb}`;
const manager = { cookie: 'northstar-demo-actor=manager' };
(0, node_test_1.default)("assistant cannot plan Hold, Confirm or Cancel; without a person's grant the gateway refuses Confirm and Cancel; with it the person confirms", async () => {
    await (0, agent_world_js_1.withAgentWorlds)('booking-slot-assistant', async (worlds) => {
        const world = await worlds.fresh('slot-assistant', (0, booking_rule_fixture_js_1.bookingRuleRelease)());
        try {
            const unit = await world.create('custom_equipment', {
                name: 'U-7',
                status: (0, booking_rule_fixture_js_1.statusValue)('ready'),
                zone: 'East',
            });
            const visit = await world.create('custom_visit', { name: 'Order A' });
            const asked = [];
            const assistant = new index_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: world.runtime,
                personHeaders: manager,
                companyId: agent_world_js_1.COMPANY,
                businessCalendar: {
                    timeZone: 'America/New_York',
                    businessDayBoundary: '00:00',
                },
                autoApproveReversible: true,
                approve: async (plan) => {
                    asked.push(JSON.stringify(plan));
                    return false;
                },
            });
            const seen = await assistant.call('erp_query', {
                queryId: `${agent_world_js_1.NS}:query.custom_visit_get`,
                arguments: { recordId: visit.recordId },
            });
            strict_1.default.equal(seen.isError, false, JSON.stringify(seen.content));
            const holdArgs = {
                resourceId: unit.recordId,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: '2031-03-05T09:00',
                    end: '2031-03-05T10:00',
                },
            };
            // On main the assistant cannot plan a unit Hold (its interval is a
            // nested argument): refused at planning, before any approval, so it
            // never holds before the person approves the plan.
            const planned = await assistant.call('erp_plan', {
                intents: [
                    {
                        operationId: op('hold'),
                        target: visit.recordId,
                        arguments: holdArgs,
                    },
                ],
            });
            strict_1.default.equal(planned.isError, true, 'the assistant planned a unit Hold');
            strict_1.default.equal(asked.length, 0, 'a refused Hold still asked the person');
            // The person holds the unit on the UI channel.
            const held = (await world.invoke('custom_visit_equipment_hold', {
                recordId: visit.recordId,
                expectedRevision: visit.revision,
                arguments: holdArgs,
            })).capabilityResult;
            strict_1.default.equal(held.state, 'hold');
            const current = {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
            };
            // Without a person's grant the gateway refuses Confirm and Cancel before
            // Booking (which would answer booking.approvalRequired).
            for (const verb of ['confirm', 'cancel'])
                await strict_1.default.rejects(world.runtime.entry.run({ headers: manager }, async (view) => world.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: op(verb),
                    input: {
                        recordId: visit.recordId,
                        expectedRevision: (await world.read('custom_visit', visit.recordId)).revision,
                        arguments: {
                            ...current,
                            ...(verb === 'cancel' && { reason: 'Customer declined' }),
                        },
                    },
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: null,
                }, world.runtime.operationMediation.issueInvocation(view, 'AGENT'))), /requires a server-issued confirmation grant/u);
            // The assistant cannot plan Confirm or Cancel either (no child-read
            // coverage for tenant booking operations): refused before any approval.
            for (const verb of ['confirm', 'cancel']) {
                const plan = await assistant.call('erp_plan', {
                    intents: [
                        {
                            operationId: op(verb),
                            target: visit.recordId,
                            arguments: {
                                ...current,
                                ...(verb === 'cancel' && { reason: 'Customer declined' }),
                            },
                        },
                    ],
                });
                strict_1.default.ok(plan.isError ||
                    plan.content.outcome === 'refused', `the assistant planned ${verb}: ${JSON.stringify(plan.content)}`);
            }
            strict_1.default.equal(asked.length, 0, 'a refused plan asked the person');
            strict_1.default.equal(assistant.approvals.length, 0);
            // The person confirms with a server-issued grant on the UI channel.
            const confirmed = (await world.invoke('custom_visit_equipment_confirm', {
                recordId: visit.recordId,
                expectedRevision: (await world.read('custom_visit', visit.recordId))
                    .revision,
                arguments: current,
            })).capabilityResult;
            strict_1.default.equal(confirmed.state, 'confirmed');
        }
        finally {
            await world.close();
        }
    });
});
