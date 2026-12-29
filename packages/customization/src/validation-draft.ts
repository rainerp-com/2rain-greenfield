import type { ReadAs } from '../../canonical-model/src/line-totals-schema.js';
import {
  derivedOperandIds,
  type DerivedTerm,
} from '../../canonical-model/src/line-totals.js';
import { placeDerivedTerm } from './apply/derived-value.js';
import { DEFAULT_NESTED_QUOTIENT_SCALE } from './derived-value.js';
import { formulaFields } from './formula-fields.js';
import { parseFormula, sampleOf, type FormulaField } from './formula-text.js';
import { createHash } from 'node:crypto';

import {
  BUSINESS_DATE_FIELD_ID,
  type FormulaValidationFieldType,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  VALIDATION_NODE_VERSION as schemaVersion,
  type RulePredicate,
  type ValidationOperand,
  type ValidationPredicate,
} from '../../canonical-model/src/formula-validation.js';
import type { CustomizationPatch } from './patch.js';
import {
  factAnchor,
  whenThenPredicate,
  whenThenRefusal,
  whenThenWords,
  type FactOffers,
  type WhenThen,
} from './when-then.js';

type ValidationPatch = Extract<CustomizationPatch, { kind: 'addValidation' }>;
type ComparisonOperator = Extract<
  ValidationPredicate,
  { kind: 'comparison' }
>['operator'];
/** HIRE-RIGHT-1: said wherever an owner's rule reads a yes/no. */
export const UNANSWERED_COUNTS_AS_NO =
  'A yes/no that is not answered counts as no.';
export const VALIDATION_COMPARISONS = [
  ['lessThanOrEqual', 'At most'],
  ['lessThan', 'Less than'],
  ['greaterThanOrEqual', 'At least'],
  ['greaterThan', 'Greater than'],
  ['equal', 'Equal to'],
  ['notEqual', 'Different from'],
] as const satisfies readonly (readonly [ComparisonOperator, string])[];

export interface LiteralValidationTarget {
  readonly entityId: string;
  readonly label: string;
  readonly operationIds: readonly string[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly valueType: FormulaValidationFieldType;
  }[];
  readonly relatedFields?: readonly {
    readonly relationId: string;
    readonly fieldId: string;
    readonly label: string;
    readonly valueType: FormulaValidationFieldType;
  }[];
  /**
   * G16-LINKED-READS-S2: the numbers of the record's own header (through its
   * parent link) a stored computed value may read, and nothing else.
   */
  readonly headerFields?: readonly {
    readonly relationId: string;
    readonly fieldId: string;
    readonly label: string;
    /** FACTS-OF-DATES-1: a date, read by a time between two dates only. */
    readonly date?: true;
  }[];
  /**
   * UNIVERSAL-CALCULATIONS-2 (a): the numbers of each record this record
   * links to (`link` is the link's label), read by a stored formula.
   */
  readonly linkFields?: readonly {
    readonly relationId: string;
    readonly link: string;
    readonly fieldId: string;
    readonly label: string;
    /** FACTS-OF-DATES-1: a date, read by a time between two dates only. */
    readonly date?: true;
  }[];
  /**
   * UNIVERSAL-CALCULATIONS-2 (b): the numbers of the records a collection of
   * this record holds (its line tables, the records linking to it), totalled
   * in a formula; `collection` is the collection's label.
   */
  readonly collections?: readonly {
    readonly relationId: string;
    readonly collection: string;
    readonly fieldId: string;
    readonly label: string;
    /** TOTALS-SHOWN-1: may be empty, so no total adds it up. */
    readonly optional?: true;
  }[];
  /**
   * FAB-GAPS-2: what a division can read: the record's numbers, amounts
   * (also money whose currency is a stored field) and totals, including
   * derived totals, each typed the way the binder types an operand.
   */
  readonly ratioOperands?: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly valueType: FormulaValidationFieldType;
    readonly total: boolean;
  }[];
  /**
   * FORMULAS-1: what a formula reads beside numbers: a text, a yes/no, a
   * choice or (of a collection) a date, of the record, its header, a linked
   * record or the records of a collection. `most`: the letters a text keeps.
   */
  readonly otherKinds?: readonly (FormulaField & {
    readonly holds: ReadAs;
    readonly most?: number;
  })[];
  /** FACTS-OF-DATES-1: what "When …, then …" can ask of the record. */
  readonly facts?: FactOffers;
  /** TOTALS-RULE-1: its actions a rule can stop, each with every move into the
   * same stage, since a rule covers the stage and not one button. */
  readonly actions?: readonly {
    readonly label: string;
    readonly operationIds: readonly string[];
  }[];
  /** G13: the record's totals, compared with a field (never anchored). */
  readonly totals?: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly valueType: FormulaValidationFieldType;
  }[];
}

