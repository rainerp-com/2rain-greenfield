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
exports.hoursRule = exports.aggregatePatches = exports.basePatches = exports.HOURS_RULE = exports.VISIT_LIST = exports.ORDER_GET = exports.ORDER_CREATE = exports.ORDER_UPDATE = exports.LONGEST_VISIT = exports.RECENT_HOURS = exports.OPEN_VISITS = exports.v = exports.o = exports.LINK = exports.VISIT = exports.ORDER = exports.NS = void 0;
exports.workOrderAuthored = workOrderAuthored;
exports.compileWorkOrders = compileWorkOrders;
exports.workOrderApplication = workOrderApplication;
/**
 * G13-FILTERED-AGGREGATES: a tenant "Work order" with "Visit" records that
 * link to it (a to-many reverse link), declared through Customize patches,
 * and aggregates over the visits: a count of open visits, the hours of the
 * visits in the 7 days before the order's start, and the longest visit.
 *
 * A work order is a test case only: every block here is general (rule 17).
 */
const without_capability_moves_js_1 = require("./without-capability-moves.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const without_stated_total_js_1 = require("./without-stated-total.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.NS = 'northstar.app';
exports.ORDER = `${exports.NS}:entity.custom_work_order`;
exports.VISIT = `${exports.NS}:entity.custom_visit`;
exports.LINK = `${exports.NS}:relation.custom_visit_work_order`;
const o = (local) => `${exports.NS}:field.custom_work_order_${local}`;
exports.o = o;
const v = (local) => `${exports.NS}:field.custom_visit_${local}`;
exports.v = v;
exports.OPEN_VISITS = (0, exports.o)('open_visits');
exports.RECENT_HOURS = (0, exports.o)('recent_hours');
exports.LONGEST_VISIT = (0, exports.o)('longest_visit');
exports.ORDER_UPDATE = `${exports.NS}:operation.custom_work_order_update`;
exports.ORDER_CREATE = `${exports.NS}:operation.custom_work_order_create`;
exports.ORDER_GET = `${exports.NS}:query.custom_work_order_get`;
exports.VISIT_LIST = `${exports.NS}:query.custom_visit_list`;
exports.HOURS_RULE = `${exports.NS}:rule.custom_work_order_hour_limit_covers_recent`;
exports.basePatches = [
    {
        kind: 'addRecordType',
        label: 'Work order',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Start', type: 'date', required: true },
            { label: 'Hour limit', type: 'decimal', scale: 2 },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Status', type: 'text', required: true },
            { label: 'Hours', type: 'decimal', scale: 2, required: true },
            { label: 'Visit date', type: 'date', required: true },
        ],
    },
    { kind: 'addLink', entity: exports.VISIT, label: 'Work order', target: exports.ORDER },
];
/** The three aggregates, as the Customize member places them. */
exports.aggregatePatches = [
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.ORDER,
        value: {
            kind: 'total',
            label: 'Open visits',
            relationId: exports.LINK,
            operator: 'count',
            where: [{ fieldId: (0, exports.v)('status'), operator: 'notEqual', value: 'Done' }],
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.ORDER,
        value: {
            kind: 'total',
            label: 'Recent hours',
            relationId: exports.LINK,
            aggregandFieldId: (0, exports.v)('hours'),
            window: {
                fieldId: (0, exports.v)('visit_date'),
                from: {
                    fieldId: (0, exports.o)('start'),
                    shift: { unit: 'days', amount: -7 },
                    inclusive: true,
                },
                to: { fieldId: (0, exports.o)('start'), inclusive: false },
            },
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.ORDER,
        value: {
            kind: 'total',
            label: 'Longest visit',
            relationId: exports.LINK,
            operator: 'max',
            aggregandFieldId: (0, exports.v)('hours'),
        },
    },
];
const node = { schemaVersion: 'v6' };
const field = (fieldId) => ({
    ...node,
    kind: 'field',
    fieldId,
    select: 'value',
});
/** The hour limit (a field) covers the recent hours (a total). */
exports.hoursRule = {
    kind: 'validationRule',
    schemaVersion: 'v6',
    ruleId: exports.HOURS_RULE,
    targetId: exports.ORDER,
    boundOperationIds: [exports.ORDER_CREATE, exports.ORDER_UPDATE],
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'The hour limit is below the hours already worked this week.',
    fieldAnchors: [(0, exports.o)('hour_limit')],
    predicate: {
        ...node,
        kind: 'comparison',
        operator: 'greaterThanOrEqual',
        left: field((0, exports.o)('hour_limit')),
        right: field(exports.RECENT_HOURS),
    },
};
let bindings = [];
// X30 (X17): without the purchase order's declared capability moves, whose
// reader tops the operation ladder, as without Books' post.
const base = () => (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
/** The base with the patches applied, as a tenant builds it. */
function workOrderAuthored(options = {}) {
    const declared = options.units
        ? exports.basePatches.map((patch, index) => index === 1
            ? {
                ...patch,
                fields: [
                    ...patch.fields,
                    { label: 'Units', type: 'number' },
                ],
            }
            : patch)
        : exports.basePatches;
    const patches = [
        ...declared,
        ...(options.aggregates === false ? [] : exports.aggregatePatches),
        ...(options.patches ?? []),
    ];
    const result = customization.applyCustomizationPatches(base(), patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    bindings = result.permissionBindings;
    const authored = result.authored;
    if (options.rule)
        authored.formulaRules = [
            ...(authored.formulaRules ?? []),
            structuredClone(exports.hoursRule),
        ];
    return authored;
}
/** Compile after the retained bootstrap, with the patches' own bindings. */
function compileWorkOrders(authored) {
    const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const normalized = (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    });
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)((0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, normalized.package.packageId), new Set(normalized.permissions.map((permission) => permission.permissionId)));
    return (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(bootstrap.compiled),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, {
        ...acknowledgement,
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            ...bindings,
        ],
    });
}
/** The installable compiled application for one fixture package. */
function workOrderApplication(authored) {
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const compiled = compileWorkOrders(authored);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v1',
        application: customization.serializeRelease({
            compiled,
            normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)({
                ...authored,
                package: { ...authored.package, provenance: 'firstParty' },
            }))),
        }),
        bootstrap: customization.serializeRelease(bootstrap),
    };
}
