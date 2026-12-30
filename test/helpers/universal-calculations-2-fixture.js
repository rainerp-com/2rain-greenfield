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
exports.STORED_TOTAL_FORMULA = exports.MULTI_LINK_FORMULAS = exports.jl = exports.j = exports.ORIGINAL = exports.JOB_PARENT = exports.JOB_LINES = exports.JOB = exports.PARENT_CLIENT = exports.SHIP_TO = exports.l = exports.h = exports.PARENT = exports.LINES = exports.CONTRACT = exports.NET_OF_COMMISSION = exports.CONTRACT_COLLECTION = exports.LINKED_SHARE = exports.LINK_FORMULAS = exports.LINE_PICKER_2 = exports.HEADER_PICKER_2 = exports.c = exports.CLIENT_LINK = exports.CLIENT = void 0;
exports.linkFormulaMember = linkFormulaMember;
exports.totalFormulaMembers = totalFormulaMembers;
exports.linkedPatched = linkedPatched;
exports.applyLinked = applyLinked;
exports.linkedAuthored = linkedAuthored;
exports.multiLinkAuthored = multiLinkAuthored;
exports.storedTotalAuthored = storedTotalAuthored;
/**
 * UNIVERSAL-CALCULATIONS-2: the UNIVERSAL-CALCULATIONS-1 fixture plus an
 * owner-built Client record type the rental contract links to (an optional
 * reference link, `addLink`). The formulas read the client's numbers through
 * the link: `[Client].[Discount percent]`, and the rental line's discount
 * share reads that copy on its header (in place of the typed discount). Test cases only; every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const universal_calculations_fixture_js_1 = require("./universal-calculations-fixture.js");
Object.defineProperty(exports, "CONTRACT", { enumerable: true, get: function () { return universal_calculations_fixture_js_1.CONTRACT; } });
Object.defineProperty(exports, "h", { enumerable: true, get: function () { return universal_calculations_fixture_js_1.h; } });
Object.defineProperty(exports, "l", { enumerable: true, get: function () { return universal_calculations_fixture_js_1.l; } });
Object.defineProperty(exports, "LINES", { enumerable: true, get: function () { return universal_calculations_fixture_js_1.LINES; } });
Object.defineProperty(exports, "PARENT", { enumerable: true, get: function () { return universal_calculations_fixture_js_1.PARENT; } });
exports.CLIENT = `${line_totals_fixture_js_1.NS}:entity.custom_client`;
exports.CLIENT_LINK = `${line_totals_fixture_js_1.NS}:relation.custom_rental_contract_client`;
const c = (local) => `${line_totals_fixture_js_1.NS}:field.custom_client_${local}`;
exports.c = c;
const CLIENT_TYPE = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Client',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text' },
                { label: 'Discount percent', type: 'decimal', scale: 2 },
                { label: 'Rebate rate', type: 'decimal', scale: 4 },
            ],
        },
        {
            kind: 'addLink',
            entity: universal_calculations_fixture_js_1.CONTRACT,
            label: 'Client',
            target: exports.CLIENT,
            required: false,
        },
    ],
};
/** The header picker with the client's numbers through the link. */
exports.HEADER_PICKER_2 = [
    ...universal_calculations_fixture_js_1.HEADER_PICKER,
    {
        label: 'Discount percent',
        fieldId: (0, exports.c)('discount_percent'),
        relationId: exports.CLIENT_LINK,
        link: 'Client',
    },
    {
        label: 'Rebate rate',
        fieldId: (0, exports.c)('rebate_rate'),
        relationId: exports.CLIENT_LINK,
        link: 'Client',
    },
];
exports.LINE_PICKER_2 = [
    ...universal_calculations_fixture_js_1.LINE_PICKER,
    {
        label: 'Linked discount',
        fieldId: (0, universal_calculations_fixture_js_1.h)('linked_discount'),
        relationId: universal_calculations_fixture_js_1.PARENT,
    },
];
exports.LINK_FORMULAS = [
    [universal_calculations_fixture_js_1.CONTRACT, 'Linked discount', '[Client].[Discount percent]'],
    [
        universal_calculations_fixture_js_1.CONTRACT,
        'Client rebate',
        'round([Revenue] * [Client].[Rebate rate], 2, half_even)',
    ],
];
/** The rental's discount share reads the client's discount via its header. */
exports.LINKED_SHARE = [
    universal_calculations_fixture_js_1.LINES,
    'Discount share',
    'header[Linked discount] / 100',
];
const pickerOf2 = (entity) => entity === universal_calculations_fixture_js_1.LINES ? exports.LINE_PICKER_2 : exports.HEADER_PICKER_2;
const fieldOf = (entity, label) => pickerOf2(entity).find((entry) => entry.label === label && !entry.relationId)
    .fieldId;
