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
/**
 * CALCULATIONS-JOINT-1: what is refused before anything is stored, where the
 * formula reach (UNIVERSAL-CALCULATIONS-2) and approved calculations
 * (SANDBOXED-LOGIC-2) meet. A line write refreshes a record's totals and
 * keeps its linked values, so no stored value may be calculated from both at
 * once. Controls: test/evidence/CALCULATIONS-JOINT-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const logic_block_verification_js_1 = require("../../packages/postgres-provider/src/logic-block-verification.js");
const helpers_js_1 = require("../compiler/helpers.js");
const calculations_joint_fixture_js_1 = require("../helpers/calculations-joint-fixture.js");
const calculations_joint_lanes_fixture_js_1 = require("../helpers/calculations-joint-lanes-fixture.js");
const entered_price_block_fixture_js_1 = require("../helpers/entered-price-block-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const PICKER = [
    { label: 'Lines total', fieldId: (0, calculations_joint_fixture_js_1.of)('lines_total') },
    { label: 'Linked discount', fieldId: (0, calculations_joint_fixture_js_1.of)('linked_discount') },
    { label: 'Discounted total', fieldId: (0, calculations_joint_fixture_js_1.of)('discounted_total') },
    {
        label: 'Charge',
        fieldId: (0, calculations_joint_fixture_js_1.olf)('charge'),
        relationId: calculations_joint_fixture_js_1.ORDER_PARENT,
        collection: 'Lines',
    },
    {
        label: 'Discount percent',
        fieldId: (0, calculations_joint_fixture_js_1.cf)('discount_percent'),
        relationId: calculations_joint_fixture_js_1.ORDER_CLIENT,
        link: 'Client',
    },
];
/** A new stored number of the order with this formula, as the editor drafts it. */
function storedFormula(text) {
    const parsed = customization.parseFormula(text, PICKER);
    strict_1.default.equal(parsed.status, 'parsed', `${text}: ${JSON.stringify(parsed)}`);
    return (0, calculations_joint_fixture_js_1.applyJoint)((0, calculations_joint_fixture_js_1.jointAuthored)([]).authored, [
        {
            kind: 'addField',
            entity: calculations_joint_fixture_js_1.ORDER,
            field: { label: 'Due', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: calculations_joint_fixture_js_1.ORDER,
            value: {
                kind: 'derived',
                fieldId: (0, calculations_joint_fixture_js_1.of)('due'),
                expression: parsed.term,
            },
        },
    ]);
}
const REFUSED = /Due cannot be calculated from a total of this record's lines and a linked record's value together: adding or changing a line updates the total, but the linked value is only read again when the record is saved\. Read the linked value into its own field first, then use that field\./u;
(0, node_test_1.default)('ruling: a stored formula reading a total of its lines and a linked value is refused, in plain words, from the editor and the AI drafter', () => {
    // The order already holds the total "Sum of Charge (Lines)"; the editor
    // and the drafter both name it by label.
    const both = storedFormula('sum([Lines].[Charge]) * [Client].[Discount percent]');
    strict_1.default.equal(both.status === 'applied', false, 'a stored formula over a total and a linked value was admitted');
    strict_1.default.match(JSON.stringify(both), REFUSED);
});
(0, node_test_1.default)('ruling: the same through a field computed from a total, at any depth', () => {
    for (const text of [
        '[Lines total] * [Client].[Discount percent]',
        '[Discounted total] + [Client].[Discount percent]',
    ]) {
        const through = storedFormula(text);
        strict_1.default.equal(through.status === 'applied', false, `a stored formula over a value computed from a total and a linked value was admitted: ${text}`);
        strict_1.default.match(JSON.stringify(through), REFUSED);
    }
});
(0, node_test_1.default)('ruling: the two-field form is admitted: the linked value in its own field, then the total and that field', () => {
    const admitted = storedFormula('sum([Lines].[Charge]) * (100 - [Linked discount])');
    strict_1.default.equal(admitted.status, 'applied', JSON.stringify(admitted));
});
(0, node_test_1.default)('ruling: the AI drafter is told the rule', () => {
    strict_1.default.match(customization.DERIVED_VALUE_DRAFTER_GUIDANCE, /never computed from both a total of its lines and a linked record's value/u);
});
/** The refusals drafting and approval make for these calculations. */
function useIssues(blocks) {
    const { authored } = (0, calculations_joint_fixture_js_1.jointAuthored)(blocks);
    return issuesOf((0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored)));
}
function issuesOf(compiled) {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiled);
    return (0, logic_block_verification_js_1.logicBlockUseIssues)(JSON.parse(new TextDecoder().decode(application.normalizedDefinitionBytes)), (0, helpers_js_1.projectionPayload)(application.compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog));
}
(0, node_test_1.default)('a calculation that reads a value computed from a total never sets a value the lines read, nor one a linked read is calculated with', () => {
    strict_1.default.deepEqual(useIssues([calculations_joint_fixture_js_1.GRADE_RATE]), []);
    const lines = useIssues([calculations_joint_fixture_js_1.VOLUME_SURCHARGE]);
    strict_1.default.equal(lines.length, 1, 'a calculation that lets a line write change a value the lines read was approvable');
    strict_1.default.match(lines[0], /^“Volume surcharge” reads “Lines total”, which is computed from the record’s lines, and sets “Surcharge”, which the lines read/u);
    const linked = useIssues([calculations_joint_fixture_js_1.VOLUME_BAND]);
    strict_1.default.equal(linked.length, 1, 'a calculation that lets a line write re-read a linked value was approvable');
    strict_1.default.match(linked[0], /^“Volume band” reads “Lines total”, which is computed from the record’s lines, and sets “Band”, from which “Band discount” is calculated with a linked record’s value/u);
});
const LOOP = /which the platform calculates from .* sets: a calculation cannot read a value calculated from a calculation’s own result\./u;
(0, node_test_1.default)('a calculation never reads the amount of a line it prices: pricing inputs are inputs', () => {
    const { authored } = (0, calculations_joint_lanes_fixture_js_1.lanesAuthored)([calculations_joint_lanes_fixture_js_1.AMOUNT_LOOP]);
    const issues = issuesOf((0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored)));
    strict_1.default.match(issues.join(' '), LOOP, 'a calculation that sets a percent off and reads the amount it prices was approvable');
});
(0, node_test_1.default)('a calculation never reads the stock cost converted from the entered price it sets', () => {
    const priced = (block) => {
        const { authored, bindings } = (0, entered_price_block_fixture_js_1.enteredPriceBlockApplication)(block);
        return issuesOf((0, line_totals_fixture_js_1.rentalApplication)(authored, bindings));
    };
    strict_1.default.deepEqual(priced(entered_price_block_fixture_js_1.CASE_PRICE), []);
    strict_1.default.match(priced(entered_price_block_fixture_js_1.COST_LOOP).join(' '), LOOP, 'a calculation that sets an entered price and reads the stock cost converted from it was approvable');
});
