/**
 * CALCULATIONS-JOINT-1 round 2: the owner-built receipt entered in cases
 * (INVENTORY-FOR-CUSTOM-APPS-1) with a calculation on its lines that sets
 * the price per entered unit. The stock cost per each is the platform's
 * conversion of that price. Test case only; the block is general (rule 17).
 */
import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { ENTERED, enteredUnitsApplication } from './entered-units-fixture.js';

const LINE_NUMBER = 'northstar.app:field.custom_arrivals_lines_line_number';

/** Price per entered unit = 36 x the line number. */
export const CASE_PRICE = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'joint-case-price',
  label: 'Case price',
  description: 'The price per entered unit, from the line number.',
  inputs: [{ key: 'line', label: 'Line number', type: 'integer' }],
  outputs: [{ key: 'price', label: 'Price', type: 'integer' }],
  body: 'return { price: input.line * 36 };',
  examples: [{ label: 'Line 2', input: { line: 2 }, output: { price: 72 } }],
  uses: [
    {
      entityId: ENTERED.line,
      inputs: [{ port: 'line', fieldId: LINE_NUMBER }],
      sets: [{ port: 'price', fieldId: ENTERED.unitCost, when: 'always' }],
      guards: [],
    },
  ],
});

/** A loop: the price per case from the cost per each. Approval refuses it. */
export const COST_LOOP = LogicBlockDefinitionSchema.parse({
  ...CASE_PRICE,
  logicBlockId: 'joint-cost-loop',
  label: 'Cost loop',
  uses: [
    {
      ...CASE_PRICE.uses![0]!,
      inputs: [{ port: 'line', fieldId: ENTERED.stockCost, decimals: 4 }],
    },
  ],
});

export function enteredPriceBlockApplication(block = CASE_PRICE) {
  const { authored, bindings } = enteredUnitsApplication();
  return {
    authored: {
      ...authored,
      logicBlocks: [{ ...block, compiled: compileLogicBlock(block) }],
    },
    bindings,
  };
}
