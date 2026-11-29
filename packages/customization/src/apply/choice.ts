/**
 * Customize patch application, choice (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  refusal,
  slug,
  tierBoundary,
  version,
} from './shared.js';

export function addChoice(
  authored: Json,
  enumFieldId: string,
  option: string,
): Outcome | null {
  const field = list(authored, 'fields').find(
    (candidate) => candidate.fieldId === enumFieldId,
  );
  if (!field) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no field ${enumFieldId} to add a choice to.`,
    );
  }
  // A first-party choice list can be branched on by a platform capability --
  // a location's inventory status decides what stock may be sold -- and no
  // published dependency set clears one yet (plan §10.6). v1 widens only the
  // choice lists a tenant added.
  if (!isTenantId(enumFieldId)) {
    return refusal(
      'CUSTOMIZE_CHOICE_PLATFORM_OWNED',
      `The choices of ${String(field.label)} belong to the platform; only a choice field added by customization can gain choices.`,
    );
  }
  const boundary = tierBoundary(String((field.entity as Json).targetId));
  if (boundary) return boundary;
  const fieldType = field.fieldType as Json;
  if (fieldType.kind !== 'enumFieldType') {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_CHOICE',
      `${String(field.label)} is not a choice field.`,
    );
  }
  const options = fieldType.options as Json[];
  if (
    options.some(
      (candidate) =>
        String(candidate.label).toLowerCase() === option.trim().toLowerCase(),
    )
  ) {
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${String(field.label)} already offers "${option.trim()}".`,
    );
  }
  const fieldLocal = localOf(enumFieldId);
  options.push({
    kind: 'enumOption',
    label: option.trim(),
    optionId: `${namespaceOf(authored)}:option.${fieldLocal}_${slug(option)}`,
    orderKey:
      Math.max(0, ...options.map((candidate) => Number(candidate.orderKey))) +
      10,
    schemaVersion: version,
  });
  return null;
}
