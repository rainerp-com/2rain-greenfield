"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linkedCalculationAuthored = linkedCalculationAuthored;
/**
 * HOLD-WRITERS-1 (review M1): a contract whose calculation reads its step and
 * sets its Quantity, lines that need Quantity per x that Quantity, and a
 * Dispatch whose Go moves the contract through a linked step. By hand:
 * Customize refuses a calculation that reads the step. Test words only.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const linked_reads_s2_fixture_js_1 = require("./linked-reads-s2-fixture.js");
const NS = 'northstar.app';
const DISPATCH = `${NS}:entity.custom_dispatch`;
const STEP = `${NS}:derived_state_field.machine.custom_rental_contract`;
const STEP_BLOCK = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'quantity-at-step',
    label: 'Quantity at a step',
    description: 'Sets the quantity to one before the record has a step and to four once it has one.',
    inputs: [{ key: 'step', label: 'Step', type: 'text', optional: true }],
    outputs: [
        { key: 'quantity', label: 'Quantity (hundredths)', type: 'integer' },
    ],
    body: 'return { quantity: input.step ? 400 : 100 };',
    examples: [
        { label: 'A step', input: { step: 'x' }, output: { quantity: 400 } },
        { label: 'No step yet', input: { step: null }, output: { quantity: 100 } },
    ],
    uses: [
        {
            entityId: linked_reads_s2_fixture_js_1.CONTRACT,
            inputs: [{ port: 'step', fieldId: STEP }],
            sets: [
                {
                    port: 'quantity',
                    fieldId: linked_reads_s2_fixture_js_1.QUANTITY,
                    when: 'always',
                    decimals: 2,
                    minimum: 0,
                },
            ],
            guards: [],
        },
    ],
});
function linkedCalculationAuthored(more = []) {
    const authored = (0, linked_reads_s2_fixture_js_1.linkedReadsAuthored)([
        {
            kind: 'declareLifecycle',
            entity: linked_reads_s2_fixture_js_1.CONTRACT,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Released' }],
            transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
        },
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Dispatch',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLink',
                    entity: DISPATCH,
                    label: 'Job',
                    target: linked_reads_s2_fixture_js_1.CONTRACT,
                },
                {
                    kind: 'declareLifecycle',
                    entity: DISPATCH,
                    initial: 'Open',
                    states: [{ label: 'Open' }, { label: 'Started' }],
                    transitions: [{ label: 'Go', from: 'Open', to: 'Started' }],
                },
            ],
        },
        {
            kind: 'addLinkedStep',
            entity: DISPATCH,
            action: 'Go',
            link: `${NS}:relation.custom_dispatch_job`,
            operation: `${NS}:operation.custom_rental_contract_action_release`,
        },
        ...linked_reads_s2_fixture_js_1.MEMBERS,
        ...more,
    ]);
    // By hand: Customize refuses a calculation that reads the step.
    return {
        ...authored,
        logicBlocks: [{ ...STEP_BLOCK, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(STEP_BLOCK) }],
    };
}
