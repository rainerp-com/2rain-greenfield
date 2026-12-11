import { parseFormulaValidationBindings } from '../../../packages/canonical-model/src/formula-validation-projection.js';
import type { FormulaValidationRule } from '@north-star/canonical-model';
import type { RequestRuntimeView } from '@north-star/runtime/request-runtime-view';

/** A refusal the form shows beside its field, keeping the user's values. */
export type FieldRefusal = Pick<
  FormulaValidationRule,
  'fieldAnchors' | 'message'
>;

export function validationRefusalForOperation(
  view: RequestRuntimeView,
  operationId: string,
  error: unknown,
): FieldRefusal | undefined {
  // CUSTOMIZE-6: a value outside a field's declared allowed values is a
  // field-level refusal with its own message ("Choose CAD, USD or EUR.").
  if (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'MODULE_FIELD_VALUE_NOT_ALLOWED' ||
      (error.code === 'MODULE_UNIQUE_VIOLATION' &&
        'details' in error &&
        typeof error.details === 'object' &&
        error.details !== null &&
        'fieldId' in error.details)) &&
    'subjectId' in error &&
    typeof error.subjectId === 'string'
  )
    return { fieldAnchors: [error.subjectId], message: error.message };
  const formula = view.projections.formulaRule;
  if (
    !formula ||
    !(error instanceof Error) ||
    !('code' in error) ||
    error.code !== 'MODULE_VALIDATION_REFUSED' ||
    !('subjectId' in error)
  )
    return undefined;
  return parseFormulaValidationBindings(formula.payload).find(
    ({ rule }) =>
      rule.ruleId === error.subjectId &&
      rule.boundOperationIds.includes(operationId),
  )?.rule;
}

/**
 * CROSS-RECORD-RULES S1 (review FIX 1): a move a rule refused carries the
 * rule's own sentence. The runtime already decided what that sentence may
 * name (the blocking record only to a reader, note §2.5 A8); the page shows
 * it as text, escaped where it is rendered, with the code as the reference.
 */
export interface MoveRefusal {
  readonly code: 'MODULE_TRANSITION_GUARD_REFUSED';
  readonly message: string;
}

export function moveRefusalOf(error: unknown): MoveRefusal | undefined {
  return error instanceof Error &&
    error.name === 'ModuleRuntimeInterpreterError' &&
    'code' in error &&
    error.code === 'MODULE_TRANSITION_GUARD_REFUSED' &&
    error.message.trim().length > 0
    ? { code: 'MODULE_TRANSITION_GUARD_REFUSED', message: error.message }
    : undefined;
}
