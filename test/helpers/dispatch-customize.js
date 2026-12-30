"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DELIVERY = exports.customizeDay = void 0;
exports.withCustomizeDispatch = withCustomizeDispatch;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_release_js_1 = require("./booking-release.js");
const business_calendar_seed_js_1 = require("./business-calendar-seed.js");
const dispatch_definition_js_1 = require("./dispatch-definition.js");
const resource_rows_fixture_js_1 = require("./resource-rows-fixture.js");
Object.defineProperty(exports, "DELIVERY", { enumerable: true, get: function () { return resource_rows_fixture_js_1.DELIVERY; } });
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
/**
 * X17-S4a: a dispatch day served from a release built only by Customize
 * members (types, resources, roles and the resource-row calendar). D-31 holds
 * and confirms truck T-12 and technician Bea, 08:00-11:00.
 */
exports.customizeDay = '2030-11-04';
const manager = { cookie: 'northstar-demo-actor=manager' };
async function withCustomizeDispatch(run, options = {}) {
    const f = (0, resource_rows_fixture_js_1.rowsFixture)();
    const applied = (0, index_js_1.applyCustomizationPatches)(f.base, [
        ...f.chain,
        ...(options.calendar === false ? [] : [f.calendar]),
    ]);
    strict_1.default.equal(applied.status, 'applied');
    const authored = applied.authored;
    authored.package = f.base.package;
    await (0, booking_release_js_1.withBookingApplication)((0, dispatch_definition_js_1.dispatchRelease)(authored), async ({ app, databaseUrl }) => {
        const admin = new pg_1.default.Pool({ connectionString: databaseUrl });
        try {
            const { tenantId, environmentId } = app.runtime.identity;
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId,
                timeZone: 'UTC',
                boundary: '00:00',
            });
            const calendarId = (0, node_crypto_1.randomUUID)();
            await admin.query('INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)', [calendarId, tenantId, environmentId, agent_world_js_1.COMPANY]);
            await admin.query("INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','UTC','00:00')", [tenantId, calendarId]);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
            const units = {};
            for (const [type, name] of [
                ['custom_truck', 'T-12'],
                ['custom_truck', 'T-14'],
                ['custom_technician', 'Bea'],
                ['custom_technician', 'Ivo'],
            ]) {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke(type + '_create', {
                    recordId,
                    values: { [`${resource_rows_fixture_js_1.NS}:field.${type}_name`]: name },
                    relations: {},
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                units[name] = recordId;
            }
            let owner = '';
            for (const name of ['D-31', 'D-32', 'D-33', 'D-34']) {
                const created = await world.create('custom_delivery_work_order', {
                    name,
                });
                if (name === 'D-31')
                    owner = created.recordId;
            }
            for (const [role, unit] of [
                ['truck', 'T-12'],
                ['technician', 'Bea'],
            ]) {
                const read = await world.read('custom_delivery_work_order', owner);
                const base = 'custom_delivery_work_order_' + role;
                const held = await world.invoke(base + '_hold', {
                    recordId: owner,
                    expectedRevision: read.revision,
                    arguments: {
                        resourceId: units[unit],
                        quantity: '1',
                        interval: {
                            kind: 'time',
                            start: exports.customizeDay + 'T08:00',
                            end: exports.customizeDay + 'T11:00',
                        },
                    },
                });
                const booking = held.capabilityResult;
                strict_1.default.equal(booking?.state, 'hold', JSON.stringify(held));
                const confirmed = await world.invoke(base + '_confirm', {
                    recordId: owner,
                    expectedRevision: read.revision,
                    arguments: {
                        bookingId: booking.bookingId,
                        bookingRevision: booking.revision,
                    },
                });
                strict_1.default.equal(confirmed.capabilityResult?.state, 'confirmed', JSON.stringify(confirmed));
            }
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', options.calendar === false
                ? f.calendar.body.listSurfaceId
                : f.calendar.surfaceId);
            url.searchParams.set('collectionCompany', agent_world_js_1.COMPANY);
            url.searchParams.set(`${resource_rows_fixture_js_1.NS}:parameter.custom_delivery_work_order_list_legal_entity_scope`, agent_world_js_1.COMPANY);
            url.searchParams.set('date', exports.customizeDay);
            const window = (index, ids) => app.runtime.entry.run({ headers: manager }, async (view) => {
                const source = f.calendar.body.sources[index];
                const res = await app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: source.kind === 'bookingSlot' ? source.windowQueryId : '',
                    arguments: {
                        resourceWindow: {
                            company: agent_world_js_1.COMPANY,
                            date: exports.customizeDay,
                            ids,
                            slots: [source.kind === 'bookingSlot' ? source.slotId : ''],
                            ownerFields: [f.calendar.body.title.fieldId],
                            resourceLabel: source.resourceTitle.fieldId,
                            filters: {},
                        },
                    },
                });
                strict_1.default.ok(res.resourceWindow, JSON.stringify(res));
                return res.resourceWindow;
            });
            await run({
                app,
                databaseUrl,
                admin,
                calendar: f.calendar,
                owner,
                units,
                url,
                window,
            });
        }
        finally {
            await admin.end();
        }
    });
}
