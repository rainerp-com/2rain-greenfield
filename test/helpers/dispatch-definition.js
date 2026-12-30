"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dispatchRelease = exports.id = exports.local = exports.businesses = void 0;
exports.dispatchDefinition = dispatchDefinition;
exports.exactSetDefinition = exactSetDefinition;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.businesses = [
    {
        job: 'Repair',
        resources: ['Test unit', 'Service truck', 'Technician'],
        positions: [0, 0, 1, 2, 2],
        poolSlot: 3,
    },
    {
        job: 'Delivery',
        resources: ['Forklift', 'Box truck', 'Picker driver'],
        positions: [0, 1, 2],
    },
    {
        job: 'Machining run',
        resources: ['Mill', 'Fixture', 'Machinist'],
        positions: [0, 1, 2],
    },
    {
        job: 'Pickup',
        resources: ['Tractor', 'Trailer', 'Driver'],
        positions: [0, 1, 2],
    },
    {
        job: 'Service visit',
        resources: ['Van', 'Lift', 'Installer'],
        positions: [0, 1, 2, 2],
    },
];
const local = (name) => 'custom_' + name.toLowerCase().replaceAll(' ', '_');
exports.local = local;
const id = (kind, name) => 'northstar.app:' + kind + '.' + name;
exports.id = id;
const ref = (kind, targetId) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
});
const stableUuid = (key) => (0, node_crypto_1.createHash)('md5')
    .update(key)
    .digest('hex')
    .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/u, '$1-$2-4$3-8$4-$5');