/** TOTALS-RULE-1: when a rule is asked: at a save, or before one action. */
function askedAt(target: LiteralValidationTarget, action: string | undefined) {
  if (!action) return undefined;
  const found = target.actions?.find(({ operationIds }) =>
    operationIds.includes(action),
  );
  if (!found) throw new Error('Choose an action of this record type.');
  return found.operationIds;
}
/** A total is asked at an action, where it needs no field that changes. */
const askable = (target: LiteralValidationTarget, action?: string) =>
  action ? [...target.fields, ...(target.totals ?? [])] : target.fields;

export function literalValidationDraft(
  target: LiteralValidationTarget,
  input: {
    readonly fieldId: string;
    readonly check: string;
    readonly limit: string;
    readonly message: string;
    /** An action of the record (operation ID); none: when it is saved. */
    readonly action?: string | undefined;
  },
) {
  const field = askable(target, input.action).find(
    ({ fieldId }) => fieldId === input.fieldId,
  );
  if (!field) throw new Error('Choose a field on this record type.');
  const left: ValidationOperand = {
    schemaVersion,
    kind: 'field',
    fieldId: field.fieldId,
    select: input.check === 'maximumLength' ? 'textLength' : 'value',
  };
  let predicate: ValidationPredicate;
  switch (input.check) {
    case 'required':
      predicate = { schemaVersion, kind: 'required', operand: left };
      break;
    case 'notBeforeToday':
      if (field.valueType.kind !== 'date')
        throw new Error('Choose a date field.');
      predicate = {
        schemaVersion,
        kind: 'comparison',
        left,
        operator: 'greaterThanOrEqual',
        right: {
          schemaVersion,
          kind: 'field',
          fieldId: BUSINESS_DATE_FIELD_ID,
          select: 'value',
        },
      };
      break;
    case 'minimum':
    case 'maximum':
    case 'maximumLength': {
      const value = input.limit.trim();
      const type = field.valueType;
      let right: ValidationOperand;
      if (input.check === 'maximumLength') {
        if (type.kind !== 'text') throw new Error('Choose a text field.');
        right = {
          schemaVersion,
          kind: 'literal',
          scalar: { kind: 'integer', value },
        };
      } else if (type.kind === 'decimal' || type.kind === 'integer') {
        right = {
          schemaVersion,
          kind: 'literal',
          scalar:
            type.kind === 'decimal'
              ? { ...type, value }
              : { kind: 'integer', value },
        };
      } else {
        throw new Error('Choose a number field.');
      }
      predicate = {
        schemaVersion,
        kind: 'comparison',
        operator:
          input.check === 'minimum' ? 'greaterThanOrEqual' : 'lessThanOrEqual',
        left,
        right,
      };
      break;
    }
    default:
      throw new Error('Choose a validation rule.');
  }
  return validationPatch(
    target,
    field.fieldId,
    input.check.toLowerCase(),
    input.message,
    predicate,
    askedAt(target, input.action),
  );
}

