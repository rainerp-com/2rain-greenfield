/**
 * Customize patch application, calculated-display (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { isLineEntity, recordComposition } from './editor.js';
import { arrangeLayout } from './list-view.js';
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
  // Line surfaces start with a generic get and list. Declare the columns
  // when a calculated display first selects that surface as a sink.
  const entityId = patch.field.entityId;
  if (isTenantId(entityId) && isLineEntity(authored, entityId)) {
    for (const sink of patch.field.displaySinks) {
      const surface = list(authored, 'surfaces').find(
        (s) => s.surfaceId === sink.surfaceId && s.surfaceRole === sink.kind,
      );
      const query =
        surface &&
        list(authored, 'queries').find(
          (q) => q.queryId === (surface.dataSource as Json).targetId,
        );
      if (
        !surface ||
        (query?.sourceEntity as Json | undefined)?.targetId !== entityId
      )
        continue;
      if (sink.kind === 'record' && !surface.composition)
        recordComposition(authored, surface, entityId);
      if (sink.kind === 'list' && !surface.list) {
        const problem = arrangeLayout(authored, {
          kind: 'arrangeLayout',
          surface: sink.surfaceId,
        });
        if (problem) return problem;
      }
    }
  }
  authored.calculatedDisplayFields = [...fields, patch.field];
  placeAddedLayoutField(
    authored as unknown as LayoutDefinition,
    patch.field.fieldId,
  );
  return null;
}
