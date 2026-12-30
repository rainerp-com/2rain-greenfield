"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.manager = exports.assignmentHours = exports.day = void 0;
exports.withDispatchDay = withDispatchDay;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const dispatch_definition_js_1 = require("./dispatch-definition.js");
const booking_release_js_1 = require("./booking-release.js");
const business_calendar_seed_js_1 = require("./business-calendar-seed.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
exports.day = '2030-11-03';
exports.assignmentHours = [
    ['05:30', '06:30'],
    ['08:15', '09:45'],
    ['10:10', '12:20'],
    ['13:25', '14:55'],
    ['16:40', '18:05'],
];
exports.manager = { cookie: 'northstar-demo-actor=manager' };
async function withDispatchDay(business, run, assignment = 'individual') {
    const definition = assignment !== 'individual'
        ? (0, dispatch_definition_js_1.exactSetDefinition)(business)
        : (0, dispatch_definition_js_1.dispatchDefinition)(business), { job, types, desk, sources } = definition;
    if (assignment === 'repair') {
        const permissions = definition.authored.permissions;
        const stewardPermission = (0, dispatch_definition_js_1.id)('permission', job + '_rental_steward');
        permissions.push({
            ...permissions.find((p) => p.permissionId === (0, dispatch_definition_js_1.id)('permission', job + '_update')),
            permissionId: stewardPermission,
            action: 'transition',
        });
        const ops = definition.authored.operations;
        for (const verb of ['hold', 'confirm', 'start']) {
            const template = ops.find((op) => op.operationId ===
                (0, dispatch_definition_js_1.id)('operation', job + '_' + (verb === 'hold' ? 'hold' : 'confirm') + '_0'));
            ops.push({
                ...template,
                operationId: (0, dispatch_definition_js_1.id)('operation', job + '_rental_' + verb),
                booking: {
                    ...template.booking,
                    slotId: (0, dispatch_definition_js_1.id)('slot', job + '_rental'),
                    slotRevision: (0, dispatch_definition_js_1.id)('revision', job + '_rental'),
                    fulfilmentMode: 'tracked',
                    ...(verb === 'start' && {
                        bindingVersion: 'booking.fulfilment/v1',
                        stewardPermission,
                        maxCorrectionAgeDays: 1,
                    }),
                    operation: verb,
                },
            });
        }
    }
    return (0, booking_release_js_1.withBookingApplication)((0, dispatch_definition_js_1.dispatchRelease)(definition.authored), async ({ app, databaseUrl }) => {
        const admin = new pg_1.default.Pool({ connectionString: databaseUrl });
        try {
            const { tenantId, environmentId } = app.runtime.identity;
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId,
                timeZone: 'UTC',
                boundary: '00:00',
            });
            const calendar = (0, node_crypto_1.randomUUID)();
            await admin.query('INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)', [calendar, tenantId, environmentId, agent_world_js_1.COMPANY]);
            await admin.query("INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','America/New_York','00:00')", [tenantId, calendar]);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
            const ids = [], bookings = [], used = new Set(), sharedId = (0, node_crypto_1.randomUUID)();
            for (const [i, index] of business.positions.entries()) {
                const type = types[index], recordId = used.has(type) ? (0, node_crypto_1.randomUUID)() : sharedId;
                used.add(type);
                const value = await world.invoke(type + '_create', {
                    recordId,
                    ...(index === 2 && { legalEntityId: agent_world_js_1.COMPANY }),
                    values: {
                        [(0, dispatch_definition_js_1.id)('field', type + '_name')]: assignment !== 'individual' && business === dispatch_definition_js_1.businesses[0]
                            ? ['U-7', 'U-9', 'T-12', 'Bea', 'Ivo'][i]
                            : business.resources[index] + ' ' + (i + 1),
                        [(0, dispatch_definition_js_1.id)('field', type + '_condition')]: (0, dispatch_definition_js_1.id)('option', type + '_condition_ready'),
                    },
                    relations: {},
                });
                strict_1.default.equal(value.outcome, 'succeeded', JSON.stringify(value));
                ids.push(recordId);
            }
            let subject = ids[0];
            if (assignment === 'repair') {
                subject = (0, node_crypto_1.randomUUID)();
                const type = types[0];
                const pump = await world.invoke(type + '_create', {
                    recordId: subject,
                    values: {
                        [(0, dispatch_definition_js_1.id)('field', type + '_name')]: 'Rented pump',
                        [(0, dispatch_definition_js_1.id)('field', type + '_condition')]: (0, dispatch_definition_js_1.id)('option', type + '_condition_ready'),
                    },
                    relations: {},
                });
                strict_1.default.equal(pump.outcome, 'succeeded', JSON.stringify(pump));
            }
            const owner = await world.create(job, { name: 'R-204', start_day: exports.day, end_day: exports.day }, { station: subject });
            for (const [i, resourceId] of (assignment === 'individual'
                ? ids
                : []).entries()) {
                const result = await world.invoke(job + '_hold_' + i, {
                    recordId: owner.recordId,
                    expectedRevision: owner.revision,
                    arguments: {
                        resourceId,
                        quantity: '1',
                        interval: {
                            kind: 'time',
                            start: exports.day + 'T' + exports.assignmentHours[i][0],
                            end: exports.day + 'T' + exports.assignmentHours[i][1],
                        },
                    },
                });
                const held = result.capabilityResult;
                strict_1.default.equal(held?.state, 'hold', JSON.stringify(result));
                const confirmed = await world.invoke(job + '_confirm_' + i, {
                    recordId: owner.recordId,
                    expectedRevision: owner.revision,
                    arguments: {
                        bookingId: held.bookingId,
                        bookingRevision: held.revision,
                    },
                });
                strict_1.default.equal(confirmed.capabilityResult?.state, 'confirmed', JSON.stringify(confirmed));
                bookings.push(held.bookingId);
            }
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', desk.surfaceId);
            url.searchParams.set('collectionCompany', agent_world_js_1.COMPANY);
            url.searchParams.set((0, dispatch_definition_js_1.id)('parameter', job + '_list_legal_entity_scope'), agent_world_js_1.COMPANY);
            url.searchParams.set('date', exports.day);
            const window = async (overrides = {}, index = 0) => app.runtime.entry.run({ headers: exports.manager }, async (view) => {
                const source = sources[index];
                const res = await app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: source.windowQueryId,
                    arguments: {
                        ...(business.positions[index] === 2 && {
                            [(0, dispatch_definition_js_1.id)('parameter', types[2] + '_list_legal_entity_scope')]: overrides.company ?? agent_world_js_1.COMPANY,
                        }),
                        resourceWindow: {
                            company: agent_world_js_1.COMPANY,
                            date: exports.day,
                            ids: [ids[index]],
                            slots: sources
                                .filter((s) => s.resourceEntityId === source.resourceEntityId)
                                .map((s) => s.slotId),
                            ownerFields: [desk.calendarResourceRows.body.title.fieldId],
                            resourceLabel: source.resourceTitle.fieldId,
                            filters: {},
                            ...overrides,
                        },
                    },
                });
                strict_1.default.ok(res.resourceWindow, JSON.stringify(res));
                return res.resourceWindow;
            });
            await run({
                app,
                definition,
                databaseUrl,
                calendar,
                subject,
                admin,
                owner,
                ids,
                bookings,
                url,
                window,
            });
        }
        finally {
            await admin.end();
        }
    });
}
const serveSet = process.argv.includes('--serve-dispatch-set');
if (serveSet || process.argv.includes('--serve-dispatch')) {
    void withDispatchDay(dispatch_definition_js_1.businesses[0], async ({ app, databaseUrl, url, owner, definition, ids }) => {
        let start = url.href;
        if (serveSet) {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
            const { job, types } = definition;
            for (const [index, label] of [
                [0, 'U-10'],
                [0, 'U-11'],
                [2, 'Luz'],
                [2, 'Kai'],
            ]) {
                const type = types[index];
                const created = await world.invoke(type + '_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    ...(index === 2 && { legalEntityId: agent_world_js_1.COMPANY }),
                    values: {
                        [(0, dispatch_definition_js_1.id)('field', type + '_name')]: label,
                        [(0, dispatch_definition_js_1.id)('field', type + '_condition')]: (0, dispatch_definition_js_1.id)('option', type + '_condition_ready'),
                    },
                    relations: {},
                });
                strict_1.default.equal(created.outcome, 'succeeded');
            }
            await world.create(job, { name: 'R-205', start_day: exports.day, end_day: exports.day }, { station: ids[0] });
            const list = new URL(url);
            list.searchParams.set('surface', definition.desk.calendarResourceRows.body.listSurfaceId);
            start = list.href;
        }
        const closed = new Promise((resolve) => process.once('SIGTERM', resolve));
        process.stdout.write('DISPATCH_FIXTURE=' +
            JSON.stringify({
                url: start,
                ownerId: owner.recordId,
                ordinary: definition.ordinary.surfaceId,
            }) +
            '\n');
        await closed;
    }, serveSet ? 'exactSet' : 'individual').catch((err) => {
        console.error(err);
        process.exitCode = 1;
    });
}
// X17-S4a "Test it yourself": a member-built dispatch base without a
// calendar; the owner adds it in Customize. D-31 already holds T-12 and Bea.
if (process.argv.includes('--serve-dispatch-customize')) {
    void import('./dispatch-customize.js')
        .then(({ withCustomizeDispatch }) => withCustomizeDispatch(async ({ url }) => {
        const closed = new Promise((resolve) => process.once('SIGTERM', resolve));
        process.stdout.write('DISPATCH_CUSTOMIZE=' + JSON.stringify({ url: url.href }) + '\n');
        await closed;
    }, { calendar: false }))
        .catch((err) => {
        console.error(err);
        process.exitCode = 1;
    });
}