/** SMALL-GAPS-271: at least one of these fields must be filled in. */
export function oneOfSeveralValidationDraft(
  target: LiteralValidationTarget,
  input: { readonly fieldIds: readonly string[]; readonly message: string },
): ValidationPatch {
  const fieldIds = [...new Set(input.fieldIds)];
  // An unanswered yes/no reads as no, so it is never the one that is missing.
  const known = target.fields.filter(
    ({ valueType }) => valueType.kind !== 'boolean',
  );
  if (
    fieldIds.length < 2 ||
    fieldIds.some((id) => !known.some(({ fieldId }) => fieldId === id))
  )
    throw new Error('Choose at least two fields of this record type.');
  // Two rules that begin with the same field are two rules.
  const these = createHash('sha256')
    .update([...fieldIds].sort().join('|'))
    .digest('hex')
    .slice(0, 12);
  const suffix = `atleastone_${these}`;
  return validationPatch(target, fieldIds[0]!, suffix, input.message, {
    schemaVersion,
    kind: 'any',
    terms: fieldIds.map((fieldId) => ({
      schemaVersion,
      kind: 'required',
      operand: { schemaVersion, kind: 'field', fieldId, select: 'value' },
    })),
  });
}

/** FACTS-OF-DATES-1: "When “For” is “Customer”, “Customer” must be filled in." */
export function whenThenValidationDraft(
  target: LiteralValidationTarget,
  input: { readonly rule: WhenThen; readonly message?: string },
): ValidationPatch {
  const { facts } = target;
  if (!facts) throw new Error('Choose a record type of your own.');
  const refused = whenThenRefusal(facts, input.rule, 'save');
  if (refused) throw new Error(refused);
  const words = input.message?.trim() || whenThenWords(facts, input.rule);
  if (words.length > 240)
    throw new Error(
      'Write your own shorter sentence: the names are too long for this one.',
    );
  const predicate = whenThenPredicate(facts, input.rule);
  const anchor = factAnchor(input.rule.then);
  const these = createHash('sha256')
    .update(JSON.stringify(predicate))
    .digest('hex')
    .slice(0, 12);
  return {
    ...validationPatch(target, anchor, `when_${these}`, words, predicate),
    whenThen: true,
  };
}

/** FORMULAS-1: the values a person gives for one example, by field label key. */
export type ExampleValues = Readonly<Record<string, string>>;
/**
 * FORMULAS-1: the record is saved only where this formula answers yes. Where no
 * example is found by itself, the person gives one that passes and one that is
 * refused: the values the formula reads, no more.
 */
export function formulaValidationDraft(
  target: LiteralValidationTarget,
  input: {
    readonly formula: string;
    readonly message: string;
    readonly passes?: ExampleValues;
    readonly refused?: ExampleValues;
  },
): ValidationPatch {
  const { picker } = formulaFields(target, 'rule');
  const parsed = parseFormula(input.formula, picker, undefined, true);
  if (parsed.status === 'refused') throw new Error(parsed.message);
  if (parsed.aggregates?.length)
    throw new Error(
      'Add this total to the record first, then use its name in the rule.',
    );
  if (parsed.gives !== 'yesNo')
    throw new Error(
      'A rule asks a formula that answers yes or no, such as [Amount] > 0.',
    );
  const totals = new Map(
    (target.totals ?? []).map(({ label, fieldId }) => [label, fieldId]),
  );
  const { expression, missing } = placeDerivedTerm(
    parsed.term,
    DEFAULT_NESTED_QUOTIENT_SCALE,
    (label) => totals.get(label) ?? null,
  );
  if (missing !== null)
    throw new Error(`No total of this record is named “${missing}”.`);
  const term = expression as unknown as DerivedTerm;
  const read = picker.filter(
    ({ fieldId, relationId, collection }) =>
      relationId === undefined &&
      collection === undefined &&
      derivedOperandIds(term).has(fieldId),
  );
  const anchor = read.find(({ total }) => !total);
  if (!anchor)
    throw new Error('A rule reads at least one field of the record itself.');
  const example = (given: ExampleValues = {}) =>
    Object.fromEntries(
      read.flatMap((field) => {
        const value = given[field.fieldId]?.trim();
        return field.total
          ? []
          : [
              [
                field.fieldId,
                value ? (sampleOf(value, field) as string | boolean) : null,
              ],
            ];
      }),
    );
  const given = [input.passes, input.refused].some((one) =>
    Object.values(one ?? {}).some((value) => value.trim()),
  );
  const these = createHash('sha256')
    .update(JSON.stringify(expression))
    .digest('hex')
    .slice(0, 12);
  const patch = validationPatch(
    target,
    anchor.fieldId,
    `formula_${these}`,
    input.message,
    {
      schemaVersion,
      kind: 'comparison',
      operator: 'equal',
      left: { schemaVersion, kind: 'worked', expression: term },
      right: {
        schemaVersion,
        kind: 'literal',
        scalar: { kind: 'boolean', value: true },
      },
    },
  );
  return given
    ? {
        ...patch,
        rule: {
          ...patch.rule,
          examples: {
            passes: example(input.passes),
            refused: example(input.refused),
          },
        },
      }
    : patch;
}

