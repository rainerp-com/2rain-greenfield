import {
  BUSINESS_DATE_FIELD_ID,
  type BoundFormulaValidation,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  inspectValidation,
  sameValidationValue,
  UNANSWERED,
  type ResolvedOperand,
  type RuleOperand,
  type ValidationScalar,
} from '../../canonical-model/src/formula-validation.js';
import { readWorked } from '../../canonical-model/src/worked-rule.js';

type RawValues = Readonly<Record<string, unknown>>;
type FieldType = BoundFormulaValidation['watchedFields'][string];

interface ValidationMutation {
  readonly operationId: string;
  readonly businessDate: string | null;
  readonly values: RawValues;
  readonly previousValues?: RawValues;
  readonly updatedFieldIds?: readonly string[];
  readonly previousRelationKeys?: Readonly<Record<string, string | null>>;
  readonly relationKeys?: Readonly<Record<string, string | null>>;
  readonly pathValues?: Readonly<Record<string, RawValues | null>>;
  /**
   * G13: each total a rule reads, as computed in the write: a decimal text,
   * `null` when absent, `MALFORMED_AGGREGATE_VALUE` when a child it counts
   * holds a value outside the evaluator's bound (fix round B5), and missing
   * when the writer may not read it.
   */
  readonly aggregateValues?: Readonly<Record<string, ValidationAggregateValue>>;
  /** X3 A9: per evidence field, whether a published version is present. */
  readonly evidence?: Readonly<Record<string, boolean>>;
}

/** G13 fix round (B5): a total computed over a malformed child. */
export const MALFORMED_AGGREGATE_VALUE = Object.freeze({
  malformed: true,
} as const);
export type ValidationAggregateValue =
  string | null | typeof MALFORMED_AGGREGATE_VALUE;

interface RuleRefusal {
  readonly ruleId: string;
  readonly fieldAnchors: readonly string[];
  readonly code:
    | 'MODULE_VALIDATION_REFUSED'
    | 'MODULE_VALIDATION_OPERAND_UNREADABLE'
    | 'MODULE_VALIDATION_OPERAND_MALFORMED';
  readonly message: string;
}

const unreadable = {
  status: 'refused',
  code: 'VALIDATION_OPERAND_UNREADABLE',
} as const;
// G13: a total the write could not read in full is unreadable, never absent.
const unreadableTotal = unreadable;
const malformed = {
  status: 'refused',
  code: 'VALIDATION_OPERAND_MALFORMED',
} as const;

function readField(
  values: RawValues,
  fieldId: string,
  type: FieldType,
): ResolvedOperand {
  if (!Object.hasOwn(values, fieldId)) return unreadable;
  const value = values[fieldId];
  if (value === null)
    return type.kind === 'boolean' ? UNANSWERED : { status: 'absent' };
  if (type.kind === 'dateTime') {
    // Presence on the whole logical value, and (X7) its stored instant
    // compared with another date-time's; its capture is never compared.
    const instant =
      value && typeof value === 'object' && 'instant' in value
        ? value.instant
        : null;
    return typeof instant === 'string'
      ? { status: 'present', scalar: { kind: 'dateTime', value: instant } }
      : malformed;
  }
  if (type.kind === 'address') {
    const text =
      typeof value === 'string'
        ? value
        : value && typeof value === 'object' && 'text' in value
          ? value.text
          : null;
    return typeof text === 'string' && text.trim()
      ? { status: 'present', scalar: { kind: 'text', value: text } }
      : malformed;
  }
  if (type.kind === 'boolean') {
    return typeof value === 'boolean'
      ? { status: 'present', scalar: { kind: 'boolean', value } }
      : malformed;
  }
  if (typeof value !== 'string') return malformed;
  const scalar: ValidationScalar =
    type.kind === 'decimal' ? { ...type, value } : { kind: type.kind, value };
  return sameValidationValue(scalar, scalar)
    ? { status: 'present', scalar }
    : malformed;
}

function scalarOrNull(
  value: Exclude<ResolvedOperand, { status: 'refused' }>,
): ValidationScalar | null {
  return value.status === 'present' ? value.scalar : null;
}

