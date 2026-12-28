/**
 * FACTS-OF-DATES-1: when a button of a record is there. Up to three facts of
 * the record itself, all of which must hold: which option a choice has,
 * whether a link or a field is filled in or empty, whether a yes/no is on.
 * Nothing of a linked record, so everybody who may read the record gets the
 * same answer. The page leaves the button out while they do not hold, and the
 * press asks again, whoever or whatever presses.
 */
import { z } from 'zod';

type Row = Readonly<Record<string, unknown>>;

export type RecordConditionFact =
  | {
      readonly kind: 'choice';
      readonly field: string;
      readonly options: readonly string[];
    }
  | {
      readonly kind: 'link';
      readonly link: string;
      readonly is: 'filled' | 'empty';
    }
  | {
      readonly kind: 'field';
      readonly field: string;
      readonly is: 'filled' | 'empty';
    }
  | { readonly kind: 'yes'; readonly field: string };
export interface RecordCondition {
  readonly facts: readonly RecordConditionFact[];
  /** What a person reads who presses it all the same. */
  readonly message: string;
}

export const recordConditionSchema = (
  id: z.ZodType<string>,
): z.ZodType<RecordCondition> =>
  z.strictObject({
    facts: z
      .array(
        z.discriminatedUnion('kind', [
          z.strictObject({
            kind: z.literal('choice'),
            field: id,
            options: z.array(id).min(1).max(12),
          }),
          z.strictObject({
            kind: z.literal('link'),
            link: id,
            is: z.enum(['filled', 'empty']),
          }),
          z.strictObject({
            kind: z.literal('field'),
            field: id,
            is: z.enum(['filled', 'empty']),
          }),
          z.strictObject({ kind: z.literal('yes'), field: id }),
        ]),
      )
      .min(1)
      .max(3),
    message: z.string().min(1).max(240),
  });

const rows = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
const ref = (value: unknown) => (value as Row | undefined)?.targetId;

/** Why the record type cannot be asked this; null: it can. */
export function recordConditionRefusal(
  design: unknown,
  entityId: string,
  { facts }: RecordCondition,
): string | null {
  const { fields, relations } = (design ?? {}) as Row;
  for (const fact of facts) {
    if (fact.kind === 'link') {
      const relation = rows(relations).find(
        (one) =>
          one.relationId === fact.link &&
          one.lifecycle !== 'retired' &&
          one.cardinality === 'manyToOne' &&
          ref(one.sourceEntity) === entityId,
      );
      if (!relation) return 'Choose a link of this record type.';
      if (relation.required === true)
        return 'This link must always be filled in, so asking whether it is changes nothing.';
      continue;
    }
    const type = rows(fields).find(
      (one) =>
        one.fieldId === fact.field &&
        one.lifecycle !== 'retired' &&
        ref(one.entity) === entityId &&
        (one.classification === 'public' || one.classification === 'internal'),
    )?.fieldType as Row | undefined;
    if (!type) return 'Choose a field of this record type.';
    if (
      fact.kind === 'choice' &&
      !(
        type.kind === 'enumFieldType' &&
        fact.options.every((wanted) =>
          rows(type.options).some(({ optionId }) => optionId === wanted),
        )
      )
    )
      return 'Compare a choice with one of its own options.';
    if ((fact.kind === 'yes') !== (type.kind === 'booleanFieldType'))
      return 'A yes/no is on or it is not; any other field is filled in or empty.';
  }
  return null;
}

/**
 * Whether all facts hold. `read` gives a stored value or a linked record's ID,
 * null for an empty one, and undefined for one it cannot tell; then the answer
 * is undefined too, unless another fact already does not hold.
 */
export function recordConditionHolds(
  { facts }: RecordCondition,
  read: (id: string) => unknown,
): boolean | undefined {
  let known = true;
  for (const fact of facts) {
    const value = read(fact.kind === 'link' ? fact.link : fact.field);
    if (value === undefined) {
      known = false;
      continue;
    }
    const holds =
      fact.kind === 'choice'
        ? typeof value === 'string' && fact.options.includes(value)
        : fact.kind === 'yes'
          ? value === true || value === 'true' || value === 't'
          : (value !== null) === (fact.is === 'filled');
    if (!holds) return false;
  }
  return known ? true : undefined;
}