export function fieldComparisonValidationDraft(
  target: LiteralValidationTarget,
  input: {
    readonly fieldId: string;
    readonly operator: string;
    readonly otherFieldId: string;
    readonly relationId?: string;
    readonly message: string;
    /** An action of the record (operation ID); none: when it is saved. */
    readonly action?: string | undefined;
  },
): ValidationPatch {
  const operator = VALIDATION_COMPARISONS.find(
    ([choice]) => choice === input.operator,
  )?.[0];
  if (!operator) throw new Error('Choose how to compare the fields.');
  if (
    !askable(target, input.action).some(
      ({ fieldId }) => fieldId === input.fieldId,
    )
  )
    throw new Error('Choose a field on this record type.');
  const right: ValidationOperand = input.relationId
    ? {
        schemaVersion,
        kind: 'path',
        relationIds: [input.relationId],
        fieldId: input.otherFieldId,
      }
    : {
        schemaVersion,
        kind: 'field',
        fieldId: input.otherFieldId,
        select: 'value',
      };
  const otherField = input.relationId
    ? target.relatedFields?.some(
        ({ relationId, fieldId }) =>
          relationId === input.relationId && fieldId === input.otherFieldId,
      )
    : input.otherFieldId !== input.fieldId &&
      [...target.fields, ...(target.totals ?? [])].some(
        ({ fieldId }) => fieldId === input.otherFieldId,
      );
  if (!otherField) throw new Error('Choose another field to compare.');
  const [, relatedName = ''] = input.otherFieldId.split(':field.');
  const [, relationName = ''] = input.relationId?.split(':relation.') ?? [];
  return validationPatch(
    target,
    input.fieldId,
    [operator.toLowerCase(), relationName, relatedName]
      .filter(Boolean)
      .join('_'),
    input.message,
    {
      schemaVersion,
      kind: 'comparison',
      left: {
        schemaVersion,
        kind: 'field',
        fieldId: input.fieldId,
        select: 'value',
      },
      right,
      operator,
    },
    askedAt(target, input.action),
  );
}

function validationPatch(
  target: LiteralValidationTarget,
  fieldId: string,
  idSuffix: string,
  message: string,
  predicate: RulePredicate,
  /** The moves it is asked at; none: the saves of the record. */
  moves?: readonly string[],
): ValidationPatch {
  const [namespace = '', localField = ''] = fieldId.split(
    /:(?:field|relation)\./u,
  );
  return {
    kind: 'addValidation' as const,
    rule: {
      kind: 'validationRule' as const,
      schemaVersion,
      ruleId: `${namespace}:rule.custom_${localField}_${idSuffix}${moves ? `_${moves[0]!.split(':operation.')[1] ?? 'action'}` : ''}`,
      targetId: target.entityId,
      boundOperationIds: [...(moves ?? target.operationIds)],
      trigger: { kind: 'afterDefaultsOrChangedFields' as const, schemaVersion },
      absence: { kind: 'validationThreeValued' as const, schemaVersion },
      effect: 'refuse' as const,
      existingRecords: 'grandfather' as const,
      message: message.trim(),
      fieldAnchors: [fieldId],
      predicate,
    },
  };
}
