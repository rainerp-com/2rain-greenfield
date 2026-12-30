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
exports.lineCountRule = exports.ALLOWED_LINES = exports.LINE_COUNT = exports.itemNotContractName = exports.TEMPLATE_FORM = exports.currencyCreateOnly = exports.totalRollup = exports.amountDerivation = exports.operandValidations = exports.rateNonNegative = exports.daysNonNegative = exports.discountRange = exports.lineTable = exports.contractType = exports.AMOUNT = exports.TOTAL = exports.query = exports.op = exports.l = exports.h = exports.PARENT = exports.LINES = exports.CONTRACT = exports.NS = void 0;
exports.patchedAuthored = patchedAuthored;
exports.variantAuthored = variantAuthored;
exports.rentalContractAuthored = rentalContractAuthored;
exports.compileRental = compileRental;
exports.rentalApplication = rentalApplication;
/**
 * LINE-TOTALS slice 1 (ADR-0094): a tenant-built "Rental contract" with a line
 * table, declared through Customize patches, plus the three ADR-0094 keys the
 * slice-1 language admits. No Customize member declares them before slice 2,
 * so the test injects them into the authored package the patches produced.
 * The fixture has no dateTime field (ADR-0094 obligation 9's known exception).
 *
 * Rental is a test case only: every block here is general (rule 17).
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
const without_stated_total_js_1 = require("./without-stated-total.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.NS = 'northstar.app';
exports.CONTRACT = `${exports.NS}:entity.custom_rental_contract`;
exports.LINES = `${exports.NS}:entity.custom_rental_contract_lines`;
exports.PARENT = `${exports.NS}:relation.custom_rental_contract_lines_parent`;
const h = (local) => `${exports.NS}:field.custom_rental_contract_${local}`;
exports.h = h;
const l = (local) => `${exports.NS}:field.custom_rental_contract_lines_${local}`;
exports.l = l;
const op = (local) => `${exports.NS}:operation.custom_rental_contract_${local}`;
exports.op = op;
const query = (local) => `${exports.NS}:query.custom_rental_contract_${local}`;
exports.query = query;
exports.TOTAL = (0, exports.h)('total');
exports.AMOUNT = (0, exports.l)('amount');
exports.contractType = {
    kind: 'addRecordType',
    label: 'Rental contract',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
    ],
};
exports.lineTable = {
    kind: 'addLineTable',
    entity: exports.CONTRACT,
    label: 'Lines',
    fields: [
        { label: 'Item', type: 'text' },
        { label: 'Days', type: 'decimal', scale: 2 },
        {
            label: 'Daily rate',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
        { label: 'Discount', type: 'decimal', scale: 2 },
        {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
    ],
};
const field = (fieldId) => ({
    kind: 'field',
    schemaVersion: 'v6',
    fieldId,
    select: 'value',
});
const decimal = (value, precision = 18, scale = 2) => ({
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: {
        kind: 'decimal',
        value,
        precision,
        scale,
        currency: null,
        unit: null,
    },
});
const rule = (local, anchor, message, predicate) => ({
    kind: 'validationRule',
    schemaVersion: 'v6',
    ruleId: `${exports.NS}:validation.custom_rental_contract_lines_${local}`,
    targetId: exports.LINES,
    boundOperationIds: [(0, exports.op)('lines_create'), (0, exports.op)('lines_update')],
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message,
    fieldAnchors: [anchor],
    predicate,
});
const comparison = (left, operator, right) => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator,
    left,
    right,
});
/** Q2: a discount is a percent from 0 to 100; days and the rate are not negative. */
exports.discountRange = rule('discount_range', (0, exports.l)('discount'), 'Use a discount from 0 to 100.', {
    kind: 'all',
    schemaVersion: 'v6',
    terms: [
        comparison(field((0, exports.l)('discount')), 'greaterThanOrEqual', decimal('0')),
        comparison(field((0, exports.l)('discount')), 'lessThanOrEqual', decimal('100')),
    ],
});
exports.daysNonNegative = rule('days_nonnegative', (0, exports.l)('days'), 'Days cannot be negative.', comparison(field((0, exports.l)('days')), 'greaterThanOrEqual', decimal('0')));
/** ADR-0094 amendment 10: stored-currency money against ZERO. */
exports.rateNonNegative = rule('rate_nonnegative', (0, exports.l)('daily_rate'), 'The daily rate cannot be negative.', comparison(field((0, exports.l)('daily_rate')), 'greaterThanOrEqual', decimal('0')));
// prettier-ignore
exports.operandValidations = [exports.discountRange, exports.daysNonNegative, exports.rateNonNegative];
/** amount = days x rate x (1 - discount x 0.01), a blank discount priced as 0. */
exports.amountDerivation = {
    schemaVersion: 'v6',
    fieldId: exports.AMOUNT,
    entityId: exports.LINES,
    expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, exports.l)('days') },
            right: { kind: 'field', fieldId: (0, exports.l)('daily_rate') },
        },
        right: {
            kind: 'arithmetic',
            operator: 'subtract',
            left: { kind: 'decimalLiteral', value: '1' },
            right: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, exports.l)('discount') },
                right: { kind: 'decimalLiteral', value: '0.01' },
            },
        },
    },
    rounding: 'halfAwayFromZero',
    absentAs: [{ fieldId: (0, exports.l)('discount'), value: '0' }],
};
const totalRollup = (maximumLines) => ({
    schemaVersion: 'v6',
    fieldId: exports.TOTAL,
    entityId: exports.CONTRACT,
    label: 'Total',
    relationId: exports.PARENT,
    operator: 'sum',
    aggregandFieldId: exports.AMOUNT,
    maximumLines,
    materialize: 'onRead',
});
exports.totalRollup = totalRollup;
exports.currencyCreateOnly = {
    schemaVersion: 'v6',
    fieldId: (0, exports.h)('currency'),
    entityId: exports.CONTRACT,
};
const applied = new Map();
let bindings = [];
/**
 * The first-party base with the two patches applied, as a tenant builds it.
 * `shared`: the contract and its lines are shared by every company.
 */
