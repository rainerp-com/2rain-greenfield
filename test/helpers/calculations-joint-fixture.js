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
exports.VOLUME_BAND = exports.VOLUME_SURCHARGE = exports.GRADE_RATE = exports.ORDER_UNIT = exports.cf = exports.olf = exports.of = exports.ORDER_CLIENT = exports.ORDER_PARENT = exports.ORDER_LINES = exports.ORDER = exports.NS = void 0;
exports.orderBlock = orderBlock;
exports.applyJoint = applyJoint;
exports.jointAuthored = jointAuthored;
/**
 * CALCULATIONS-JOINT-1: one owner-built Order with lines that uses both
 * packets at once: formulas through a link (the client's discount), over the
 * totals of its lines and over header numbers; a measured quantity on the
 * order and on its lines; and approved calculations on the order.
 *
 *   order  Basis            = Factor x Count
 *          Linked discount  = [Client].[Discount percent]
 *          Lines total      = sum([Lines].[Charge])
 *          Discounted total = Lines total x (100 - Linked discount)   (admitted form)
 *          Rated total      = sum([Lines].[Charge]) x Rate            (Rate: block)
 *          Band discount    = Band x [Client].[Discount percent]      (Band: block)
 *   line   Net price        = Unit price x the order's Factor
 *          Extended         = Net price x the order's Count
 *          Charge           = Extended x (100 - the order's Linked discount) x 0.01
 *          Surcharged       = Extended + the order's Surcharge        (Surcharge: block)
 *
 * The Surcharge and Band calculations read Lines total, so a line write runs
 * them. Orders are a test case only; every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const linked_reads_s2_fixture_js_1 = require("./linked-reads-s2-fixture.js");
const measured_entry_fixture_js_1 = require("./measured-entry-fixture.js");
exports.NS = 'northstar.app';
exports.ORDER = `${exports.NS}:entity.custom_joint_order`;
exports.ORDER_LINES = `${exports.NS}:entity.custom_joint_order_lines`;
exports.ORDER_PARENT = `${exports.NS}:relation.custom_joint_order_lines_parent`;
exports.ORDER_CLIENT = `${exports.NS}:relation.custom_joint_order_joint_client`;
const JOINT_CLIENT = `${exports.NS}:entity.custom_joint_client`;
const of = (slug) => `${exports.NS}:field.custom_joint_order_${slug}`;
exports.of = of;
const olf = (slug) => `${exports.NS}:field.custom_joint_order_lines_${slug}`;
exports.olf = olf;
const cf = (slug) => `${exports.NS}:field.custom_joint_client_${slug}`;
exports.cf = cf;
/**
 * The base unit. Release verification searches for it among generated names
 * of the letters a to p, so a code such as KG can be found there by chance.
 */