function dispatchDefinition(business = exports.businesses[0], base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))) {
    // The timeline fixtures predate the staff-role declaration, whose surface
    // floor would otherwise sit above the timeline floor they assert.
    delete base.staffRoles;
    const job = (0, exports.local)(business.job), types = business.resources.map(exports.local);
    const entity = (name) => (0, exports.id)('entity', name), query = (name) => (0, exports.id)('query', name), perm = (name) => (0, exports.id)('permission', name);
    const patches = [
        {
            kind: 'addRecordType',
            label: business.job,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Start day', type: 'date' },
                { label: 'End day', type: 'date' },
            ],
        },
        ...business.resources.map((label, index) => ({
            kind: 'addRecordType',
            label,
            ...(index === 2 && { companyOwnership: 'entityOwned' }),
            fields: [
                { label: 'Name', type: 'text', required: true },
                {
                    label: 'Condition',
                    type: 'choice',
                    required: true,
                    options: ['Ready', 'Offline'],
                },
            ],
        })),
        {
            kind: 'addLink',
            label: 'Station',
            entity: entity(job),
            target: entity(types[0]),
        },
    ];
    const applied = (0, index_js_2.applyCustomizationPatches)(base, patches);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? [] : applied));
    const authored = applied.authored;
    authored.package = base.package;
    const list = (k) => authored[k];
    const by = (collection, key, value) => {
        const row = list(collection).find((r) => r[key] === value);
        strict_1.default.ok(row, value);
        return row;
    };
    const field = (name, suffix = 'name') => ({
        fieldId: (0, exports.id)('field', name + '_' + suffix),
        fieldType: 'textFieldType',
    });
    const permission = (key, copy) => list('permissions').push({
        ...by('permissions', 'permissionId', perm(copy)),
        permissionId: perm(key),
    });
    const copyQuery = (baseId, newId, permissionId, extra = {}) => {
        const original = by('queries', 'queryId', query(baseId));
        list('queries').push({
            ...original,
            ...extra,
            queryId: query(newId),
            permission: ref('permissionReference', perm(permissionId)),
            selections: original.selections.map((s, i) => ({
                ...s,
                selectionId: (0, exports.id)('selection', newId + '_' + i),
            })),
        });
    };
    for (const c of [
        index_js_1.BOOKING_CAPABILITY,
        index_js_1.BOOKING_AVAILABILITY_CAPABILITY,
        index_js_1.BOOKING_WINDOW_CAPABILITY,
    ])
        list('capabilityRequirements').push({
            kind: 'capabilityRequirement',
            schemaVersion: 'v6',
            capabilityId: c,
            capabilityVersion: 1,
            supportStatus: 'supported',
            declaredEffects: [c === index_js_1.BOOKING_CAPABILITY ? 'appendFact' : 'read'],
            requiredProjections: ['operation', 'policy', 'query', 'storage'],
        });
    permission(job + '_booking_detail', job + '_read');
    copyQuery(job + '_get', job + '_booking_detail', job + '_booking_detail');
    const resources = types.map((name) => {
        const resource = {
            resourceEntityId: entity(name),
            resourceListQueryId: query(name + '_list'),
            resourceGetQueryId: query(name + '_get'),
            resourceTitle: field(name),
        };
        permission(name + '_availability', name + '_read');
        copyQuery(name + '_get', name + '_availability', name + '_availability', {
            tier: 'q2',
            readModel: {
                capability: ref('capabilityReference', index_js_1.BOOKING_AVAILABILITY_CAPABILITY),
                binding: index_js_1.BOOKING_AVAILABILITY_BINDING,
                queries: {
                    resource: ref('queryReference', resource.resourceGetQueryId),
                },
                resultFields: { availability: (0, exports.id)('metric', name + '_availability') },
            },
        });
        copyQuery(name + '_list', name + '_diary', name + '_availability', {
            tier: 'q2',
            readModel: {
                capability: ref('capabilityReference', index_js_1.BOOKING_WINDOW_CAPABILITY),
                binding: index_js_1.BOOKING_WINDOW_BINDING,
                queries: {
                    resource: ref('queryReference', resource.resourceListQueryId),
                    resourceGet: ref('queryReference', resource.resourceGetQueryId),
                    owner: ref('queryReference', query(job + '_get')),
                    detail: ref('queryReference', query(job + '_booking_detail')),
                },
                resultFields: { segments: (0, exports.id)('metric', name + '_diary') },
            },
        });
        return resource;
    });
    let poolBooking;
    const sources = business.positions.map((index, i) => {
        const name = types[index], resource = resources[index], slotId = (0, exports.id)('slot', job + '_assignment_' + i);
        for (const op of ['hold', 'confirm', 'cancel']) {
            const operation = {
                kind: 'operationDefinition',
                schemaVersion: 'v6',
                tier: 'o1',
                operationId: (0, exports.id)('operation', job + '_' + op + '_' + i),
                module: by('entities', 'entityId', entity(job)).module,
                permission: ref('permissionReference', perm(job + '_update')),
                readBack: ref('queryReference', query(job + '_get')),
                confirmation: op === 'hold' ? 'none' : 'humanRequired',
                effect: {
                    kind: 'registeredCapabilityEffect',
                    schemaVersion: 'v6',
                    capability: ref('capabilityReference', index_js_1.BOOKING_CAPABILITY),
                },
                booking: {
                    bindingVersion: 'booking.commitment/v1',
                    operation: op,
                    slotId,
                    slotRevision: (0, exports.id)('revision', job + '_assignment_' + i),
                    declarationRevision: (0, exports.id)('revision', name),
                    ownerEntity: entity(job),
                    resourceEntity: entity(name),
                    ownerReadPermission: perm(job + '_read'),
                    resourceReadPermission: perm(name + '_read'),
                    resourceBlocks: {
                        fieldId: (0, exports.id)('field', name + '_condition'),
                        values: [(0, exports.id)('option', name + '_condition_offline')],
                    },
                    kind: 'unit',
                    fulfilmentMode: 'scheduled',
                    holdSeconds: 900,
                    maxBackdateDays: 0,
                    unit: 'each',
                    scale: 0,
                },
            };
            list('operations').push(operation);
            if (i === business.poolSlot && op === 'hold') {
                poolBooking = {
                    ...operation.booking,
                    kind: 'pool',
                    declarationRevision: (0, exports.id)('revision', name + '_pool'),
                };
                list('operations').push({
                    ...operation,
                    operationId: (0, exports.id)('operation', job + '_hold_pool_' + i),
                    booking: poolBooking,
                });
            }
        }
        return {
            ...resource,
            kind: 'bookingSlot',
            version: 1,
            slotId,
            roleLabel: business.resources[index],
            windowQueryId: query(name + '_diary'),
        };
    });
    const owner = by('surfaces', 'surfaceId', (0, exports.id)('surface', job + '_list'));
    const collection = {
        version: 1,
        entityId: entity(job),
        recordSurfaceId: (0, exports.id)('surface', job + '_detail'),
        listSurfaceId: String(owner.surfaceId),
        title: field(job),
        facts: [],
        listQuery: {
            queryId: query(job + '_list'),
            tier: 'q0',
            companyScope: 'exactlyOne',
        },
        getQueryId: query(job + '_get'),
        axis: { kind: 'companyBusinessCalendar' },
    };
    const make = (suffix, label, sources) => {
        const name = job + '_' + suffix, surfaceId = (0, exports.id)('surface', name), body = { ...collection, sources };
        const calendarResourceRows = {
            body,
            revisionId: stableUuid(name),
            predecessor: null,
            resultDigest: (0, index_js_1.timelineDigest)(body),
        };
        list('surfaces').push({
            kind: 'surfaceDefinition',
            schemaVersion: 'v6',
            archetype: 'calendar',
            surfaceId,
            label,
            lifecycle: 'active',
            module: owner.module,
            dataSource: owner.dataSource,
            workspace: {
                membership: 'contextual',
                ownerSurfaceId: owner.surfaceId,
                entry: owner.workspace.entry,
            },
            slots: index_js_1.SURFACE_SLOTS.calendar.map((slot, i) => ({
                kind: 'surfaceSlot',
                schemaVersion: 'v6',
                slot,
                orderKey: 10 * (i + 1),
                slotId: (0, exports.id)('slot', name + '_' + slot.toLowerCase()),
                content: owner.slots[0].content,
            })),
            statusRoles: [],
            calendarResourceRows,
        });
        return { surfaceId, calendarResourceRows };
    };
    const desk = make('timeline', 'Dispatch day', sources);
    const rel = list('relations').find((r) => r.sourceEntity.targetId === entity(job) &&
        r.targetEntity.targetId === resources[0].resourceEntityId);
    const s = {
        ...resources[0],
        kind: 'relatedInterval',
        version: 1,
        relationId: String(rel.relationId),
        interval: {
            kind: 'pair',
            start: { fieldId: field(job, 'start_day').fieldId, granularity: 'date' },
            end: { fieldId: field(job, 'end_day').fieldId, granularity: 'date' },
            endConvention: 'inclusiveCivil',
            boundaryRule: 'ADR-0083-A1',
        },
    };
    const ordinary = make('calendar_rows', 'Station schedule', [s]);
    return { authored, job, types, sources, desk, ordinary, poolBooking };
}
function exactSetDefinition(business = exports.businesses[0]) {
    const definition = dispatchDefinition(business);
    const { authored, job, sources } = definition;
    const operations = authored.operations;
    const list = (key) => authored[key];
    const getId = (0, exports.id)('query', job + '_get');
    const usage = (0, exports.id)('query', job + '_usage');
    const detail = list('queries').find((q) => q.queryId === getId);
    list('capabilityRequirements').push({
        ...list('capabilityRequirements').find((c) => c.capabilityId === index_js_1.BOOKING_WINDOW_CAPABILITY),
        capabilityId: index_js_1.BOOKING_USAGE_CAPABILITY,
    });
    list('queries').push({
        ...detail,
        queryId: usage,
        tier: 'q2',
        permission: ref('permissionReference', (0, exports.id)('permission', job + '_booking_detail')),
        selections: detail.selections.map((s, i) => ({
            ...s,
            selectionId: (0, exports.id)('selection', job + '_usage_' + i),
        })),
        readModel: {
            capability: ref('capabilityReference', index_js_1.BOOKING_USAGE_CAPABILITY),
            binding: index_js_1.BOOKING_USAGE_BINDING,
            queries: { owner: ref('queryReference', getId) },
            resultFields: { usage: (0, exports.id)('metric', job + '_usage') },
        },
    });
    for (const verb of ['hold', 'confirm', 'cancel']) {
        const memberOperations = sources.map((_, i) => (0, exports.id)('operation', job + '_' + verb + '_' + String(i)));
        const root = operations.find((op) => op.operationId === memberOperations[0]);
        const permissionId = (0, exports.id)('permission', job + '_set_' + verb);
        const permissions = authored.permissions;
        permissions.push({
            ...permissions.find((p) => p.permissionId === (0, exports.id)('permission', job + '_update')),
            permissionId,
        });
        // X17-S4 amendment 9: rules stay on members; a root carries none.
        const { resourceBlocks: _blocks, resourceEligibility: _eligibility, ...terms } = root.booking;
        void _blocks;
        void _eligibility;
        operations.push({
            ...root,
            permission: ref('permissionReference', permissionId),
            operationId: (0, exports.id)('operation', job + '_set_' + verb),
            label: {
                hold: 'Hold resources',
                confirm: 'Confirm resources',
                cancel: 'Cancel resources',
            }[verb],
            confirmation: 'humanRequired',
            booking: {
                ...terms,
                bindingVersion: 'booking.exactSet/v1',
                setId: (0, exports.id)('set', job),
                setRevision: (0, exports.id)('revision', job + '_set'),
                usageQueryId: usage,
                availabilityQueries: business.positions.map((index) => (0, exports.id)('query', definition.types[index] + '_availability')),
                memberOperations,
                slots: sources.map((s) => s.slotId),
            },
        });
    }
    // Swap stays an individual command on a set member (the third position).
    const permissions = authored.permissions;
    const stewardPermission = (0, exports.id)('permission', job + '_set_steward');
    permissions.push({
        ...permissions.find((p) => p.permissionId === (0, exports.id)('permission', job + '_update')),
        permissionId: stewardPermission,
        action: 'transition',
    });
    const third = operations.find((op) => op.operationId === (0, exports.id)('operation', job + '_cancel_2'));
    operations.push({
        ...third,
        operationId: (0, exports.id)('operation', job + '_swap_2'),
        booking: {
            ...third.booking,
            bindingVersion: 'booking.fulfilment/v1',
            operation: 'swap',
            stewardPermission,
            maxCorrectionAgeDays: 0,
        },
    });
    return definition;
}
const dispatchRelease = (authored, previous = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')) => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(previous, authored, (0, apply_js_1.customPermissionBindings)(authored));
exports.dispatchRelease = dispatchRelease;
