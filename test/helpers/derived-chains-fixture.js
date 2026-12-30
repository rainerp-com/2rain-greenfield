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
exports.DRAFTED_CHAIN = exports.grandTotal = exports.subtotalRollup = exports.netDerivation = exports.discountDerivation = exports.amountDerivation = exports.GRAND_TOTAL = exports.FREIGHT = exports.SUBTOTAL = exports.LINE_NET = exports.LINE_DISCOUNT = exports.LINE_AMOUNT = void 0;
exports.chainPatchedAuthored = chainPatchedAuthored;
exports.chainAuthored = chainAuthored;
/**
 * X12-DERIVED-CHAINS: a document whose derived values read other derived
 * values and totals, in dependency order:
 *
 *   line amount   = days x daily rate                    (stored, derived)
 *   line discount = line amount x discount % x 0.01      (stored, reads amount)
 *   line net      = line amount - line discount          (stored, reads both)
 *   subtotal      = sum of live line nets                (total, on read)
 *   total         = subtotal + freight                   (derived total)
 *
 * Built from the LINE-TOTALS rental fixture's two Customize patches with the
 * extra fields; rental is a test case only, every block is general (rule 17).
 */
const without_capability_moves_js_1 = require("./without-capability-moves.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const without_stated_total_js_1 = require("./without-stated-total.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
exports.LINE_AMOUNT = (0, line_totals_fixture_js_1.l)('amount');
exports.LINE_DISCOUNT = (0, line_totals_fixture_js_1.l)('allowance');
exports.LINE_NET = (0, line_totals_fixture_js_1.l)('net');
exports.SUBTOTAL = (0, line_totals_fixture_js_1.h)('subtotal');
exports.FREIGHT = (0, line_totals_fixture_js_1.h)('freight');
exports.GRAND_TOTAL = (0, line_totals_fixture_js_1.h)('grand_total');
const money = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const f = (fieldId) => ({ kind: 'field', fieldId });
const lit = (value) => ({ kind: 'decimalLiteral', value });
const op = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
exports.amountDerivation = {
    schemaVersion: 'v6',
    fieldId: exports.LINE_AMOUNT,
    entityId: line_totals_fixture_js_1.LINES,
    expression: op('multiply', f((0, line_totals_fixture_js_1.l)('days')), f((0, line_totals_fixture_js_1.l)('daily_rate'))),
    rounding: 'halfAwayFromZero',
};
exports.discountDerivation = {
    schemaVersion: 'v6',
    fieldId: exports.LINE_DISCOUNT,
    entityId: line_totals_fixture_js_1.LINES,
    expression: op('multiply', f(exports.LINE_AMOUNT), op('multiply', f((0, line_totals_fixture_js_1.l)('discount')), lit('0.01'))),
    rounding: 'halfAwayFromZero',
    absentAs: [{ fieldId: (0, line_totals_fixture_js_1.l)('discount'), value: '0' }],
};
exports.netDerivation = {
    schemaVersion: 'v6',
    fieldId: exports.LINE_NET,
    entityId: line_totals_fixture_js_1.LINES,
    expression: op('subtract', f(exports.LINE_AMOUNT), f(exports.LINE_DISCOUNT)),
    rounding: 'halfAwayFromZero',
};
exports.subtotalRollup = {
    schemaVersion: 'v6',
    fieldId: exports.SUBTOTAL,
    entityId: line_totals_fixture_js_1.CONTRACT,
    label: 'Subtotal',
    relationId: line_totals_fixture_js_1.PARENT,
    operator: 'sum',
    aggregandFieldId: exports.LINE_NET,
    maximumLines: 1_000,
    materialize: 'onRead',
};
exports.grandTotal = {
    schemaVersion: 'v6',
    fieldId: exports.GRAND_TOTAL,
    entityId: line_totals_fixture_js_1.CONTRACT,
    label: 'Total',
    expression: op('add', f(exports.SUBTOTAL), f(exports.FREIGHT)),
    rounding: 'halfAwayFromZero',
    precision: 23,
    scale: 2,
    absentAs: [{ fieldId: exports.FREIGHT, value: '0' }],
};
let cached;
/** The base with the two patches (and the chain's extra fields) applied. */
function chainPatchedAuthored() {
    if (!cached) {
        // The permission bindings compileRental reads are the base fixture's.
        (0, line_totals_fixture_js_1.patchedAuthored)();
        const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
        const result = customization.applyCustomizationPatches(base, [
            {
                ...line_totals_fixture_js_1.contractType,
                fields: [...line_totals_fixture_js_1.contractType.fields, money('Freight')],
            },
            {
                ...line_totals_fixture_js_1.lineTable,
                fields: [...line_totals_fixture_js_1.lineTable.fields, money('Allowance'), money('Net')],
            },
        ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        cached = result.authored;
    }
    return structuredClone(cached);
}
/**
 * The chain fixture: three chained line derivations (declared OUT of
 * evaluation order, so the binder's order is what is tested), the subtotal,
 * and a derived total over it.
 */
function chainAuthored(options = {}) {
    const authored = chainPatchedAuthored();
    authored.createOnlyFields = [line_totals_fixture_js_1.currencyCreateOnly];
    authored.derivedDecimals = [
        exports.netDerivation,
        exports.discountDerivation,
        exports.amountDerivation,
    ];
    authored.rollups = [exports.subtotalRollup];
    if (options.derivedTotal !== false)
        authored.derivedTotals = [exports.grandTotal];
    if (options.validations !== false)
        authored.formulaRules = [
            ...(authored.formulaRules ?? []),
            ...line_totals_fixture_js_1.operandValidations,
        ];
    return authored;
}
const derivedMember = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value,
});
/** The chain a model drafts for the request below, in dependency order. */
exports.DRAFTED_CHAIN = {
    kind: 'changeSet',
    patches: [
        derivedMember(line_totals_fixture_js_1.CONTRACT, { kind: 'createOnly', fieldId: (0, line_totals_fixture_js_1.h)('currency') }),
        derivedMember(line_totals_fixture_js_1.LINES, {
            kind: 'derived',
            fieldId: exports.LINE_AMOUNT,
            expression: op('multiply', f((0, line_totals_fixture_js_1.l)('days')), f((0, line_totals_fixture_js_1.l)('daily_rate'))),
        }),
        derivedMember(line_totals_fixture_js_1.LINES, {
            kind: 'derived',
            fieldId: exports.LINE_DISCOUNT,
            expression: op('multiply', f(exports.LINE_AMOUNT), op('multiply', f((0, line_totals_fixture_js_1.l)('discount')), {
                kind: 'decimalLiteral',
                value: '0.01',
            })),
            absentAs: [{ fieldId: (0, line_totals_fixture_js_1.l)('discount'), value: '0' }],
        }),
        derivedMember(line_totals_fixture_js_1.LINES, {
            kind: 'derived',
            fieldId: exports.LINE_NET,
            expression: op('subtract', f(exports.LINE_AMOUNT), f(exports.LINE_DISCOUNT)),
        }),
        derivedMember(line_totals_fixture_js_1.CONTRACT, {
            kind: 'total',
            label: 'Subtotal',
            relationId: line_totals_fixture_js_1.PARENT,
            aggregandFieldId: exports.LINE_NET,
        }),
        derivedMember(line_totals_fixture_js_1.CONTRACT, {
            kind: 'derivedTotal',
            label: 'Grand total',
            expression: op('add', { kind: 'value', label: 'Subtotal' }, f(exports.FREIGHT)),
            scale: 2,
            precision: 23,
            absentAs: [{ fieldId: exports.FREIGHT, value: '0' }],
        }),
    ],
};
