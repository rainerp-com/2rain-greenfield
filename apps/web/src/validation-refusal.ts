import { parseFormulaValidationBindings } from '../../../packages/canonical-model/src/formula-validation-projection.js';
import { MOVE_BOOKINGS_OPEN } from '../../../packages/canonical-model/src/cancel-effects.js';
import { ruleReadSentence } from '../../../packages/runtime/src/refusal-sentences.js';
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
    !('subjectId' in error)
  )
    return undefined;
  // ROLE-LINE-1: a rule that could not be read stands beside its fields too,
  // in its own words: what was typed is no fault.
  const notSeen = ruleReadSentence(error);
  if (error.code !== 'MODULE_VALIDATION_REFUSED' && !notSeen) return undefined;
  const bindings = parseFormulaValidationBindings(formula.payload).filter(
    (binding) => binding.rule.ruleId === error.subjectId,
  );
  // TOTALS-RULE-1: a limit is asked of the records that take as well, and its
  // refusal carries what is left, for whoever may read it, and where it stands.
  if (bindings[0]?.taken) return takenRefusal(error);
  const rule = bindings.find((binding) =>
    binding.rule.boundOperationIds.includes(operationId),
  )?.rule;
  return rule && notSeen
    ? { fieldAnchors: rule.fieldAnchors, message: notSeen }
    : rule;
}

function takenRefusal(error: Error): FieldRefusal {
  const { details } = error as { details?: { fieldAnchors?: unknown } };
  const anchors: unknown =
    typeof details?.fieldAnchors === 'string'
      ? JSON.parse(details.fieldAnchors)
      : [];
  return {
    fieldAnchors: Array.isArray(anchors) ? anchors.map(String) : [],
    message: error.message,
  };
}

/**
 * CROSS-RECORD-RULES S1 (review FIX 1): a move a rule refused carries the
 * rule's own sentence. The runtime already decided what that sentence may
 * name (the blocking record only to a reader, note §2.5 A8); the page shows
 * it as text, escaped where it is rendered, with the code as the reference.
 *
 * CANCEL-EFFECTS-1 (review B2): a move an open booking blocks carries the
 * single state writer's sentence too (it names roles and states only to a
 * person who may see the record's bookings, and otherwise only that an open
 * booking blocks the move), so the person learns to cancel or return it.
 */
const SENTENCE_CODES = [
  'MODULE_TRANSITION_GUARD_REFUSED',
  // BOOKING-EDGES-1: another record still holds this one where it is.
  'MODULE_RECORD_STILL_HELD',
  // HAS-NOW-1: this record would finish with something still out.
  'MODULE_RECORD_STILL_HAS',
  // JOB-RIGHT-1: it stays as it was agreed.
  'MODULE_RECORD_KEPT',
  'MODULE_PART_AWAY',
  // SMALL-FIXES-269: an archive of what is booked, said beside the booking.
  'MODULE_ARCHIVE_BOOKED',
  MOVE_BOOKINGS_OPEN,
] as const;
export interface MoveRefusal {
  readonly code: (typeof SENTENCE_CODES)[number];
  readonly message: string;
}

export function moveRefusalOf(error: unknown): MoveRefusal | undefined {
  if (
    !(error instanceof Error) ||
    error.name !== 'ModuleRuntimeInterpreterError' ||
    !('code' in error) ||
    error.message.trim().length === 0
  )
    return undefined;
  const code = SENTENCE_CODES.find((candidate) => candidate === error.code);
  return code ? { code, message: error.message } : undefined;
}
