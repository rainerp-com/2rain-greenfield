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
exports.headerInterval = exports.patches = exports.LINE_PLAN = exports.HEADER_PLAN = exports.READ_TO = exports.READ_FROM = exports.ZONE = exports.ENDS = exports.STARTS = exports.PARENT = exports.CUSTOMER = exports.LINES = exports.AGREEMENT = exports.ACCOUNT = exports.operation = exports.query = exports.relation = exports.field = exports.NS = void 0;
exports.patchedFixture = patchedFixture;
exports.bindPlan = bindPlan;
exports.roleBindingAuthored = roleBindingAuthored;
exports.compileRoleBinding = compileRoleBinding;
exports.roleBindingApplication = roleBindingApplication;
/**
 * G1-ENGINE-ROLE-BINDING: a tenant-built "agreement" record type, made by
 * Customize patches, billed by a rate plan. Its customer is a LINK to a
 * tenant "account" type, its start and end are Customize (ADR-0087) logical
 * date-times, and its lines are billed with every role read from the header
 * through the line's parent relation. The rate plan itself is a Customize
 * member (addRatePlanVersion); the binding is given as data, and is the
 * byte oracle of the Customize member bindRatePlan (BILLING-BINDINGS 1a:
 * the header plan; the line plan is slice 4).
 *
 * Agreements and accounts are a test case only: every block is general
 * (rule 17), and nothing here is code under packages/.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.NS = 'northstar.app';
const entity = (local) => `${exports.NS}:entity.custom_${local}`;
const field = (local) => `${exports.NS}:field.custom_${local}`;
exports.field = field;
const relation = (local) => `${exports.NS}:relation.custom_${local}`;
exports.relation = relation;
const query = (local) => `${exports.NS}:query.custom_${local}`;
exports.query = query;
const operation = (local) => `${exports.NS}:operation.custom_${local}`;
exports.operation = operation;
const permission = (local) => `${exports.NS}:permission.custom_${local}`;
exports.ACCOUNT = entity('account');
exports.AGREEMENT = entity('agreement');
exports.LINES = entity('agreement_lines');
exports.CUSTOMER = (0, exports.relation)('agreement_customer');
exports.PARENT = (0, exports.relation)('agreement_lines_parent');
exports.STARTS = (0, exports.field)('agreement_starts_at');
exports.ENDS = (0, exports.field)('agreement_ends_at');
exports.ZONE = 'America/Edmonton';
exports.READ_FROM = (0, exports.field)('agreement_read_from');
exports.READ_TO = (0, exports.field)('agreement_read_to');
/** The two plans: one bills the agreement, one bills each of its lines. */
exports.HEADER_PLAN = 'agreement-hire';
exports.LINE_PLAN = 'agreement-line-hire';
const money = (id) => ({
    kind: 'money',
    id,
    currency: 'CAD',
    scale: 2,
});
const ratePlan = (id) => ({
    schemaVersion: 'v6',
    id,
    version: '1',
    currency: 'CAD',
    serviceUnit: 'agreement',
    schedule: { kind: 'onServiceEnd' },
    slots: [money('daily'), money('weekly')],
    components: [
        {
            id: 'time',
            kind: 'time',
            base: 'serviceInterval',
            stage: 'beforeMinimum',
            taxClassification: 'standard',
            rates: { day: 'daily', week: 'weekly' },
        },
    ],
});
exports.patches = [
    {
        kind: 'addRecordType',
        label: 'Account',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Agreement',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Customer code', type: 'text', required: true },
            { label: 'Opening reading', type: 'quantity', unit: 'h', scale: 1 },
            { label: 'Closing reading', type: 'quantity', unit: 'h', scale: 1 },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.AGREEMENT,
        label: 'Customer',
        target: exports.ACCOUNT,
        required: true,
    },
    ...[
        [exports.STARTS, 'Starts at'],
        [exports.ENDS, 'Ends at'],
        [exports.READ_FROM, 'Read from'],
        [exports.READ_TO, 'Read to'],
    ].map(([fieldId, label]) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: exports.AGREEMENT },
        fieldId,
        label,
        required: false,
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
    })),
    {
        kind: 'addLineTable',
        entity: exports.AGREEMENT,
        label: 'Lines',
        fields: [{ label: 'Description', type: 'text' }],
    },
    {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: ratePlan(exports.HEADER_PLAN),
    },
    {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: ratePlan(exports.LINE_PLAN),
    },
];
/** The patched package before any plan is bound. */
function patchedFixture() {
    return patched();
}
let cached = null;
function patched() {
    if (!cached) {
        const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
        delete base.staffRoles;
        const result = customization.applyCustomizationPatches(base, exports.patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        cached = {
            authored: result.authored,
            bindings: result.permissionBindings,
        };
    }
    return structuredClone(cached);
}
const ref = (kind, targetId) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
});
const find = (a, key, idKey, id) => {
    const hit = a[key].find((x) => x[idKey] === id);
    strict_1.default.ok(hit, `missing ${key} ${id}`);
    return hit;
};
const capabilityRequirement = (capabilityId, effects) => ({
    capabilityId,
    capabilityVersion: 1,
    declaredEffects: effects,
    kind: 'capabilityRequirement',
    requiredProjections: [
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
    ],
    schemaVersion: 'v6',
    supportStatus: 'supported',
});
/**
 * Binds one plan to the agreement (`agreement`) or to each line
 * (`agreement_lines`): a dedicated quote query and read grant, three terms
 * writes under one write grant, and the roles named by `interval`. `parent`
 * names the get the quote reads the billed line's parent through.
 *
 * BILLING-BINDINGS 1a edits (design §1.2): the terms field is created here as
 * a Customize text field (field, list column, get selection) widened to hold
 * a rate table, and a person confirms each price action, named as the
 * preview names it (fix round 1). `arrearsSource`
 * writes the interval source the member always names.
 */
