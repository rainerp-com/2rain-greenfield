"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-526 (estimate 214 s)
/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §10, test P), served on a
 * release whose Visit -> Equipment role is built by the Customize members
 * (`bookingRuleRelease`, test/helpers/booking-rule-fixture.ts).
 *
 * Charter note 3 first: the evaluator obeys the current-policy grant rows for
 * the minted availability permission (the local demo writes them at publish
 * for its all-permission roles); with every row revoked the read is denied.
 * This proves the evaluator, not an administrator's path to grant: no
 * Customize member grants a permission to a chosen staff role yet (owed).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
// Observed answers (review NOTE 6), asserted so a change is seen.
const CROSS_ORDER_CANCEL = { message: 'booking.endpointUnavailable' };
const EXPIRED_CONFIRM = { message: 'booking.closed' };
const availabilityPermission = `${agent_world_js_1.NS}:permission.custom_equipment_availability`;
const day = '2031-03-04';
const interval = (start, end) => ({
    kind: 'time',
    start: `${day}T${start}`,
    end: `${day}T${end}`,
});
(0, node_test_1.default)('the minted availability read obeys its grant rows; a second order hold of U-7 is booking.noLongerAvailable', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('booking-slot-customize', async (worlds) => {
        const world = await worlds.fresh('booking-slot', (0, booking_rule_fixture_js_1.bookingRuleRelease)());
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            const unit = await world.create('custom_equipment', {
                name: 'U-7',
                status: (0, booking_rule_fixture_js_1.statusValue)('ready'),
                zone: 'East',
            });
            const first = await world.create('custom_visit', { name: 'Order A' });
            const second = await world.create('custom_visit', { name: 'Order B' });
            const availability = () => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${agent_world_js_1.NS}:query.custom_equipment_availability`,
                arguments: {
                    recordId: unit.recordId,
                    [`${agent_world_js_1.NS}:parameter.custom_equipment_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    availability: {
                        from: `${day}T09:00:00Z`,
                        until: `${day}T10:00:00Z`,
                        work: {
                            operationId: booking_rule_fixture_js_1.holdId,
                            recordId: first.recordId,
                            companyId: agent_world_js_1.COMPANY,
                        },
                    },
                },
            }));
            // Review DEFECT 2: a bare button cannot supply a unit, hours or the
            // current booking, so no record page offers the unit commands as plain
            // buttons (permanent; Tasks read the operation catalog).
            const ownerOperations = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => (0, surface_contract_js_1.readCompiledSurfaceManifest)(view)
                .surfaces.filter((s) => (0, surface_contract_js_1.surfaceSourceEntityId)(view, s) === booking_rule_fixture_js_1.visitId)
                .flatMap((s) => (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, s).operations));
            strict_1.default.ok(ownerOperations.length > 0, 'no Visit surface binds commands');
            const bare = ownerOperations.filter((o) => /^(Hold|Confirm|Cancel) Equipment$/u.test(o.label) ||
                o.operationId.includes('custom_visit_equipment_'));
            strict_1.default.deepEqual(bare.map((o) => o.label), [], 'the owner record page offers a bare booking button');
            const tenant = world.runtime.identity.tenantId;
            // The grant rows; the local demo wrote them at publish for its
            // all-permission roles.
            const rows = await admin.query('SELECT role_id, resource_id FROM platform.current_policy_permission_grants WHERE tenant_id=$1 AND permission_id=$2', [tenant, availabilityPermission]);
            strict_1.default.ok(rows.rows.length > 0, 'no role holds the minted permission');
            for (const row of rows.rows)
                strict_1.default.equal(row.resource_id, `${agent_world_js_1.NS}:entity.custom_equipment`);
            await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id=$2', [tenant, availabilityPermission]);
            await strict_1.default.rejects(availability(), 'an ungranted availability read was served');
            // The same row, live again.
            await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND permission_id=$2', [tenant, availabilityPermission]);
            strict_1.default.equal((await availability()).outcome, 'exact');
            const hold = (work, start, end) => world.invoke('custom_visit_equipment_hold', {
                recordId: work.recordId,
                expectedRevision: work.revision,
                arguments: {
                    resourceId: unit.recordId,
                    quantity: '1',
                    interval: interval(start, end),
                },
            });
            const held = (await hold(first, '09:00', '12:00')).capabilityResult;
            strict_1.default.equal(held.state, 'hold');
            const confirmed = (await world.invoke('custom_visit_equipment_confirm', {
                recordId: first.recordId,
                expectedRevision: (await world.read('custom_visit', first.recordId))
                    .revision,
                arguments: {
                    bookingId: held.bookingId,
                    bookingRevision: held.revision,
                },
            })).capabilityResult;
            strict_1.default.equal(confirmed.state, 'confirmed');
            await strict_1.default.rejects(hold(second, '11:00', '13:00'), {
                message: 'booking.noLongerAvailable',
            });
            // A hold that does not overlap is admitted.
            const later = (await hold(second, '12:00', '13:00')).capabilityResult;
            strict_1.default.equal(later.state, 'hold');
            // Review NOTE 6, on this member-built role.
            const state = async (bookingId) => (await admin.query('SELECT state, revision FROM platform.booking_commitments WHERE booking_id=$1', [bookingId])).rows[0];
            const verb = async (name, work, bookingId, bookingRevision) => world.invoke('custom_visit_equipment_' + name, {
                recordId: work.recordId,
                expectedRevision: (await world.read('custom_visit', work.recordId))
                    .revision,
                arguments: { bookingId, bookingRevision },
            });
            // A Confirm carrying the revision seen before an earlier Confirm.
            await strict_1.default.rejects(verb('confirm', first, held.bookingId, held.revision), {
                message: 'booking.staleRevision',
            });
            // Order B cannot cancel order A's booking, even with its live revision.
            const before = await state(held.bookingId);
            strict_1.default.deepEqual(before, { state: 'confirmed', revision: 2 });
            await strict_1.default.rejects(verb('cancel', second, held.bookingId, before.revision), CROSS_ORDER_CANCEL);
            strict_1.default.deepEqual(await state(held.bookingId), before, "another order's Cancel changed this order's booking");
            // A Confirm after the hold's deadline: the hold has lapsed.
            await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
            await admin.query("INSERT INTO public.booking_test_clock VALUES (clock_timestamp() + interval '1 day')");
            await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
            await strict_1.default.rejects(verb('confirm', second, later.bookingId, later.revision), EXPIRED_CONFIRM);
            strict_1.default.equal((await state(later.bookingId))?.state, 'cancelled');
        }
        finally {
            await admin.end();
            await world.close();
        }
    });
});