function linkFormulaMember([entity, target, text]) {
    const parsed = customization.parseFormula(text, pickerOf2(entity));
    strict_1.default.equal(parsed.status, 'parsed', `${target}: ${JSON.stringify(parsed)}`);
    return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: {
            kind: 'derived',
            fieldId: fieldOf(entity, target),
            expression: parsed.term,
        },
    };
}
/**
 * UNIVERSAL-CALCULATIONS-2 (b): a formula over a total of the lines, drafted
 * as the editor drafts it: one total per inline aggregate, then the derived
 * total that reads them by label.
 */
function totalFormulaMembers(entity, label, scale, text, picker) {
    const parsed = customization.parseFormula(text, picker);
    strict_1.default.equal(parsed.status, 'parsed', `${label}: ${JSON.stringify(parsed)}`);
    const { term, aggregates = [] } = parsed;
    return [
        ...aggregates.map((entry) => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity,
            value: {
                kind: 'total',
                label: entry.label,
                relationId: entry.relationId,
                operator: entry.operator,
                ...(entry.aggregandFieldId
                    ? { aggregandFieldId: entry.aggregandFieldId }
                    : {}),
            },
        })),
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity,
            value: { kind: 'derivedTotal', label, scale, expression: term },
        },
    ];
}
/** The contract's line collection, as the editor lists it. */
exports.CONTRACT_COLLECTION = [
    {
        label: 'Rental net',
        fieldId: (0, universal_calculations_fixture_js_1.l)('rental_net'),
        relationId: universal_calculations_fixture_js_1.PARENT,
        collection: 'Lines',
    },
];
exports.NET_OF_COMMISSION = totalFormulaMembers.bind(null, universal_calculations_fixture_js_1.CONTRACT, 'Net of commission', 2, 'round(sum([Lines].[Rental net]) * (1 - [Commission rate]), 2, half_even)');
let cached;
/** The packet-1 base with the Client type and the contract's Client link. */
function linkedPatched() {
    if (!cached) {
        const result = (0, universal_calculations_fixture_js_1.applyCalculations)([CLIENT_TYPE], (0, universal_calculations_fixture_js_1.calculationsPatched)());
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        cached = result.authored;
    }
    return structuredClone(cached);
}
function applyLinked(members) {
    return (0, universal_calculations_fixture_js_1.applyCalculations)(members, linkedPatched());
}
/** Packet 1's formulas plus the link reads. */
function linkedAuthored() {
    const result = applyLinked([
        universal_calculations_fixture_js_1.HEADER_LIFECYCLE,
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        ...exports.LINK_FORMULAS.map(linkFormulaMember),
        ...universal_calculations_fixture_js_1.FORMULAS.map((formula) => linkFormulaMember(formula[1] === 'Discount share' ? exports.LINKED_SHARE : formula)),
        ...(0, exports.NET_OF_COMMISSION)([...exports.HEADER_PICKER_2, ...exports.CONTRACT_COLLECTION]),
    ]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
// ------------------------------------------------- S1: links keyed by link
// UNIVERSAL-CALCULATIONS-2 fix (S1): two links to one record type (Client
// and Ship to), a line's link to its header's own type (Original contract)
// and a record's link to its own type (Parent client). Each formula must
// read its own link's record.
exports.SHIP_TO = `${line_totals_fixture_js_1.NS}:relation.custom_rental_contract_ship_to`;
exports.PARENT_CLIENT = `${line_totals_fixture_js_1.NS}:relation.custom_client_parent_client`;
exports.JOB = `${line_totals_fixture_js_1.NS}:entity.custom_job`;
exports.JOB_LINES = `${line_totals_fixture_js_1.NS}:entity.custom_job_lines`;
exports.JOB_PARENT = `${line_totals_fixture_js_1.NS}:relation.custom_job_lines_parent`;
exports.ORIGINAL = `${line_totals_fixture_js_1.NS}:relation.custom_job_lines_original_job`;
const j = (local) => `${line_totals_fixture_js_1.NS}:field.custom_job_${local}`;
exports.j = j;
const jl = (local) => `${line_totals_fixture_js_1.NS}:field.custom_job_lines_${local}`;
exports.jl = jl;
const MULTI_LINK_TYPES = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addField',
            entity: exports.CLIENT,
            field: { label: 'Parent discount', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addField',
            entity: exports.CLIENT,
            field: { label: 'Own share', type: 'decimal', scale: 4 },
        },
        {
            kind: 'addLink',
            entity: exports.CLIENT,
            label: 'Parent client',
            target: exports.CLIENT,
            required: false,
        },
        {
            kind: 'addField',
            entity: universal_calculations_fixture_js_1.CONTRACT,
            field: { label: 'Ship discount', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addLink',
            entity: universal_calculations_fixture_js_1.CONTRACT,
            label: 'Ship to',
            target: exports.CLIENT,
            required: false,
        },
        {
            kind: 'addRecordType',
            label: 'Job',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text' },
                { label: 'Rate', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLineTable',
            entity: exports.JOB,
            label: 'Lines',
            fields: [
                { label: 'Task', type: 'text' },
                { label: 'Hours', type: 'decimal', scale: 2 },
                { label: 'Header rate', type: 'decimal', scale: 2 },
                { label: 'Original rate', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            entity: exports.JOB_LINES,
            label: 'Original job',
            target: exports.JOB,
            required: false,
        },
    ],
};
const CLIENT_PICKER = [
    { label: 'Discount percent', fieldId: (0, exports.c)('discount_percent') },
    {
        label: 'Discount percent',
        fieldId: (0, exports.c)('discount_percent'),
        relationId: exports.PARENT_CLIENT,
        link: 'Parent client',
    },
];
const CONTRACT_PICKER = [
    ...exports.HEADER_PICKER_2,
    {
        label: 'Discount percent',
        fieldId: (0, exports.c)('discount_percent'),
        relationId: exports.SHIP_TO,
        link: 'Ship to',
    },
];
const JOB_LINE_PICKER = [
    { label: 'Hours', fieldId: (0, exports.jl)('hours') },
    { label: 'Rate', fieldId: (0, exports.j)('rate'), relationId: exports.JOB_PARENT },
    {
        label: 'Rate',
        fieldId: (0, exports.j)('rate'),
        relationId: exports.ORIGINAL,
        link: 'Original job',
    },
];
function memberOver(picker, entity, fieldId, text) {
    const parsed = customization.parseFormula(text, picker);
    strict_1.default.equal(parsed.status, 'parsed', `${text}: ${JSON.stringify(parsed)}`);
    return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: {
            kind: 'derived',
            fieldId,
            expression: parsed.term,
        },
    };
}
/** The formulas of the S1 cases, each reading through its own link. */
exports.MULTI_LINK_FORMULAS = [
    memberOver(CLIENT_PICKER, exports.CLIENT, (0, exports.c)('parent_discount'), '[Parent client].[Discount percent]'),
    memberOver(CLIENT_PICKER, exports.CLIENT, (0, exports.c)('own_share'), '[Discount percent] / 100'),
    memberOver(CONTRACT_PICKER, universal_calculations_fixture_js_1.CONTRACT, (0, universal_calculations_fixture_js_1.h)('ship_discount'), '[Ship to].[Discount percent]'),
    // A line reads the same field ID through its parent link and through a
    // link to another record of its header's type.
    memberOver(JOB_LINE_PICKER, exports.JOB_LINES, (0, exports.jl)('header_rate'), 'header[Rate]'),
    memberOver(JOB_LINE_PICKER, exports.JOB_LINES, (0, exports.jl)('original_rate'), '[Original job].[Rate]'),
];
/** S1: linkedAuthored's package plus the four links of the S1 cases. */
function multiLinkAuthored() {
    const base = (0, universal_calculations_fixture_js_1.applyCalculations)([MULTI_LINK_TYPES], linkedPatched());
    strict_1.default.ok(base.status === 'applied', JSON.stringify(base));
    const result = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.HEADER_LIFECYCLE,
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        ...exports.LINK_FORMULAS.map(linkFormulaMember),
        ...universal_calculations_fixture_js_1.FORMULAS.map((formula) => linkFormulaMember(formula[1] === 'Discount share' ? exports.LINKED_SHARE : formula)),
        ...(0, exports.NET_OF_COMMISSION)([...exports.HEADER_PICKER_2, ...exports.CONTRACT_COLLECTION]),
        ...exports.MULTI_LINK_FORMULAS,
    ], base.authored);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
// ------------------------------- ruling 3: a stored formula over a total
/**
 * UNIVERSAL-CALCULATIONS-2 ruling 3: a stored number of the contract whose
 * formula reads the total of its lines (`[Sum of Rental net (Lines)]`, the
 * total NET_OF_COMMISSION places), drafted as the editor drafts it for a
 * stored field: recomputed at every save and line write while a draft.
 */
exports.STORED_TOTAL_FORMULA = [
    {
        kind: 'addField',
        entity: universal_calculations_fixture_js_1.CONTRACT,
        field: {
            label: 'Lines eighth',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
    },
    (() => {
        const parsed = customization.parseFormula('round([Sum of Rental net (Lines)] / 8, 2, half_even)', [{ label: 'Sum of Rental net (Lines)', fieldId: 'total', total: true }]);
        strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
        return {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: universal_calculations_fixture_js_1.CONTRACT,
            value: {
                kind: 'derived',
                fieldId: (0, universal_calculations_fixture_js_1.h)('lines_eighth'),
                expression: parsed.term,
            },
        };
    })(),
];
/** multiLinkAuthored plus the stored formula over the lines total. */
function storedTotalAuthored() {
    const result = (0, universal_calculations_fixture_js_1.applyCalculations)(exports.STORED_TOTAL_FORMULA, multiLinkAuthored());
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
