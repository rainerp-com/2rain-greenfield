import { z } from 'zod';

import {
  VALIDATION_KERNEL_VERSION,
  type BoundFormulaValidation,
} from './formula-validation-bindings.js';
import { VALIDATION_POSITION_PROFILE } from './formula-validation.js';
import {
  FormulaValidationRuleDefinitionSchema,
  ValidationPredicateDefinitionSchema,
} from './schemas.js';

const watchedField = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['text', 'boolean', 'integer', 'date']) }),
  // ADR-0087: presence on a whole logical dateTime value.
  z.strictObject({ kind: z.literal('dateTime') }),
  z
    .strictObject({
      kind: z.literal('decimal'),
      precision: z.int().min(1).max(38),
      scale: z.int().min(0).max(18),
      currency: z.string().nullable(),
      unit: z.string().nullable(),
    })
    .refine(({ precision, scale }) => scale <= precision),
]);

// G13: one end of an aggregate's window, and the aggregate a rule reads.
const windowBound = z.strictObject({
  fieldId: z.string(),
  shift: z
    .strictObject({
      unit: z.enum(['days', 'hours', 'minutes']),
      amount: z.int(),
    })
    .optional(),
  inclusive: z.boolean(),
});
const validationAggregate = z.strictObject({
  fieldId: z.string(),
  valueType: watchedField,
  childEntityId: z.string(),
  relationId: z.string(),
  source: z.enum(['lines', 'link']),
  operator: z.enum(['sum', 'count', 'min', 'max']),
  aggregandFieldId: z.string().optional(),
  precision: z.int().min(1).max(38),
  scale: z.int().min(0).max(36),
  filter: z
    .strictObject({
      predicate: ValidationPredicateDefinitionSchema,
      fields: z.record(z.string(), watchedField),
    })
    .optional(),
  window: z
    .strictObject({
      fieldId: z.string(),
      valueType: z.enum(['date', 'dateTime']),
      from: windowBound.optional(),
      to: windowBound.optional(),
    })
    .optional(),
  readQueryId: z.string(),
  readPermissionId: z.string(),
});

const validationBinding = z.object({
  rule: FormulaValidationRuleDefinitionSchema,
  bindingPosition: z.literal('validation'),
  phase: z.literal('transaction'),
  purity: z.literal('deterministic'),
  target: z.literal('transactionBoundServer'),
  resultType: z.literal('threeValuedBoolean'),
  positionProfile: z.literal(VALIDATION_POSITION_PROFILE),
  kernelVersion: z.literal(VALIDATION_KERNEL_VERSION),
  writeSet: z.literal('changedValues'),
  allowedSinks: z.tuple([z.literal('operationRefusal')]),
  explanation: z.literal('configuredMessageAndFieldAnchors'),
  watchedFields: z.record(z.string(), watchedField),
  watchedRelationIds: z.array(z.string()).min(1).optional(),
  linkRelationIds: z.array(z.string()).min(1).optional(),
  linkedStageRelationIds: z.array(z.string()).min(1).optional(),
  paths: z
    .array(
      z.strictObject({
        relationId: z.string(),
        targetEntityId: z.string(),
        fieldId: z.string(),
        fieldType: watchedField,
        fieldClassification: z.enum(['public', 'internal']),
        readQueryId: z.string(),
        readPermissionId: z.string(),
      }),
    )
    .min(1)
    .optional(),
  aggregates: z.array(validationAggregate).min(1).optional(),
  contextDependencies: z.array(z.string()),
  // X3: a transition guard's TRUE-only policy and its file or signature evidence.
  resultPolicy: z.literal('trueOnly').optional(),
  taken: z.strictObject({ total: z.string(), limit: z.string() }).optional(),
  evidence: z
    .array(
      z.union([
        z.strictObject({
          fieldId: z.string(),
          definition: z.strictObject({
            fields: z.array(z.unknown()).length(1),
            categories: z.array(z.unknown()),
          }),
        }),
        // SIGNED-MOVE-1: the kind says which reader decides it.
        z.strictObject({
          kind: z.literal('signature'),
          fieldId: z.string(),
        }),
      ]),
    )
    .min(1)
    .optional(),
});