function patchedAuthored(shared = false, counted = false) {
    const key = `${shared ? 'shared' : 'owned'}${counted ? '-counted' : ''}`;
    if (!applied.has(key)) {
        const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
        const result = customization.applyCustomizationPatches(base, [
            {
                ...exports.contractType,
                ...(shared ? { companyOwnership: 'tenantShared' } : {}),
                // G13 fix round (B2): how many lines a contract may hold.
                ...(counted
                    ? {
                        fields: [
                            ...exports.contractType.fields,
                            { label: 'Allowed lines', type: 'number' },
                        ],
                    }
                    : {}),
            },
            exports.lineTable,
        ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        applied.set(key, result.authored);
        bindings = result.permissionBindings;
    }
    return structuredClone(applied.get(key));
}
/**
 * The same two patches with more line fields (a quantity with a unit, a
 * price in a fixed currency), for typing cases the base fixture lacks.
 * Uncached; the permission bindings are the base fixture's.
 */
function variantAuthored(extraLineFields) {
    patchedAuthored();
    const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
    const result = customization.applyCustomizationPatches(base, [
        exports.contractType,
        { ...exports.lineTable, fields: [...exports.lineTable.fields, ...extraLineFields] },
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
exports.TEMPLATE_FORM = `${exports.NS}:surface.custom_rental_contract_form`;
/** A line's item may not repeat its contract's name (read through the parent). */
exports.itemNotContractName = rule('item_not_contract_name', (0, exports.l)('item'), 'An item cannot repeat the contract name.', comparison(field((0, exports.l)('item')), 'notEqual', {
    kind: 'path',
    schemaVersion: 'v6',
    fieldId: (0, exports.h)('name'),
    relationIds: [exports.PARENT],
}));
/** The patched package with the ADR-0094 declarations injected. */
exports.LINE_COUNT = (0, exports.h)('line_count');
exports.ALLOWED_LINES = (0, exports.h)('allowed_lines');
/** B2: the contract's line count stays within its allowed lines. */
exports.lineCountRule = {
    ...rule('within_allowed', exports.ALLOWED_LINES, 'This contract holds more lines than it allows.', comparison(field(exports.ALLOWED_LINES), 'greaterThanOrEqual', field(exports.LINE_COUNT))),
    ruleId: `${exports.NS}:validation.custom_rental_contract_within_allowed`,
    targetId: exports.CONTRACT,
    boundOperationIds: [(0, exports.op)('create'), (0, exports.op)('update')],
};
function rentalContractAuthored(options = {}) {
    const authored = patchedAuthored(options.shared === true, options.lineCount === true);
    if (options.createOnly !== false)
        authored.createOnlyFields = [exports.currencyCreateOnly];
    if (options.derive !== false)
        authored.derivedDecimals = [
            options.template
                ? {
                    ...exports.amountDerivation,
                    absentAs: [
                        ...exports.amountDerivation.absentAs,
                        { fieldId: (0, exports.l)('days'), value: '1' },
                        { fieldId: (0, exports.l)('daily_rate'), value: '40' },
                    ],
                }
                : exports.amountDerivation,
        ];
    if (options.rollup !== false)
        authored.rollups = [(0, exports.totalRollup)(options.maximumLines ?? 1_000)];
    if (options.lineCount) {
        authored.rollups = [
            ...(authored.rollups ?? []),
            {
                schemaVersion: 'v6',
                fieldId: exports.LINE_COUNT,
                entityId: exports.CONTRACT,
                label: 'Line count',
                relationId: exports.PARENT,
                operator: 'count',
                maximumLines: options.maximumLines ?? 1_000,
                materialize: 'onRead',
            },
        ];
        authored.formulaRules = [
            ...(authored.formulaRules ?? []),
            exports.lineCountRule,
        ];
    }
    if (options.validations !== false)
        authored.formulaRules = [
            ...(authored.formulaRules ?? []),
            ...exports.operandValidations,
        ];
    if (options.pathValidation)
        authored.formulaRules = [
            ...(authored.formulaRules ?? []),
            exports.itemNotContractName,
        ];
    return authored;
}
/**
 * Compile a fixture package directly after the retained bootstrap, with the
 * patches' own permission bindings. The package is the tenant's patch output
 * with first-party provenance: slice 1 has no Customize member, so no tenant
 * path can declare these keys (ADR-0094 gaps b and c), and the sandbox gate
 * is not what this fixture tests.
 */
function compileRental(authored, permissionBindings = bindings, previous) {
    const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const normalized = (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    });
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(normalized));
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)((0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, normalized.package.packageId), new Set(normalized.permissions.map((permission) => permission.permissionId)));
    return (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)((previous && 'compiled' in previous ? previous.compiled : previous) ??
            bootstrap.compiled),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, {
        ...acknowledgement,
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            ...permissionBindings,
        ],
    });
}
/** The installable compiled application for one fixture package. */
function rentalApplication(authored, permissionBindings = bindings, previous) {
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const compiled = compileRental(authored, permissionBindings, previous);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    })));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v1',
        application: customization.serializeRelease({
            compiled,
            normalizedDefinitionBytes,
        }),
        bootstrap: customization.serializeRelease(bootstrap),
    };
}
