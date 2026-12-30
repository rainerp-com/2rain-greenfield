"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const node_crypto_1 = require("node:crypto");
const map_view_js_1 = require("../../apps/web/src/map-view.js");
const map_admission_js_1 = require("../../packages/postgres-provider/src/map-admission.js");
const map_page_js_1 = require("../../packages/postgres-provider/src/map-page.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const helpers_js_1 = require("../../apps/web/test/helpers.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const link = 'northstar.app:relation.custom_stop_truck';
const entity = 'northstar.app:entity.custom_stop', address = 'northstar.app:field.custom_stop_address';
const chain = [
    index_js_2.CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Truck',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name', required: true }],
            },
            {
                kind: 'addRecordType',
                label: 'Stop',
                companyOwnership: 'entityOwned',
                fields: [
                    { type: 'text', label: 'Name', required: true },
                    { type: 'choice', label: 'Route', options: ['North', 'South'] },
                    { type: 'number', label: 'Sequence' },
                ],
            },
            {
                kind: 'addLink',
                entity,
                label: 'Truck',
                target: 'northstar.app:entity.custom_truck',
            },
            {
                kind: 'addAddressField',
                schemaVersion: 'v6',
                entity,
                fieldId: address,
                label: 'Address',
                required: false,
            },
        ],
    }),
];
function applied(input, source = base) {
    const out = (0, index_js_2.applyCustomizationPatches)(source, input);
    strict_1.default.ok(out.status === 'applied', JSON.stringify(out.status === 'applied' ? null : out));
    return out.authored;
}
const words = { narrow: [] };
function offered() {
    const model = (0, index_js_1.normalizeApplicationPackage)(applied(chain));
    const targets = (0, index_js_2.customizationTargets)(model);
    const target = targets.maps?.find((t) => t.frame.entityId === entity);
    strict_1.default.ok(target);
    const choice = {
        kind: 'addMapViewRevision',
        surface: target.frame.listSurfaceId,
        label: 'Dispatch stops',
        addressFieldId: address,
        groupFieldId: target.groups[0].fieldId,
        orderFieldId: target.orders.find((f) => f.label === 'Sequence').fieldId,
        direction: 'asc',
    };
    return { model, targets, target, choice };
}
(0, node_test_1.default)('Map choices survive label changes, unrelated fields and list arrangements while active and retired', () => {
    const { model, target, choice } = offered(), revision = (0, index_js_2.draftMapRevision)(target, choice);
    strict_1.default.equal(revision.resultDigest, (0, index_js_1.mapDigest)(revision.body));
    strict_1.default.deepEqual((0, index_js_1.mapBindingConflicts)(model, revision.body), []);
    const active = [...chain, revision];
    const current = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(applied(active))).maps.find((t) => t.frame.entityId === entity);
    const retired = (0, index_js_2.draftMapRevision)(current, choice, current.views[0], true);
    for (const prefix of [active, [...active, retired]]) {
        const changes = [
            ...prefix,
            index_js_2.CustomizationPatchSchema.parse({
                kind: 'addField',
                entity,
                field: { type: 'text', label: 'Dispatch note' },
                screens: 'record',
            }),
            index_js_2.CustomizationPatchSchema.parse({
                kind: 'arrangeLayout',
                surface: choice.surface,
                relabel: [{ field: choice.orderFieldId, label: 'Visit number' }],
            }),
        ];
        const result = (0, index_js_1.normalizeApplicationPackage)(applied(changes));
        strict_1.default.deepEqual(result.surfaces.find((s) => s.surfaceId === revision.surfaceId && 'map' in s)?.archetype, 'map');
        const replay = (0, upgrade_replay_js_1.replayCustomizationPatches)(base, changes);
        strict_1.default.equal(replay.status, 'applied', JSON.stringify(replay.status === 'applied' ? null : replay));
        if (replay.status === 'applied')
            strict_1.default.deepEqual(replay.authored, applied(changes));
    }
    const removed = {
        ...model,
        fields: model.fields.filter((f) => f.fieldId !== address),
    };
    strict_1.default.ok((0, index_js_1.mapBindingConflicts)(removed, revision.body).some((c) => c.code === 'RETIRED_TARGET' && c.subject === address));
});
(0, node_test_1.default)('drafter advertises the Map schema and emits the same selected contracts as Customize', async () => {
    const { targets, target, choice } = offered();
    // The tool describes the member from MapDraftSchema itself (rule 12), and
    // the prompt lists the collection's choices by ID.
    const description = (0, index_js_2.describeDrafterKind)('addMapViewRevision');
    strict_1.default.ok(index_js_2.DRAFTING_TOOL.description.includes(description));
    for (const key of Object.keys(index_js_2.MapDraftSchema.shape).filter((key) => key !== 'kind'))
        strict_1.default.match(description, new RegExp(`\\b${key}\\b`, 'u'), key);
    strict_1.default.ok((0, index_js_2.draftingSystemPrompt)(targets).includes(JSON.stringify(target.frame.listSurfaceId)));
    strict_1.default.match(description, /to-one Link/u);
    strict_1.default.ok((0, index_js_2.draftingSystemPrompt)(targets).includes(link));
    for (const input of [choice, { ...choice, groupFieldId: link }]) {
        const expected = (0, index_js_2.draftMapRevision)(target, input);
        const model = {
            modelId: 'map-test',
            async next(request) {
                if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                    return (0, drafting_kind_choice_js_1.kindChoice)([input]);
                return {
                    text: '',
                    toolCalls: [{ id: 'map', name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input }],
                };
            },
        };
        const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Map stops by route and sequence', targets);
        strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'addMapViewRevision', JSON.stringify(result));
        strict_1.default.equal(result.patch.resultDigest, expected.resultDigest);
    }
    const invalid = { ...choice, groupFieldId: choice.orderFieldId };
    strict_1.default.throws(() => (0, index_js_2.draftMapRevision)(target, invalid), /Unavailable Map field/u);
});
(0, node_test_1.default)('a Map pins the link and governed title IDs and refuses a changed binding', () => {
    const { model, target, choice } = offered();
    const revision = (0, index_js_2.draftMapRevision)(target, { ...choice, groupFieldId: link });
    strict_1.default.deepEqual(revision.body.group, {
        fieldId: link,
        fieldType: 'relation',
        queryId: 'northstar.app:query.custom_truck_list',
        titleFieldId: 'northstar.app:field.custom_truck_name',
    });
    strict_1.default.deepEqual((0, index_js_1.mapBindingConflicts)(model, revision.body), []);
    const rebound = {
        ...model,
        relations: model.relations.map((r) => r.relationId === link
            ? { ...r, targetEntity: { ...r.targetEntity, targetId: entity } }
            : r),
    };
    strict_1.default.ok((0, index_js_1.mapBindingConflicts)(rebound, revision.body).length);
    strict_1.default.ok((0, index_js_1.mapBindingConflicts)({ ...model, relations: [] }, revision.body).some((problem) => problem.code === 'RETIRED_TARGET' && problem.subject === link));
});
(0, node_test_1.default)('route filter labels come from the Map collection when the Record omits the group', async () => {
    const { target, choice } = offered();
    const revision = (0, index_js_2.draftMapRevision)(target, choice);
    const group = revision.body.group;
    const surface = {
        label: 'Dispatch',
        map: revision,
        surfaceId: revision.surfaceId,
        fields: [
            {
                kind: 'enumFieldType',
                fieldId: group.fieldId,
                options: [{ optionId: 'route-north', label: 'North depot' }],
            },
        ],
    };
    const record = {
        surfaceId: revision.body.recordSurfaceId,
        lifecycle: 'active',
        fields: [],
    };
    const gateways = {
        queryGateway: {
            previewEligibility: async () => 'eligible',
            invoke: async () => ({
                outcome: 'exact',
                records: [],
                mapCoverage: {
                    revisionId: revision.revisionId,
                    pageSize: 100,
                    stops: [],
                },
            }),
        },
    };
    const slots = await (0, map_view_js_1.readMapSlots)({}, surface, [record], new URL('http://localhost/?route=route-north'), {}, 'company-a', gateways);
    strict_1.default.match(slots.savedViews, /value="route-north" selected>North depot</u);
});
(0, node_test_1.default)('overflow displays the governed page size', async () => {
    const { target, choice } = offered();
    const revision = (0, index_js_2.draftMapRevision)(target, choice);
    const companyId = (0, node_crypto_1.randomUUID)();
    const candidates = Array.from({ length: 101 }, (_, i) => ({
        record: {
            recordId: (0, node_crypto_1.randomUUID)(),
            entityId: entity,
            archived: false,
            revision: 1,
            values: {},
        },
        group: 'North',
        ordered: true,
        ordinal: i + 1,
    }));
    const client = { query: async () => ({ rows: [] }) };
    const surface = {
        archetype: 'map',
        lifecycle: 'active',
        surfaceId: revision.surfaceId,
        map: {
            revisionId: revision.revisionId,
            predecessor: revision.predecessor,
            body: revision.body,
            resultDigest: revision.resultDigest,
        },
    };
    const view = {
        projections: { surface: { payload: { surfaces: [surface] } } },
        pointer: { fence: 1 },
        release: { contentHash: 'test' },
    };
    for (const [queryLimit, expected] of [
        [7, 7],
        [120, 100],
    ]) {
        const request = {
            view,
            definition: {
                queryId: revision.body.listQueryId,
                sourceEntityId: entity,
                maximumResultCount: queryLimit,
            },
            legalEntityReadScope: { legalEntityIds: [companyId] },
            arguments: {
                mapPage: {
                    surfaceId: revision.surfaceId,
                    revisionId: revision.revisionId,
                    companyId,
                },
            },
        };
        const page = await (0, map_page_js_1.finishMapPage)(client, request, candidates);
        strict_1.default.equal(page.records.length, expected);
        const coverage = page.mapCoverage;
        strict_1.default.ok(coverage.hasNext);
        const html = (0, map_view_js_1.renderMapStopList)(page.records.map(() => '<li>Stop</li>'), coverage, '/?stops=' + coverage.hasNext, { narrow: [] });
        strict_1.default.ok(html.includes('Showing ' + expected + ' of 101 in this filter</p>'), html);
        const last = await (0, map_page_js_1.finishMapPage)(client, request, candidates.slice(0, expected));
        strict_1.default.equal(last.mapCoverage.hasNext, undefined);
        strict_1.default.doesNotMatch((0, map_view_js_1.renderMapStopList)([], last.mapCoverage, null, words), /Showing|Next/u);
    }
});
(0, node_test_1.default)('a label-only upgrade compiles active and retired Map choices', async () => {
    const { target, choice } = offered();
    const binding = { ...choice, groupFieldId: link };
    const active = (0, index_js_2.draftMapRevision)(target, binding);
    const retired = (0, index_js_2.draftMapRevision)(target, binding, active, true);
    const authoring = applied(chain);
    const relabelled = structuredClone(authoring);
    const field = relabelled.fields.find((f) => f.fieldId === choice.orderFieldId);
    field.label = 'Visit order';
    const followups = [
        index_js_2.CustomizationPatchSchema.parse({
            kind: 'addField',
            entity,
            field: { type: 'text', label: 'Arrival instructions' },
            screens: 'record',
        }),
        index_js_2.CustomizationPatchSchema.parse({
            kind: 'arrangeLayout',
            surface: choice.surface,
            relabel: [{ field: choice.orderFieldId, label: 'Visit number' }],
        }),
    ];
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const tip = (0, index_js_2.serializeRelease)(application);
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application');
    for (const revisions of [[active], [active, retired]]) {
        const changes = [...revisions, ...followups];
        const result = await (0, index_js_2.compileInSandbox)({
            base: relabelled,
            acknowledgement,
            tip,
            chain: changes,
            upgradeBaseRoot: tip.releaseRoot,
            origins: changes.map((_, i) => ({
                patchId: (0, node_crypto_1.randomUUID)(),
                differentBase: true,
                ...(i === 0 && { parent: authoring }),
            })),
        });
        strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    }
});
(0, node_test_1.default)('Map admission binds the reader, collection, selected fields, slots and connector to the released revision', () => {
    const { target, choice } = offered();
    const { surfaceId, lifecycle, body, revisionId, predecessor, resultDigest } = (0, index_js_2.draftMapRevision)(target, choice);
    const surface = {
        surfaceId,
        archetype: 'map',
        lifecycle,
        map: { body, revisionId, predecessor, resultDigest },
        slots: index_js_1.SURFACE_SLOTS.map.map((slot) => ({ slot })),
        workspace: { ownerSurfaceId: body.listSurfaceId },
        dataSourceQueryId: body.listQueryId,
    };
    const list = {
        surfaceId: body.listSurfaceId,
        dataSourceQueryId: body.listQueryId,
        lifecycle: 'active',
    };
    const record = {
        surfaceId: body.recordSurfaceId,
        dataSourceQueryId: body.getQueryId,
        lifecycle: 'active',
    };
    const query = {
        queryId: body.listQueryId,
        queryType: 'list',
        sourceEntityId: body.entityId,
        legalEntityScope: { cardinality: body.companyScope },
        selections: [
            body.label.fieldId,
            body.addressFieldId,
            body.order.field.fieldId,
            body.group.fieldId,
        ].map((fieldId) => ({ fieldId })),
    };
    const get = {
        queryId: body.getQueryId,
        queryType: 'get',
        sourceEntityId: body.entityId,
    };
    const viewport = {
        fieldId: body.addressFieldId,
        surfaceId,
        contract: body.viewport,
    };
    const inspect = (surfaces = [surface, list, record], floor = index_js_1.MAP_VIEW_READER, queries = [query, get], viewports = [viewport]) => (0, map_admission_js_1.mapBindingsProblem)({ surfaces }, floor, { queries }, { viewports });
    strict_1.default.equal(inspect(), null);
    strict_1.default.ok(inspect(undefined, index_js_1.MAP_VIEW_READER - 1));
    strict_1.default.ok(inspect([list, record], index_js_1.MAP_VIEW_READER, undefined, []));
    for (const replacement of [
        { ...surface, archetype: 'list' },
        { ...surface, slots: surface.slots.slice(1) },
        { ...surface, map: { ...surface.map, resultDigest: '0'.repeat(64) } },
        { ...surface, map: { ...surface.map, predecessor: revisionId } },
        { ...surface, dataSourceQueryId: body.getQueryId },
        { ...surface, workspace: { ownerSurfaceId: body.recordSurfaceId } },
    ])
        strict_1.default.ok(inspect([replacement, list, record]));
    strict_1.default.ok(inspect([surface, list]));
    strict_1.default.ok(inspect([surface, record]));
    strict_1.default.ok(inspect(undefined, undefined, [query]));
    strict_1.default.ok(inspect(undefined, undefined, [get]));
    strict_1.default.ok(inspect(undefined, undefined, [
        { ...query, legalEntityScope: { cardinality: 'different' } },
        get,
    ]));
    for (const { fieldId } of query.selections)
        strict_1.default.ok(inspect(undefined, undefined, [
            {
                ...query,
                selections: query.selections.filter((s) => s.fieldId !== fieldId),
            },
            get,
        ]));
    strict_1.default.ok(inspect(undefined, undefined, undefined, [
        { ...viewport, fieldId: body.label.fieldId },
    ]));
    strict_1.default.equal((0, map_admission_js_1.mapDeclarationProblem)({ surfaces: [surface] }, { surfaces: [surface, list, record] }), null);
    strict_1.default.ok((0, map_admission_js_1.mapDeclarationProblem)({ surfaces: [surface] }, { surfaces: [{ ...surface, lifecycle: 'retired' }] }));
});
(0, node_test_1.default)('a Map beyond its candidate budget asks the dispatcher to narrow the search', () => {
    const partial = (0, map_view_js_1.renderMapStopList)([], { partial: true }, null, words);
    strict_1.default.match(partial, /Narrow the search/);
    strict_1.default.doesNotMatch(partial, /Nothing in this filter/);
    strict_1.default.match((0, map_view_js_1.renderMapStopList)([], { partial: false }, null, words), /Nothing in this filter/);
});
// ---- PLANNER-1 slice 1 review fixes: provider descriptors and wording ----
function stubMap(options) {
    const { target, choice } = offered();
    const revision = (0, index_js_2.draftMapRevision)(target, choice);
    const group = revision.body.group;
    const surface = {
        label: 'Sales map',
        map: revision,
        surfaceId: revision.surfaceId,
        fields: [
            {
                kind: 'enumFieldType',
                fieldId: group.fieldId,
                options: [
                    { optionId: 'north', label: 'North' },
                    { optionId: 'south', label: 'South' },
                ],
            },
        ],
    };
    const owner = {
        surfaceId: revision.body.listSurfaceId,
        lifecycle: 'active',
        label: 'Parties',
        list: { columns: [{ field: group.fieldId, label: 'Territory' }] },
    };
    const record = {
        surfaceId: revision.body.recordSurfaceId,
        lifecycle: 'active',
        fields: [],
    };
    const records = options.stops.map((s, i) => ({
        recordId: s.recordId,
        entityId: entity,
        archived: false,
        revision: 1,
        values: options.values?.(i) ?? {},
        ...(options.displayValues && { displayValues: options.displayValues(i) }),
    }));
    const gateways = {
        viewportNavigation: true,
        addresses: { issueViewport: () => 'handle-1' },
        queryGateway: {
            previewEligibility: async () => 'eligible',
            invoke: async () => ({
                outcome: 'exact',
                records,
                mapCoverage: {
                    revisionId: revision.revisionId,
                    pageSize: 100,
                    partial: false,
                    stops: options.stops,
                    ...options.coverage,
                },
            }),
        },
    };
    return {
        revision,
        render: () => (0, helpers_js_1.demoEntry)().run({}, (view) => (0, map_view_js_1.readMapSlots)(view, surface, [owner, record], new URL(options.url ?? 'http://localhost/'), {}, 'company-a', gateways, (recordId) => '/?record=' + recordId)),
    };
}
const stop = (recordId, group, ordinal, latitude) => ({
    recordId,
    group,
    ordinal,
    point: { latitude, longitude: -114 + ordinal / 100 },
    provenance: 'User pin',
});
(0, node_test_1.default)('a third provider declared only in its adapter descriptor drives display and credit', async () => {
    const { MAP_PROVIDERS } = await import('../../packages/postgres-provider/src/address-provider.js');
    const { target, choice } = offered();
    const revision = (0, index_js_2.draftMapRevision)(target, choice);
    const companyId = (0, node_crypto_1.randomUUID)();
    const recordId = (0, node_crypto_1.randomUUID)();
    const surface = {
        archetype: 'map',
        lifecycle: 'active',
        surfaceId: revision.surfaceId,
        map: {
            revisionId: revision.revisionId,
            predecessor: revision.predecessor,
            body: revision.body,
            resultDigest: revision.resultDigest,
        },
    };
    const request = {
        view: {
            projections: { surface: { payload: { surfaces: [surface] } } },
            pointer: { fence: 1 },
            release: { contentHash: 'test' },
        },
        definition: {
            queryId: revision.body.listQueryId,
            sourceEntityId: entity,
            maximumResultCount: 100,
        },
        legalEntityReadScope: { legalEntityIds: [companyId] },
        arguments: {
            mapPage: {
                surfaceId: revision.surfaceId,
                revisionId: revision.revisionId,
                companyId,
            },
        },
    };
    const candidates = [
        {
            record: {
                recordId,
                entityId: entity,
                archived: false,
                revision: 1,
                values: {},
            },
            group: 'north',
            ordered: true,
            ordinal: 1,
        },
    ];
    const installed = (provider) => ({
        query: async () => ({
            rows: [
                {
                    installation_id: (0, node_crypto_1.randomUUID)(),
                    provider,
                    record_id: recordId,
                    latitude: '51.05',
                    longitude: '-114.07',
                },
            ],
        }),
    });
    // Only the descriptor table changes; the generic page read is unedited.
    const providers = {
        ...MAP_PROVIDERS,
        'osm-like': { display: 'raster', attribution: 'OSM-like tiles' },
        'globe-like': {
            display: 'browser',
            attribution: 'Globe tiles',
            frame: {
                document: 'globe-js',
                title: 'Globe',
                browserKey: () => 'k',
            },
        },
    };
    for (const [name, display, attribution] of [
        ['osm-like', 'raster', 'OSM-like tiles'],
        ['globe-like', 'browser', 'Globe tiles'],
        ['fake', 'raster', 'Demo Maps'],
        ['google', 'browser', 'Google Maps'],
    ]) {
        const coverage = (await (0, map_page_js_1.finishMapPage)(installed(name), request, candidates, providers)).mapCoverage;
        strict_1.default.equal(coverage.display, display, name);
        strict_1.default.equal(coverage.attribution, attribution, name);
        strict_1.default.equal(coverage.stops[0].provenance, attribution, name);
    }
    // An undeclared provider gets no display at all, not another's.
    const unknown = (await (0, map_page_js_1.finishMapPage)(installed('unlisted'), request, candidates, providers)).mapCoverage;
    strict_1.default.equal(unknown.display, undefined);
    strict_1.default.equal(unknown.installationId, undefined);
    // The renderer prints the credit it is given.
    const { render } = stubMap({
        stops: [stop((0, node_crypto_1.randomUUID)(), 'north', 1, 51.05)],
        coverage: {
            installationId: 'i-1',
            display: 'raster',
            attribution: 'OSM-like tiles',
        },
    });
    const slots = await render();
    strict_1.default.match(slots.mapCanvas, /<p>OSM-like tiles<\/p>/u);
    strict_1.default.match(slots.mapCanvas, /\/map\/image\?/u);
});
(0, node_test_1.default)('generic Map code names no map provider', () => {
    for (const file of [
        'packages/postgres-provider/src/map-page.ts',
        'packages/runtime/src/address-gateway.ts',
        'apps/web/src/map-view.ts',
        'apps/web/src/map-display-origins.ts',
        'apps/web/src/app-server.ts',
        'apps/web/src/surface-client.ts',
    ])
        strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)(file, 'utf8'), /\b(?:google|fake|demo maps)\b/iu, file);
});
(0, node_test_1.default)('a Parties map grouped by Territory speaks in its declared labels and titles', async () => {
    const { target, choice } = offered();
    const labelField = (0, index_js_2.draftMapRevision)(target, choice).body.label.fieldId;
    const { render } = stubMap({
        stops: [stop((0, node_crypto_1.randomUUID)(), 'north', 1, 51.05)],
        values: () => ({ [labelField]: 'party-7f3a' }),
        displayValues: () => ({ [labelField]: 'Acme Ltd' }),
        coverage: { hasNext: (0, node_crypto_1.randomUUID)(), total: 30 },
    });
    const slots = await render();
    const all = slots.savedViews + slots.mapCanvas + slots.stopList;
    strict_1.default.match(slots.savedViews, /<label>Territory <select name="route">/u);
    strict_1.default.match(slots.savedViews, /<option value="ungrouped">No Territory</u);
    strict_1.default.match(slots.mapCanvas, /Show all in this filter/u);
    strict_1.default.match(slots.mapCanvas, /aria-label="Territory legend"/u);
    strict_1.default.match(slots.stopList, /Showing 1 of 30 in this filter — choose a Territory/u);
    strict_1.default.match(all, /1\. Acme Ltd/u);
    strict_1.default.doesNotMatch(all, /party-7f3a/u);
    // Visible words only: markup and URLs keep their own parameter names.
    const text = all.replace(/<[^>]*>/gu, ' ');
    strict_1.default.doesNotMatch(text, /\bRoutes?\b|All routes|\bstops\b/iu);
});
(0, node_test_1.default)('two routes on one page get different styles in first-seen order', async () => {
    const { render } = stubMap({
        stops: [
            stop((0, node_crypto_1.randomUUID)(), 'north', 1, 51.05),
            stop((0, node_crypto_1.randomUUID)(), 'north', 2, 51.06),
            stop((0, node_crypto_1.randomUUID)(), 'south', 1, 51.0),
            stop((0, node_crypto_1.randomUUID)(), 'south', 2, 51.01),
        ],
    });
    const { mapCanvas } = await render();
    strict_1.default.match(mapCanvas, /<li class="group-0">North · solid<\/li>/u);
    strict_1.default.match(mapCanvas, /<li class="group-1">South · dashed<\/li>/u);
    strict_1.default.match(mapCanvas, /map-route group-0/u);
    strict_1.default.match(mapCanvas, /map-route group-1/u);
});
(0, node_test_1.default)('Next fits its own page unless an area is chosen, and the summary counts this page', async () => {
    const stops = [
        stop((0, node_crypto_1.randomUUID)(), 'north', 1, 51.05),
        stop((0, node_crypto_1.randomUUID)(), 'north', 2, 51.06),
    ];
    const fitted = await stubMap({
        stops,
        coverage: { hasNext: (0, node_crypto_1.randomUUID)() },
        url: 'http://localhost/?cx=3325&cy=7165&zoom=9&size=medium',
    }).render();
    const next = /href="([^"]*)">Next</u.exec(fitted.stopList)[1];
    strict_1.default.doesNotMatch(next, /[?&](?:amp;)?(?:cx|cy|zoom)=/u);
    strict_1.default.match(next, /stops=/u);
    const inArea = await stubMap({
        stops,
        coverage: { hasNext: (0, node_crypto_1.randomUUID)() },
        url: 'http://localhost/?cx=3325&cy=7165&zoom=9&size=medium&area=1',
    }).render();
    strict_1.default.match(/href="([^"]*)">Next</u.exec(inArea.stopList)[1], /cx=3325&amp;cy=7165&amp;zoom=9/u);
    // A frame far from the page's pins draws none of them on the canvas.
    const away = await stubMap({
        stops,
        url: 'http://localhost/?cx=100&cy=100&zoom=9&size=medium',
    }).render();
    strict_1.default.match(away.mapCanvas, /Map · 0 of 2 on the map/u);
    const own = await stubMap({ stops }).render();
    strict_1.default.match(own.mapCanvas, /Map · 2 of 2 on the map/u);
});
