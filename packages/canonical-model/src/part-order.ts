import { compareCodeUnits } from './diagnostics.js';

/** The release orders only the two collections of values by ID. The order
 * of a registration must not change its meaning when the design is read back.
 * Keep duplicates, fixed values and every other part of the statement. */
export function orderedPart<
  T extends {
    readonly boxes: readonly (
      { readonly fieldId: string } | { readonly relationId: string }
    )[];
    readonly choices: readonly { readonly optionId: string }[];
  },
>(part: T): T {
  return {
    ...part,
    boxes: [...part.boxes].sort((left, right) =>
      compareCodeUnits(
        'fieldId' in left ? left.fieldId : left.relationId,
        'fieldId' in right ? right.fieldId : right.relationId,
      ),
    ),
    choices: [...part.choices].sort((left, right) =>
      compareCodeUnits(left.optionId, right.optionId),
    ),
  };
}