function bindPlan(a, bindings, planId, owner, interval, parent, arrearsSource) {
    const local = owner === 'agreement' ? 'agreement' : 'agreement_line';
    const subject = owner === 'agreement' ? exports.AGREEMENT : exports.LINES;
    const termsField = (0, exports.field)(`${owner}_billing_proposal`);
    if (!a.fields.some((f) => f.fieldId === termsField)) {
        const added = customization.applyCustomizationPatches(a, [
            customization.CustomizationPatchSchema.parse({
                kind: 'addField',
                entity: subject,
                field: { label: 'Billing proposal', type: 'text' },
                screens: 'record',
            }),
        ]);
        strict_1.default.ok(added.status === 'applied', JSON.stringify(added));
        Object.assign(a, added.authored);
        // A rate table proposal is a JSON document longer than the default text.
        find(a, 'fields', 'fieldId', termsField).fieldType.maximumLength = 4000;
    }
    const plan = find(a, 'billingPlans', 'id', planId);
    const get = find(a, 'queries', 'queryId', (0, exports.query)(`${owner}_get`));
    const update = find(a, 'operations', 'operationId', (0, exports.operation)(`${owner}_update`));
    const readP = permission(`${local}_billing_quote`);
    const publishP = permission(`${local}_billing_publish`);
    for (const [permissionId, from, action] of [
        [readP, permission(`${owner}_read`), 'read'],
        [publishP, permission(`${owner}_update`), 'update'],
    ]) {
        a.permissions.push({
            ...find(a, 'permissions', 'permissionId', from),
            permissionId,
        });
        bindings.push({ action, permissionId, resource: subject });
    }
    a.queries.push({
        ...get,
        queryId: (0, exports.query)(`${local}_billing_quote`),
        permission: ref('permissionReference', readP),
        selections: get.selections.map((s, i) => ({
            ...s,
            selectionId: `${exports.NS}:selection.custom_${local}_billing_quote_${String(i)}`,
        })),
        readModel: {
            capability: ref('capabilityReference', billing_js_1.BILLING_QUOTE_CAPABILITY),
            binding: 'northstar.billing:read_model.quote',
            queries: {
                evidence: ref('queryReference', (0, exports.query)(`${owner}_get`)),
                ...(parent && { parent: ref('queryReference', parent) }),
            },
            resultFields: {
                explanation: `${exports.NS}:metric.custom_${local}_billing_explanation`,
            },
        },
    });
    for (const [verb, label] of [
        ['publish', 'Publish prices'],
        ['override', 'Override price'],
        ['assign', 'Assign price'],
    ])
        a.operations.push({
            ...update,
            operationId: (0, exports.operation)(`${local}_billing_${verb}`),
            label,
            tier: 'o1',
            confirmation: 'humanRequired',
            permission: ref('permissionReference', publishP),
            readBack: ref('queryReference', (0, exports.query)(`${owner}_get`)),
            effect: {
                kind: 'registeredCapabilityEffect',
                schemaVersion: 'v6',
                capability: ref('capabilityReference', billing_js_1.BILLING_TERMS_CAPABILITY),
            },
        });
    plan.bindings = {
        quoteQueryId: (0, exports.query)(`${local}_billing_quote`),
        evidenceQueryId: (0, exports.query)(`${owner}_get`),
        agreedInterval: { ...interval, zone: exports.ZONE },
        termsQueryId: (0, exports.query)(`${owner}_get`),
        termsFieldId: (0, exports.field)(`${owner}_billing_proposal`),
        publishOperationId: (0, exports.operation)(`${local}_billing_publish`),
        overrideOperationId: (0, exports.operation)(`${local}_billing_override`),
        assignmentOperationId: (0, exports.operation)(`${local}_billing_assign`),
        ...(arrearsSource && { arrearsSource: { kind: arrearsSource } }),
    };
    for (const [capability, effects] of [
        [billing_js_1.BILLING_TERMS_CAPABILITY, ['recordMutation']],
        [billing_js_1.BILLING_QUOTE_CAPABILITY, ['read']],
    ])
        if (!a.capabilityRequirements.some((c) => c.capabilityId === capability))
            a.capabilityRequirements.push(capabilityRequirement(capability, [...effects]));
}
/** The header's roles: the customer link, the currency, the two date-times. */
exports.headerInterval = {
    customerFieldId: exports.CUSTOMER,
    currencyFieldId: (0, exports.field)('agreement_currency'),
    startFieldId: exports.STARTS,
    endFieldId: exports.ENDS,
};
/**
 * The fixture package: the agreement billed on its customer link and logical
 * date-times, and each line billed with every role read from its agreement.
 */
function roleBindingAuthored() {
    const { authored, bindings } = patched();
    bindPlan(authored, bindings, exports.HEADER_PLAN, 'agreement', exports.headerInterval);
    bindPlan(authored, bindings, exports.LINE_PLAN, 'agreement_lines', exports.headerInterval, (0, exports.query)('agreement_get'));
    return { authored, bindings };
}
/** Compile a fixture package after the retained bootstrap (first party). */
function compileRoleBinding(authored, bindings) {
    const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const normalized = (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    });
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, normalized.package.packageId);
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
/** The installable compiled application for the fixture package. */
function roleBindingApplication() {
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const { authored, bindings } = roleBindingAuthored();
    const compiled = compileRoleBinding(authored, bindings);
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
