/**
 * MOVE-IN-1: the design of `move-in-world.ts`, apart from it: a unit test reads
 * it without the helpers that start a database.
 */
import { builderStarter } from '../../packages/customization/src/starter.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { asDrafted } from './as-drafted.js';
import { composeSteps, entity, STEPS } from './three-in-one-setup.js';

export const NS = 'northstar.app:';
export const INVOICE = 'custom_customer_invoices';
export const BILL = 'custom_supplier_bills';

export const openBills = (local: string) => ({
  name: `Open bills on ${local}`,
  draft: (authored: Record<string, unknown>) =>
    asDrafted(authored, {
      kind: 'declareOpenItemCarryIn',
      entity: entity(local),
    }),
});
export const MOVE_IN_STEPS = [
  ...STEPS.slice(0, builderStarter(DISTRIBUTION_STARTER).steps.length),
  openBills(INVOICE),
  openBills(BILL),
];
let made: ReturnType<typeof composeSteps> | undefined;
export const moveInDesign = () => (made ??= composeSteps(MOVE_IN_STEPS));
