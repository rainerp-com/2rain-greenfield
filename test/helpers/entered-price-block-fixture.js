"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COST_LOOP = exports.CASE_PRICE = void 0;
exports.enteredPriceBlockApplication = enteredPriceBlockApplication;
/**
 * CALCULATIONS-JOINT-1 round 2: the owner-built receipt entered in cases
 * (INVENTORY-FOR-CUSTOM-APPS-1) with a calculation on its lines that sets
 * the price per entered unit. The stock cost per each is the platform's
 * conversion of that price. Test case only; the block is general (rule 17).
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const entered_units_fixture_js_1 = require("./entered-units-fixture.js");
const LINE_NUMBER = 'northstar.app:field.custom_arrivals_lines_line_number';
/** Price per entered unit = 36 x the line number. */
exports.CASE_PRICE = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'joint-case-price',
    label: 'Case price',
    description: 'The price per entered unit, from the line number.',
    inputs: [{ key: 'line', label: 'Line number', type: 'integer' }],
    outputs: [{ key: 'price', label: 'Price', type: 'integer' }],
    body: 'return { price: input.line * 36 };',
    examples: [{ label: 'Line 2', input: { line: 2 }, output: { price: 72 } }],
    uses: [
        {
            entityId: entered_units_fixture_js_1.ENTERED.line,
            inputs: [{ port: 'line', fieldId: LINE_NUMBER }],
            sets: [{ port: 'price', fieldId: entered_units_fixture_js_1.ENTERED.unitCost, when: 'always' }],
            guards: [],
        },
    ],
});
/** A loop: the price per case from the cost per each. Approval refuses it. */
exports.COST_LOOP = index_js_1.LogicBlockDefinitionSchema.parse({
    ...exports.CASE_PRICE,
    logicBlockId: 'joint-cost-loop',
    label: 'Cost loop',
    uses: [
        {
            ...exports.CASE_PRICE.uses[0],
            inputs: [{ port: 'line', fieldId: entered_units_fixture_js_1.ENTERED.stockCost, decimals: 4 }],
        },
    ],
});
function enteredPriceBlockApplication(block = exports.CASE_PRICE) {
    const { authored, bindings } = (0, entered_units_fixture_js_1.enteredUnitsApplication)();
    return {
        authored: {
            ...authored,
            logicBlocks: [{ ...block, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(block) }],
        },
        bindings,
    };
}
