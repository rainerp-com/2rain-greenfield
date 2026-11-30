import type { SingleCustomizationPatch } from '../patch.js';
import {
  postingRoleLabel,
  postingRoles,
  postingPin,
  postingRuleId,
  targetPostingShape,
} from '../open-item-posting.js';
import { addField } from './field.js';
import {
  type Json,
  type Outcome,
  list,
  refusal,
  tierBoundary,
} from './shared.js';

export function declareOpenItemPosting(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOpenItemPosting' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const entity = patch.entity;
  const reject = (reason: string) =>
    refusal('CUSTOMIZE_POSTING_CONFLICT', entity + ' — ' + reason);
  const boundary = tierBoundary(entity);
  if (boundary) return boundary;
  const target = list(authored, 'entities').find(
    (e) => e.entityId === entity && e.lifecycle !== 'retired',
  );
  const shape = targetPostingShape(authored, entity);
  if (!target || !shape)
    return reject('A live issuing type with a document date is required.');
  if (
    patch.shape &&
    (patch.shape.direction !== shape.direction ||
      patch.shape.side !== shape.side ||
      patch.shape.lineEntityId !== shape.lineEntityId)
  )
    return reject('The direction, side or line type changed.');
  const { defaultRoleId, allowedRoleIds, lineChoosesAccount } = patch;
  if (
    !allowedRoleIds.includes(defaultRoleId) ||
    new Set(allowedRoleIds).size !== allowedRoleIds.length ||
    allowedRoleIds.some((id) => !postingRoles(shape).includes(id))
  )
    return reject(
      'A counter role is unavailable for this type: ' +
        allowedRoleIds.join(', '),
    );
  if (
    lineChoosesAccount
      ? allowedRoleIds.length < 2 || !shape.lineEntityId
      : allowedRoleIds.length !== 1
  )
    return reject(
      'Use only the default role unless lines choose among at least two roles.',
    );
  const rules = (authored.openItemPostings ?? []) as Json[];
  const id = postingRuleId(patch);
  if (patch.shape && patch.shape.ruleId !== id)
    return reject('The recorded posting rule ID differs from its roles.');
  const fieldId = postingPin(authored, patch)?.lineRoleFieldId;
  if (patch.shape && patch.shape.lineRoleFieldId !== fieldId)
    return reject('The recorded posting field changed.');
  if (fieldId && list(authored, 'fields').some((f) => f.fieldId === fieldId))
    return reject('Posting field already exists: ' + fieldId);
  if (
    rules.some((r) => r.openItemEntityId === entity || r.id === id) ||
    list(authored, 'operations').some(
      (op) =>
        ((op.documentPosting as Json | undefined)?.header as Json | undefined)
          ?.entity === entity,
    ) ||
    ((authored.postingRules ?? []) as Json[]).some(
      (r) => r.sourceTypeId === entity,
    )
  )
    return reject('This type already declares a posting.');
  let lineRoleFieldId: string | undefined;
  if (lineChoosesAccount && shape.lineEntityId) {
    const label = 'Posting role';
    const result = addField(
      authored,
      {
        kind: 'addField',
        entity: shape.lineEntityId,
        field: { type: 'text', label },
      },
      previous,
    );
    if (result) return result;
    lineRoleFieldId = String(
      list(authored, 'fields').find(
        (f) =>
          (f.entity as Json).targetId === shape.lineEntityId &&
          f.label === label,
      )!.fieldId,
    );
    for (const surface of list(authored, 'surfaces')) {
      const editor = surface.documentEditor as Json | undefined;
      const field = (editor?.lineFields as Json[] | undefined)?.find(
        (f) => f.fieldId === lineRoleFieldId,
      );
      if (field)
        field.presentation = {
          kind: 'choice',
          options: [...allowedRoleIds]
            .sort()
            .map((value) => ({ value, label: postingRoleLabel(value) })),
        };
    }
  }
  authored.openItemPostings = [
    ...rules,
    {
      id,
      version: 1,
      openItemEntityId: entity,
      counterRole: {
        defaultRoleId,
        allowedRoleIds: [...allowedRoleIds].sort(),
        ...(lineRoleFieldId ? { lineRoleFieldId } : {}),
      },
    },
  ];
  return null;
}
