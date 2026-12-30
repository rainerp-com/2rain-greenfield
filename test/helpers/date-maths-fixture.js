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
exports.DRAFTED_DATE_MATHS = exports.backAfterOut = exports.dueBackDerivation = exports.warrantyDerivation = exports.chargeDerivation = exports.daysChargedDerivation = exports.hoursDerivation = exports.shift = exports.duration = exports.lit = exports.f = exports.CHARGE = exports.HOURLY_RATE = exports.DAYS_CHARGED = exports.HOURS = exports.WARRANTY_END = exports.WARRANTY_DAYS = exports.SOLD = exports.LOCAL_START = exports.DUE_BACK = exports.BACK = exports.OUT = void 0;
exports.dateMathsPatchedAuthored = dateMathsPatchedAuthored;
exports.dateMathsAuthored = dateMathsAuthored;
/**
 * X7-DATE-MATHS: a document line whose stored derived values read and write
 * dates and date-times, built from the LINE-TOTALS rental fixture's two
 * Customize patches plus the line's own date-time fields:
 *
 *   hours        = duration(out, back) in hours, scale 2       (decimal)
 *   days charged = duration(out, back) in civil days, ceiling  (decimal)
 *   charge       = hours x hourly rate                         (money, reads hours)
 *   warranty end = sold + warranty days                        (date)
 *   due back     = out + 2 civil days                          (date-time)
 *
 * and a validation that the return is after the hand-out (two date-times
 * compared). Rental is a test case only: every block is general (rule 17).
 */
