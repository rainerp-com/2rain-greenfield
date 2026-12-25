import { BILLING_GENERATE_CAPABILITY } from './billing.js';
import { anyOfTextEqualities } from './predicate-kernel.js';

/**
 * BOOKED-STAGES-1 (review B2): the stages of the billed record in which its
 * charges may be generated. The limit is the precondition of the Generate
 * operation, "any of these states", the shape a booking's own limit has.
 * `null`: no limit, every release before this one. `undefined`: any other
 * shape, which Generate refuses to run under.
 */
export const chargeStagesOf = (precondition: unknown) => {
  const read = anyOfTextEqualities(precondition ?? OPEN);
  return read && { fieldId: read.fieldId, states: read.values };
};
const OPEN = { kind: 'booleanPredicate', value: true };

type Json = Record<string, unknown>;
const targetOf = (value: unknown) =>
  (value as Json | null | undefined)?.targetId;

/** Whether an operation is a Generate charges. */
export const isGenerateCharges = (operation: unknown): boolean => {
  const effect = (operation as Json | null)?.effect as Json | undefined;
  return (
    effect?.kind === 'registeredCapabilityEffect' &&
    (targetOf(effect.capability) ?? effect.capabilityId) ===
      BILLING_GENERATE_CAPABILITY
  );
};

/** Whether any Generate charges is limited to stages. A runtime that does not
 * know the limit would draft in every stage, so such a release asks for the
 * rung of this packet (`LOCKED_STAGE_OPERATION_READER`). */
export function declaresChargeStages(revision: unknown): boolean {
  const operations = (revision as Json | null)?.operations;
  return (
    Array.isArray(operations) &&
    operations.some(
      (operation: unknown) =>
        isGenerateCharges(operation) &&
        chargeStagesOf((operation as Json).precondition) !== null,
    )
  );
}
