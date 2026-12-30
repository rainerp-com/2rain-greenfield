"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const { authored: base, release } = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
const acknowledgement = (0, reports_preceding_release_js_1.acknowledgementForBase)(base);
const NS = 'northstar.app';
const equipment = `${NS}:entity.custom_equipment`;
const recordType = {
    kind: 'addRecordType',
    label: 'Equipment',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Status', type: 'text' },
    ],
};
const appointment = {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: equipment },
    fieldId: `${NS}:field.custom_equipment_service_at`,
    label: 'Service appointment',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
};
const fieldId = appointment.fieldId;
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
function calculatedOnItem() {
    const target = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(base))
        .calculatedDisplayTargets.find((t) => t.recordSurfaceId === `${NS}:surface.item_detail`);
    const draft = customization.calculatedDisplayDraft(target, {
        label: 'Margin CAD',
        operator: 'subtract',
        leftFieldId: `${NS}:field.item_price_cad`,
        rightFieldId: `${NS}:field.item_standard_cost_cad`,
        listSurfaceId: `${NS}:surface.item_list`,
    });
    return draft;
}
const note = {
    kind: 'addField',
    entity: equipment,
    field: { label: 'Note', type: 'text' },
};
/** Compiles through the isolated sandbox; a forged edit lands on the applied definition. */
async function compile(chain, mutate) {
    if (!mutate)
        return customization.compileInSandbox({
            acknowledgement,
            base,
            chain: chain.map(patch),
            tip: customization.serializeRelease(tip),
        });
    const applied = customization.applyCustomizationPatches(base, chain.map(patch));
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = structuredClone(applied.authored);
    mutate(authored);
    return customization.compileInSandbox({
        acknowledgement,
        base: authored,
        chain: [patch(note)],
        tip: customization.serializeRelease(tip),
    });
}
function refusalOf(result) {
    strict_1.default.notEqual(result.status, 'compiled');
    return JSON.stringify(result);
}
function lastRelease(result) {
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 800));
    return customization.parseSerializedRelease(result.steps.at(-1).release);
}
(0, node_test_1.default)('typed entry refuses the Toronto gap, asks for an offset in the repeat and validates a supplied offset', () => {
    const zone = 'America/Toronto';
    const gap = (0, index_js_1.resolveTypedEntry)('2026-03-08T02:30', zone);
    strict_1.default.equal(gap.status, 'refused');
    strict_1.default.ok(gap.status === 'refused' && gap.code === 'DATE_TIME_NONEXISTENT');
    const repeat = (0, index_js_1.resolveTypedEntry)('2026-11-01T01:30', zone);
    strict_1.default.ok(repeat.status === 'refused' && repeat.code === 'DATE_TIME_AMBIGUOUS');
    strict_1.default.deepEqual('offsets' in repeat && repeat.offsets, [-14400, -18000]);
    for (const [offset, instant] of [
        [-14400, '2026-11-01T05:30:00.000Z'],
        [-18000, '2026-11-01T06:30:00.000Z'],
    ]) {
        const resolved = (0, index_js_1.resolveTypedEntry)('2026-11-01T01:30', zone, offset);
        strict_1.default.ok(resolved.status === 'resolved');
        strict_1.default.equal(resolved.instant, instant);
    }
    const foreign = (0, index_js_1.resolveTypedEntry)('2026-11-01T01:30', zone, -21600);
    strict_1.default.ok(foreign.status === 'refused' && foreign.code === 'DATE_TIME_OFFSET_INVALID');
    const precise = (0, index_js_1.resolveTypedEntry)('2026-11-01T09:00:00.1234', zone);
    strict_1.default.ok(precise.status === 'refused' &&
        precise.code === 'DATE_TIME_PRECISION_EXCEEDED');
    const kept = (0, index_js_1.resolveTypedEntry)('2026-11-01T09:00:00.123', zone);
    strict_1.default.ok(kept.status === 'resolved');
    strict_1.default.equal(kept.civil, '2026-11-01T09:00:00.123');
});
(0, node_test_1.default)('zone names normalize links to canonical IANA IDs and refuse unknown and fixed-offset IDs', () => {
    strict_1.default.equal((0, index_js_1.canonicalZone)('Canada/Eastern'), 'America/Toronto');
    strict_1.default.equal((0, index_js_1.canonicalZone)('Asia/Calcutta'), 'Asia/Kolkata');
    strict_1.default.equal((0, index_js_1.canonicalZone)('Asia/Kolkata'), 'Asia/Kolkata');
    strict_1.default.equal((0, index_js_1.canonicalZone)('UTC'), 'Etc/UTC');
    strict_1.default.equal((0, index_js_1.canonicalZone)('Etc/UTC'), 'Etc/UTC');
    strict_1.default.equal((0, index_js_1.canonicalZone)('Etc/GMT+5'), null);
    strict_1.default.equal((0, index_js_1.canonicalZone)('Nowhere/Special'), null);
});
(0, node_test_1.default)('record-zone display prints the captured civil value in every process zone', () => {
    const saved = {
        schemaVersion: 'northstar.date-time-value/v1',
        instant: '2026-11-01T06:30:00.000Z',
        civil: '2026-11-01T01:30:00.000',
        offsetSeconds: -18000,
        zone: 'America/Toronto',
        tzdbVersion: '2025c',
        zoneSource: { kind: 'perRecordIana' },
    };
    const script = `
import { formatRecordZone, formatCivilDate } from './packages/canonical-model/src/date-time-field.ts';
const value = JSON.parse(process.argv[1]);
console.log(JSON.stringify([formatRecordZone(value), formatCivilDate('2026-03-08'), new Date(value.instant).toString()]));`;
    for (const zone of ['UTC', 'Pacific/Kiritimati', 'America/Edmonton']) {
        const [record, civil, process] = JSON.parse((0, node_child_process_1.execFileSync)(globalThis.process.execPath, [
            '--import',
            'tsx',
            '--input-type=module',
            '-e',
            script,
            JSON.stringify(saved),
        ], { env: { ...globalThis.process.env, TZ: zone }, encoding: 'utf8' }));
        strict_1.default.equal(record, 'November 1, 2026, 01:30 UTC−05:00 America/Toronto', zone);
        strict_1.default.equal(civil, 'March 8, 2026', zone);
        if (zone === 'UTC')
            strict_1.default.match(process, /06:30/u);
    }
});
(0, node_test_1.default)('the patch parser admits addDateTimeField alone and in a change set, and refuses an unknown target', () => {
    strict_1.default.equal(customization.parseCustomizationPatch(appointment).status, 'parsed');
    strict_1.default.equal(customization.parseCustomizationPatch({
        kind: 'changeSet',
        patches: [recordType, appointment],
    }).status, 'parsed');
    strict_1.default.equal(customization.parseCustomizationPatch({
        ...appointment,
        target: { kind: 'documentHeader', recordTypeId: equipment },
    }).status, 'invalid');
    strict_1.default.equal(customization.parseCustomizationPatch({
        ...appointment,
        zoneSource: { kind: 'viewerDevice', version: 'v1' },
    }).status, 'invalid');
});
(0, node_test_1.default)('the declaration binds one logical field on the same three catalogs at the dateTime reader floor', async () => {
    for (const chain of [
        [recordType, appointment],
        [{ kind: 'changeSet', patches: [recordType, appointment] }],
    ]) {
        const bundle = lastRelease(await compile(chain)).compiled.bundle;
        const payloads = new Map(bundle.releaseManifest.projections.map((projection) => {
            const manifest = bundle.artifacts.find((a) => a.contentHash === projection.artifactRoot);
            const chunk = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes));
            const artifact = bundle.artifacts.find((a) => a.contentHash === chunk.chunks[0]?.contentHash);
            return [
                projection.familyId,
                {
                    floor: projection.requiredRuntimeCapability?.minimumVersion,
                    payload: artifact
                        ? JSON.parse(new TextDecoder().decode(artifact.canonicalBytes))
                        : null,
                },
            ];
        }));
        const families = [
            protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog,
            protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog,
            protocol_js_1.PROJECTION_FAMILY_IDS.surfaceManifest,
        ];
        const bindings = families.map((family) => (0, index_js_1.canonicalize)(payloads.get(family)?.payload?.dateTimeBindings ?? null));
        strict_1.default.equal(new Set(bindings).size, 1);
        strict_1.default.deepEqual(JSON.parse(bindings[0]), [
            {
                schemaVersion: 'v6',
                fieldId,
                entityId: equipment,
                logicalType: 'dateTime',
                zoneSource: { kind: 'perRecordIana', version: 'v1' },
            },
        ]);
        strict_1.default.equal(payloads.get(protocol_js_1.PROJECTION_FAMILY_IDS.surfaceManifest)?.floor, index_js_1.DATE_TIME_FIELD_READER);
    }
});
(0, node_test_1.default)('a release without the declaration emits no key, binding or floor', async () => {
    const applied = customization.applyCustomizationPatches(base, [
        patch(recordType),
    ]);
    strict_1.default.ok(applied.status === 'applied');
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.equal('dateTimeFields' in normalized, false);
    const release = lastRelease(await compile([recordType]));
    strict_1.default.doesNotMatch(JSON.stringify(release.compiled.bundle.releaseManifest.projections.map((p) => p.requiredRuntimeCapability)), new RegExp(`"minimumVersion":${String(index_js_1.DATE_TIME_FIELD_READER)}`));
});
(0, node_test_1.default)('first-party records, lines and forged non-instant scalars are named gaps', async () => {
    const firstParty = customization.applyCustomizationPatches(base, [
        patch({
            ...appointment,
            target: { kind: 'tenantRecordType', recordTypeId: `${NS}:entity.item` },
            fieldId: `${NS}:field.custom_item_service_at`,
        }),
    ]);
    strict_1.default.equal(firstParty.status, 'refused');
    strict_1.default.match(refusalOf(await compile([recordType, appointment], (def) => {
        const field = def.fields.find((f) => f.fieldId === fieldId);
        field.fieldType = {
            ...field.fieldType,
            timezoneSemantics: 'offsetDateTime',
        };
    })), /millisecond UTC instant/u);
});
// Each consumer v1 does not admit is refused by logical type, naming the field
// and the consumer, whatever channel put the binding there.
const consumers = [
    [
        'list filter',
        (def) => {
            const list = def.surfaces.find((s) => s.surfaceId === `${NS}:surface.custom_equipment_list`).list;
            list.filters.push({
                filterId: `${NS}:filter.custom_equipment_list_service_at`,
                label: 'Appointment',
                orderKey: 900,
                field: fieldId,
                options: [{ value: '2026-11-01', label: 'Nov 1' }],
            });
        },
        /list filter/u,
    ],
    [
        'metric card sum',
        (def) => {
            const query = def.queries.find((q) => q.queryId === `${NS}:query.custom_equipment_list`);
            query.listSumFields = [fieldId];
        },
        /metric card/u,
    ],
    [
        'calculated display operand',
        (def) => {
            const price = `${NS}:field.item_price_cad`;
            const swap = (value) => value === price
                ? fieldId
                : Array.isArray(value)
                    ? value.map(swap)
                    : value && typeof value === 'object'
                        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v)]))
                        : value;
            def.calculatedDisplayFields = [swap(calculatedOnItem().field)];
        },
        /calculated operand/u,
    ],
];
for (const [name, mutate, pattern] of consumers) {
    (0, node_test_1.default)(`a forged ${name} on a dateTime field refuses by logical type`, async () => {
        const message = refusalOf(await compile([recordType, appointment], mutate));
        strict_1.default.match(message, pattern);
        strict_1.default.match(message, new RegExp(fieldId.replace('.', '\\.')));
        strict_1.default.match(message, /dateTime/u);
    });
}
function rule(predicate) {
    const schemaVersion = 'v6';
    return {
        kind: 'addValidation',
        rule: {
            kind: 'validationRule',
            schemaVersion,
            ruleId: `${NS}:rule.custom_equipment_appointment`,
            targetId: equipment,
            boundOperationIds: [
                `${NS}:operation.custom_equipment_create`,
                `${NS}:operation.custom_equipment_update`,
            ],
            trigger: { schemaVersion, kind: 'afterDefaultsOrChangedFields' },
            absence: { schemaVersion, kind: 'validationThreeValued' },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: 'A scheduled job needs an appointment.',
            fieldAnchors: [fieldId],
            predicate,
        },
    };
}
(0, node_test_1.default)('presence is admitted on the whole value; comparison and length operands are named gaps', async () => {
    const schemaVersion = 'v6';
    const status = `${NS}:field.custom_equipment_status`;
    const scheduled = 'Scheduled';
    const presence = rule({
        schemaVersion,
        kind: 'any',
        terms: [
            {
                schemaVersion,
                kind: 'not',
                term: {
                    schemaVersion,
                    kind: 'comparison',
                    operator: 'equal',
                    left: {
                        schemaVersion,
                        kind: 'field',
                        fieldId: status,
                        select: 'value',
                    },
                    right: {
                        schemaVersion,
                        kind: 'literal',
                        scalar: { kind: 'text', value: scheduled },
                    },
                },
            },
            {
                schemaVersion,
                kind: 'required',
                operand: { schemaVersion, kind: 'field', fieldId, select: 'value' },
            },
        ],
    });
    lastRelease(await compile([recordType, appointment, presence]));
    const comparison = rule({
        schemaVersion,
        kind: 'comparison',
        operator: 'greaterThan',
        left: { schemaVersion, kind: 'field', fieldId, select: 'value' },
        right: {
            schemaVersion,
            kind: 'literal',
            scalar: { kind: 'date', value: '2026-11-01' },
        },
    });
    strict_1.default.match(refusalOf(await compile([recordType, appointment, comparison])), /comparison operand/u);
    const length = rule({
        schemaVersion,
        kind: 'comparison',
        operator: 'lessThan',
        left: { schemaVersion, kind: 'field', fieldId, select: 'textLength' },
        right: {
            schemaVersion,
            kind: 'literal',
            scalar: { kind: 'integer', value: '10' },
        },
    });
    strict_1.default.match(refusalOf(await compile([recordType, appointment, length])), /maximum length/u);
});
(0, node_test_1.default)('a saved list view filtering on the field refuses when saved, and a sort by it is admitted', async () => {
    const list = `${NS}:surface.custom_equipment_list`;
    const title = `${NS}:list_column.custom_equipment_list_name`;
    const column = `${NS}:list_column.custom_equipment_list_custom_equipment_service_at`;
    const sorted = await compile([
        recordType,
        appointment,
        {
            kind: 'saveListView',
            surface: list,
            label: 'By appointment',
            columns: [title, column],
            sort: [{ column, direction: 'ascending' }],
            filters: [],
        },
    ]);
    lastRelease(sorted);
    const filtered = await compile([
        recordType,
        appointment,
        {
            kind: 'saveListView',
            surface: list,
            label: 'On a day',
            columns: [title, column],
            sort: [],
            filters: [{ field: fieldId, value: '2026-11-01' }],
        },
    ]);
    // No declared filter can exist on the field, so the saved view refuses.
    strict_1.default.match(refusalOf(filtered), /CUSTOMIZE_LIST_VIEW_INVALID/u);
});
(0, node_test_1.default)('with the member active and after its field retires, adding a field and arranging the list still compile', async () => {
    const later = [
        {
            kind: 'addField',
            entity: equipment,
            field: { label: 'Bay', type: 'text' },
        },
        {
            kind: 'arrangeLayout',
            surface: `${NS}:surface.custom_equipment_list`,
            relabel: [{ field: `${NS}:field.custom_equipment_name`, label: 'Tool' }],
        },
    ];
    lastRelease(await compile([recordType, appointment, ...later]));
    const retired = await compile([recordType, appointment, ...later], (def) => {
        def.fields.find((f) => f.fieldId === fieldId).lifecycle = 'retired';
    });
    lastRelease(retired);
});
(0, node_test_1.default)('serving admission refuses disagreeing bindings, a missing catalog binding and an understated floor', async () => {
    const { dateTimeBindingsProblem } = await import('../../packages/postgres-provider/src/date-time-admission.js');
    const binding = {
        schemaVersion: 'v6',
        fieldId,
        entityId: equipment,
        logicalType: 'dateTime',
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
    };
    const payload = { dateTimeBindings: [binding] };
    strict_1.default.equal(dateTimeBindingsProblem([payload, payload, payload], index_js_1.DATE_TIME_FIELD_READER, [binding]), null);
    strict_1.default.equal(dateTimeBindingsProblem([{}, {}, {}], 34, []), null);
    strict_1.default.match(dateTimeBindingsProblem([payload, {}, payload], index_js_1.DATE_TIME_FIELD_READER, [
        binding,
    ]) ?? '', /disagree/u);
    strict_1.default.match(dateTimeBindingsProblem([
        payload,
        payload,
        {
            dateTimeBindings: [
                {
                    ...binding,
                    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
                },
            ],
        },
    ], index_js_1.DATE_TIME_FIELD_READER, [binding]) ?? '', /disagree/u);
    strict_1.default.match(dateTimeBindingsProblem([payload, payload, payload], index_js_1.DATE_TIME_FIELD_READER - 1, [binding]) ?? '', /floor/u);
    strict_1.default.match(dateTimeBindingsProblem([{}, {}, {}], index_js_1.DATE_TIME_FIELD_READER, []) ?? '', /floor without/u);
});
(0, node_test_1.default)('the in-app drafter can emit addDateTimeField with keys generated from the member schema', () => {
    const schema = customization.draftingToolInputSchema();
    strict_1.default.ok(schema.properties.kind?.enum?.includes('addDateTimeField'));
    for (const key of ['schemaVersion', 'target', 'fieldId', 'zoneSource'])
        strict_1.default.ok(key in schema.properties, key);
    strict_1.default.deepEqual(Object.keys(customization.DATE_TIME_DRAFTER_PROPERTIES).sort(), ['fieldId', 'schemaVersion', 'target', 'zoneSource']);
    // addLink's string target and the member's tenantRecordType target coexist.
    const target = JSON.stringify(schema.properties.target);
    strict_1.default.match(target, /"type":"string"/u);
    strict_1.default.match(target, /tenantRecordType/u);
    strict_1.default.match(target, /operation/u);
});
(0, node_test_1.default)('the web control preserves typed entry, leaves an untouched capture alone and prints record zone', async () => {
    const web = {
        ...(await import('../../apps/web/src/date-time-field.js')),
        ...(await import('../../apps/web/src/component-registry.js')),
    };
    const binding = {
        schemaVersion: 'v6',
        fieldId,
        entityId: equipment,
        logicalType: 'dateTime',
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
    };
    const saved = {
        schemaVersion: 'northstar.date-time-value/v1',
        instant: '2026-11-01T06:30:15.250Z',
        civil: '2026-11-01T01:30:15.250',
        offsetSeconds: -18000,
        zone: 'America/Toronto',
        tzdbVersion: '2025c',
        zoneSource: { kind: 'perRecordIana' },
    };
    const edit = web.renderDateTimeEntry(binding, 'value:f', saved, '');
    strict_1.default.match(edit, /type="datetime-local" step="60"/u);
    strict_1.default.match(edit, /value="2026-11-01T01:30"/u);
    strict_1.default.match(edit, /<option value="America\/Toronto" selected>/u);
    strict_1.default.match(edit, /Recorded November 1, 2026, 01:30:15\.250 UTC\u221205:00 America\/Toronto/u);
    // Re-sending the shown minute with the recorded zone is untouched, so the
    // sub-minute capture survives; any change submits a whole typed entry.
    const recorded = /name="value:f:recorded" value="([^"]+)"/u.exec(edit)[1];
    strict_1.default.deepEqual(web.dateTimeFromForm('value:f', {
        'value:f': '2026-11-01T01:30',
        'value:f:zone': 'America/Toronto',
        'value:f:recorded': recorded,
    }), { kind: 'nothing' });
    strict_1.default.deepEqual(web.dateTimeFromForm('value:f', {
        'value:f': '2026-11-01T01:30',
        'value:f:zone': 'America/Toronto',
        'value:f:offset': '-14400',
        'value:f:recorded': recorded,
    }), {
        kind: 'set',
        value: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: '2026-11-01T01:30',
            zone: 'America/Toronto',
            offsetSeconds: -14400,
        },
    });
    // A refused repeated hour comes back with the typed entry and both offsets.
    const ambiguous = web.renderDateTimeEntry(binding, 'value:f', {
        civil: '2026-11-01T01:30',
        zone: 'America/Toronto',
        offsets: [-14400, -18000],
    }, '');
    strict_1.default.match(ambiguous, /value="2026-11-01T01:30"/u);
    strict_1.default.match(ambiguous, /name="value:f:offset" required/u);
    strict_1.default.match(ambiguous, /<option value="-14400">UTC\u221204:00<\/option><option value="-18000">UTC\u221205:00<\/option>/u);
    const company = web.renderDateTimeEntry({
        ...binding,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    }, 'value:f', undefined, '', '74000000-0000-4000-8000-000000000001');
    strict_1.default.doesNotMatch(company, /:zone/u);
    strict_1.default.match(company, /name="value:f:company" value="74000000-0000-4000-8000-000000000001"/u, 'the company-calendar control submits the displayed company');
    strict_1.default.equal(web.recordZoneText(saved), 'November 1, 2026, 01:30:15.250 UTC\u221205:00 America/Toronto');
    strict_1.default.equal(web.recordZoneText('2026-11-01T06:30:00.000Z'), null);
});
(0, node_test_1.default)('serving and storage independently refuse a consistent omission of an active dateTime binding', async () => {
    const { declaredDateTimeFields, dateTimeBindingsProblem } = await import('../../packages/postgres-provider/src/date-time-admission.js');
    const { dateTimeStorageDisagreement } = await import('../../packages/postgres-provider/src/date-time-storage.js');
    const release = lastRelease(await compile([recordType, appointment]));
    const payloads = release.compiled.bundle.artifacts
        .filter((a) => a.artifactKind === 'projectionChunk')
        .map((a) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)));
    const storage = payloads.find((p) => p.kind === 'storageTargetPayload');
    const fields = declaredDateTimeFields(release.normalizedDefinitionBytes);
    strict_1.default.deepEqual(fields.active.map((b) => b.fieldId), [fieldId]);
    const consumers = payloads.filter((p) => Object.hasOwn(p, 'dateTimeBindings'));
    strict_1.default.equal(consumers.length, 3);
    strict_1.default.equal(dateTimeBindingsProblem(consumers, index_js_1.DATE_TIME_FIELD_READER, fields.active), null);
    strict_1.default.equal(dateTimeStorageDisagreement(consumers[0], storage, fields.retired), null);
    for (const payload of consumers)
        delete payload.dateTimeBindings;
    strict_1.default.match(dateTimeBindingsProblem(consumers, index_js_1.DATE_TIME_FIELD_READER - 1, fields.active) ?? '', /active field declaration/u, 'the serving loader must compare the catalogs with the pinned declaration');
    strict_1.default.equal(dateTimeStorageDisagreement(consumers[0], storage, fields.retired), fieldId, 'active capture is missing its writer binding');
    // Retirement keeps the physical capture but removes its logical binding.
    const definition = JSON.parse(new TextDecoder().decode(release.normalizedDefinitionBytes));
    definition.fields.find((f) => f.fieldId === fieldId).lifecycle = 'retired';
    const retired = declaredDateTimeFields(Buffer.from(JSON.stringify(definition)));
    strict_1.default.deepEqual([...retired.retired], [fieldId]);
    strict_1.default.equal(dateTimeBindingsProblem(consumers, index_js_1.DATE_TIME_FIELD_READER - 1, retired.active), null);
    strict_1.default.equal(dateTimeStorageDisagreement(consumers[0], storage, retired.retired), null);
});
(0, node_test_1.default)('dateTime entry offers both UTC spellings on the pinned tzdb and retains historical zone choices', async () => {
    const { renderDateTimeEntry } = await import('../../apps/web/src/component-registry.js');
    const binding = {
        schemaVersion: 'v6',
        entityId: equipment,
        fieldId,
        logicalType: 'dateTime',
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
    };
    const empty = renderDateTimeEntry(binding, 'visit', null, '');
    for (const zone of ['UTC', 'Etc/UTC'])
        strict_1.default.ok(empty.includes(`<option value="${zone}">`), `picker is missing ${zone}`);
    for (const zone of ['Etc/UTC', 'Etc/UCT']) {
        const reopened = renderDateTimeEntry(binding, 'visit', {
            schemaVersion: 'northstar.date-time-value/v1',
            instant: '2026-11-02T12:00:00.000Z',
            civil: '2026-11-02T12:00:00.000',
            offsetSeconds: 0,
            zone,
            tzdbVersion: '2025c',
            zoneSource: { kind: 'perRecordIana' },
        }, '');
        strict_1.default.ok(reopened.includes(`<option value="${zone}" selected>`), `the reopened picker must select the recorded zone ${zone}`);
    }
});