const validationProjection = z
  .object({
    kind: z.literal('formulaRulePayload'),
    schemaVersion: z.literal('northstar.formula-rule-payload/v1'),
    bindings: z.array(validationBinding).min(1).optional(),
    verificationBusinessDate: z.iso.date().optional(),
  })
  .refine(
    (value) =>
      Boolean(value.bindings) === Boolean(value.verificationBusinessDate),
  );

type Projection = z.infer<typeof validationProjection>;
interface ReadRules {
  readonly bindings: readonly BoundFormulaValidation[];
  readonly verificationBusinessDate: string | undefined;
}

// A request view holds one frozen payload through all the trial writes.
// Remember only that payload's successful parse, never a choice of rules for
// a write, a permission decision or a result. A shallow freeze can still hide
// a mutable child or a getter, so it is not evidence for reuse.
const parsed = new WeakMap<object, ReadRules>();

function frozenData(payload: object): boolean {
  const pending = new Set([payload]);
  for (const value of pending) {
    if (!Object.isFrozen(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    if (
      prototype !== null &&
      prototype !== (Array.isArray(value) ? Array.prototype : Object.prototype)
    )
      return false;
    for (const field of Object.values(
      Object.getOwnPropertyDescriptors(value),
    )) {
      if (!('value' in field) || typeof field.value === 'function')
        return false;
      if (typeof field.value === 'object' && field.value !== null)
        pending.add(field.value);
    }
  }
  return true;
}

function freezeRules(value: unknown): void {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value))
    return;
  Object.freeze(value);
  for (const nested of Object.values(value)) freezeRules(nested);
}

function rulesOf(payload: unknown): ReadRules {
  const key = typeof payload === 'object' && payload !== null ? payload : null;
  const known = key && parsed.get(key);
  if (known) return known;
  const projection = validationProjection.parse(payload);
  const result = {
    bindings: bindingsOf(projection),
    verificationBusinessDate: projection.verificationBusinessDate,
  };
  if (key && frozenData(key)) {
    freezeRules(result);
    parsed.set(key, result);
  }
  return result;
}

export function parseFormulaValidationBindings(
  payload: unknown,
): readonly BoundFormulaValidation[] {
  return rulesOf(payload).bindings;
}

function bindingsOf(projection: Projection): readonly BoundFormulaValidation[] {
  return (projection.bindings ?? []).map(
    ({
      watchedRelationIds,
      linkRelationIds,
      linkedStageRelationIds,
      paths,
      aggregates,
      resultPolicy,
      evidence,
      taken,
      ...binding
    }) => ({
      ...binding,
      ...(watchedRelationIds ? { watchedRelationIds } : {}),
      ...(linkRelationIds ? { linkRelationIds } : {}),
      ...(linkedStageRelationIds ? { linkedStageRelationIds } : {}),
      ...(paths ? { paths } : {}),
      ...(aggregates
        ? {
            aggregates: aggregates.map(
              ({ aggregandFieldId, filter, window, ...aggregate }) => ({
                ...aggregate,
                ...(aggregandFieldId !== undefined ? { aggregandFieldId } : {}),
                ...(filter ? { filter } : {}),
                ...(window
                  ? {
                      window: {
                        fieldId: window.fieldId,
                        valueType: window.valueType,
                        ...(window.from ? { from: bound(window.from) } : {}),
                        ...(window.to ? { to: bound(window.to) } : {}),
                      },
                    }
                  : {}),
              }),
            ),
          }
        : {}),
      ...(resultPolicy ? { resultPolicy } : {}),
      ...(evidence ? { evidence } : {}),
      ...(taken ? { taken } : {}),
    }),
  );
}

function bound(end: z.infer<typeof windowBound>) {
  return {
    fieldId: end.fieldId,
    ...(end.shift ? { shift: end.shift } : {}),
    inclusive: end.inclusive,
  };
}

export function formulaVerificationBusinessDate(payload: unknown): string {
  return z.iso.date().parse(rulesOf(payload).verificationBusinessDate);
}