/** Evaluate the active operation guards against a complete, scoped mutation row. */
export function observeValidationRefusals(
  bindings: readonly BoundFormulaValidation[],
  mutation: ValidationMutation,
): readonly RuleRefusal[] {
  const refusals: RuleRefusal[] = [];
  const updated = new Set(
    mutation.updatedFieldIds ?? Object.keys(mutation.values),
  );
  for (const binding of bindings) {
    const rule = binding.rule;
    if (!rule.boundOperationIds.includes(mutation.operationId)) continue;
    let watchedValueChanged =
      mutation.previousValues === undefined ||
      (binding.watchedRelationIds ?? []).some(
        (relationId) =>
          (mutation.previousRelationKeys?.[relationId] ?? null) !==
          (mutation.relationKeys?.[relationId] ?? null),
      );
    const resolved = new Map<string, ResolvedOperand>();
    for (const [fieldId, type] of Object.entries(binding.watchedFields)) {
      const next = readField(mutation.values, fieldId, type);
      resolved.set(fieldId, next);
      if (!mutation.previousValues || !updated.has(fieldId)) continue;
      const prior = readField(mutation.previousValues, fieldId, type);
      if (prior.status === 'refused' || next.status === 'refused') {
        watchedValueChanged = true;
      } else if (
        !sameValidationValue(scalarOrNull(prior), scalarOrNull(next))
      ) {
        watchedValueChanged = true;
      }
    }
    if (!watchedValueChanged) continue;

    const read = (
      operand: Exclude<RuleOperand, { kind: 'literal' }>,
    ): ResolvedOperand => {
      if (operand.kind === 'worked') return readWorked(operand, read);
      // FACTS-OF-DATES-1: the record's own link, never what it leads to.
      if (operand.kind === 'link') {
        const key = mutation.relationKeys?.[operand.relationId];
        return key === undefined
          ? unreadable
          : key === null
            ? { status: 'absent' }
            : { status: 'present', scalar: { kind: 'boolean', value: true } };
      }
      if (operand.kind === 'path') {
        const [relationId] = operand.relationIds;
        const path = binding.paths?.find(
          (candidate) =>
            candidate.relationId === relationId &&
            candidate.fieldId === operand.fieldId,
        );
        if (!path || operand.relationIds.length !== 1) return unreadable;
        const related = mutation.pathValues?.[path.relationId];
        if (related === null) return { status: 'absent' };
        return related
          ? readField(related, path.fieldId, path.fieldType)
          : unreadable;
      }
      // G13: a total of this record, never partial: unreadable when the
      // write could not read every child it counts.
      const aggregate = binding.aggregates?.find(
        (candidate) => candidate.fieldId === operand.fieldId,
      );
      if (aggregate) {
        if (operand.select !== 'value') return malformed;
        const totals = mutation.aggregateValues ?? {};
        if (!Object.hasOwn(totals, aggregate.fieldId)) return unreadableTotal;
        const total = totals[aggregate.fieldId];
        // B5: a total over a malformed child is malformed, never a count.
        if (total === MALFORMED_AGGREGATE_VALUE) return malformed;
        return readField(
          { [aggregate.fieldId]: total ?? null },
          aggregate.fieldId,
          aggregate.valueType,
        );
      }
      if (
        binding.evidence?.some(({ fieldId }) => fieldId === operand.fieldId)
      ) {
        const present = mutation.evidence?.[operand.fieldId];
        return present === undefined
          ? unreadable
          : present
            ? { status: 'present', scalar: { kind: 'boolean', value: true } }
            : { status: 'absent' };
      }
      if (operand.fieldId === BUSINESS_DATE_FIELD_ID) {
        return mutation.businessDate === null
          ? unreadable
          : {
              status: 'present',
              scalar: { kind: 'date', value: mutation.businessDate },
            };
      }
      return resolved.get(operand.fieldId) ?? unreadable;
    };
    const evaluated = inspectValidation(rule.predicate, read);
    // X3 A1: a guard (TRUE-only) admits only TRUE; unknown refuses. Every
    // other rule keeps three-valued acceptance (unknown admits).
    if (
      evaluated.status === 'evaluated' &&
      (binding.resultPolicy === 'trueOnly'
        ? evaluated.value === 'true'
        : evaluated.value !== 'false')
    )
      continue;
    refusals.push({
      ruleId: rule.ruleId,
      fieldAnchors: rule.fieldAnchors,
      code:
        evaluated.status === 'evaluated'
          ? 'MODULE_VALIDATION_REFUSED'
          : evaluated.code === 'VALIDATION_OPERAND_UNREADABLE'
            ? 'MODULE_VALIDATION_OPERAND_UNREADABLE'
            : 'MODULE_VALIDATION_OPERAND_MALFORMED',
      message: rule.message,
    });
  }
  return refusals;
}