const without_capability_moves_js_1 = require("./without-capability-moves.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
exports.OUT = (0, line_totals_fixture_js_1.l)('out');
exports.BACK = (0, line_totals_fixture_js_1.l)('back');
exports.DUE_BACK = (0, line_totals_fixture_js_1.l)('due_back');
exports.LOCAL_START = (0, line_totals_fixture_js_1.l)('local_start');
exports.SOLD = (0, line_totals_fixture_js_1.l)('sold');
exports.WARRANTY_DAYS = (0, line_totals_fixture_js_1.l)('warranty_days');
exports.WARRANTY_END = (0, line_totals_fixture_js_1.l)('warranty_end');
exports.HOURS = (0, line_totals_fixture_js_1.l)('hours');
exports.DAYS_CHARGED = (0, line_totals_fixture_js_1.l)('days_charged');
exports.HOURLY_RATE = (0, line_totals_fixture_js_1.l)('hourly_rate');
exports.CHARGE = (0, line_totals_fixture_js_1.l)('charge');
const money = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const dateTime = (fieldId, label, zone = 'companyBusinessCalendar') => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: line_totals_fixture_js_1.LINES },
    fieldId,
    label,
    required: false,
    zoneSource: { kind: zone, version: 'v1' },
});
const f = (fieldId) => ({ kind: 'field', fieldId });
exports.f = f;
const lit = (value) => ({ kind: 'decimalLiteral', value });
exports.lit = lit;
const duration = (unit, from, to, scale, rounding = 'halfAwayFromZero') => ({ kind: 'duration', unit, from, to, scale, rounding });
exports.duration = duration;
const shift = (unit, from, amount) => ({
    kind: 'shift',
    unit,
    from,
    amount,
});
exports.shift = shift;
const derivation = (fieldId, expression) => ({
    schemaVersion: 'v6',
    fieldId,
    entityId: line_totals_fixture_js_1.LINES,
    expression,
    rounding: 'halfAwayFromZero',
});
exports.hoursDerivation = derivation(exports.HOURS, (0, exports.duration)('hours', (0, exports.f)(exports.OUT), (0, exports.f)(exports.BACK), 2));
exports.daysChargedDerivation = derivation(exports.DAYS_CHARGED, (0, exports.duration)('days', (0, exports.f)(exports.OUT), (0, exports.f)(exports.BACK), 0, 'ceiling'));
exports.chargeDerivation = derivation(exports.CHARGE, {
    kind: 'arithmetic',
    operator: 'multiply',
    left: (0, exports.f)(exports.HOURS),
    right: (0, exports.f)(exports.HOURLY_RATE),
});
exports.warrantyDerivation = derivation(exports.WARRANTY_END, (0, exports.shift)('days', (0, exports.f)(exports.SOLD), (0, exports.f)(exports.WARRANTY_DAYS)));
exports.dueBackDerivation = derivation(exports.DUE_BACK, (0, exports.shift)('days', (0, exports.f)(exports.OUT), (0, exports.lit)('2')));
/** The return must be after the hand-out: two date-times compared. */
exports.backAfterOut = {
    kind: 'validationRule',
    schemaVersion: 'v6',
    ruleId: `${line_totals_fixture_js_1.NS}:validation.custom_rental_contract_lines_back_after_out`,
    targetId: line_totals_fixture_js_1.LINES,
    boundOperationIds: [(0, line_totals_fixture_js_1.op)('lines_create'), (0, line_totals_fixture_js_1.op)('lines_update')],
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'The return must be after the hand-out.',
    fieldAnchors: [exports.BACK],
    predicate: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'greaterThan',
        left: {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: exports.BACK,
            select: 'value',
        },
        right: {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: exports.OUT,
            select: 'value',
        },
    },
};
let cached;
/** The base with the two patches, the extra line fields and the date-times. */
function dateMathsPatchedAuthored() {
    if (!cached) {
        // The permission bindings compileRental reads are the base fixture's.
        (0, line_totals_fixture_js_1.patchedAuthored)();
        const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'))));
        const result = customization.applyCustomizationPatches(base, [
            line_totals_fixture_js_1.contractType,
            {
                ...line_totals_fixture_js_1.lineTable,
                // A line table holds fifteen entered fields: the item and these.
                fields: [
                    { label: 'Item', type: 'text' },
                    { label: 'Sold', type: 'date' },
                    { label: 'Warranty days', type: 'decimal', scale: 0 },
                    { label: 'Warranty end', type: 'date' },
                    { label: 'Hours', type: 'decimal', scale: 2 },
                    { label: 'Days charged', type: 'decimal', scale: 0 },
                    money('Hourly rate'),
                    money('Charge'),
                ],
            },
            dateTime(exports.OUT, 'Out'),
            dateTime(exports.BACK, 'Back'),
            dateTime(exports.DUE_BACK, 'Due back'),
            dateTime(exports.LOCAL_START, 'Local start', 'perRecordIana'),
        ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        cached = result.authored;
    }
    return structuredClone(cached);
}
/** The fixture with every date-maths derivation and the date-time rule. */
function dateMathsAuthored(options = {}) {
    const authored = dateMathsPatchedAuthored();
    authored.createOnlyFields = [line_totals_fixture_js_1.currencyCreateOnly];
    authored.derivedDecimals = [
        exports.chargeDerivation,
        exports.hoursDerivation,
        exports.daysChargedDerivation,
        exports.warrantyDerivation,
        exports.dueBackDerivation,
    ];
    if (options.validation !== false)
        authored.formulaRules = [
            ...(authored.formulaRules ?? []),
            exports.backAfterOut,
        ];
    return authored;
}
const member = (value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: line_totals_fixture_js_1.LINES,
    value,
});
/** What a model drafts for the request in the member test, as one change set. */
exports.DRAFTED_DATE_MATHS = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract`,
            value: { kind: 'createOnly', fieldId: line_totals_fixture_js_1.currencyCreateOnly.fieldId },
        },
        member({
            kind: 'derived',
            fieldId: exports.HOURS,
            expression: exports.hoursDerivation.expression,
        }),
        member({
            kind: 'derived',
            fieldId: exports.DAYS_CHARGED,
            expression: exports.daysChargedDerivation.expression,
        }),
        member({
            kind: 'derived',
            fieldId: exports.CHARGE,
            expression: exports.chargeDerivation.expression,
        }),
        member({
            kind: 'derived',
            fieldId: exports.WARRANTY_END,
            expression: exports.warrantyDerivation.expression,
        }),
        member({
            kind: 'derived',
            fieldId: exports.DUE_BACK,
            expression: exports.dueBackDerivation.expression,
        }),
    ],
};