exports.ORDER_UNIT = 'STONE';
const decimal = (label, scale = 2) => ({
    label,
    type: 'decimal',
    scale,
});
const field = (fieldId) => ({ kind: 'field', fieldId });
const literal = (value) => ({ kind: 'decimalLiteral', value });
const arithmetic = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const times = arithmetic.bind(null, 'multiply');
const LINES_SUM = { kind: 'value', label: 'Sum of Charge (Lines)' };
const TYPES = [
    {
        kind: 'addRecordType',
        label: 'Joint client',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }, decimal('Discount percent')],
    },
    {
        kind: 'addRecordType',
        label: 'Joint order',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            decimal('Factor'),
            decimal('Count'),
            decimal('Basis'),
            decimal('Grade', 0),
            decimal('Rate'),
            decimal('Surcharge'),
            decimal('Band', 0),
            decimal('Linked discount'),
            decimal('Lines total'),
            decimal('Discounted total'),
            decimal('Rated total'),
            decimal('Band discount'),
        ],
    },
    {
        kind: 'addLink',
        entity: exports.ORDER,
        label: 'Joint client',
        target: JOINT_CLIENT,
        required: false,
    },
    {
        kind: 'addLineTable',
        entity: exports.ORDER,
        label: 'Lines',
        fields: [{ label: 'Name', type: 'text' }, decimal('Unit price')],
    },
    // A record type or line table is drafted with at most 24 fields.
    ...[exports.ORDER, exports.ORDER_LINES].flatMap((entity) => (0, measured_entry_fixture_js_1.fixedEntryFields)().map((entry) => ({
        kind: 'addField',
        entity,
        field: entry,
    }))),
];
const FORMULAS = [
    ...['Net price', 'Extended', 'Charge', 'Surcharged'].map((label) => ({
        kind: 'addField',
        entity: exports.ORDER_LINES,
        field: decimal(label),
    })),
    // The order reads its own Factor and Count, so release verification writes
    // small ones: it fills a number only the lines read with up to nine digits,
    // and two of those overflow the line's chained product.
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER, (0, exports.of)('basis'), times(field((0, exports.of)('factor')), field((0, exports.of)('count')))),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER, (0, exports.of)('linked_discount'), (0, linked_reads_s2_fixture_js_1.headerPath)((0, exports.cf)('discount_percent'), exports.ORDER_CLIENT)),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER_LINES, (0, exports.olf)('net_price'), times(field((0, exports.olf)('unit_price')), (0, linked_reads_s2_fixture_js_1.headerPath)((0, exports.of)('factor'), exports.ORDER_PARENT))),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER_LINES, (0, exports.olf)('extended'), times(field((0, exports.olf)('net_price')), (0, linked_reads_s2_fixture_js_1.headerPath)((0, exports.of)('count'), exports.ORDER_PARENT))),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER_LINES, (0, exports.olf)('charge'), times(times(field((0, exports.olf)('extended')), arithmetic('subtract', literal('100'), (0, linked_reads_s2_fixture_js_1.headerPath)((0, exports.of)('linked_discount'), exports.ORDER_PARENT))), literal('0.01'))),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER_LINES, (0, exports.olf)('surcharged'), arithmetic('add', field((0, exports.olf)('extended')), (0, linked_reads_s2_fixture_js_1.headerPath)((0, exports.of)('surcharge'), exports.ORDER_PARENT))),
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.ORDER,
        value: {
            kind: 'total',
            label: 'Sum of Charge (Lines)',
            relationId: exports.ORDER_PARENT,
            operator: 'sum',
            aggregandFieldId: (0, exports.olf)('charge'),
        },
    },
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER, (0, exports.of)('lines_total'), LINES_SUM),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER, (0, exports.of)('discounted_total'), times(times(field((0, exports.of)('lines_total')), arithmetic('subtract', literal('100'), field((0, exports.of)('linked_discount')))), literal('0.01'))),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER, (0, exports.of)('rated_total'), times(LINES_SUM, field((0, exports.of)('rate')))),
    (0, linked_reads_s2_fixture_js_1.derived)(exports.ORDER, (0, exports.of)('band_discount'), times(field((0, exports.of)('band')), (0, linked_reads_s2_fixture_js_1.headerPath)((0, exports.cf)('discount_percent'), exports.ORDER_CLIENT))),
];
/** One whole-number input, one whole-number output, used on the order. */
function orderBlock(block) {
    return index_js_1.LogicBlockDefinitionSchema.parse({
        logicBlockId: block.id,
        label: block.label,
        description: `${block.label}, from one number of the order.`,
        inputs: [{ key: 'from', label: 'Reads', type: 'integer' }],
        outputs: [{ key: 'value', label: 'Gives', type: 'integer' }],
        body: block.body,
        examples: block.examples.map(([from, value]) => ({
            label: `From ${String(from)}`,
            input: { from },
            output: { value },
        })),
        uses: [
            {
                entityId: exports.ORDER,
                inputs: [
                    {
                        port: 'from',
                        fieldId: block.reads,
                        ...(block.decimals ? { decimals: block.decimals } : {}),
                    },
                ],
                sets: [{ port: 'value', fieldId: block.sets, when: 'always' }],
                guards: [],
            },
        ],
    });
}
/** Rate = Grade + 1: a calculation whose input no formula reads. */
exports.GRADE_RATE = orderBlock({
    id: 'joint-grade-rate',
    label: 'Grade rate',
    reads: (0, exports.of)('grade'),
    sets: (0, exports.of)('rate'),
    body: 'return { value: input.from + 1 };',
    examples: [[1, 2]],
});
/** Surcharge 5 from 1000.00 of lines; the lines read the surcharge (M5). */
exports.VOLUME_SURCHARGE = orderBlock({
    id: 'joint-volume-surcharge',
    label: 'Volume surcharge',
    reads: (0, exports.of)('lines_total'),
    decimals: 2,
    sets: (0, exports.of)('surcharge'),
    body: 'return { value: input.from >= 100000 ? 5 : 0 };',
    examples: [
        [0, 0],
        [100000, 5],
    ],
});
/** Band 2 for 500.00 to 700.00 of lines; a formula reads Band and the link. */
exports.VOLUME_BAND = orderBlock({
    id: 'joint-volume-band',
    label: 'Volume band',
    reads: (0, exports.of)('lines_total'),
    decimals: 2,
    sets: (0, exports.of)('band'),
    body: 'return { value: input.from >= 50000 && input.from < 70000 ? 2 : 1 };',
    examples: [
        [0, 1],
        [50000, 2],
    ],
});
function applyJoint(authored, members) {
    return customization.applyCustomizationPatches(authored, members.map((member) => customization.CustomizationPatchSchema.parse(member)));
}
/** The Order package, its quantity entries in stones, and the blocks. */
function jointAuthored(blocks = [
    exports.GRADE_RATE,
    exports.VOLUME_SURCHARGE,
    exports.VOLUME_BAND,
]) {
    const base = (0, measured_entry_fixture_js_1.measuredFixture)(true).authored;
    const typed = applyJoint(base, TYPES);
    strict_1.default.ok(typed.status === 'applied', JSON.stringify(typed));
    const types = typed.authored;
    const entries = [
        (0, measured_entry_fixture_js_1.fixedEntry)(types, 'joint_order', exports.ORDER_UNIT),
        (0, measured_entry_fixture_js_1.fixedEntry)(types, 'joint_order_lines', exports.ORDER_UNIT),
    ];
    // The evidence nobody types leaves the line editor (at most fifteen fields).
    const evidence = new Set(Object.values(entries[1].evidence));
    for (const surface of types.surfaces)
        if (surface.documentEditor?.parentRelationId === exports.ORDER_PARENT)
            surface.documentEditor.lineFields = surface.documentEditor.lineFields.filter((entry) => !evidence.has(entry.fieldId));
    const result = applyJoint(types, FORMULAS);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = result.authored;
    authored.quantityEntries = [...entries];
    if (blocks.length)
        authored.logicBlocks = blocks.map((block) => ({
            ...block,
            compiled: (0, logic_block_compile_js_1.compileLogicBlock)(block),
        }));
    return { authored, order: entries[0], line: entries[1] };
}
