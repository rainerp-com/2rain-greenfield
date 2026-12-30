"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.preparedId = exports.verb = exports.hold = exports.run = exports.manager = exports.interval = exports.day = exports.WHICH = exports.WHEN = exports.task = exports.PAGE = exports.SCOPE = exports.BOOKINGS_PERMISSION = exports.BOOKINGS = void 0;
exports.visitWorld = visitWorld;
exports.liveRead = liveRead;
exports.taskDriver = taskDriver;
exports.pastBookings = pastBookings;
/**
 * BOOKING-SLOT-UI slice 1: the PostgreSQL harness its two test files share.
 * One container per file (before/after); each test takes a fresh world on
 * the Visit -> Equipment role built by the Customize members.
 */
const node_test_1 = require("node:test");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
exports.BOOKINGS = `${agent_world_js_1.NS}:query.custom_visit_bookings`;
exports.BOOKINGS_PERMISSION = `${agent_world_js_1.NS}:permission.custom_visit_bookings`;
exports.SCOPE = `${agent_world_js_1.NS}:parameter.custom_visit_get_legal_entity_scope`;
exports.PAGE = `${agent_world_js_1.NS}:surface.custom_visit_detail`;
const task = (verb) => `${agent_world_js_1.NS}:action.custom_visit_equipment_${verb}`;
exports.task = task;
exports.WHEN = `${agent_world_js_1.NS}:input.custom_visit_equipment_hold_when`;
exports.WHICH = `${agent_world_js_1.NS}:input.custom_visit_equipment_hold_resource`;
exports.day = '2031-03-04';
const interval = (start, end) => ({
    kind: 'time',
    start: `${exports.day}T${start}`,
    end: `${exports.day}T${end}`,
});
exports.interval = interval;
exports.manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
// One container for the file; each test takes a fresh world from it.
let worlds;
let release;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('booking-slot-ui', async (w) => {
            worlds = w;
            ready();
            await new Promise((done) => (release = done));
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    release?.();
    await running;
});
async function visitWorld(name, release = (0, booking_rule_fixture_js_1.bookingRuleRelease)()) {
    const world = (await worlds.fresh(name, release));
    const unit = (label) => world.create('custom_equipment', {
        name: label,
        status: (0, booking_rule_fixture_js_1.statusValue)('ready'),
        zone: 'East',
    });
    return { world, unit };
}
const run = (world, body) => world.runtime.entry.run(exports.manager, body);
exports.run = run;
function liveRead(world, recordId, usage) {
    return (0, exports.run)(world, async (view) => {
        const result = await world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: exports.BOOKINGS,
            arguments: { recordId, [exports.SCOPE]: agent_world_js_1.COMPANY, usage },
        });
        return result.records[0].values[`${agent_world_js_1.NS}:metric.custom_visit_bookings`];
    });
}
const hold = (world, visit, resourceId, start, end) => world
    .invoke('custom_visit_equipment_hold', {
    recordId: visit.recordId,
    expectedRevision: visit.revision,
    arguments: { resourceId, quantity: '1', interval: (0, exports.interval)(start, end) },
})
    .then((r) => r.capabilityResult);
exports.hold = hold;
const verb = async (world, name, recordId, bookingId, bookingRevision) => world.invoke('custom_visit_equipment_' + name, {
    recordId,
    expectedRevision: (await world.read('custom_visit', recordId)).revision,
    arguments: {
        bookingId,
        bookingRevision,
        ...(name === 'cancel' ? { reason: null } : {}),
    },
});
exports.verb = verb;
/** Drives the record page's Task exactly as a form post does. */
function taskDriver(world, recordId) {
    const url = `/?surface=${encodeURIComponent(exports.PAGE)}&record=${recordId}&${encodeURIComponent(exports.SCOPE)}=${agent_world_js_1.COMPANY}`;
    const gateways = {
        queryGateway: world.runtime.queryGateway,
        operationGateway: world.runtime.operationGateway,
        operationMediation: world.runtime.operationMediation,
    };
    const surfaceOf = (view) => (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceId === exports.PAGE);
    let token = '';
    return {
        async page() {
            return (0, exports.run)(world, async (view) => {
                const surface = surfaceOf(view);
                const record = await world.read('custom_visit', recordId);
                const data = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surface, record, url, agent_world_js_1.COMPANY, gateways);
                return (0, surface_composition_js_1.renderCompositionActions)(surface, data, view);
            });
        },
        /** BOOKING-SLOT-UI-3: the Tasks the page offers before conditions (T5). */
        async offered() {
            return (0, exports.run)(world, async (view) => {
                const record = await world.read('custom_visit', recordId);
                const data = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surfaceOf(view), record, url, agent_world_js_1.COMPANY, gateways);
                return [...data.offeredActionIds];
            });
        },
        async post(submission) {
            const response = await (0, exports.run)(world, (view) => (0, surface_composition_js_1.submitCompositionAction)(view, surfaceOf(view), url, { ...(token ? { taskToken: token } : {}), ...submission }, gateways, (html, _data, statusCode) => ({ html, statusCode })));
            token =
                /name="taskToken" value="([^"]+)"/u.exec(response.html)?.[1] ?? token;
            return response.html;
        },
        reset() {
            token = '';
        },
    };
}
const preparedId = (html) => /name="preparedId" value="([^"]+)"/u.exec(html)?.[1] ?? '';
exports.preparedId = preparedId;
/** Copies a closed booking `count` times into the owner's history (fixture). */
async function pastBookings(admin, bookingId, count) {
    await admin.query(`WITH src AS (SELECT * FROM platform.booking_commitments WHERE booking_id=$1)
     INSERT INTO platform.booking_commitments
     SELECT (jsonb_populate_record(NULL::platform.booking_commitments,
       to_jsonb(src)||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid))).*
     FROM src, generate_series(1,$2) g`, [bookingId, count]);
    await admin.query(`WITH src AS (SELECT * FROM platform.booking_history WHERE booking_id=$1 ORDER BY revision DESC LIMIT 1),
       top AS (SELECT max(h.cursor_value) AS c FROM platform.booking_history h JOIN src USING (owner_key))
     INSERT INTO platform.booking_history
     SELECT (jsonb_populate_record(NULL::platform.booking_history,
       to_jsonb(src)||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid,
         'cursor_value',top.c+g,'after_fact',src.after_fact||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid)))).*
     FROM src, top, generate_series(1,$2) g`, [bookingId, count]);
    await admin.query(`UPDATE platform.booking_owner_cursors o SET cursor_value=(SELECT max(cursor_value) FROM platform.booking_history h WHERE h.owner_key=o.owner_key)
     WHERE owner_key=(SELECT owner_key FROM platform.booking_commitments WHERE booking_id=$1)`, [bookingId]);
}
