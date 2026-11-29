/**
 * Customize patch application, calculated-display (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { placeAddedLayoutField } from '../layout-revision.js';
import type { LayoutDefinition } from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
} from './shared.js';

export function addCalculatedDisplayField(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addCalculatedDisplayField' }
  >,
): Outcome | null {
  if (
    !isTenantId(patch.field.fieldId) ||
    !patch.field.fieldId.startsWith(`${namespaceOf(authored)}:field.`)
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use a tenant field ID in the application namespace.',
    );
  }
  const fields =
    authored.calculatedDisplayFields === undefined
      ? []
      : list(authored, 'calculatedDisplayFields');
  if (fields.some((field) => field.fieldId === patch.field.fieldId)) {
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'A calculated display field already uses that ID.',
    );
  }
  authored.calculatedDisplayFields = [...fields, patch.field];
  placeAddedLayoutField(
    authored as unknown as LayoutDefinition,
    patch.field.fieldId,
  );
  return null;
}
