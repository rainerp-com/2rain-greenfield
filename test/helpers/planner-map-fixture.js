"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stopSetup = exports.stopScope = exports.dispatchDay = exports.southRoute = exports.northRoute = exports.stopDay = exports.stopSequence = exports.stopRoute = exports.stopName = exports.stopAddress = exports.stopEntity = void 0;
exports.activateMapFixtureChange = activateMapFixtureChange;
exports.fixtureMapRevision = fixtureMapRevision;
const close_fixture_app_js_1 = require("./close-fixture-app.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_events_1 = require("node:events");
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const map_revision_js_1 = require("../../packages/customization/src/map-revision.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("./postgres.js");
exports.stopEntity = 'northstar.app:entity.custom_stop';
exports.stopAddress = 'northstar.app:field.custom_stop_address';
exports.stopName = 'northstar.app:field.custom_stop_name';
exports.stopRoute = 'northstar.app:field.custom_stop_route';
exports.stopSequence = 'northstar.app:field.custom_stop_sequence';
exports.stopDay = 'northstar.app:field.custom_stop_day';
exports.northRoute = 'northstar.app:option.custom_stop_route_north';
exports.southRoute = 'northstar.app:option.custom_stop_route_south';
exports.dispatchDay = '2026-11-21';
exports.stopScope = 'northstar.app:parameter.custom_stop_list_legal_entity_scope';
exports.stopSetup = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            companyOwnership: 'entityOwned',
            label: 'Stop',
            fields: [
                { type: 'text', label: 'Name', required: true },
                { type: 'choice', label: 'Route', options: ['North', 'South'] },
                { type: 'number', label: 'Sequence' },
                { type: 'date', label: 'Day' },
            ],
        },
        {
            kind: 'addAddressField',
            schemaVersion: 'v6',
            entity: exports.stopEntity,
            fieldId: exports.stopAddress,
            label: 'Address',
            required: false,
        },
    ],
};
async function activateMapFixtureChange(service, change) {
    const draft = await service.draft(change, 'visualBuilder');
    strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
    await service.approve(draft.patchId);
    await service.activate(draft.patchId);
}
async function fixtureMapRevision(service) {
    const target = (await service.targets()).maps?.find((t) => t.frame.entityId === exports.stopEntity);
    strict_1.default.ok(target);
    return (0, map_revision_js_1.draftMapRevision)(target, {
        kind: 'addMapViewRevision',
        label: 'Dispatch map',
        surface: target.frame.listSurfaceId,
        addressFieldId: exports.stopAddress,
        orderFieldId: exports.stopSequence,
        groupFieldId: exports.stopRoute,
        dayFieldId: exports.stopDay,
        timeZone: 'America/Edmonton',
        direction: 'asc',
    });
}
async function serve() {
    await (0, postgres_js_1.withEphemeralPostgres)('planner-map-browser', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
            tenantSlug: 'planner-map-browser',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 }), opened = await (0, composition_root_js_1.openCustomizeService)(options);
        (0, close_fixture_app_js_1.trackFixtureRequests)(app.server);
        try {
            await activateMapFixtureChange(opened.service, exports.stopSetup);
            const map = await fixtureMapRevision(opened.service);
            await activateMapFixtureChange(opened.service, map);
            await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                strict_1.default.ok(await app.runtime.addresses.configure(view, agent_world_js_1.COMPANY, {
                    provider: 'fake',
                    account: 'dispatch',
                    enabled: true,
                    enrichment: true,
                    calls: 100,
                    budgetMicros: 0,
                }));
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            for (const [label, lat] of [
                ['Warehouse', '53.51'],
                ['Pickup', '53.52'],
            ]) {
                const r = await world.invoke('custom_stop_create', {
                    legalEntityId: agent_world_js_1.COMPANY,
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [exports.stopName]: label,
                        [exports.stopDay]: exports.dispatchDay,
                        [exports.stopRoute]: exports.northRoute,
                        [exports.stopSequence]: label === 'Warehouse' ? '2' : '10',
                        [exports.stopAddress]: {
                            schemaVersion: 'northstar.address-value/v1',
                            text: label,
                            pin: { kind: 'user', latitude: lat, longitude: '-113.53' },
                        },
                    },
                });
                strict_1.default.equal(r.outcome, 'succeeded');
            }
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', map.surfaceId);
            url.searchParams.set(exports.stopScope, agent_world_js_1.COMPANY);
            url.searchParams.set('day', exports.dispatchDay);
            process.stdout.write('PLANNER_MAP_URL=' + url.href + '\n');
            process.stdin.resume();
            await (0, node_events_1.once)(process.stdin, 'end');
        }
        finally {
            await opened.close();
            await (0, close_fixture_app_js_1.closeFixtureApp)(app, 'planner-map');
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
if (process.argv.includes('--serve'))
    void serve().catch((error) => {
        console.error(error);
        // exit, not exitCode: the child holds stdin and would stay alive after a
        // bound error from closeFixtureApp (CI-8).
        process.exit(1);
    });
